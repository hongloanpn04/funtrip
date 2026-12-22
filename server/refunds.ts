import { ticketContactSql } from './ticket-contact-sql';
import { randomInt, randomUUID } from 'node:crypto';
import { db } from './db';
import { ApiError, text } from './http';
import { paymentConfig } from './payments';
import { refundBanks, bankIdentity } from '@/lib/refund-banks';
import type { Refund } from '@/lib/refunds';
import { adminRefundEligibility } from '@/lib/refund-policy';
import { cancellationEligibility, cancellationSettlement } from '@/lib/ticket-change-policy';
import { latePaymentSql } from './late-payment';
import type { PoolClient } from 'pg';
import { boardingPasses, type PassLeg } from '@/lib/boarding-pass';
import { bankDirectory, bankLookupConfigured, lookupBankAccount } from './bank-lookup';

const selectRefund = `r.id,r.ma_ve AS "ticketId",r.ma_hoan AS reference,r.so_tien::float8 AS amount,
 r.ngan_hang_nhan AS "bankBin",r.ten_ngan_hang AS "bankName",r.so_tai_khoan_nhan AS "accountNumber",r.ten_nguoi_nhan AS "accountName",
 r.ngan_hang_gui AS "sourceBank",r.so_tai_khoan_gui AS "sourceAccount",r.ly_do AS reason,r.trang_thai AS status,
 r.tao_luc AS "createdAt",r.hoan_luc AS "completedAt",r.ma_tham_chieu AS "bankReference",v.da_hoan_tien AS "ticketRefunded",
 r.loai AS kind,r.tien_da_tra::float8 AS paid,r.ty_le_phi::float8 AS "feePercent",r.phi_huy::float8 AS fee,r.huy_luc AS "cancelledAt",
 (SELECT g.ghi_chu FROM public.giao_dich_hoan_tien g WHERE g.hoan_tien_id=r.id AND g.ket_qua='Cần đối soát' ORDER BY g.nhan_luc DESC,g.sepay_id DESC LIMIT 1) AS issue`;

export async function readRefund(ticketId: string) {
  const ticket = (await db.query(`SELECT v.ma_ve AS id,${ticketContactSql('v','ten_hanh_khach')} AS name,v.gia_ve::float8 AS amount,v.trang_thai AS status,v.da_hoan_tien AS refunded,
    c.gio_xuat_ben AS departure,c.trang_thai AS trip_status,clock_timestamp() AS server_now,
    EXISTS(SELECT 1 FROM public.doi_ve d WHERE d.ma_ve_cu=v.ma_ve AND d.trang_thai='Chờ thanh toán') AS exchange_pending
    FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen WHERE v.ma_ve=$1`, [ticketId])).rows[0];
  if (!ticket) throw new ApiError('Không tìm thấy vé.', 404);
  const refund = (await db.query(`SELECT ${selectRefund} FROM public.hoan_tien r JOIN public.ve v ON v.ma_ve=r.ma_ve WHERE r.ma_ve=$1`, [ticketId])).rows[0] as Refund | undefined;
  return { ticket, refund: refund ?? null, eligibility: adminRefundEligibility(ticket.status, ticket.refunded, ticket.departure, ticket.server_now, {tripStatus:ticket.trip_status,exchangePending:ticket.exchange_pending}) };
}

