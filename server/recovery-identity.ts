import { ApiError, text } from './http';
import type { Pool, PoolClient } from 'pg';

export function recoveryIdentity(body: Record<string, unknown>) {
  const email = text(body.email, 200).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Email không hợp lệ.');
  const loginIdentifier = body.loginIdentifier === undefined ? null : text(body.loginIdentifier, 200).toLowerCase();
  return { email, loginIdentifier };
}

export async function recoveryIdentityError(client: Pool | PoolClient, loginIdentifier: string | null) {
  const account = loginIdentifier ? (await client.query('SELECT vai_tro FROM public.tai_khoan WHERE so_dien_thoai=$1 OR lower(email)=$1', [loginIdentifier])).rows[0] : undefined;
  const message = account?.vai_tro === 'Quản trị viên'
    ? 'Vui lòng nhập email đã được lưu trong thông tin tài khoản quản trị viên.'
    : account?.vai_tro === 'Khách hàng'
      ? 'Vui lòng nhập email đã dùng khi đăng ký tài khoản.'
      : 'Vui lòng nhập email đã được lưu trong thông tin tài khoản.';
  return new ApiError(message, 404);
}
