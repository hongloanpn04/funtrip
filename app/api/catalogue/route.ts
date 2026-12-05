import { db } from '@/server/db';
import { errorResponse } from '@/server/http';
import { routeSelect, vehicleSelect, tripSelect } from '@/server/state';
import { expireUnpaidTickets } from '@/server/payment-expiry';
import { surchargeAppliesSql } from '@/server/surcharges';

export async function GET() {
  try {
    await expireUnpaidTickets();
    const c = await db.connect();
    try {
      await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const routes = (await c.query(`SELECT ${routeSelect} FROM public.tuyen_duong WHERE trang_thai='Đang hoạt động' ORDER BY ma_tuyen`)).rows;
      const vehicles = (await c.query(`SELECT ${vehicleSelect} FROM public.phuong_tien WHERE trang_thai='Sẵn sàng'`)).rows;
      const trips = (await c.query(`SELECT ${tripSelect},
        (SELECT g.so_tien::float8 FROM public.gia_co_so g
          JOIN public.phuong_tien x ON x.loai_xe=g.loai_xe
          JOIN public.tuyen_duong priced ON priced.ma_tuyen=g.ma_tuyen
          JOIN public.tuyen_duong actual ON actual.ma_tuyen=chuyen_xe.ma_tuyen
          WHERE x.ma_xe=chuyen_xe.ma_xe AND (
            (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_di)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_den))) OR
            (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_den)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_di)))
          ) ORDER BY (g.ma_tuyen=chuyen_xe.ma_tuyen) DESC,g.so_tien,g.ma_gia LIMIT 1) AS base,
        coalesce((SELECT max(p.so_tien)::float8 FROM public.phu_thu p WHERE ${surchargeAppliesSql('chuyen_xe.gio_xuat_ben')}),0) AS fee
        FROM public.chuyen_xe WHERE trang_thai='Đã lên lịch' AND gio_xuat_ben>now()
        AND ma_tuyen IN(SELECT ma_tuyen FROM public.tuyen_duong WHERE trang_thai='Đang hoạt động')
        AND ma_xe IN(SELECT ma_xe FROM public.phuong_tien WHERE trang_thai='Sẵn sàng') ORDER BY gio_xuat_ben`)).rows;
      const occupied = (await c.query("SELECT ma_chuyen AS trip,ma_ghe AS seat FROM public.ve WHERE trang_thai<>'Đã hủy' AND ma_chuyen IN(SELECT ma_chuyen FROM public.chuyen_xe WHERE gio_xuat_ben>now())")).rows;
      const vouchers = (await c.query("SELECT ma_voucher AS code,loai_giam AS kind,gia_tri_giam::float8 AS value,don_toi_thieu::float8 AS minimum,dieu_kien AS terms FROM public.ma_giam_gia m WHERE (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN tu_ngay AND den_ngay AND (SELECT count(*) FROM public.ve v WHERE v.ma_khuyen_mai=m.ma_khuyen_mai AND v.trang_thai<>'Đã hủy')<gioi_han_luot ORDER BY ma_voucher")).rows;
      await c.query('COMMIT');
      return Response.json({ routes, vehicles, vouchers, trips: trips.filter(t => t.base !== null), occupied }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  } catch (e) { return errorResponse(e); }
}