type RefundOptions={ownerId?:string;cancelPaid?:boolean;latePayment?:boolean;expectedRefund?:number};
// The customer's receiving account, validated before any refund (cancellation or exchange difference) is recorded.
export async function refundAccount(body: Record<string, unknown>, actor: string) {
  const bankBin = text(body.bankBin, 6), bank = refundBanks.find(item => item.bin === bankBin) ?? (await bankDirectory()).find(item => item.bin === bankBin);
  if (!bank) throw new ApiError('Vui lòng chọn ngân hàng nhận hoàn tiền hợp lệ.');
  const accountNumber = text(body.accountNumber, 19);
  // When lookup is enabled, the server uses the provider's name, never a client-supplied replacement.
  const accountName = bankLookupConfigured() ? (await lookupBankAccount({ bankBin, accountNumber }, actor)).accountName : text(body.accountName, 80);
  if (!/^[A-Za-z0-9]{1,19}$/.test(accountNumber)) throw new ApiError('Số tài khoản nhận chỉ gồm chữ và số, tối đa 19 ký tự.');
  const config = paymentConfig();
  if (bankIdentity(config.bank) === bank.bin && accountNumber.toLowerCase() === config.account.toLowerCase()) throw new ApiError('Tài khoản nhận hoàn phải là tài khoản của khách, khác tài khoản thu tiền.');
  return { bank, accountNumber, accountName, config };
}
export type RefundAccount = Awaited<ReturnType<typeof refundAccount>>;
type RefundRecord = { ticketId: string; amount: number; kind: 'Hoàn toàn bộ' | 'Hủy vé' | 'Hoàn chênh lệch đổi vé'; paid: number; feePercent: number; fee: number; cancelled: boolean; reason: string };
// Inserts one bank refund request (QR transfer still to be made by an administrator) with its settlement history.
export async function insertRefund(client: PoolClient, actor: string, account: RefundAccount, record: RefundRecord) {
  if (!Number.isSafeInteger(record.amount) || record.amount <= 0) throw new ApiError('Vé không có số tiền hợp lệ để hoàn.');
  const reference = 'RF' + String(randomInt(100000000000, 1000000000000));
  await client.query(`INSERT INTO public.hoan_tien(id,ma_ve,ma_hoan,so_tien,ngan_hang_nhan,ten_ngan_hang,so_tai_khoan_nhan,ten_nguoi_nhan,ngan_hang_gui,so_tai_khoan_gui,ly_do,ma_nguoi_tao,loai,tien_da_tra,ty_le_phi,phi_huy,huy_luc)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,CASE WHEN $17::boolean THEN clock_timestamp() END)`,
    [randomUUID(), record.ticketId, reference, record.amount, account.bank.bin, account.bank.name, account.accountNumber, account.accountName, account.config.bank, account.config.account, record.reason, actor, record.kind, record.paid, record.feePercent, record.fee, record.cancelled]);
  await client.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$3)', [record.ticketId, `Tạo QR hoàn tiền · ${reference} · ${record.kind} · Đã trả ${record.paid}đ · Phí ${record.feePercent}% = ${record.fee}đ · Hoàn ${record.amount}đ · Chờ giao dịch ngân hàng`, actor]);
  return reference;
}

