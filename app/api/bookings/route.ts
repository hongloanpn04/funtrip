import { randomInt } from 'node:crypto';
import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { ApiError, errorResponse, text } from '@/server/http';
import type { PoolClient } from 'pg';
import { ONLINE_SALES_CLOSE_MINUTES } from '@/lib/booking-cutoff';
import { createCustomerTickets, eligibleBookingVouchers, quoteSeats, type SeatSelection } from '@/server/tickets';
import { paymentConfig } from '@/server/payments';
import { expireUnpaidTickets } from '@/server/payment-expiry';
import { sameDayBookings } from '@/server/booking-warning';
import { validateRoundTrip } from '@/server/round-trip';
import { queueTicketEmail } from '@/server/ticket-email';

function bookingContact(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('Vui lòng nhập thông tin người đi.');
  const input = value as Record<string, unknown>;
  const name = text(input.name, 200).replace(/\s+/g, ' '), phone = text(input.phone, 10), email = text(input.email, 200).toLowerCase();
  if (!/^0[0-9]{9}$/.test(phone)) throw new ApiError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Vui lòng nhập email liên hệ hợp lệ để nhận vé điện tử.');
  return { name, phone, email };
}

// Checks that the trips and seats can still be booked, then prices them. Reads only.
async function priceSelection(c: PoolClient, trip: string, returnTrip: string, selections: SeatSelection[], voucher: string) {
  if (returnTrip) await validateRoundTrip(c, trip, returnTrip);
  for (const id of returnTrip ? [trip, returnTrip] : [trip]) {
    const seats = selections.filter(item => item.trip === id).map(item => item.seat);
    const journey = (await c.query(`SELECT p.so_cho AS capacity,ARRAY(SELECT v.ma_ghe::text FROM public.ve v WHERE v.ma_chuyen=c.ma_chuyen AND v.trang_thai NOT IN ('Đã hủy','Đã đổi')) AS occupied
      FROM public.chuyen_xe c JOIN public.phuong_tien p ON p.ma_xe=c.ma_xe WHERE c.ma_chuyen=$1`, [id])).rows[0];
    if (!journey) throw new ApiError('Chuyến không tồn tại.');
    if (seats.length > journey.capacity - journey.occupied.length) throw new ApiError('Số vé vượt quá số ghế còn trống của chuyến. Vui lòng chọn lại.', 409);
    if (seats.some(seat => journey.occupied.includes(seat))) throw new ApiError('Ghế vừa được đặt. Vui lòng chọn lại.', 409);
  }
  const prices = await quoteSeats(c, selections, voucher, ONLINE_SALES_CLOSE_MINUTES);
  const total = prices.reduce((sum, q) => sum + q.total, 0);
  if (prices.some(q => !Number.isSafeInteger(q.total) || q.total < 0) || !Number.isSafeInteger(total)) throw new ApiError('Số tiền vé không hợp lệ.');
  const vouchers = await eligibleBookingVouchers(c, prices);
  if (voucher && !vouchers.some(option => option.code.toUpperCase() === voucher.toUpperCase())) throw new ApiError('Mã giảm giá không còn phù hợp với các vé đã chọn. Vui lòng chọn mã khác.', 409);
  return { prices, total, vouchers };
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const body = await request.json();
    const trip = text(body.trip, 20);
    if (!Array.isArray(body.seats) || body.seats.length < 1) throw new ApiError('Vui lòng chọn ghế.');
    const seats = body.seats.map((s: unknown) => text(s, 10));
    if (new Set(seats).size !== seats.length) throw new ApiError('Ghế bị trùng.');
    if(body.quantity!==undefined&&(!Number.isSafeInteger(body.quantity)||body.quantity<1))throw new ApiError('Số vé phải là số nguyên dương.');
    if(body.quantity!==undefined&&seats.length!==body.quantity)throw new ApiError('Số ghế đã chọn phải bằng số vé cần đặt.');
    const returnTrip=body.returnTrip?text(body.returnTrip,20):'';
    const returnSeats=returnTrip&&Array.isArray(body.returnSeats)?body.returnSeats.map((s:unknown)=>text(s,10)):[];
    if(returnTrip&&(returnSeats.length<1||new Set(returnSeats).size!==returnSeats.length))throw new ApiError('Vui lòng chọn các ghế khác nhau cho lượt về.');
    if(returnTrip&&returnSeats.length!==seats.length)throw new ApiError('Vui lòng chọn cùng số ghế cho lượt đi và lượt về.');
    const selections=[...seats.map((seat:string)=>({trip,seat})),...returnSeats.map((seat:string)=>({trip:returnTrip,seat}))];
    const voucher = String(body.voucher ?? '').trim();
    // Passenger contact typed on the booking form; it may differ from the signed-in account (booking for someone else).
    // Without one (older clients) the account's own details are used, as before.
    const contact = body.action === 'book' && body.contact !== undefined ? bookingContact(body.contact) : null;
    if (body.action === 'quote') {
      // Only shows a price: no table lock, so browsing customers never block bookings or payments.
      const c = await db.connect();
      try {
        const { prices, total, vouchers } = await priceSelection(c, trip, returnTrip, selections, voucher);
        return Response.json({ total, base: prices.reduce((s,q)=>s+q.base,0), fee: prices.reduce((s,q)=>s+q.fee,0), feeLabel: [...new Set(prices.flatMap(q=>q.fee>0&&q.feeLabel?[q.feeLabel]:[]))].join(' / ')||null, discount: prices.reduce((s,q)=>s+q.discount,0), vouchers });
      } finally { c.release(); }
    }
    if (body.action !== 'book') throw new ApiError('Thao tác không hợp lệ.');
    await expireUnpaidTickets();
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      await c.query('LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve,public.ma_giam_gia IN SHARE ROW EXCLUSIVE MODE');
      const { prices, total } = await priceSelection(c, trip, returnTrip, selections, voucher);
      if (Number(body.expectedTotal) !== total) throw new ApiError('Giá vé đã thay đổi. Vui lòng kiểm tra lại.', 409);
      const account=(await c.query('SELECT ho_ten AS name,so_dien_thoai AS phone,email FROM public.tai_khoan WHERE ma_tai_khoan=$1 AND NOT da_khoa',[user.id])).rows[0];
      if(!account)throw new ApiError('Tài khoản không còn hoạt động. Vui lòng đăng nhập lại.',401);
      const email = contact?.email ?? String(account.email ?? '').trim();
      if(!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Vui lòng cập nhật email trong Thông tin cá nhân trước khi đặt vé.');
      const conflicts = [...await sameDayBookings(c, user.id, trip),...(returnTrip?await sameDayBookings(c,user.id,returnTrip):[])].filter((conflict,index,all)=>all.findIndex(item=>item.trip===conflict.trip)===index);
      const acknowledged = new Set(Array.isArray(body.acknowledgedTickets) ? body.acknowledgedTickets.filter((id: unknown) => typeof id === 'string') : []);
      if (conflicts.some(conflict => conflict.tickets.some(id => !acknowledged.has(id)))) {
        await c.query('ROLLBACK');
        return Response.json({ code: 'SAME_DAY_BOOKING', message: 'Bạn đã có vé khởi hành trong ngày này. Bạn có muốn tiếp tục đặt vé?', conflicts }, { status: 409 });
      }
      const freeBooking=total===0;
      const config = freeBooking?{bank:'MIENPHI',account:'0',name:'Funtrip'}:paymentConfig();
      const groupReference = 'FT'+String(randomInt(100000000000,1000000000000));
      const tickets = await createCustomerTickets(c, user.id, { name: contact?.name ?? account.name, phone: contact?.phone ?? account.phone, email }, selections, prices);
      // One payment row per seat; the first one carries the shared bank reference of the whole checkout.
      const references = tickets.map((_, i) => i === 0 ? groupReference : 'FT'+String(randomInt(100000000000,1000000000000)));
      const passIds = tickets.map((ticket, i) => !returnTrip ? null : i < seats.length ? ticket.id : tickets[i-seats.length].id);
      await c.query(`INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,ma_nhom,ma_ve_luot_di)
        SELECT r.id,r.reference,r.amount,$5,$6,$7,$8,r.pass FROM unnest($1::text[],$2::text[],$3::bigint[],$4::text[]) WITH ORDINALITY AS r(id,reference,amount,pass,position) ORDER BY r.position`,
        [tickets.map(ticket => ticket.id), references, prices.map(q => q.total), passIds, config.bank, config.account, config.name, selections.length>1?groupReference:null]);
      if(freeBooking){
        const ids=tickets.map(ticket=>ticket.id);
        await c.query("UPDATE public.ve SET trang_thai='Đã thanh toán' WHERE ma_ve=ANY($1::text[])",[ids]);
        await c.query("UPDATE public.thanh_toan SET trang_thai='Đã thanh toán',thanh_toan_luc=now() WHERE ma_ve=ANY($1::text[])",[ids]);
        await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) SELECT unnest($1::text[]),$2,$3',[ids,'Xác nhận đặt vé 0đ · Không cần chuyển khoản',user.id]);
        await queueTicketEmail(c,tickets[0].id);
      }
      await c.query('COMMIT');
      return Response.json({ tickets:freeBooking?tickets.map(ticket=>({...ticket,status:'Đã thanh toán'})):tickets }, { status: 201 });
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  } catch (e) { return errorResponse(e); }
}
