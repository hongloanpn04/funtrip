// Gửi tin nhắn SMS.
// Dự án chưa tích hợp nhà mạng SMS thật, nên tạm thời chạy ở chế độ demo:
// mã OTP chỉ được in ra log của server (cửa sổ terminal chạy `npm run dev`).

import { OTP_MINUTES } from '@/lib/register-otp';

// Có hiện mã OTP demo trên giao diện không.
// Chỉ bật khi tự thêm OTP_DEMO_SHOW_CODE=true vào .env.local, và không bao giờ bật ở bản production.
export function otpDemoCodeVisible() {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return process.env.OTP_DEMO_SHOW_CODE === 'true';
}

// Bước 4: gửi mã OTP tới số điện thoại.
// Khi có nhà mạng SMS thật, chỉ cần thay phần thân hàm này bằng lời gọi API của nhà mạng.
export async function sendOtpSms(phone: string, code: string) {
  console.log(`[OTP demo] ${phone}: ${code} (hết hạn sau ${OTP_MINUTES} phút)`);
}
