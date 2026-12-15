import { adminHandler } from '@/server/auth';
import { db } from '@/server/db';
import { ApiError, text } from '@/server/http';
import { quote } from '@/server/tickets';

export const POST = adminHandler(async request => {
  const body = await request.json();
  const trip = text(body.trip, 20), seat = text(body.seat, 10);
  const client = await db.connect();
  try {
    const occupied = await client.query("SELECT 1 FROM public.ve WHERE ma_chuyen=$1 AND ma_ghe=$2 AND trang_thai NOT IN ('Đã hủy','Đã đổi') LIMIT 1", [trip, seat]);
    if (occupied.rowCount) throw new ApiError('Ghế đã được đặt. Vui lòng chọn ghế khác.', 409);
    return Response.json(await quote(client, trip, seat, String(body.voucher ?? '').trim()));
  } finally { client.release(); }
});
