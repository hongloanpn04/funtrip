import { db } from './db';
import { expireUnpaidTickets } from './payment-expiry';
import type { PoolClient } from 'pg';
import { ApiError,amount,text } from './http';
import type { User } from './auth';
import { ticketSelect } from './state';
import { voucherDiscount, type BookingVoucher } from '@/lib/booking-vouchers';
import { surchargeAppliesSql } from './surcharges';
import { ticketContactName } from './customer-contact';
import { validateRoundTrip } from './round-trip';
import { queueTicketEmail } from './ticket-email';
import { cancellationEligibility } from '@/lib/ticket-change-policy';
import { completeExchange } from './ticket-changes';
import { EXCHANGE_JOURNEY_MESSAGE, sameExchangeJourney } from '@/lib/exchange-policy';

export async function eligibleBookingVouchers(c: PoolClient, prices: { base: number; fee: number }[]): Promise<BookingVoucher[]> {
 const subtotals=prices.map(price=>price.base+price.fee);
 const rows=(await c.query(`SELECT m.ma_voucher AS code,m.loai_giam AS kind,m.gia_tri_giam::float8 AS value,
   m.don_toi_thieu::float8 AS minimum,m.dieu_kien AS terms FROM public.ma_giam_gia m
   WHERE (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN m.tu_ngay AND m.den_ngay
     AND m.don_toi_thieu<=$1
     AND (SELECT count(*) FROM public.ve v WHERE v.ma_khuyen_mai=m.ma_khuyen_mai AND v.trang_thai<>'Đã hủy')+$2<=m.gioi_han_luot`,[Math.min(...subtotals),prices.length])).rows;
 return rows.flatMap(voucher=>{
  const discounts=subtotals.map(subtotal=>voucherDiscount(subtotal,voucher.kind,voucher.value));
  if(discounts.some(discount=>discount<=0))return [];
  return [{...voucher,discount:discounts.reduce((sum,value)=>sum+value,0)}];
 }).sort((a,b)=>b.discount-a.discount||a.code.localeCompare(b.code));
}
export type SeatSelection={trip:string;seat:string};
export type SeatQuote={base:number;fee:number;feeId:string|null;feeLabel:string|null;voucherId:string|null;discount:number;total:number};
// Prices every selected seat with a fixed number of queries per trip, whatever the number of seats.
// closeMinutes: online sales stop this long before departure; administrators sell until departure (0).
export async function quoteSeats(c:PoolClient,selections:SeatSelection[],code='',closeMinutes=0):Promise<SeatQuote[]> {
 const fares=new Map<string,{bases:Map<string,number>;fee?:{id:string;label:string;amount:number}}>();
 for(const tripId of new Set(selections.map(item=>item.trip))) {
  const trip=(await c.query("SELECT t.*,x.so_cho,x.so_tang,x.loai_xe FROM public.chuyen_xe t JOIN public.phuong_tien x USING(ma_xe) JOIN public.tuyen_duong r USING(ma_tuyen) WHERE ma_chuyen=$1 AND t.trang_thai='Đã lên lịch' AND t.gio_xuat_ben>now()+$2::int*interval '1 minute' AND r.trang_thai='Đang hoạt động' AND x.trang_thai='Sẵn sàng'",[tripId,closeMinutes])).rows[0];
  if(!trip)throw new ApiError(closeMinutes?`Chuyến không còn mở đặt vé. Vé trực tuyến ngừng bán trước giờ xuất bến ${closeMinutes} phút.`:'Chuyến không còn mở đặt vé.');
  const perFloor=Math.ceil(trip.so_cho/trip.so_tang);const codes=Array.from({length:trip.so_cho},(_,i)=>(trip.so_tang>1?(i<perFloor?'A':'B'):'')+String(i%perFloor+1).padStart(2,'0'));
  const seats=selections.filter(item=>item.trip===tripId).map(item=>item.seat);
  if(seats.some(seat=>!codes.includes(seat)))throw new ApiError('Ghế không thuộc phương tiện của chuyến.');
  const bases=(await c.query(`SELECT DISTINCT ON (s.seat) s.seat,g.so_tien FROM unnest($3::text[]) AS s(seat)
   JOIN public.gia_co_so g ON g.pham_vi_ghe IN (s.seat,'Tất cả')
   JOIN public.tuyen_duong priced ON priced.ma_tuyen=g.ma_tuyen
   JOIN public.tuyen_duong actual ON actual.ma_tuyen=$1
   WHERE g.loai_xe=$2 AND (
     (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_di)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_den))) OR
     (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_den)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_di)))
   ) ORDER BY s.seat,(g.ma_tuyen=$1) DESC,(g.pham_vi_ghe=s.seat) DESC,g.so_tien,g.ma_gia`,[trip.ma_tuyen,trip.loai_xe,seats])).rows;
  const fee=(await c.query(`SELECT p.* FROM public.phu_thu p WHERE ${surchargeAppliesSql('$1::timestamptz')} ORDER BY p.so_tien DESC,p.ma_phu_thu LIMIT 1`,[trip.gio_xuat_ben])).rows[0];
  fares.set(tripId,{bases:new Map(bases.map(row=>[row.seat,Number(row.so_tien)])),fee:fee?{id:fee.ma_phu_thu,label:fee.loai_phu_thu,amount:Number(fee.so_tien)}:undefined});
 }
 let voucher:{ma_khuyen_mai:string;loai_giam:string;gia_tri_giam:string;don_toi_thieu:string;gioi_han_luot:number;used:number}|undefined;
 if(code) {
  voucher=(await c.query(`SELECT m.*,(SELECT count(*)::int FROM public.ve v WHERE v.ma_khuyen_mai=m.ma_khuyen_mai AND v.trang_thai<>'Đã hủy') AS used
   FROM public.ma_giam_gia m WHERE upper(m.ma_voucher)=upper($1) AND (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN m.tu_ngay AND m.den_ngay`,[code])).rows[0];
  if(!voucher)throw new ApiError('Mã giảm giá không tồn tại hoặc ngoài thời gian sử dụng.');
 }
 return selections.map(({trip,seat})=>{
  const {bases,fee}=fares.get(trip)!,base=bases.get(seat);
  if(base===undefined)throw new ApiError('Chuyến chưa có cấu hình giá cơ sở cho ghế này.');
  const feeAmount=fee?.amount??0,subtotal=base+feeAmount;
  if(voucher&&subtotal<Number(voucher.don_toi_thieu))throw new ApiError('Đơn chưa đạt giá trị tối thiểu của mã giảm giá.');
  if(voucher&&voucher.used>=voucher.gioi_han_luot)throw new ApiError('Mã giảm giá đã hết lượt sử dụng.');
  const discount=voucher?voucherDiscount(subtotal,voucher.loai_giam,Number(voucher.gia_tri_giam)):0;
  return {base,fee:feeAmount,feeId:fee?.id??null,feeLabel:fee&&feeAmount>0?fee.label:null,voucherId:voucher?.ma_khuyen_mai??null,discount,total:subtotal-discount};
 });
}
export async function quote(c:PoolClient,tripId:string,seat:string,code='',closeMinutes=0) {
 return (await quoteSeats(c,[{trip:tripId,seat}],code,closeMinutes))[0];
}
// Inserts all tickets of one customer checkout at once, in selection order.
// The caller's transaction holds the booking table locks and has already priced and checked every seat.
export async function createCustomerTickets(c:PoolClient,customerId:string,contact:{name:string;phone:string;email:string},selections:SeatSelection[],prices:SeatQuote[]) {
 const next=Number((await c.query("SELECT coalesce(max(substring(ma_ve from '^VE([0-9]+)$')::numeric),0)+1 AS next FROM public.ve")).rows[0].next);
 const rows=selections.map((item,i)=>({...item,...prices[i],id:'VE'+String(next+i).padStart(3,'0')})),ids=rows.map(row=>row.id);
 try {
  await c.query(`INSERT INTO public.ve(ma_ve,ma_chuyen,ma_ghe,gia_co_so_chot,ma_phu_thu,tien_phu_thu_chot,ma_khuyen_mai,tien_giam_chot,ten_hanh_khach,so_dien_thoai,ma_khach_hang,ghi_chu,trang_thai,ngay_dat)
   SELECT r.id,r.trip,r.seat,r.base,r."feeId",r.fee,r."voucherId",r.discount,$2,$3,$4,$5,'Chờ thanh toán',(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
   FROM jsonb_to_recordset($1::jsonb) AS r(id text,trip text,seat text,base bigint,"feeId" text,fee bigint,"voucherId" text,discount bigint)`,
   [JSON.stringify(rows),contact.name,contact.phone,customerId,'Email liên hệ: '+contact.email]);
 }catch(e){if((e as {code?:string}).code==='23505')throw new ApiError('Mã vé hoặc ghế đã được đặt. Vui lòng tải lại danh sách.',409);throw e;}
 await c.query("INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) SELECT unnest($1::text[]),'Khách hàng đặt vé',$2",[ids,customerId]);
 return (await c.query('SELECT '+ticketSelect+' FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY array_position($1::text[],ma_ve::text)',[ids])).rows;
}
export async function mutateTicket(user:User,body:Record<string,unknown>,customer=false) {
 await expireUnpaidTickets();
 const action=text(body.action),v=body.ticket as Record<string,unknown>;
 if(!v||typeof v!=='object')throw new ApiError('Thiếu thông tin vé.');
 const c=await db.connect();
 try {
 await c.query('BEGIN');await c.query('LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve,public.ma_giam_gia IN SHARE ROW EXCLUSIVE MODE');
 let id:string,log:string;
 if(action==='create'||action==='book') {
  // Customer bookings go through createCustomerTickets, which always creates their payment records.
  if(customer)throw new ApiError('Bạn không có quyền thực hiện thao tác này.',403);
  const automatic=action==='book';
  if(action==='book'&&user.role!=='Quản trị viên')throw new ApiError('Bạn không có quyền đặt vé quản trị.',403);
  if(automatic) {
   const next=(await c.query("SELECT coalesce(max(substring(ma_ve from '^VE([0-9]+)$')::numeric),0)+1 AS next FROM public.ve")).rows[0].next;
   id='VE'+String(next).padStart(3,'0');
  } else id=text(v.id,30).toUpperCase();
  const submittedName=text(v.name),phone=text(v.phone,10),trip=text(v.trip,20),seat=text(v.seat,10);
  if(!/^0[0-9]{9}$/.test(phone))throw new ApiError('Số điện thoại không hợp lệ.');
  const name=await ticketContactName(c,phone,submittedName);
  // Manual issuance and administrator booking both validate the actual trip and seat.
  const q=await quote(c,trip,seat,automatic?String(body.voucher??'').trim():'');
  if(automatic && body.expectedTotal!==undefined && Number(body.expectedTotal)!==q.total)throw new ApiError('Giá đã thay đổi. Vui lòng tính lại giá trước khi đặt vé.',409);
  const price=automatic?q.total:amount(v.price);
  await c.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,ma_phu_thu,tien_phu_thu_chot,ma_khuyen_mai,tien_giam_chot,trang_thai,ngay_dat,ma_khach_hang) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,$12)",[id,trip,name,phone,seat,automatic?q.base:price,automatic?q.feeId:null,automatic?q.fee:0,automatic?q.voucherId:null,automatic?q.discount:0,automatic?'Chờ thanh toán':'Đã thanh toán',null]);
  log=automatic?'Quản trị viên đặt vé':'Xuất vé thủ công';
 } else {
  id=text(v.id,30);const old=(await c.query('SELECT * FROM public.ve WHERE ma_ve=$1 FOR UPDATE',[id])).rows[0];
  if(!old)throw new ApiError('Vé không tồn tại.',404);
  if(customer&&(old.ma_khach_hang!==user.id||action!=='cancel'))throw new ApiError('Bạn không có quyền thực hiện thao tác này.',403);
  if(action==='refund')throw new ApiError('Vui lòng mở Hoàn tiền bằng QR. Chỉ xác nhận đã hoàn sau khi ngân hàng báo giao dịch tiền ra.',409);
  if(action!=='note'&&(await c.query('SELECT 1 FROM public.hoan_tien WHERE ma_ve=$1 LIMIT 1',[id])).rowCount)throw new ApiError('Vé đã có yêu cầu hoàn tiền. Không đổi chuyến hoặc soát vé trong lúc xử lý hoàn.',409);
  log=action;
  if(action==='note') {await c.query('UPDATE public.ve SET ghi_chu=$2 WHERE ma_ve=$1',[id,String(v.note??'').slice(0,2000)]);log='Cập nhật ghi chú';}
  else if(action==='pay') {
   if(old.trang_thai!=='Chờ thanh toán')throw new ApiError('Chỉ xác nhận vé đang chờ thanh toán.',409);
   // A ticket held by an exchange is settled by completing that exchange (old ticket -> 'Đã đổi').
   const exchange=(await c.query("SELECT id FROM public.doi_ve WHERE ma_ve_moi=$1 AND trang_thai='Chờ thanh toán'",[id])).rows[0];
   if(exchange){
    await completeExchange(c,exchange.id,user.id,null);
    const saved=(await c.query('SELECT '+ticketSelect+' FROM public.ve WHERE ma_ve=$1',[id])).rows[0];
    await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$3)',[id,'Quản trị viên xác nhận thanh toán chênh lệch đổi vé',user.id]);
    await c.query('COMMIT');
    return saved;
   }
   const payment=(await c.query('SELECT * FROM public.thanh_toan WHERE ma_ve=$1',[id])).rows[0];
   const members=payment?.ma_nhom?(await c.query('SELECT * FROM public.thanh_toan WHERE ma_nhom=$1 ORDER BY ma_ve',[payment.ma_nhom])).rows:payment?[payment]:[];
   const ids=members.length?members.map(p=>p.ma_ve):[id];
   const states=(await c.query('SELECT trang_thai FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
   if(states.some(t=>t.trang_thai!=='Chờ thanh toán'))throw new ApiError('Nhóm vé đã thay đổi trạng thái. Vui lòng đối soát trước khi xác nhận.',409);
   await c.query("UPDATE public.ve SET trang_thai='Đã thanh toán' WHERE ma_ve=ANY($1::text[])",[ids]);
   await c.query("UPDATE public.thanh_toan SET trang_thai='Đã thanh toán',thanh_toan_luc=now() WHERE ma_ve=ANY($1::text[])",[ids]);
   const root=members.find(p=>p.ma_thanh_toan===p.ma_nhom)?.ma_ve??id;
   if(payment)await queueTicketEmail(c,root);
   const others=ids.filter(other=>other!==id);
   if(others.length)await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) SELECT unnest($1::text[]),$2,$3',[others,'Xác nhận thanh toán chung cùng vé '+id,user.id]);
   log='Xác nhận thanh toán';
  }
  else if(action==='cancel') {
   if(old.trang_thai==='Đã thanh toán'&&Number(old.gia_ve)===0){
    const trip=(await c.query(`SELECT gio_xuat_ben,trang_thai,clock_timestamp() AS server_now,
      EXISTS(SELECT 1 FROM public.doi_ve d WHERE d.ma_ve_cu=$2 AND d.trang_thai='Chờ thanh toán') AS exchange_pending
      FROM public.chuyen_xe WHERE ma_chuyen=$1`,[old.ma_chuyen,id])).rows[0];
    const eligibility=trip?cancellationEligibility({status:old.trang_thai,refunded:old.da_hoan_tien,exchangePending:trip.exchange_pending,tripStatus:trip.trang_thai,departure:trip.gio_xuat_ben},trip.server_now):null;
    if(!eligibility?.allowed)throw new ApiError(eligibility?.reason??'Chuyến không tồn tại.',409);
    await c.query("UPDATE public.ve SET trang_thai='Đã hủy' WHERE ma_ve=$1",[id]);log='Hủy vé 0đ và trả ghế · Không phát sinh hoàn tiền';
   }else{
   if(old.trang_thai!=='Chờ thanh toán')throw new ApiError('Trạng thái vé không cho phép thao tác này.',409);
   const payment=(await c.query('SELECT ma_nhom FROM public.thanh_toan WHERE ma_ve=$1',[id])).rows[0];
   const ids=payment?.ma_nhom?(await c.query('SELECT ma_ve FROM public.thanh_toan WHERE ma_nhom=$1 ORDER BY ma_ve',[payment.ma_nhom])).rows.map(p=>p.ma_ve):[id];
   const members=(await c.query('SELECT * FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
   if(members.some(t=>t.trang_thai!=='Chờ thanh toán'||(customer&&t.ma_khach_hang!==user.id)))throw new ApiError('Nhóm vé đã thay đổi trạng thái. Vui lòng tải lại trước khi hủy.',409);
   await c.query("UPDATE public.ve SET trang_thai='Đã hủy',ghi_chu=$2 WHERE ma_ve=ANY($1::text[])",[ids,text(v.note??'Khách hàng hủy vé',2000)]);
   // Canceling a seat held by an exchange gives up that exchange; the original ticket stays valid.
   await c.query("UPDATE public.doi_ve SET trang_thai='Đã hủy' WHERE ma_ve_moi=ANY($1::text[]) AND trang_thai='Chờ thanh toán'",[ids]);
   const others=ids.filter(other=>other!==id);
   if(others.length)await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) SELECT unnest($1::text[]),$2,$3',[others,'Hủy thanh toán chung cùng vé '+id,user.id]);
   log=ids.length>1?'Hủy toàn bộ vé trong lần thanh toán chung':'Hủy vé';
   }
  } else if(action==='check-in') {
   if(old.trang_thai!=='Đã thanh toán')throw new ApiError('Vé chưa thanh toán, đã hủy hoặc đã được soát.',409);
   if(v.trip!==old.ma_chuyen)throw new ApiError('Vé thuộc chuyến khác.',409);
   const t=(await c.query('SELECT trang_thai FROM public.chuyen_xe WHERE ma_chuyen=$1',[old.ma_chuyen])).rows[0];
   if(!['Đã lên lịch','Đang chạy'].includes(t.trang_thai))throw new ApiError('Chuyến đã kết thúc hoặc bị hủy.');
   await c.query("UPDATE public.ve SET trang_thai='Đã lên xe',thoi_diem_soat=now() WHERE ma_ve=$1",[id]);log='Xác nhận lên xe';
  } else if(action==='exchange') {
   // Paid tickets are exchanged through the settlement flow (fees and price difference, see ticket-changes).
   // This in-place move only applies to an unpaid booking, whose quoted amount is kept.
   if(old.trang_thai==='Đã thanh toán')throw new ApiError('Vé đã thanh toán được đổi qua bảng kê đổi vé (tính phí và chênh lệch).',409);
   if(old.trang_thai!=='Chờ thanh toán')throw new ApiError('Vé không được phép đổi.',409);
   if((await c.query('SELECT 1 FROM public.doi_ve WHERE ma_ve_moi=$1',[id])).rowCount)throw new ApiError('Vé đang giữ chỗ cho một lần đổi vé nên không thể đổi tiếp.',409);
   const originalTrip=(await c.query('SELECT gio_xuat_ben,trang_thai,clock_timestamp() AS server_now FROM public.chuyen_xe WHERE ma_chuyen=$1',[old.ma_chuyen])).rows[0];
   if(!originalTrip||originalTrip.trang_thai!=='Đã lên lịch'||new Date(originalTrip.gio_xuat_ben).getTime()<=new Date(originalTrip.server_now).getTime())throw new ApiError('Chuyến đã khởi hành, hoàn thành hoặc bị hủy.',409);
   const trip=text(v.trip,20),seat=text(v.seat,10);if(trip===old.ma_chuyen&&seat===old.ma_ghe)throw new ApiError('Chọn chuyến hoặc ghế khác.');
   const journeys=(await c.query('SELECT t.ma_chuyen AS id,r.diem_di AS "from",r.diem_den AS "to",x.loai_xe AS type FROM public.chuyen_xe t JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe) WHERE t.ma_chuyen=ANY($1::text[])',[[old.ma_chuyen,trip]])).rows;
   const current=journeys.find(j=>j.id===old.ma_chuyen),target=journeys.find(j=>j.id===trip);
   if(!target)throw new ApiError('Chuyến không tồn tại.',404);
   if(!current||!sameExchangeJourney(current,target))throw new ApiError(EXCHANGE_JOURNEY_MESSAGE,409);
   const pass=(await c.query('SELECT ma_ve_luot_di FROM public.thanh_toan WHERE ma_ve=$1',[id])).rows[0];
   if(pass?.ma_ve_luot_di){
    const legs=(await c.query('SELECT v.ma_ve,v.ma_chuyen FROM public.ve v JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve WHERE p.ma_ve_luot_di=$1',[pass.ma_ve_luot_di])).rows;
    const out=legs.find(t=>t.ma_ve===pass.ma_ve_luot_di),back=legs.find(t=>t.ma_ve!==pass.ma_ve_luot_di);
    if(!out||!back)throw new ApiError('Vé khứ hồi thiếu thông tin lượt đi hoặc lượt về.',409);
    await validateRoundTrip(c,id===out.ma_ve?trip:out.ma_chuyen,id===back.ma_ve?trip:back.ma_chuyen);
   }
   // Keep the agreed ticket amount; the change is recorded for reconciliation.
   await quote(c,trip,seat);
   await c.query('UPDATE public.ve SET ma_chuyen=$2,ma_ghe=$3 WHERE ma_ve=$1',[id,trip,seat]);log=(customer?'Khách hàng đổi từ ':'Đổi từ ')+old.ma_chuyen+' · ghế '+old.ma_ghe+' sang '+trip+' · ghế '+seat+' (giữ nguyên giá vé)';
  } else throw new ApiError('Thao tác vé không hợp lệ.');
 }
 await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) VALUES($1,$2,$3)',[id,log,user.id]);
 const saved=(await c.query('SELECT '+ticketSelect+' FROM public.ve WHERE ma_ve=$1',[id])).rows[0];await c.query('COMMIT');return saved;
 }catch(e){await c.query('ROLLBACK');if((e as {code?:string}).code==='23505')throw new ApiError('Mã vé hoặc ghế đã được đặt. Vui lòng tải lại danh sách.',409);throw e;}finally{c.release();}
}
