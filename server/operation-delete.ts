import { db } from './db';
import { ApiError } from './http';

const entities = {
  routes: { table: 'tuyen_duong', key: 'ma_tuyen', label: 'Tuyến' },
  drivers: { table: 'tai_xe', key: 'ma_tai_xe', label: 'Tài xế' },
  vehicles: { table: 'phuong_tien', key: 'ma_xe', label: 'Xe' },
  trips: { table: 'chuyen_xe', key: 'ma_chuyen', label: 'Chuyến' },
};

export async function deleteOperation(kind: keyof typeof entities, id: string) {
  if (!id || id.length > 20) throw new ApiError('Mã không hợp lệ.');
  const entity = entities[kind], client = await db.connect();
  try {
    await client.query('BEGIN');
    // Use the same order as schedule/booking writes, so an order cannot arrive between the check and deletion.
    await client.query('LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve IN SHARE ROW EXCLUSIVE MODE');
    const parent = await client.query(`SELECT ${entity.key} FROM public.${entity.table} WHERE ${entity.key}=$1 FOR UPDATE`, [id]);
    if (!parent.rowCount) throw new ApiError('Bản ghi không còn tồn tại.', 404);
    const trips = (await client.query(`SELECT ma_chuyen FROM public.chuyen_xe WHERE ${entity.key}=$1 ORDER BY ma_chuyen`, [id])).rows.map(row => row.ma_chuyen as string);
    const order = (await client.query('SELECT ma_ve,ma_chuyen FROM public.ve WHERE ma_chuyen=ANY($1::text[]) ORDER BY ma_ve LIMIT 1', [trips])).rows[0];
    if (order) throw new ApiError(`${entity.label} ${id} đã có đơn đặt vé ${order.ma_ve} trên chuyến ${order.ma_chuyen} (kể cả vé đã hủy). Không thể xóa để giữ lịch sử đặt vé.`, 409);
    const removedTrips = await client.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [trips]);
    const removedFares = kind === 'routes' ? await client.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=$1', [id]) : null;
    if (kind !== 'trips') await client.query(`DELETE FROM public.${entity.table} WHERE ${entity.key}=$1`, [id]);
    await client.query('COMMIT');
    return { id, deletedTrips: removedTrips.rowCount ?? 0, deletedFares: removedFares?.rowCount ?? 0 };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
