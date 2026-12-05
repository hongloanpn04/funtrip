import { isWeekendSurcharge, WEEKEND_SURCHARGE } from '@/lib/surcharges';
import { db } from './db';
import { ApiError } from './http';

// Only trusted SQL expressions are passed here; all departure dates use Vietnam time.
export function surchargeAppliesSql(departure: string) {
  const localDeparture = `(${departure} AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
  return `((lower(btrim(p.loai_phu_thu))='cuối tuần' AND extract(isodow FROM ${localDeparture}) IN (5,6,7))
    OR (lower(btrim(p.loai_phu_thu))<>'cuối tuần' AND ${localDeparture}::date BETWEEN p.tu_ngay AND p.den_ngay))`;
}
export async function saveSurcharge(id: string, kind: string, start: string, end: string, price: number, editing: boolean) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.phu_thu IN SHARE ROW EXCLUSIVE MODE');
    const previous = editing ? (await client.query('SELECT loai_phu_thu FROM public.phu_thu WHERE ma_phu_thu=$1', [id])).rows[0] : undefined;
    if (editing && !previous) throw new ApiError('Cấu hình không còn tồn tại.', 404);
    if (previous && isWeekendSurcharge(previous.loai_phu_thu) && !isWeekendSurcharge(kind)) throw new ApiError('Cấu hình cuối tuần áp dụng hằng tuần. Nhập mức 0 đồng để tắt phụ thu.');
    if (isWeekendSurcharge(kind)) {
      const existing = await client.query("SELECT ma_phu_thu FROM public.phu_thu WHERE lower(btrim(loai_phu_thu))='cuối tuần'");
      if (existing.rowCount && (!previous || !isWeekendSurcharge(previous.loai_phu_thu))) throw new ApiError('Phụ thu cuối tuần đã có. Vui lòng sửa cấu hình cuối tuần hiện tại.', 409);
      // One weekly policy, including legacy rows referenced by booked tickets. Ticket snapshots stay unchanged.
      if (existing.rowCount) await client.query("UPDATE public.phu_thu SET loai_phu_thu=$1,so_tien=$2 WHERE lower(btrim(loai_phu_thu))='cuối tuần'", [WEEKEND_SURCHARGE, price]);
      else if (editing) await client.query('UPDATE public.phu_thu SET loai_phu_thu=$2,so_tien=$3 WHERE ma_phu_thu=$1', [id, WEEKEND_SURCHARGE, price]);
      else await client.query("INSERT INTO public.phu_thu(ma_phu_thu,loai_phu_thu,tu_ngay,den_ngay,so_tien) VALUES($1,$2,'2000-01-01','9999-12-31',$3)", [id, WEEKEND_SURCHARGE, price]);
    } else {
      if (editing) await client.query('UPDATE public.phu_thu SET loai_phu_thu=$2,tu_ngay=$3,den_ngay=$4,so_tien=$5 WHERE ma_phu_thu=$1', [id, kind, start, end, price]);
      else await client.query('INSERT INTO public.phu_thu(ma_phu_thu,loai_phu_thu,tu_ngay,den_ngay,so_tien) VALUES($1,$2,$3,$4,$5)', [id, kind, start, end, price]);
    }
    await client.query('COMMIT');
    return id;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
