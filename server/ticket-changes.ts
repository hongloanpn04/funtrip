import { randomInt, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { User } from './auth';
import { db } from './db';
import { ApiError, text } from './http';
import { expireUnpaidTickets } from './payment-expiry';
import { paymentConfig } from './payments';
import { insertRefund, refundAccount, type RefundAccount } from './refunds';
import { validateRoundTrip } from './round-trip';
import { queueTicketEmail } from './ticket-email';
import { quote } from './tickets';
import { seatCodesByFloor } from '@/app/admin/_lib/operations';
import {
  CHANGE_LOCK_HOURS, cancellationEligibility, cancellationSettlement, exchangeEligibility, exchangeSettlement, exchangeTargetReason,
  type ChangeTicket,
} from '@/lib/ticket-change-policy';

export const EXCHANGE_PAYMENT_MINUTES = 10;
const ADMIN = 'Quản trị viên';
// Tables are always locked in this order (as booking and ticket operations do) to avoid deadlocks.
const LOCK_TABLES = 'LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve,public.ma_giam_gia IN SHARE ROW EXCLUSIVE MODE';

type TicketRow = {
  ma_ve: string; ma_chuyen: string; ma_ghe: string; ten_hanh_khach: string; so_dien_thoai: string; gia_ve: string; trang_thai: string;
  da_hoan_tien: boolean; ma_khach_hang: string | null; ghi_chu: string | null; departure: Date; trip_status: string; from: string; to: string;
  type: string; server_now: Date; refund_pending: boolean; exchange_origin: string | null; exchange_pending: boolean;
};
async function loadTicket(c: PoolClient, id: string, lock: boolean): Promise<TicketRow> {
  const row = (await c.query(`SELECT v.ma_ve,v.ma_chuyen,v.ma_ghe,v.ten_hanh_khach,v.so_dien_thoai,v.gia_ve,v.trang_thai,v.da_hoan_tien,v.ma_khach_hang,v.ghi_chu,
      t.gio_xuat_ben AS departure,t.trang_thai AS trip_status,r.diem_di AS "from",r.diem_den AS "to",x.loai_xe AS type,clock_timestamp() AS server_now,
      EXISTS(SELECT 1 FROM public.hoan_tien h WHERE h.ma_ve=v.ma_ve) AS refund_pending,
      (SELECT d.ma_ve_cu FROM public.doi_ve d WHERE d.ma_ve_moi=v.ma_ve) AS exchange_origin,
      EXISTS(SELECT 1 FROM public.doi_ve d WHERE d.ma_ve_cu=v.ma_ve AND d.trang_thai='Chờ thanh toán') AS exchange_pending
    FROM public.ve v JOIN public.chuyen_xe t USING(ma_chuyen) JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe)
    WHERE v.ma_ve=$1${lock ? ' FOR UPDATE OF v' : ''}`, [id])).rows[0];
  if (!row) throw new ApiError('Không tìm thấy vé.', 404);
  return row;
}
function assertOwner(user: User, ticket: { ma_khach_hang: string | null }) {
  if (user.role !== ADMIN && ticket.ma_khach_hang !== user.id) throw new ApiError('Bạn không có quyền thao tác với vé này.', 403);
}
const changeTicket = (t: TicketRow): ChangeTicket => ({
  status: t.trang_thai, refunded: t.da_hoan_tien, refundPending: t.refund_pending, exchangeOrigin: t.exchange_origin,
  exchangePending: t.exchange_pending, tripStatus: t.trip_status, departure: t.departure,
});
const occupiedSql = "trang_thai NOT IN ('Đã hủy','Đã đổi')";

// ---------- Cancellation preview ----------
export async function cancellationPreview(user: User, id: string) {
  await expireUnpaidTickets();
  const c = await db.connect();
  try {
    const ticket = await loadTicket(c, id, false);
    assertOwner(user, ticket);
    const paid = Number(ticket.gia_ve), eligibility = cancellationEligibility(changeTicket(ticket), ticket.server_now);
    return {
      ticket: { id: ticket.ma_ve, trip: ticket.ma_chuyen, seat: ticket.ma_ghe, from: ticket.from, to: ticket.to, departure: ticket.departure, status: ticket.trang_thai },
      eligibility, settlement: eligibility.allowed ? cancellationSettlement(paid, eligibility.feePercent) : null, paid, serverTime: ticket.server_now,
    };
  } finally { c.release(); }
}

// ---------- Exchange options / quote / confirm ----------
async function roundTripPair(c: PoolClient, id: string) {
  const pair = (await c.query('SELECT ma_ve_luot_di FROM public.thanh_toan WHERE ma_ve=$1', [id])).rows[0]?.ma_ve_luot_di as string | undefined;
  if (!pair) return null;
  const legs = (await c.query(`SELECT v.ma_ve AS id,v.ma_chuyen AS trip,
    EXISTS(SELECT 1 FROM public.doi_ve d WHERE d.ma_ve_cu=v.ma_ve AND d.trang_thai='Chờ thanh toán') AS pending
    FROM public.ve v JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve WHERE p.ma_ve_luot_di=$1`, [pair])).rows;
  if (legs.some(leg => leg.id !== id && leg.pending)) throw new ApiError('Lượt còn lại đang chờ thanh toán đổi vé. Vui lòng hoàn tất hoặc hủy yêu cầu đó trước.', 409);
  const out = legs.find(t => t.id === pair), back = legs.find(t => t.id !== pair);
  return out && back ? { out, back } : null;
}
async function assertRoundTrip(c: PoolClient, id: string, trip: string) {
  const pair = await roundTripPair(c, id);
  if (pair) await validateRoundTrip(c, id === pair.out.id ? trip : pair.out.trip, id === pair.back.id ? trip : pair.back.trip);
}

export async function exchangeOptions(user: User, id: string) {
  await expireUnpaidTickets();
  const c = await db.connect();
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const ticket = await loadTicket(c, id, false);
    assertOwner(user, ticket);
    const eligibility = exchangeEligibility(changeTicket(ticket), ticket.server_now);
    if (!eligibility.allowed) throw new ApiError(eligibility.reason!, 409);
    const candidates = (await c.query(`SELECT t.ma_chuyen AS id,t.gio_xuat_ben AS departure,t.gio_den_du_kien AS arrival,r.diem_di AS "from",r.diem_den AS "to",x.loai_xe AS type,x.bien_so AS plate,x.so_cho AS capacity,x.so_tang AS floors
      FROM public.chuyen_xe t JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe)
      WHERE t.trang_thai='Đã lên lịch' AND t.gio_xuat_ben>=clock_timestamp()+$1::int*interval '1 hour' AND r.trang_thai='Đang hoạt động' AND x.trang_thai='Sẵn sàng'
        AND EXISTS(SELECT 1 FROM public.gia_co_so g JOIN public.tuyen_duong priced ON priced.ma_tuyen=g.ma_tuyen
          WHERE g.loai_xe=x.loai_xe AND (
            (lower(btrim(priced.diem_di))=lower(btrim(r.diem_di)) AND lower(btrim(priced.diem_den))=lower(btrim(r.diem_den))) OR
            (lower(btrim(priced.diem_di))=lower(btrim(r.diem_den)) AND lower(btrim(priced.diem_den))=lower(btrim(r.diem_di)))))
      ORDER BY t.gio_xuat_ben,t.ma_chuyen`, [CHANGE_LOCK_HOURS])).rows;
    const occupied = (await c.query(`SELECT ma_chuyen AS trip,ma_ghe AS seat FROM public.ve WHERE ma_chuyen=ANY($1::text[]) AND ma_ve<>$2 AND ${occupiedSql}`, [candidates.map(t => t.id), id])).rows;
    const pair = await roundTripPair(c, id), trips = [];
    for (const candidate of candidates) {
      if (pair) { try { await validateRoundTrip(c, id === pair.out.id ? candidate.id : pair.out.trip, id === pair.back.id ? candidate.id : pair.back.trip); } catch (error) { if (error instanceof ApiError) continue; throw error; } }
      const seats = seatCodesByFloor(Number(candidate.capacity), Number(candidate.floors)).flat()
        .filter(seat => !(candidate.id === ticket.ma_chuyen && seat === ticket.ma_ghe) && !occupied.some(o => o.trip === candidate.id && o.seat === seat));
      if (seats.length) trips.push({ ...candidate, seats });
    }
    await c.query('COMMIT');
    return {
      ticket: { id: ticket.ma_ve, trip: ticket.ma_chuyen, seat: ticket.ma_ghe, price: Number(ticket.gia_ve), from: ticket.from, to: ticket.to, type: ticket.type, departure: ticket.departure },
      eligibility, trips, roundTrip: !!pair,
    };
  } catch (error) { await c.query('ROLLBACK'); throw error; } finally { c.release(); }
}

