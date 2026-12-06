import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { errorResponse } from '@/server/http';

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const { rows } = await db.query(`
      SELECT min(btrim(r.diem_di)) AS "from",min(btrim(r.diem_den)) AS "to",
        count(DISTINCT c.ma_chuyen)::int AS count
      FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen
      JOIN public.tuyen_duong r ON r.ma_tuyen=c.ma_tuyen
      WHERE v.ma_khach_hang=$1 AND v.trang_thai='Đã lên xe'
      GROUP BY lower(btrim(r.diem_di)),lower(btrim(r.diem_den))
      ORDER BY count DESC,max(coalesce(v.thoi_diem_soat,c.gio_xuat_ben)) DESC,
        min(btrim(r.diem_di)),min(btrim(r.diem_den))
      LIMIT 3
      `, [user.id]);
    return Response.json({ routes: rows }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return errorResponse(error); }
}
