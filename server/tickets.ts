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
import { REFUND_NOTICE_HOURS } from '@/lib/refund-policy';

export async function eligibleBookingVouchers(c: PoolClient, prices: { base: number; fee: number }[]): Promise<BookingVoucher[]> {
 const subtotals=prices.map(price=>price.base+price.fee);
 const rows=(await c.query(`SELECT m.ma_voucher AS code,m.loai_giam AS kind,m.gia_tri_giam::float8 AS value,
   m.don_toi_thieu::float8 AS minimum,m.dieu_kien AS terms FROM public.ma_giam_gia m
   WHERE (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN m.tu_ngay AND m.den_ngay
     AND m.don_toi_thieu<=$1
     AND (SELECT count(*) FROM public.ve v WHERE v.ma_khuyen_mai=m.ma_khuyen_mai AND v.trang_thai<>'Đã hủy')+$2<=m.gioi_han_luot`,[Math.min(...subtotals),prices.length])).rows;
 return rows.flatMap(voucher=>{
  const discounts=subtotals.map(subtotal=>voucherDiscount(subtotal,voucher.kind,voucher.value));
  // QR payments require a positive amount for each ticket.
  if(discounts.some((discount,index)=>discount<=0||discount>=subtotals[index]))return [];
  return [{...voucher,discount:discounts.reduce((sum,value)=>sum+value,0)}];
 }).sort((a,b)=>b.discount-a.discount||a.code.localeCompare(b.code));
}
export async function quote(c:PoolClient,tripId:string,seat:string,code='') {
 const trip=(await c.query("SELECT t.*,x.so_cho,x.so_tang,x.loai_xe FROM public.chuyen_xe t JOIN public.phuong_tien x USING(ma_xe) JOIN public.tuyen_duong r USING(ma_tuyen) WHERE ma_chuyen=$1 AND t.trang_thai='Đã lên lịch' AND t.gio_xuat_ben>now() AND r.trang_thai='Đang hoạt động' AND x.trang_thai='Sẵn sàng'",[tripId])).rows[0];
 if(!trip)throw new ApiError('Chuyến không còn mở đặt vé.');
 const perFloor=Math.ceil(trip.so_cho/trip.so_tang);const codes=Array.from({length:trip.so_cho},(_,i)=>(trip.so_tang>1?(i<perFloor?'A':'B'):'')+String(i%perFloor+1).padStart(2,'0'));
 if(!codes.includes(seat))throw new ApiError('Ghế không thuộc phương tiện của chuyến.');
 const base=(await c.query(`SELECT g.so_tien FROM public.gia_co_so g
   JOIN public.tuyen_duong priced ON priced.ma_tuyen=g.ma_tuyen
   JOIN public.tuyen_duong actual ON actual.ma_tuyen=$1
   WHERE g.loai_xe=$2 AND g.pham_vi_ghe IN ($3,'Tất cả') AND (
     (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_di)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_den))) OR
     (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_den)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_di)))
   ) ORDER BY (g.ma_tuyen=$1) DESC,(g.pham_vi_ghe=$3) DESC,g.ma_gia LIMIT 1`,[trip.ma_tuyen,trip.loai_xe,seat])).rows[0];
 if(!base)throw new ApiError('Chuyến chưa có cấu hình giá cơ sở cho ghế này.');
 const fee=(await c.query(`SELECT p.* FROM public.phu_thu p WHERE ${surchargeAppliesSql('$1::timestamptz')} ORDER BY p.so_tien DESC,p.ma_phu_thu LIMIT 1`,[trip.gio_xuat_ben])).rows[0];
 const baseAmount=Number(base.so_tien),feeAmount=Number(fee?.so_tien??0),subtotal=baseAmount+feeAmount;
 let voucher,discount=0;
 if(code) {
  voucher=(await c.query("SELECT * FROM public.ma_giam_gia WHERE upper(ma_voucher)=upper($1) AND (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN tu_ngay AND den_ngay",[code])).rows[0];
  if(!voucher)throw new ApiError('Mã giảm giá không tồn tại hoặc ngoài thời gian sử dụng.');
  if(subtotal<Number(voucher.don_toi_thieu))throw new ApiError('Đơn chưa đạt giá trị tối thiểu của mã giảm giá.');
  const used=(await c.query("SELECT count(*)::int AS n FROM public.ve WHERE ma_khuyen_mai=$1 AND trang_thai<>'Đã hủy'",[voucher.ma_khuyen_mai])).rows[0].n;
  if(used>=voucher.gioi_han_luot)throw new ApiError('Mã giảm giá đã hết lượt sử dụng.');
  discount=voucherDiscount(subtotal,voucher.loai_giam,Number(voucher.gia_tri_giam));
 }
 return {base:baseAmount,fee:feeAmount,feeId:fee?.ma_phu_thu??null,feeLabel:feeAmount>0?fee.loai_phu_thu:null,voucherId:voucher?.ma_khuyen_mai??null,discount,total:subtotal-discount};
}
export async function mutateTicket(user:User,body:Record<string,unknown>,customer=false, transaction?:PoolClient) {
 if(!transaction)await expireUnpaidTickets();
 const action=text(body.action),v=body.ticket as Record<string,unknown>;
 if(!v||typeof v!=='object')throw new ApiError('Thiếu thông tin vé.');
 const c=transaction??await db.connect();
 try {
 if(!transaction){await c.query('BEGIN');await c.query('LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve,public.ma_giam_gia IN SHARE ROW EXCLUSIVE MODE');}
 let id:string,log:string;
 if(action==='create'||action==='book') {
  const buyer=customer?(await c.query('SELECT ho_ten AS name,so_dien_thoai AS phone,email FROM public.tai_khoan WHERE ma_tai_khoan=$1 AND NOT da_khoa',[user.id])).rows[0]:user;
  if(!buyer)throw new ApiError('Tài khoản không còn hoạt động. Vui lòng đăng nhập lại.',401);
  if(customer&&!/^\S+@\S+\.\S+$/.test(buyer.email??''))throw new ApiError('Vui lòng cập nhật email trong Thông tin cá nhân trước khi đặt vé.');
  const automatic=customer||action==='book';
  if(action==='book'&&user.role!=='Quản trị viên')throw new ApiError('Bạn không có quyền đặt vé quản trị.',403);
  if(action==='book'||customer) {
   const next=(await c.query("SELECT coalesce(max(substring(ma_ve from '^VE([0-9]+)$')::numeric),0)+1 AS next FROM public.ve")).rows[0].next;
   id='VE'+String(next).padStart(3,'0');
  } else id=text(v.id,30).toUpperCase();
  const submittedName=text(customer?buyer.name:v.name),phone=text(customer?buyer.phone:v.phone,10),trip=text(v.trip,20),seat=text(v.seat,10);
  if(!/^0[0-9]{9}$/.test(phone))throw new ApiError('Số điện thoại không hợp lệ.');
  const name=await ticketContactName(c,phone,submittedName);
  // Both manual issuance and customer booking validate the actual trip and seat.
  const q=await quote(c,trip,seat,automatic?String(body.voucher??'').trim():'');
  if(automatic && body.expectedTotal!==undefined && Number(body.expectedTotal)!==q.total)throw new ApiError('Giá đã thay đổi. Vui lòng tính lại giá trước khi đặt vé.',409);
  const price=automatic?q.total:amount(v.price);
  await c.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,ma_phu_thu,tien_phu_thu_chot,ma_khuyen_mai,tien_giam_chot,trang_thai,ngay_dat,ma_khach_hang) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,$12)",[id,trip,name,phone,seat,automatic?q.base:price,automatic?q.feeId:null,automatic?q.fee:0,automatic?q.voucherId:null,automatic?q.discount:0,automatic?'Chờ thanh toán':'Đã thanh toán',customer?user.id:null]);
  log=customer?'Khách hàng đặt vé':action==='book'?'Quản trị viên đặt vé':'Xuất vé thủ công';
 } else {
  id=text(v.id,30);const old=(await c.query('SELECT * FROM public.ve WHERE ma_ve=$1 FOR UPDATE',[id])).rows[0];
  if(!old)throw new ApiError('Vé không tồn tại.',404);
  if(customer&&(old.ma_khach_hang!==user.id||!['cancel','exchange'].includes(action)))throw new ApiError('Bạn không có quyền thực hiện thao tác này.',403);
  if(action==='refund')throw new ApiError('Vui lòng mở Hoàn tiền bằng QR. Chỉ xác nhận đã hoàn sau khi ngân hàng báo giao dịch tiền ra.',409);
  if(action!=='note'&&(await c.query('SELECT 1 FROM public.hoan_tien WHERE ma_ve=$1 LIMIT 1',[id])).rowCount)throw new ApiError('Vé đã có yêu cầu hoàn tiền. Không đổi chuyến hoặc soát vé trong lúc xử lý hoàn.',409);
  log=action;
  if(action==='note') {await c.query('UPDATE public.ve SET ghi_chu=$2 WHERE ma_ve=$1',[id,String(v.note??'').slice(0,2000)]);log='Cập nhật ghi chú';}
  else if(action==='pay') {
   if(old.trang_thai!=='Chờ thanh toán')throw new ApiError('Chỉ xác nhận vé đang chờ thanh toán.',409);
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
   if(old.trang_thai!=='Chờ thanh toán')throw new ApiError('Trạng thái vé không cho phép thao tác này.',409);
   const payment=(await c.query('SELECT ma_nhom FROM public.thanh_toan WHERE ma_ve=$1',[id])).rows[0];
   const ids=payment?.ma_nhom?(await c.query('SELECT ma_ve FROM public.thanh_toan WHERE ma_nhom=$1 ORDER BY ma_ve',[payment.ma_nhom])).rows.map(p=>p.ma_ve):[id];
   const members=(await c.query('SELECT * FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
   if(members.some(t=>t.trang_thai!=='Chờ thanh toán'||(customer&&t.ma_khach_hang!==user.id)))throw new ApiError('Nhóm vé đã thay đổi trạng thái. Vui lòng tải lại trước khi hủy.',409);
   await c.query("UPDATE public.ve SET trang_thai='Đã hủy',ghi_chu=$2 WHERE ma_ve=ANY($1::text[])",[ids,text(v.note??'Khách hàng hủy vé',2000)]);
   const others=ids.filter(other=>other!==id);
   if(others.length)await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong,ma_nguoi_thao_tac) SELECT unnest($1::text[]),$2,$3',[others,'Hủy thanh toán chung cùng vé '+id,user.id]);
   log=ids.length>1?'Hủy toàn bộ vé trong lần thanh toán chung':'Hủy vé';
  } else if(action==='check-in') {
   if(old.trang_thai!=='Đã thanh toán')throw new ApiError('Vé chưa thanh toán, đã hủy hoặc đã được soát.',409);
   if(v.trip!==old.ma_chuyen)throw new ApiError('Vé thuộc chuyến khác.',409);
   const t=(await c.query('SELECT trang_thai FROM public.chuyen_xe WHERE ma_chuyen=$1',[old.ma_chuyen])).rows[0];
   if(!['Đã lên lịch','Đang chạy'].includes(t.trang_thai))throw new ApiError('Chuyến đã kết thúc hoặc bị hủy.');
   await c.query("UPDATE public.ve SET trang_thai='Đã lên xe',thoi_diem_soat=now() WHERE ma_ve=$1",[id]);log='Xác nhận lên xe';
  } else if(action==='exchange') {
   if(customer&&(old.trang_thai!=='Đã thanh toán'||old.da_hoan_tien))throw new ApiError('Chỉ đổi vé đã thanh toán, chưa lên xe và chưa hoàn tiền.',409);
   if(!['Đã thanh toán','Chờ thanh toán'].includes(old.trang_thai))throw new ApiError('Vé không được phép đổi.',409);
   const originalTrip=(await c.query('SELECT gio_xuat_ben,trang_thai,clock_timestamp() AS server_now FROM public.chuyen_xe WHERE ma_chuyen=$1',[old.ma_chuyen])).rows[0];
   if(customer&&originalTrip?.trang_thai!=='Đã lên lịch')throw new ApiError('Chuyến đã khởi hành, hoàn thành hoặc bị hủy.',409);
   if(!originalTrip||new Date(originalTrip.gio_xuat_ben).getTime()-new Date(originalTrip.server_now).getTime()<REFUND_NOTICE_HOURS*3600000)throw new ApiError(`Chỉ hỗ trợ đổi chuyến hoặc ghế trước giờ khởi hành ít nhất ${REFUND_NOTICE_HOURS} tiếng. Vé đã quá hạn đổi.`,409);
   const trip=text(v.trip,20),seat=text(v.seat,10);if(trip===old.ma_chuyen&&seat===old.ma_ghe)throw new ApiError('Chọn chuyến hoặc ghế khác.');
   if(customer){
    const journeys=(await c.query('SELECT t.ma_chuyen,r.diem_di,r.diem_den,x.loai_xe FROM public.chuyen_xe t JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe) WHERE t.ma_chuyen=ANY($1::text[])',[[old.ma_chuyen,trip]])).rows;
    const before=journeys.find(item=>item.ma_chuyen===old.ma_chuyen),after=journeys.find(item=>item.ma_chuyen===trip),key=(value:string)=>value.normalize('NFC').trim().toLocaleLowerCase('vi');
    if(!before||!after||key(before.diem_di)!==key(after.diem_di)||key(before.diem_den)!==key(after.diem_den)||key(before.loai_xe)!==key(after.loai_xe))throw new ApiError('Chỉ đổi sang chuyến cùng điểm đi, điểm đến và loại ghế.',409);
   }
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
 const saved=(await c.query('SELECT '+ticketSelect+' FROM public.ve WHERE ma_ve=$1',[id])).rows[0];if(!transaction)await c.query('COMMIT');return saved;
 }catch(e){if(!transaction)await c.query('ROLLBACK');if((e as {code?:string}).code==='23505')throw new ApiError('Mã vé hoặc ghế đã được đặt. Vui lòng tải lại danh sách.',409);throw e;}finally{if(!transaction)c.release();}
}