async function prepareExchange(c: PoolClient, user: User, id: string, trip: string, seat: string, lock: boolean) {
  const ticket = await loadTicket(c, id, lock);
  assertOwner(user, ticket);
  const eligibility = exchangeEligibility(changeTicket(ticket), ticket.server_now);
  if (!eligibility.allowed) throw new ApiError(eligibility.reason!, 409);
  if (trip === ticket.ma_chuyen && seat === ticket.ma_ghe) throw new ApiError('Vui lòng chọn chuyến hoặc ghế khác với vé hiện tại.');
  const target = (await c.query('SELECT t.gio_xuat_ben AS departure,r.diem_di AS "from",r.diem_den AS "to",x.loai_xe AS type FROM public.chuyen_xe t JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe) WHERE t.ma_chuyen=$1', [trip])).rows[0];
  if (!target) throw new ApiError('Chuyến mới không tồn tại.', 404);
  const targetReason = exchangeTargetReason(target.departure, ticket.server_now);
  if (targetReason) throw new ApiError(targetReason, 409);
  const taken = await c.query(`SELECT 1 FROM public.ve WHERE ma_chuyen=$1 AND ma_ghe=$2 AND ${occupiedSql} LIMIT 1`, [trip, seat]);
  if (taken.rowCount) throw new ApiError('Ghế mới vừa có người đặt. Vui lòng chọn ghế khác.', 409);
  await assertRoundTrip(c, id, trip);
  // The new fare is the listed fare of the new trip and seat; the old voucher is not carried over.
  const fare = await quote(c, trip, seat);
  const settlement = exchangeSettlement(Number(ticket.gia_ve), fare.total, eligibility.feePercent);
  return { ticket, target, fare, eligibility, settlement };
}

