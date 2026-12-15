import { ApiError } from './http';

// Login accepts a username, email or phone in one field. A username shaped like an email or
// another person's phone would make that field ambiguous, so only one's own phone is allowed.
export function assertLoginName(username: string, phone: string) {
  if (username.includes('@')) throw new ApiError('Tên đăng nhập không được chứa ký tự @.');
  if (/^0[0-9]{9}$/.test(username) && username !== phone) throw new ApiError('Tên đăng nhập dạng số điện thoại phải trùng số điện thoại của tài khoản.');
}
