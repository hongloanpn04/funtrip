import { ApiError, text } from './http';

export function recoveryIdentity(body: Record<string, unknown>) {
  const email = text(body.email, 200).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Email không hợp lệ.');
  const loginIdentifier = body.loginIdentifier === undefined ? null : text(body.loginIdentifier, 200).toLowerCase();
  if (body.audience !== undefined && !['admin','customer'].includes(String(body.audience))) throw new ApiError('Loại tài khoản không hợp lệ.');
  const role = body.audience === 'admin' ? 'Quản trị viên' : 'Khách hàng';
  if (role === 'Khách hàng' && (!loginIdentifier || !/^0[0-9]{9}$/.test(loginIdentifier))) throw new ApiError('Vui lòng nhập số điện thoại đã đăng ký gồm 10 chữ số, bắt đầu bằng 0.');
  return { email, loginIdentifier, role };
}

export const recoveryAccountWhere = "lower(email)=$1 AND vai_tro=$3 AND ((vai_tro='Khách hàng' AND so_dien_thoai=$2) OR (vai_tro='Quản trị viên' AND ($2::text IS NULL OR lower(email)=$2 OR lower(ten_dang_nhap)=$2))) AND NOT da_khoa";

export function recoveryIdentityError(role: string) {
  const message = role === 'Quản trị viên'
    ? 'Vui lòng nhập email đã được lưu trong thông tin tài khoản quản trị viên.'
    : 'Vui lòng nhập email đã dùng khi đăng ký tài khoản.';
  return new ApiError(message, 404);
}