export async function exchangeQuote(user: User, id: string, body: Record<string, unknown>) {
  await expireUnpaidTickets();
  const trip = text(body.trip, 20), seat = text(body.seat, 10), c = await db.connect();
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { ticket, target, settlement, eligibility } = await prepareExchange(c, user, id, trip, seat, false);
    await c.query('COMMIT');
    return { ticketId: ticket.ma_ve, trip, seat, newDeparture: target.departure, newType: target.type, hoursLeft: eligibility.hoursLeft, settlement };
  } catch (error) { await c.query('ROLLBACK'); throw error; } finally { c.release(); }
}

const nextTicketId = async (c: PoolClient) =>
  'VE' + String((await c.query("SELECT coalesce(max(substring(ma_ve from '^VE([0-9]+)$')::numeric),0)+1 AS next FROM public.ve")).rows[0].next).padStart(3, '0');
const contactEmailNote = (note: string | null) => note?.match(/(?:^|\n)(Email liên hệ: [^\r\n]+)/)?.[1] ?? null;

export async function confirmExchange(user: User, id: string, body: Record<string, unknown>) {
  await expireUnpaidTickets();
  const trip = text(body.trip, 20), seat = text(body.seat, 10);
  const expected = Number(body.expectedDifference);
  if (body.expectedDifference === undefined || !Number.isSafeInteger(expected)) throw new ApiError('Vui lòng xem bảng kê chênh lệch trước khi xác nhận đổi vé.');
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(LOCK_TABLES);
    const { ticket, fare, settlement } = await prepareExchange(c, user, id, trip, seat, true);
    if (settlement.difference !== expected) throw new ApiError('Số tiền chênh lệch đã thay đổi. Vui lòng xem lại bảng kê trước khi xác nhận.', 409);
    // Validate payment / refund accounts before writing anything.
    const refund = settlement.kind === 'refund' ? await refundAccount(body, user.id) : null;
    const collect = settlement.kind === 'pay' ? paymentConfig() : null;
    const newId = await nextTicketId(c), exchangeId = randomUUID(), reference = 'DV' + String(randomInt(100000000000, 1000000000000));
    const note = [contactEmailNote(ticket.ghi_chu), `Đổi từ vé ${ticket.ma_ve} (${ticket.ma_chuyen} · ghế ${ticket.ma_ghe})`].filter(Boolean).join('\n');
    await c.query(`INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,ma_phu_thu,tien_phu_thu_chot,trang_thai,ngay_dat,ma_khach_hang,ghi_chu)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'Chờ thanh toán',(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,$9,$10)`,
      [newId, trip, ticket.ten_hanh_khach, ticket.so_dien_thoai, seat, fare.base, fare.feeId, fare.fee, ticket.ma_khach_hang, note]);
    await c.query(`INSERT INTO public.doi_ve(id,ma_doi,ma_ve_cu,ma_ve_moi,tien_da_tra,gia_ve_moi,ty_le_phi,phi_doi,chenh_lech,trang_thai,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,ma_nguoi_tao)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'Chờ thanh toán',$10,$11,$12,$13)`,
      [exchangeId, reference, ticket.ma_ve, newId, settlement.paid, settlement.newPrice, settlement.feePercent, settlement.fee, settlement.difference, collect?.bank ?? null, collect?.account ?? null, collect?.name ?? null, user.id]);
    const summary = `Đã trả ${settlement.paid}đ · Giá mới ${settlement.newPrice}đ · Phí đổi ${settlement.feePercent}% = ${settlement.fee}đ · Chênh lệch ${settlement.difference}đ`;
    await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$3),($4,$5,$3)',
      [ticket.ma_ve, `Yêu cầu đổi sang vé ${newId} (${trip} · ghế ${seat}) · ${reference} · ${summary}`, user.id, newId, `Tạo từ đổi vé ${ticket.ma_ve} · ${reference}`]);
    if (settlement.kind !== 'pay') await completeExchange(c, exchangeId, user.id, refund);
    await c.query('COMMIT');
    const message = settlement.kind === 'pay'
      ? `Đã giữ ghế ${seat} trên chuyến ${trip}. Vui lòng thanh toán thêm ${settlement.difference.toLocaleString('vi-VN')}đ trong ${EXCHANGE_PAYMENT_MINUTES} phút để hoàn tất đổi vé.`
      : settlement.kind === 'refund'
        ? `Đã đổi sang vé ${newId}. Phần chênh lệch ${(-settlement.difference).toLocaleString('vi-VN')}đ sẽ được hoàn vào tài khoản ngân hàng của bạn.`
        : `Đã đổi sang vé ${newId}. Không phát sinh chênh lệch.`;
    return { message, newTicketId: newId, settlement, exchange: settlement.kind === 'pay' ? await exchangeStatus(user, exchangeId) : null };
  } catch (error) {
    await c.query('ROLLBACK');
    if ((error as { code?: string }).code === '23505') throw new ApiError('Ghế mới hoặc vé vừa thay đổi. Vui lòng tải lại và thử lại.', 409);
    throw error;
  } finally { c.release(); }
}