async function createRefundWithClient(actor: string, body: Record<string, unknown>, options: RefundOptions, client:PoolClient) {
  const ticketId = text(body.ticketId, 30), reason = text(body.reason, 1000);
  const account = await refundAccount(body, actor), { bank, accountNumber, accountName } = account;
  let reused = false;
  await client.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
  const ticket = (await client.query(`SELECT v.*,c.gio_xuat_ben AS departure,c.trang_thai AS trip_status,clock_timestamp() AS server_now,
    EXISTS(SELECT 1 FROM public.doi_ve d WHERE d.ma_ve_cu=v.ma_ve AND d.trang_thai='Chờ thanh toán') AS exchange_pending
    FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen WHERE v.ma_ve=$1 FOR UPDATE OF v`, [ticketId])).rows[0];
  if (!ticket) throw new ApiError('Không tìm thấy vé.', 404);
  if(options.ownerId&&ticket.ma_khach_hang!==options.ownerId)throw new ApiError('Bạn không có quyền hủy vé này.',403);
  if(options.cancelPaid&&ticket.trang_thai!=='Đã hủy'&&ticket.trip_status!=='Đã lên lịch')throw new ApiError('Không thể hủy vé của chuyến đã khởi hành, hoàn thành hoặc bị hủy.',409);
  if(options.latePayment){
    const received=(await client.query(`SELECT ${latePaymentSql('$1')} AS received`,[ticketId])).rows[0]?.received;
    if(ticket.trang_thai!=='Đã hủy'||ticket.da_hoan_tien||!received)throw new ApiError('Chưa có giao dịch chuyển tiền sau khi hủy đủ điều kiện hoàn tự động. Vui lòng liên hệ quản trị viên để đối soát.',409);
  }
  const previous = (await client.query('SELECT * FROM public.hoan_tien WHERE ma_ve=$1', [ticketId])).rows[0];
  if (previous) {
    if (previous.ngan_hang_nhan !== bank.bin || previous.so_tai_khoan_nhan !== accountNumber || previous.ten_nguoi_nhan !== accountName || previous.ly_do !== reason) throw new ApiError('Vé đã có yêu cầu hoàn tiền. Mở yêu cầu hiện có để kiểm tra, không tạo thêm lệnh chuyển.', 409);
    reused = true;
    if(options.cancelPaid&&ticket.trang_thai!=='Đã hủy'){
      if(previous.trang_thai!=='Chờ chuyển tiền')throw new ApiError('Yêu cầu hoàn tiền cần được kiểm tra trước khi hủy vé.',409);
      throw new ApiError('Vé đã có yêu cầu hoàn tiền nên không thể hủy thêm. Vui lòng liên hệ quản trị viên.',409);
    }
  } else {
    // Every amount is based on what the customer actually paid (after any voucher).
    const paid = Number(ticket.gia_ve);
    if (!Number.isSafeInteger(paid) || paid <= 0) throw new ApiError('Vé không có số tiền hợp lệ để hoàn.');
    let record: RefundRecord;
    if (options.latePayment) record = { ticketId, amount: paid, kind: 'Hoàn toàn bộ', paid, feePercent: 0, fee: 0, cancelled: false, reason };
    else if (options.cancelPaid) {
      const eligibility = cancellationEligibility({ status: ticket.trang_thai, refunded: ticket.da_hoan_tien, exchangePending: ticket.exchange_pending, tripStatus: ticket.trip_status, departure: ticket.departure }, ticket.server_now);
      if (!eligibility.allowed) throw new ApiError(eligibility.reason!, 409);
      const settlement = cancellationSettlement(paid, eligibility.feePercent);
      if (options.expectedRefund !== undefined && options.expectedRefund !== settlement.refund) throw new ApiError(`Số tiền hoàn đã thay đổi thành ${settlement.refund.toLocaleString('vi-VN')}đ (phí hủy ${settlement.feePercent}%). Vui lòng xem lại trước khi xác nhận.`, 409);
      record = { ticketId, amount: settlement.refund, kind: 'Hủy vé', paid, feePercent: settlement.feePercent, fee: settlement.fee, cancelled: true, reason };
    } else {
      const eligibility = adminRefundEligibility(ticket.trang_thai, ticket.da_hoan_tien, ticket.departure, ticket.server_now, {tripStatus:ticket.trip_status,exchangePending:ticket.exchange_pending});
      if (!eligibility.allowed) throw new ApiError(eligibility.reason!, 409);
      record = { ticketId, amount: paid, kind: 'Hoàn toàn bộ', paid, feePercent: 0, fee: 0, cancelled: false, reason };
    }
    await insertRefund(client, actor, account, record);
    if (options.cancelPaid) {
      await client.query("UPDATE public.ve SET trang_thai='Đã hủy',ghi_chu=concat_ws(E'\\n',nullif(ghi_chu,''),$2::text) WHERE ma_ve=$1",[ticketId,`Hủy vé đã thanh toán · Đã trả ${paid}đ · Phí hủy ${record.feePercent}% = ${record.fee}đ · Hoàn ${record.amount}đ · ${reason}`]);
      await client.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$3)',[ticketId,`Hủy vé đã thanh toán và trả ghế · Phí hủy ${record.feePercent}% · Chờ hoàn ${record.amount}đ`,actor]);
    }
  }
  return reused;
}

