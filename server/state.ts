import { ticketContactSql } from './ticket-contact-sql';
import { db } from './db';
import { latePaymentSql } from './late-payment';
import { expireUnpaidTickets } from './payment-expiry';
import type { PoolClient } from 'pg';
export const driverSelect='ma_tai_xe AS id,ho_ten AS name,so_dien_thoai AS phone,hang_bang_lai AS license,trang_thai AS status';
export const vehicleSelect='ma_xe AS id,bien_so AS plate,loai_xe AS type,so_cho::text AS capacity,so_tang::text AS floors,trang_thai AS status';
export const routeSelect='ma_tuyen AS id,ten_tuyen AS name,diem_di AS "from",diem_den AS "to",quang_duong_km::text AS distance,thoi_gian_phut::text AS duration,trang_thai AS status';
export const tripSelect="ma_chuyen AS id,ma_tuyen AS route,ma_xe AS vehicle,ma_tai_xe AS driver,to_char(gio_xuat_ben AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD\"T\"HH24:MI') AS depart,to_char(gio_den_du_kien AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD\"T\"HH24:MI') AS arrive,trang_thai AS status,(SELECT count(*)::text FROM public.ve v WHERE v.ma_chuyen=chuyen_xe.ma_chuyen AND v.trang_thai NOT IN ('Đã hủy','Đã đổi')) AS tickets";
export const ticketSelect=`ma_ve AS id,${ticketContactSql('ve','ten_hanh_khach')} AS name,${ticketContactSql('ve','so_dien_thoai')} AS phone,ma_chuyen AS trip,ma_ghe AS seat,gia_ve::float8 AS price,trang_thai AS status,to_char(ngay_dat,'YYYY-MM-DD') AS booked,thoi_diem_soat AS checked,da_hoan_tien AS refunded,ghi_chu AS note,(SELECT h.trang_thai FROM public.hoan_tien h WHERE h.ma_ve=ve.ma_ve) AS \"refundStatus\",(SELECT d.ma_ve_cu FROM public.doi_ve d WHERE d.ma_ve_moi=ve.ma_ve) AS \"exchangeOrigin\",(SELECT d.ma_ve_moi FROM public.doi_ve d WHERE d.ma_ve_cu=ve.ma_ve AND d.trang_thai='Hoàn tất') AS \"exchangedTo\",EXISTS(SELECT 1 FROM public.doi_ve d WHERE d.ma_ve_cu=ve.ma_ve AND d.trang_thai='Chờ thanh toán') AS \"exchangePending\",(SELECT d.id FROM public.doi_ve d WHERE d.ma_ve_moi=ve.ma_ve AND d.trang_thai='Chờ thanh toán') AS \"pendingExchangeId\"`;
export const latePaymentSelect=latePaymentSql('ve.ma_ve')+' AS "latePaymentReceived"';
export const accountSelect='ma_tai_khoan AS id,ho_ten AS name,so_dien_thoai AS phone,vai_tro AS role,da_khoa AS locked,ten_dang_nhap AS username,email';
export async function readState(c:PoolClient) {
 const operations={routes:(await c.query('SELECT '+routeSelect+' FROM public.tuyen_duong ORDER BY ma_tuyen')).rows,
 drivers:(await c.query('SELECT '+driverSelect+' FROM public.tai_xe ORDER BY ma_tai_xe')).rows,
 vehicles:(await c.query('SELECT '+vehicleSelect+' FROM public.phuong_tien ORDER BY ma_xe')).rows,
 trips:(await c.query('SELECT '+tripSelect+' FROM public.chuyen_xe ORDER BY gio_xuat_ben')).rows};
 const fares={base:(await c.query('SELECT ma_gia AS id,ma_tuyen AS route,loai_xe AS vehicle,pham_vi_ghe AS seat,so_tien::text AS amount FROM public.gia_co_so ORDER BY ma_gia')).rows,
 surcharge:(await c.query("SELECT ma_phu_thu AS id,loai_phu_thu AS kind,to_char(tu_ngay,'YYYY-MM-DD') AS start,to_char(den_ngay,'YYYY-MM-DD') AS end,so_tien::text AS amount FROM public.phu_thu ORDER BY ma_phu_thu")).rows,
 voucher:(await c.query("SELECT ma_khuyen_mai AS id,ma_voucher AS code,CASE WHEN loai_giam='Số tiền' THEN 'Số tiền cố định' ELSE loai_giam END AS kind,gia_tri_giam::text AS amount,gioi_han_luot::text AS quota,to_char(tu_ngay,'YYYY-MM-DD') AS start,to_char(den_ngay,'YYYY-MM-DD') AS end,coalesce(dieu_kien,'') AS terms,don_toi_thieu::text AS minimum FROM public.ma_giam_gia ORDER BY ma_khuyen_mai")).rows};
 return {operations,fares,accounts:(await c.query('SELECT '+accountSelect+' FROM public.tai_khoan ORDER BY ma_tai_khoan')).rows,
 tickets:(await c.query(`SELECT ${ticketSelect},coalesce(
   (SELECT min(n.thoi_diem) FROM public.nhat_ky_ve n WHERE n.ma_ve=ve.ma_ve AND n.hanh_dong IN ('Khách hàng đặt vé','Quản trị viên đặt vé','Xuất vé thủ công')),
   (SELECT p.tao_luc FROM public.thanh_toan p WHERE p.ma_ve=ve.ma_ve)
 ) AS "bookedAt",${latePaymentSelect},ma_khach_hang IS NULL AS guest FROM public.ve ORDER BY coalesce(
   (SELECT min(n.thoi_diem) FROM public.nhat_ky_ve n WHERE n.ma_ve=ve.ma_ve AND n.hanh_dong IN ('Khách hàng đặt vé','Quản trị viên đặt vé','Xuất vé thủ công')),
   (SELECT p.tao_luc FROM public.thanh_toan p WHERE p.ma_ve=ve.ma_ve),
   ve.ngay_dat::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
 ) DESC,coalesce(substring(ve.ma_ve from '^VE([0-9]+)$')::numeric,-1) DESC,ve.ma_ve DESC`)).rows,
 logs:(await c.query('SELECT thoi_diem AS time,ma_ve AS ticket,hanh_dong AS action,ma_nguoi_thao_tac AS "actorId" FROM public.nhat_ky_ve ORDER BY thoi_diem DESC,ma_nhat_ky DESC')).rows,
 resetRequests:(await c.query('SELECT q.id,a.ho_ten AS name,a.so_dien_thoai AS phone,q.thoi_diem AS time,q.ma_tai_khoan AS "accountId" FROM public.yeu_cau_mat_khau q JOIN public.tai_khoan a USING(ma_tai_khoan) WHERE NOT q.da_xu_ly ORDER BY q.thoi_diem')).rows};
}
export async function snapshot() {await expireUnpaidTickets();const c=await db.connect();try{await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const state=await readState(c);await c.query('COMMIT');return state;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