// Finalises an exchange inside the caller's transaction (which already holds the ticket table lock):
// old ticket -> 'Đã đổi' (its seat is released), new ticket -> paid, difference refund recorded if any.
export async function completeExchange(c: PoolClient, exchangeId: string, actor: string | null, refund: RefundAccount | null) {
  const ex = (await c.query("SELECT * FROM public.doi_ve WHERE id=$1 AND trang_thai='Chờ thanh toán' FOR UPDATE", [exchangeId])).rows[0];
  if (!ex) throw new ApiError('Yêu cầu đổi vé không còn chờ xử lý.', 409);
  const tickets = (await c.query('SELECT ma_ve,ma_chuyen,trang_thai,da_hoan_tien FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE', [[ex.ma_ve_cu, ex.ma_ve_moi]])).rows;
  const old = tickets.find(t => t.ma_ve === ex.ma_ve_cu), next = tickets.find(t => t.ma_ve === ex.ma_ve_moi);
  if (old?.trang_thai !== 'Đã thanh toán' || old.da_hoan_tien || next?.trang_thai !== 'Chờ thanh toán') throw new ApiError('Trạng thái vé đã thay đổi; cần đối soát trước khi hoàn tất đổi vé.', 409);
  await assertRoundTrip(c, ex.ma_ve_cu, next.ma_chuyen);
  const difference = Number(ex.chenh_lech);
  if (difference < 0 && !refund) throw new ApiError('Thiếu tài khoản nhận hoàn chênh lệch.');
  await c.query("UPDATE public.ve SET trang_thai='Đã đổi',ghi_chu=concat_ws(E'\\n',nullif(ghi_chu,''),$2::text) WHERE ma_ve=$1", [ex.ma_ve_cu, `Đã đổi sang vé ${ex.ma_ve_moi} · ${ex.ma_doi}`]);
  await c.query("UPDATE public.ve SET trang_thai='Đã thanh toán' WHERE ma_ve=$1", [ex.ma_ve_moi]);
  // Keep the replacement leg linked to its return/outbound partner for later exchanges and boarding.
  const previous = (await c.query('SELECT ma_ve_luot_di,ma_nhom FROM public.thanh_toan WHERE ma_ve=$1', [ex.ma_ve_cu])).rows[0];
  const pair = previous?.ma_ve_luot_di;
  const anchor = pair === ex.ma_ve_cu ? ex.ma_ve_moi : pair ?? null;
  if (pair) {
    await c.query('UPDATE public.thanh_toan SET ma_ve_luot_di=NULL WHERE ma_ve=$1', [ex.ma_ve_cu]);
    await c.query('UPDATE public.thanh_toan SET ma_ve_luot_di=$2 WHERE ma_ve_luot_di=$1', [pair, anchor]);
  }
  await c.query(`INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,trang_thai,thanh_toan_luc,ma_nhom,ma_ve_luot_di)
    VALUES($1,$2,$3,$4,$5,$6,'Đã thanh toán',now(),$7,$8)`,
    [ex.ma_ve_moi, ex.ma_doi, Math.max(difference, 0), ex.ngan_hang ?? 'MIENPHI', ex.so_tai_khoan ?? '0', ex.ten_chu_tai_khoan ?? 'Funtrip', pair ? previous.ma_nhom : null, anchor]);
  await c.query("UPDATE public.doi_ve SET trang_thai='Hoàn tất',hoan_tat_luc=clock_timestamp() WHERE id=$1", [exchangeId]);
  if (difference < 0) await insertRefund(c, actor ?? ex.ma_nguoi_tao, refund!, {
    ticketId: ex.ma_ve_cu, amount: -difference, kind: 'Hoàn chênh lệch đổi vé', paid: Number(ex.tien_da_tra),
    feePercent: Number(ex.ty_le_phi), fee: Number(ex.phi_doi), cancelled: false, reason: `Hoàn chênh lệch đổi sang vé ${ex.ma_ve_moi} · ${ex.ma_doi}`,
  });
  await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$4),($3,$5,$4)', [
    ex.ma_ve_cu, `Đã đổi sang vé ${ex.ma_ve_moi} và trả ghế cũ · ${ex.ma_doi}`, ex.ma_ve_moi, actor,
    `Hoàn tất đổi vé từ ${ex.ma_ve_cu} · ${difference > 0 ? 'Đã thu thêm ' + difference + 'đ' : difference < 0 ? 'Hoàn chênh lệch ' + (-difference) + 'đ' : 'Không chênh lệch'}`,
  ]);
  await queueTicketEmail(c, ex.ma_ve_moi);
}

