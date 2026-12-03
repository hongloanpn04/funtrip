import { requireUser } from './auth';
import { db } from './db';
import { ApiError } from './http';
export async function requirePaymentAccess(request: Request, id: string) {
  const user = await requireUser(request);
  const ticket = (await db.query('SELECT ma_khach_hang FROM public.ve WHERE ma_ve=$1', [id])).rows[0];
  if (!ticket) throw new ApiError('Không tìm thấy vé.', 404);
  if (user.role !== 'Quản trị viên' && ticket.ma_khach_hang !== user.id) throw new ApiError('Không có quyền xem thanh toán của vé này.', 403);
}