export async function createRefund(actor:string,body:Record<string,unknown>,options:RefundOptions={}) {
  const client=await db.connect();let reused=false;
  try{await client.query('BEGIN');reused=await createRefundWithClient(actor,body,options,client);await client.query('COMMIT');}
  catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  return {...await readRefund(text(body.ticketId,30)),reused};
}

export async function requestRoundTripRefund(actor:string,body:Record<string,unknown>) {
  const ticketId=text(body.ticketId,30),client=await db.connect();let reused=true;
  try{
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
    const {rows}=await client.query(`SELECT p.ma_ve AS id,p.ma_nhom AS "group",p.id::float8 AS "order",p.ma_ve_luot_di AS pair
      FROM public.thanh_toan p WHERE p.ma_ve=$1 OR p.ma_nhom=(SELECT ma_nhom FROM public.thanh_toan WHERE ma_ve=$1) ORDER BY p.id`,[ticketId]);
    const pair=boardingPasses(rows as PassLeg[]).find(pass=>pass.includes(ticketId));
    if(!pair||pair.length!==2)throw new ApiError('Không tìm thấy hai lượt của vé khứ hồi.',409);
    for(const id of [...pair].sort()){
      const existing=await createRefundWithClient(actor,{...body,ticketId:id,reason:'Chuyển tiền sau khi hủy thanh toán'},{latePayment:true,ownerId:actor},client);
      reused=existing&&reused;
    }
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  return {...await readRefund(ticketId),reused};
}

export async function refundQrResponse(ticketId: string) {
  const { refund, ticket } = await readRefund(ticketId);
  if (!refund || refund.status !== 'Chờ chuyển tiền' || ticket.refunded || !['Đã thanh toán','Đã hủy','Đã đổi'].includes(ticket.status)) throw new ApiError('Yêu cầu không còn cho phép tạo QR hoàn tiền.', 409);
  const url = new URL('https://vietqr.app/img');
  const holder = refund.accountName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toUpperCase().replace(/[^A-Z0-9 .-]/g, '');
  url.search = new URLSearchParams({ bank: refund.bankBin, acc: refund.accountNumber, amount: String(refund.amount), des: refund.reference, holder, template: 'qronly', showinfo: 'false' }).toString();
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new ApiError('Không thể tải QR hoàn tiền. Vui lòng thử lại.', 502);
  return new Response(await response.arrayBuffer(), { headers: { 'Content-Type': response.headers.get('content-type')!, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function receiveRefundTransfer(body: Record<string, unknown>) {
  if (body.transferType !== 'out') return { success: true, ignored: true };
  const content = String(body.content ?? ''), codes = Array.from(new Set((String(body.code ?? '') + ' ' + content).toUpperCase().match(/RF[0-9]{12}(?![0-9])/g) ?? []));
  if (codes.length !== 1) return { success: true, ignored: true };
  const candidate = (await db.query('SELECT id,ma_ve,ngan_hang_gui,so_tai_khoan_gui FROM public.hoan_tien WHERE ma_hoan=$1', [codes[0]])).rows[0];
  const bank = String(body.gateway ?? '').trim(), account = String(body.accountNumber ?? '').trim();
  if (!candidate || account !== candidate.so_tai_khoan_gui || bankIdentity(bank) !== bankIdentity(candidate.ngan_hang_gui)) return { success: true, ignored: true };
  const eventId = String(body.id ?? ''), amount = Number(body.transferAmount);
  if (!/^\d{1,18}$/.test(eventId) || !Number.isSafeInteger(amount) || amount <= 0) throw new ApiError('Giao dịch hoàn tiền không hợp lệ.');
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
    const ticket = (await client.query('SELECT * FROM public.ve WHERE ma_ve=$1 FOR UPDATE', [candidate.ma_ve])).rows[0];
    const refund = (await client.query('SELECT * FROM public.hoan_tien WHERE id=$1 FOR UPDATE', [candidate.id])).rows[0];
    const prior = await client.query('SELECT 1 FROM public.giao_dich_hoan_tien WHERE hoan_tien_id=$1 LIMIT 1', [refund.id]);
    const dateValue = String(body.transactionDate ?? '');
    const transactionTime = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dateValue) ? Date.parse(dateValue.replace(' ', 'T') + '+07:00') : NaN;
    let issue = '';
    const lateReceiptValid=refund.ly_do!=='Chuyển tiền sau khi hủy thanh toán'||(await client.query(`SELECT ${latePaymentSql('$1')} AS received`,[ticket.ma_ve])).rows[0]?.received;
    if(!lateReceiptValid)issue='Giao dịch tiền vào đã thay đổi; cần đối soát trước khi ghi nhận hoàn tiền.';
    else if (!Number.isFinite(transactionTime) || transactionTime < new Date(refund.tao_luc).getTime() - 120000 || transactionTime > Date.now() + 300000) issue = 'Thời điểm giao dịch không phù hợp với yêu cầu hoàn tiền.';
    else if (amount !== Number(refund.so_tien) || amount > Number(refund.tien_da_tra ?? ticket.gia_ve)) issue = 'Số tiền chuyển ra không khớp số tiền cần hoàn.';
    else if (prior.rowCount || refund.trang_thai !== 'Chờ chuyển tiền' || ticket.da_hoan_tien || !['Đã thanh toán','Đã hủy','Đã đổi'].includes(ticket.trang_thai)) issue = 'Có giao dịch trước đó hoặc trạng thái vé đã thay đổi; cần đối soát trước khi ghi nhận.';
    const bankReference = String(body.referenceCode ?? '').trim() || null;
    const inserted = await client.query(`INSERT INTO public.giao_dich_hoan_tien(sepay_id,hoan_tien_id,ma_tham_chieu,ngan_hang,so_tai_khoan,so_tien,noi_dung,ket_qua,ghi_chu)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING sepay_id`, [eventId, refund.id, bankReference, bankIdentity(bank), account, amount, content.slice(0, 2000), issue ? 'Cần đối soát' : 'Đã hoàn tiền', issue || 'Đúng tài khoản gửi, mã hoàn tiền, số tiền và thời điểm giao dịch tiền ra.']);
    if (!inserted.rowCount) { await client.query('COMMIT'); return { success: true, duplicate: true }; }
    if (!issue) {
      await client.query("UPDATE public.hoan_tien SET trang_thai='Đã hoàn tiền',hoan_luc=clock_timestamp(),ma_tham_chieu=$2 WHERE id=$1", [refund.id, bankReference]);
      // An exchange-difference refund leaves the old ticket 'Đã đổi'; every other refund ends the ticket.
      if (refund.loai === 'Hoàn chênh lệch đổi vé') await client.query("UPDATE public.ve SET da_hoan_tien=true,ghi_chu=concat_ws(E'\n',nullif(ghi_chu,''),$2::text) WHERE ma_ve=$1", [ticket.ma_ve, 'Đã hoàn chênh lệch đổi vé qua ngân hàng · ' + refund.ma_hoan]);
      else await client.query("UPDATE public.ve SET trang_thai='Đã hủy',da_hoan_tien=true,ghi_chu=concat_ws(E'\n',nullif(ghi_chu,''),$2::text) WHERE ma_ve=$1", [ticket.ma_ve, 'Đã hoàn tiền qua ngân hàng · ' + refund.ma_hoan + ' · ' + refund.ly_do]);
    } else await client.query("UPDATE public.hoan_tien SET trang_thai='Cần đối soát' WHERE id=$1", [refund.id]);
    await client.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong) VALUES($1,$2)', [ticket.ma_ve, 'SePay · ' + (issue ? 'Hoàn tiền cần đối soát' : 'Đã hoàn tiền') + ' · ' + refund.ma_hoan + ' · giao dịch ' + eventId + (issue ? ' · ' + issue : '')]);
    await client.query('COMMIT');
    return { success: true };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
