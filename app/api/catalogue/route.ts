import { db } from '@/server/db';
import { errorResponse } from '@/server/http';
import { routeSelect, vehicleSelect, tripSelect } from '@/server/state';
import { surchargeAppliesSql } from '@/server/surcharges';
import { ONLINE_SALES_CLOSE_MINUTES } from '@/lib/booking-cutoff';

// The database is far from the app server, so every round trip costs ~0.3s.
// One statement (one snapshot, one round trip) returns the whole catalogue.
// Unpaid tickets are expired by the background worker every second (instrumentation.ts);
// booking and payment routes still expire them before writing.
const onSale = `>now()+interval '${ONLINE_SALES_CLOSE_MINUTES} minutes'`;
const catalogueSql = `
WITH routes AS (
  SELECT ${routeSelect} FROM public.tuyen_duong WHERE trang_thai='Đang hoạt động' ORDER BY ma_tuyen
), vehicles AS (
  SELECT ${vehicleSelect} FROM public.phuong_tien WHERE trang_thai='Sẵn sàng'
), vehicle_types AS (
  SELECT ma_xe AS vt_vehicle,loai_xe AS vt_type FROM public.phuong_tien WHERE trang_thai='Sẵn sàng'
), fare_keys AS (
  SELECT DISTINCT c.ma_tuyen AS fk_route,vt.vt_type AS fk_type
  FROM public.chuyen_xe c JOIN vehicle_types vt ON vt.vt_vehicle=c.ma_xe
  WHERE c.trang_thai='Đã lên lịch' AND c.gio_xuat_ben${onSale}
), fares AS MATERIALIZED (
  -- A fare depends only on (route, vehicle type): look it up once per pair, not once per trip.
  -- Prefer the trip's own route, else the same endpoints in either direction; then the cheapest.
  SELECT fk_route AS fare_route,fk_type AS fare_type,
    (SELECT g.so_tien::float8 FROM public.gia_co_so g
      JOIN public.tuyen_duong priced ON priced.ma_tuyen=g.ma_tuyen
      JOIN public.tuyen_duong actual ON actual.ma_tuyen=fk_route
      WHERE g.loai_xe=fk_type AND (
        (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_di)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_den))) OR
        (lower(btrim(priced.diem_di))=lower(btrim(actual.diem_den)) AND lower(btrim(priced.diem_den))=lower(btrim(actual.diem_di)))
      ) ORDER BY (g.ma_tuyen=fk_route) DESC,g.so_tien,g.ma_gia LIMIT 1) AS fare_amount
  FROM fare_keys
), trips AS (
  SELECT ${tripSelect},fares.fare_amount AS base,
    coalesce((SELECT max(p.so_tien)::float8 FROM public.phu_thu p WHERE ${surchargeAppliesSql('chuyen_xe.gio_xuat_ben')}),0) AS fee
  FROM public.chuyen_xe
    JOIN vehicle_types ON vt_vehicle=chuyen_xe.ma_xe
    JOIN fares ON fare_route=chuyen_xe.ma_tuyen AND fare_type=vt_type AND fare_amount IS NOT NULL
  WHERE chuyen_xe.trang_thai='Đã lên lịch' AND chuyen_xe.gio_xuat_ben${onSale}
    AND chuyen_xe.ma_tuyen IN(SELECT ma_tuyen FROM public.tuyen_duong WHERE trang_thai='Đang hoạt động')
), occupied AS (
  SELECT ma_chuyen AS trip,ma_ghe AS seat FROM public.ve WHERE trang_thai NOT IN ('Đã hủy','Đã đổi')
    AND ma_chuyen IN(SELECT ma_chuyen FROM public.chuyen_xe WHERE gio_xuat_ben>now())
), vouchers AS (
  SELECT ma_voucher AS code,loai_giam AS kind,gia_tri_giam::float8 AS value,don_toi_thieu::float8 AS minimum,dieu_kien AS terms
  FROM public.ma_giam_gia m WHERE (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN tu_ngay AND den_ngay
    AND (SELECT count(*) FROM public.ve v WHERE v.ma_khuyen_mai=m.ma_khuyen_mai AND v.trang_thai<>'Đã hủy')<gioi_han_luot ORDER BY ma_voucher
)
SELECT
  coalesce((SELECT json_agg(r ORDER BY r.id) FROM routes r),'[]') AS routes,
  coalesce((SELECT json_agg(v) FROM vehicles v),'[]') AS vehicles,
  coalesce((SELECT json_agg(t ORDER BY t.depart, t.id) FROM trips t),'[]') AS trips,
  coalesce((SELECT json_agg(o) FROM occupied o),'[]') AS occupied,
  coalesce((SELECT json_agg(m ORDER BY m.code) FROM vouchers m),'[]') AS vouchers`;

export async function GET() {
  try {
    const { rows: [catalogue] } = await db.query(catalogueSql);
    return Response.json(catalogue, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return errorResponse(e); }
}