// ---------- Supplementary payment ----------
type ExchangeRow = Record<string, unknown> & { id: string; ma_ve_cu: string; ma_ve_moi: string; tao_luc: Date; chenh_lech: string };
async function readExchange(user: User, exchangeId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(exchangeId)) throw new ApiError('Không tìm thấy yêu cầu đổi vé.', 404);
  const ex = (await db.query('SELECT d.*,v.ma_khach_hang,clock_timestamp() AS server_now FROM public.doi_ve d JOIN public.ve v ON v.ma_ve=d.ma_ve_cu WHERE d.id=$1', [exchangeId])).rows[0] as ExchangeRow & { ma_khach_hang: string | null; server_now: Date } | undefined;
  if (!ex) throw new ApiError('Không tìm thấy yêu cầu đổi vé.', 404);
  assertOwner(user, ex);
  return ex;
}
export async function exchangeStatus(user: User, exchangeId: string) {
  await expireUnpaidTickets();
  const ex = await readExchange(user, exchangeId);
  const expiresAt = new Date(new Date(ex.tao_luc).getTime() + EXCHANGE_PAYMENT_MINUTES * 60000);
  return {
    id: ex.id, reference: ex.ma_doi, oldTicketId: ex.ma_ve_cu, newTicketId: ex.ma_ve_moi, status: ex.trang_thai,
    paid: Number(ex.tien_da_tra), newPrice: Number(ex.gia_ve_moi), feePercent: Number(ex.ty_le_phi), fee: Number(ex.phi_doi), difference: Number(ex.chenh_lech),
    bank: ex.ngan_hang, accountNumber: ex.so_tai_khoan, accountName: ex.ten_chu_tai_khoan,
    expiresAt: expiresAt.toISOString(), serverTime: new Date(ex.server_now).toISOString(), expired: new Date(ex.server_now) >= expiresAt,
  };
}
export async function exchangeQrResponse(user: User, exchangeId: string) {
  const ex = await exchangeStatus(user, exchangeId);
  if (ex.status !== 'Chờ thanh toán' || ex.expired) throw new ApiError('Yêu cầu đổi vé không còn chờ thanh toán.', 409);
  const url = new URL('https://vietqr.app/img');
  url.search = new URLSearchParams({ bank: String(ex.bank), acc: String(ex.accountNumber), amount: String(ex.difference), des: String(ex.reference) }).toString();
  const result = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!result.ok || !result.headers.get('content-type')?.startsWith('image/')) throw new ApiError('Không thể tải QR thanh toán. Vui lòng thử lại.', 502);
  return new Response(await result.arrayBuffer(), { headers: { 'Content-Type': result.headers.get('content-type')!, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
// The customer gives up a pending exchange: the held seat is released and the old ticket stays valid.
export async function cancelExchange(user: User, exchangeId: string) {
  const ex = await readExchange(user, exchangeId), c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(LOCK_TABLES);
    const current = (await c.query('SELECT trang_thai FROM public.doi_ve WHERE id=$1 FOR UPDATE', [ex.id])).rows[0];
    if (current?.trang_thai !== 'Chờ thanh toán') throw new ApiError('Yêu cầu đổi vé không còn chờ thanh toán.', 409);
    await c.query("UPDATE public.doi_ve SET trang_thai='Đã hủy' WHERE id=$1", [ex.id]);
    await c.query("UPDATE public.ve SET trang_thai='Đã hủy',ghi_chu=concat_ws(E'\\n',nullif(ghi_chu,''),'Khách hủy yêu cầu đổi vé') WHERE ma_ve=$1 AND trang_thai='Chờ thanh toán'", [ex.ma_ve_moi]);
    await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$3),($4,$5,$3)', [ex.ma_ve_moi, 'Hủy yêu cầu đổi vé · trả ghế giữ chỗ', user.id, ex.ma_ve_cu, 'Hủy yêu cầu đổi sang vé ' + ex.ma_ve_moi + ' · vé giữ nguyên']);
    await c.query('COMMIT');
    return { message: 'Đã hủy yêu cầu đổi vé. Vé hiện tại được giữ nguyên.' };
  } catch (error) { await c.query('ROLLBACK'); throw error; } finally { c.release(); }
}

export const exchangeReference = (body: Record<string, unknown>) => {
  const refs = Array.from(new Set((String(body.code ?? '') + ' ' + String(body.content ?? '')).toUpperCase().match(/DV[0-9]{12}(?![0-9])/g) ?? []));
  return refs.length === 1 ? refs[0] : null;
};
// SePay incoming transfer carrying an exchange reference.
export async function receiveExchangePayment(body: Record<string, unknown>) {
  paymentConfig();
  await expireUnpaidTickets();
  const reference = exchangeReference(body);
  const eventId = String(body.id ?? ''), amount = Number(body.transferAmount);
  if (!/^\d{1,18}$/.test(eventId)) throw new ApiError('Mã giao dịch không hợp lệ.');
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new ApiError('Số tiền giao dịch không hợp lệ.');
  const bank = String(body.gateway ?? '').trim(), account = String(body.accountNumber ?? '').trim();
  const candidate = reference ? (await db.query('SELECT id,ngan_hang,so_tai_khoan FROM public.doi_ve WHERE ma_doi=$1', [reference])).rows[0] : null;
  if (!candidate || account !== candidate.so_tai_khoan || bank.toLowerCase() !== String(candidate.ngan_hang ?? '').toLowerCase()) return { success: true, ignored: true };
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query(LOCK_TABLES);
    const ex = (await c.query('SELECT * FROM public.doi_ve WHERE id=$1 FOR UPDATE', [candidate.id])).rows[0];
    let result = 'Đã thanh toán', note = 'Đúng mã đổi vé, tài khoản nhận và số tiền chênh lệch.';
    if (ex.trang_thai !== 'Chờ thanh toán') { result = 'Cần đối soát'; note = `Tiền về khi yêu cầu đổi vé đang ở trạng thái "${ex.trang_thai}".`; }
    else if (amount !== Number(ex.chenh_lech)) { result = 'Cần đối soát'; note = 'Số tiền nhận không khớp số tiền chênh lệch cần thanh toán.'; }
    else if (Date.now() >= new Date(ex.tao_luc).getTime() + EXCHANGE_PAYMENT_MINUTES * 60000) { result = 'Cần đối soát'; note = 'Giao dịch nhận sau thời hạn thanh toán chênh lệch.'; }
    const inserted = await c.query(`INSERT INTO public.giao_dich_doi_ve(sepay_id,doi_ve_id,ma_tham_chieu,ngan_hang,so_tai_khoan,so_tien,noi_dung,ket_qua,ghi_chu)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING sepay_id`,
      [eventId, ex.id, String(body.referenceCode ?? '').trim() || null, bank, account, amount, String(body.content ?? '').slice(0, 2000), result, note]);
    if (!inserted.rowCount) { await c.query('COMMIT'); return { success: true, duplicate: true }; }
    if (result === 'Đã thanh toán') await completeExchange(c, ex.id, null, null);
    await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong) VALUES($1,$2)', [ex.ma_ve_moi, `SePay · Đổi vé ${result} · giao dịch ${eventId} · ${note}`]);
    await c.query('COMMIT');
    return { success: true };
  } catch (error) { await c.query('ROLLBACK'); throw error; } finally { c.release(); }
}
