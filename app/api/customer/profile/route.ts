import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { ApiError, errorResponse, text } from '@/server/http';
import { assertAccountPhone, lockContactPhone, syncAccountPhone } from '@/server/customer-contact';

export async function PUT(request: Request) {
  try {
    const user = await requireUser(request);
    if (user.role !== 'Khách hàng') throw new ApiError('Chức năng dành cho tài khoản khách hàng.', 403);
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('Dữ liệu nhập không hợp lệ.');
    const name = text(body.name), phone = text(body.phone, 10), email = text(body.email).toLowerCase();
    if (!/^0[0-9]{9}$/.test(phone)) throw new ApiError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Email không hợp lệ.');
    const client = await db.connect();
    try {
    await client.query('BEGIN');
    await lockContactPhone(client, phone);
    const previous = (await client.query("SELECT ho_ten AS name,so_dien_thoai AS phone FROM public.tai_khoan WHERE ma_tai_khoan=$1 AND vai_tro='Khách hàng' AND NOT da_khoa FOR UPDATE", [user.id])).rows[0];
    if (!previous) throw new ApiError('Tài khoản không còn hoạt động. Vui lòng đăng nhập lại.', 401);
    await assertAccountPhone(client, phone, name, user.id);
    const { rows } = await client.query(
      `UPDATE public.tai_khoan SET ho_ten=$2,so_dien_thoai=$3,email=$4
       WHERE ma_tai_khoan=$1 AND vai_tro='Khách hàng' AND NOT da_khoa
       RETURNING ma_tai_khoan AS id,ho_ten AS name,so_dien_thoai AS phone,email,ten_dang_nhap AS username,vai_tro AS role`,
      [user.id, name, phone, email],
    );
    if (!rows.length) throw new ApiError('Tài khoản không còn hoạt động. Vui lòng đăng nhập lại.', 401);
    await syncAccountPhone(client, user.id, previous, phone);
    await client.query('COMMIT');
    return Response.json({ user: rows[0], message: 'Đã lưu thông tin cá nhân.' });
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } catch (error) {
    const issue = error as { code?: string; constraint?: string };
    if (issue.code === '23505') return Response.json({
      message: issue.constraint === 'uq_email' ? 'Email đã được tài khoản khác sử dụng.' : 'Số điện thoại đã được tài khoản khác sử dụng.',
    }, { status: 409 });
    return errorResponse(error);
  }
}
