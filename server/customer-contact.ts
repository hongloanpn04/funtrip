import type { PoolClient } from 'pg';
import { ApiError } from './http';

export async function lockContactPhone(client: PoolClient, phone: string) {
  // Ticket issuance already holds this lock. Take it before phone/account locks in every contact writer.
  await client.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,73))', [phone]);
}

export async function assertAccountPhone(client: PoolClient, phone: string, accountId: string) {
  const owners = await client.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone]);
  if (owners.rows.some(row => row.ma_tai_khoan !== accountId)) throw new ApiError('Số điện thoại đã được tài khoản khác sử dụng, kể cả tài khoản quản trị viên.', 409);
}

// Administrator sales must select a registered, active customer. Never assign old guest tickets by phone.
export async function ticketCustomer(client: PoolClient, phone: string) {
  await lockContactPhone(client, phone);
  const account = (await client.query("SELECT ma_tai_khoan AS id,ho_ten AS name,so_dien_thoai AS phone FROM public.tai_khoan WHERE so_dien_thoai=$1 AND vai_tro='Khách hàng' AND NOT da_khoa FOR SHARE", [phone])).rows[0];
  if (!account) throw new ApiError('Vui lòng chọn tài khoản khách hàng đang hoạt động. Khách chưa có tài khoản cần tạo tài khoản trước khi đặt vé.', 409);
  return account as {id: string; name: string; phone: string};
}
