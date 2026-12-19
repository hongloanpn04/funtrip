// Các con số dùng chung cho quy trình đăng ký bằng OTP (dùng ở cả giao diện và server).

export const OTP_MINUTES = 5;            // mã OTP có hiệu lực 5 phút
export const OTP_RESEND_SECONDS = 60;    // phải đợi 60 giây mới được gửi lại mã
export const OTP_MAX_WRONG = 5;          // nhập sai 5 lần thì phải gửi lại mã
export const REGISTER_TOKEN_MINUTES = 15; // sau khi xác thực OTP, có 15 phút để điền form đăng ký

// Bỏ mọi khoảng trắng trong số điện thoại, ví dụ '090 123 4567' -> '0901234567'.
export function normalizePhone(value: string) {
  return value.replace(/\s+/g, '');
}

// Số điện thoại hợp lệ: 10 chữ số, bắt đầu bằng 0 (giống quy tắc trong database).
export function isValidPhone(phone: string) {
  return /^0[0-9]{9}$/.test(phone);
}

// Email hợp lệ (cùng quy tắc với các form khác của dự án).
export function isValidEmail(email: string) {
  return /^\S+@\S+\.\S+$/.test(email);
}
