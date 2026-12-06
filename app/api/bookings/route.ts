import { randomInt } from 'node:crypto';
import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { ApiError, errorResponse, text } from '@/server/http';
import { eligibleBookingVouchers, mutateTicket, quote } from '@/server/tickets';
import { paymentConfig } from '@/server/payments';
import { expireUnpaidTickets } from '@/server/payment-expiry';
import { sameDayBookings } from '@/server/booking-warning';
import { MAX_BOOKING_QUANTITY } from '@/lib/booking-quantity';
import { validateRoundTrip } from '@/server/round-trip';

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const body = await request.json();
    const trip = text(body.trip, 20);
    if (!Array.isArray(body.seats) || body.seats.length < 1 || body.seats.length > 5) throw new ApiError('Chọn từ 1 đến 5 ghế.');
    const seats = body.seats.map((s: unknown) => text(s, 10));
    if (new Set(seats).size !== seats.length) throw new ApiError('Ghế bị trùng.');
    if(body.quantity!==undefined&&(!Number.isInteger(body.quantity)||body.quantity<1||body.quantity>MAX_BOOKING_QUANTITY))throw new ApiError('Số vé phải từ 1 đến 5.');
    if(body.quantity!==undefined&&seats.length!==body.quantity)throw new ApiError('Số ghế đã chọn phải bằng số vé cần đặt.');
    const returnTrip=body.returnTrip?text(body.returnTrip,20):'';
    const returnSeats=returnTrip&&Array.isArray(body.returnSeats)?body.returnSeats.map((s:unknown)=>text(s,10)):[];
    if(returnTrip&&(returnSeats.length<1||returnSeats.length>5||new Set(returnSeats).size!==returnSeats.length))throw new ApiError('Chọn từ 1 đến 5 ghế khác nhau cho lượt về.');
    if(returnTrip&&returnSeats.length!==seats.length)throw new ApiError('Vui lòng chọn cùng số ghế cho lượt đi và lượt về.');
    const selections=[...seats.map((seat:string)=>({trip,seat})),...returnSeats.map((seat:string)=>({trip:returnTrip,seat}))];
    const voucher = String(body.voucher ?? '').trim();
    await expireUnpaidTickets();
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      await c.query('LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve,public.ma_giam_gia IN SHARE ROW EXCLUSIVE MODE');
      if(returnTrip)await validateRoundTrip(c,trip,returnTrip);
      for(const selection of selections){
        const occupied=await c.query("SELECT 1 FROM public.ve WHERE ma_chuyen=$1 AND ma_ghe=$2 AND trang_thai<>'Đã hủy'",[selection.trip,selection.seat]);
        if(occupied.rowCount)throw new ApiError('Ghế vừa được đặt. Vui lòng chọn lại.',409);
      }
      const prices = [];
      for (const selection of selections) prices.push(await quote(c, selection.trip, selection.seat, voucher));
      const total = prices.reduce((sum, q) => sum + q.total, 0);
      const vouchers = await eligibleBookingVouchers(c, prices);
      if (voucher && !vouchers.some(option => option.code.toUpperCase()===voucher.toUpperCase())) throw new ApiError('Mã giảm giá không còn phù hợp với các vé đã chọn. Vui lòng chọn mã khác.', 409);
      if (body.action === 'quote') {
        await c.query('ROLLBACK');
        return Response.json({ total, base: prices.reduce((s,q)=>s+q.base,0), fee: prices.reduce((s,q)=>s+q.fee,0), feeLabel: [...new Set(prices.flatMap(q=>q.fee>0&&q.feeLabel?[q.feeLabel]:[]))].join(' / ')||null, discount: prices.reduce((s,q)=>s+q.discount,0), vouchers });
      }
      if (body.action !== 'book') throw new ApiError('Thao tác không hợp lệ.');
      if (Number(body.expectedTotal) !== total) throw new ApiError('Giá vé đã thay đổi. Vui lòng kiểm tra lại.', 409);
      const account=(await c.query('SELECT email FROM public.tai_khoan WHERE ma_tai_khoan=$1 AND NOT da_khoa',[user.id])).rows[0];
      const email = String(account?.email ?? '').trim();
      if(!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Vui lòng cập nhật email trong Thông tin cá nhân trước khi đặt vé.');
      const conflicts = [...await sameDayBookings(c, user.id, trip),...(returnTrip?await sameDayBookings(c,user.id,returnTrip):[])].filter((conflict,index,all)=>all.findIndex(item=>item.trip===conflict.trip)===index);
      const acknowledged = new Set(Array.isArray(body.acknowledgedTickets) ? body.acknowledgedTickets.filter((id: unknown) => typeof id === 'string') : []);
      if (conflicts.some(conflict => conflict.tickets.some(id => !acknowledged.has(id)))) {
        await c.query('ROLLBACK');
        return Response.json({ code: 'SAME_DAY_BOOKING', message: 'Bạn đã có vé khởi hành trong ngày này. Bạn có muốn tiếp tục đặt vé?', conflicts }, { status: 409 });
      }
      const config = paymentConfig();
      const groupReference = 'FT'+String(randomInt(100000000000,1000000000000));
      const tickets = [];
      for (let i=0; i<selections.length; i++) {
        const ticket = await mutateTicket(user, { action: 'create', voucher, expectedTotal: prices[i].total, ticket: selections[i] }, true, c);
        if(email) await c.query('UPDATE public.ve SET ghi_chu=$2 WHERE ma_ve=$1',[ticket.id,'Email liên hệ: '+email.slice(0,200)]);
        if (Number(ticket.price) <= 0) throw new ApiError('Vé không có số tiền cần thanh toán QR.');
        const passId=returnTrip?(i<seats.length?ticket.id:tickets[i-seats.length].id):null;
        await c.query('INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,ma_nhom,ma_ve_luot_di) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [ticket.id,i===0?groupReference:'FT'+String(randomInt(100000000000,1000000000000)),ticket.price,config.bank,config.account,config.name,selections.length>1?groupReference:null,passId]);
        tickets.push(ticket);
      }
      await c.query('COMMIT');
      return Response.json({ tickets }, { status: 201 });
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  } catch (e) { return errorResponse(e); }
}
