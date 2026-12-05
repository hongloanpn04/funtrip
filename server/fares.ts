import { db } from './db';
import { ApiError } from './http';
import { duplicateBaseFareMessage, farePairKey } from '@/lib/fare-routes';
import { nextCode } from './codes';

export async function saveBaseFare(id: string, routeId: string, vehicle: string, price: number, editing: boolean) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    // Match parent-deletion lock order and serialize sequential code allocation.
    await client.query('LOCK TABLE public.tuyen_duong,public.gia_co_so IN SHARE ROW EXCLUSIVE MODE');
    if (!editing) id = await nextCode(client, 'baseFares');
    const route = (await client.query('SELECT diem_di,diem_den FROM public.tuyen_duong WHERE ma_tuyen=$1 FOR SHARE', [routeId])).rows[0];
    if (!route) throw new ApiError('Tuyến đường không tồn tại.', 404);
    // Different route IDs and opposite directions must share the same lock.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [vehicle + ':' + farePairKey(route.diem_di, route.diem_den)]);
    const previous = editing
      ? (await client.query('SELECT ma_tuyen,loai_xe FROM public.gia_co_so WHERE ma_gia=$1 FOR UPDATE', [id])).rows[0]
      : undefined;
    if (editing && !previous) throw new ApiError('Cấu hình không còn tồn tại.', 404);
    // Existing prices can still be edited without deleting legacy configurations.
    if (!previous || previous.ma_tuyen !== routeId || previous.loai_xe !== vehicle) {
      const duplicate = await client.query(
        `SELECT g.ma_gia FROM public.gia_co_so g JOIN public.tuyen_duong r USING(ma_tuyen)
         WHERE g.loai_xe=$1 AND g.ma_gia<>$2 AND (
           (lower(btrim(r.diem_di))=lower(btrim($3)) AND lower(btrim(r.diem_den))=lower(btrim($4))) OR
           (lower(btrim(r.diem_di))=lower(btrim($4)) AND lower(btrim(r.diem_den))=lower(btrim($3)))
         ) LIMIT 1`, [vehicle, id, route.diem_di, route.diem_den]);
      if (duplicate.rowCount) throw new ApiError(duplicateBaseFareMessage, 409);
    }
    if (editing) {
      await client.query("UPDATE public.gia_co_so SET ma_tuyen=$2,loai_xe=$3,pham_vi_ghe='Tất cả',so_tien=$4 WHERE ma_gia=$1", [id, routeId, vehicle, price]);
    } else {
      await client.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$2,$3,'Tất cả',$4)", [id, routeId, vehicle, price]);
    }
    await client.query('COMMIT');
    return id;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
