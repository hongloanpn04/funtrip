import { ApiError, text } from './http';

export function recoveryIdentity(body: Record<string, unknown>) {
  const phone = text(body.phone, 10), email = text(body.email, 200).toLowerCase();
  if (!/^0[0-9]{9}$/.test(phone)) throw new ApiError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Email không hợp lệ.');
  return { phone, email };
}

export const recoveryIdentityMismatch = 'Số điện thoại và email không khớp với cùng một tài khoản đang hoạt động. Vui lòng kiểm tra lại.';
