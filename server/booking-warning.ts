import type { PoolClient } from 'pg';
import type { SameDayBooking } from '@/lib/booking-warning';

export async function sameDayBookings(client: PoolClient, customer: string, trip: string): Promise<SameDayBooking[]> {
  const { rows } = await client.query(`
    SELECT c.ma_chuyen AS trip,r.diem_di AS "from",r.diem_den AS "to",c.gio_xuat_ben AS departure,
      array_agg(v.ma_ve ORDER BY v.ma_ve) AS tickets,array_agg(v.ma_ghe ORDER BY v.ma_ve) AS seats
    FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen
    JOIN public.tuyen_duong r ON r.ma_tuyen=c.ma_tuyen
    WHERE v.ma_khach_hang=$1 AND v.trang_thai IN ('Chờ thanh toán','Đã thanh toán','Đã lên xe')
      AND c.trang_thai<>'Đã hủy'
      AND (c.gio_xuat_ben AT TIME ZONE 'Asia/Ho_Chi_Minh')::date=(
        SELECT (gio_xuat_ben AT TIME ZONE 'Asia/Ho_Chi_Minh')::date FROM public.chuyen_xe WHERE ma_chuyen=$2
      )
      AND (v.trang_thai<>'Chờ thanh toán' OR NOT EXISTS (
        SELECT 1 FROM public.thanh_toan p WHERE p.ma_ve=v.ma_ve AND p.trang_thai<>'Đã thanh toán'
          AND p.tao_luc+interval '10 minutes'<=clock_timestamp()
      ))
    GROUP BY c.ma_chuyen,r.ma_tuyen ORDER BY c.gio_xuat_ben,c.ma_chuyen
  `, [customer, trip]);
  return rows;
}
