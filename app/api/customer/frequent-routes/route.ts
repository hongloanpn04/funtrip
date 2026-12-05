import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { errorResponse } from '@/server/http';

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const { rows } = await db.query(`
      SELECT min(btrim(r.diem_di)) AS "from",min(btrim(r.diem_den)) AS "to",
        count(DISTINCT CASE WHEN p.id IS NULL THEN 'ticket:' || v.ma_ve
          ELSE 'booking:' || c.ma_chuyen || ':' || p.tao_luc::text END)::int AS count
      FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen
      JOIN public.tuyen_duong r ON r.ma_tuyen=c.ma_tuyen
      LEFT JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve
      WHERE v.ma_khach_hang=$1 AND v.trang_thai<>'Đã hủy'
        AND (v.trang_thai<>'Chờ thanh toán' OR p.tao_luc>now()-interval '10 minutes')
      GROUP BY lower(btrim(r.diem_di)),lower(btrim(r.diem_den))
      ORDER BY count DESC,max(coalesce(p.tao_luc,v.ngay_dat::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')) DESC,
        min(btrim(r.diem_di)),min(btrim(r.diem_den))
      LIMIT 5`, [user.id]);
    return Response.json({ routes: rows }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return errorResponse(error); }
}
