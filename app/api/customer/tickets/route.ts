import {latePaymentSql} from '@/server/late-payment';
import {requireUser} from '@/server/auth';
import {db} from '@/server/db';
import {expireUnpaidTickets} from '@/server/payment-expiry';
import {errorResponse} from '@/server/http';
import {boardingPasses,type PassLeg} from '@/lib/boarding-pass';
export async function GET(request:Request){
 try{
  const user=await requireUser(request);
  await expireUnpaidTickets();
  const {rows}=await db.query(`
   SELECT v.ma_ve AS id,v.ten_hanh_khach AS name,v.ma_chuyen AS trip,v.ma_ghe AS seat,
    ${latePaymentSql('v.ma_ve')} AS "latePaymentReceived",
    (SELECT a.so_dien_thoai FROM public.tai_khoan a WHERE a.ma_tai_khoan=v.ma_khach_hang) AS phone,
    v.gia_ve::float8 AS price,v.trang_thai AS status,v.da_hoan_tien AS refunded,
    v.trang_thai='Đã hủy' AND p.id IS NOT NULL AND p.thanh_toan_luc IS NULL AND p.trang_thai<>'Đã thanh toán'
      AND NOT v.da_hoan_tien AND NOT EXISTS(SELECT 1 FROM public.hoan_tien h WHERE h.ma_ve=v.ma_ve) AS "paymentCanceled",
    (SELECT h.trang_thai FROM public.hoan_tien h WHERE h.ma_ve=v.ma_ve) AS "refundStatus",
    to_char(v.ngay_dat,'DD/MM/YYYY') AS booked,c.gio_xuat_ben AS departure,c.trang_thai AS "tripStatus",
    r.diem_di AS "from",r.diem_den AS "to",p.tao_luc AS "createdAt",p.ma_nhom AS "group",p.id::float8 AS "order",p.ma_ve_luot_di AS pair,
    p.tao_luc + interval '10 minutes' AS "expiresAt",
    v.trang_thai='Đã hủy' AND EXISTS(
     SELECT 1 FROM public.nhat_ky_ve n WHERE n.ma_ve=v.ma_ve
     AND n.hanh_dong='Tự động hủy vé do hết 10 phút thanh toán'
    ) AS "expiredByTimeout"
   FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen
   JOIN public.tuyen_duong r ON r.ma_tuyen=c.ma_tuyen
   LEFT JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve
   WHERE v.ma_khach_hang=$1
   ORDER BY p.tao_luc DESC NULLS LAST,v.ngay_dat DESC,v.ma_ve DESC
  `,[user.id]);
  const passes=boardingPasses(rows as PassLeg[]);
  return Response.json({tickets:rows.map(row=>({...row,passIds:passes.find(pass=>pass.includes(row.id))??[row.id]})),serverTime:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return errorResponse(e);}
}
