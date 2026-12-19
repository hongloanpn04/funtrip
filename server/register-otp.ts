import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { db } from './db';
import { hashPassword, createSession } from './auth';
import { ApiError } from './http';
import { lockContactPhone, assertAccountPhone } from './customer-contact';
import { sendOtpSms, otpDemoCodeVisible } from './sms';
import {
  OTP_MINUTES, OTP_RESEND_SECONDS, OTP_MAX_WRONG, REGISTER_TOKEN_MINUTES,
  normalizePhone, isValidPhone, isValidEmail,
} from '@/lib/register-otp';

// Lỗi gắn với một ô trong form (để giao diện hiện lỗi ngay dưới ô đó).
// code: mã riêng cho vài trường hợp đặc biệt, ví dụ 'PHONE_REGISTERED', 'OTP_REQUIRED'.
export class RegisterError extends ApiError {
  constructor(message: string, public field = '', status = 400, public code = '') {
    super(message, status);
  }
}

const OTP_INVALID_MESSAGE = 'Mã OTP sai hoặc đã hết hạn';

// Dữ liệu gửi lên từ trình duyệt.
interface RequestBody {
  [key: string]: unknown;
}

// Băm chuỗi bằng SHA-256 (không lưu mã OTP hay token gốc vào database).
function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

// Lấy chuỗi đã bỏ khoảng trắng hai đầu (không phải chuỗi thì coi như rỗng).
function textOf(value: unknown) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim();
}

// Bước 2: chuẩn hóa và kiểm tra số điện thoại.
function checkPhone(value: unknown) {
  const phone = normalizePhone(typeof value === 'string' ? value : '');
  if (!phone) {
    throw new RegisterError('Vui lòng nhập số điện thoại.', 'phone');
  }
  if (!isValidPhone(phone)) {
    throw new RegisterError('Số điện thoại không hợp lệ (gồm 10 chữ số, bắt đầu bằng 0).', 'phone');
  }
  return phone;
}

// Chống spam: ghi lại mỗi lần thử vào bảng thu_dang_nhap có sẵn và chặn khi vượt giới hạn trong 15 phút.
async function recordAttempt(scope: string, phone: string, ip: string, phoneLimit: number, ipLimit: number) {
  const phoneKey = 'register:' + scope + ':phone:' + sha256(phone);
  const ipKey = 'register:' + scope + ':ip:' + sha256(ip);
  const result = await db.query(
    "SELECT ip,count(*)::int AS n FROM public.thu_dang_nhap WHERE ip=ANY($1::text[]) AND thoi_diem>now()-interval '15 minutes' GROUP BY ip",
    [[phoneKey, ipKey]],
  );
  for (const row of result.rows) {
    const limit = row.ip === phoneKey ? phoneLimit : ipLimit;
    if (row.n >= limit) {
      throw new ApiError('Bạn đã thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.', 429);
    }
  }
  await db.query('INSERT INTO public.thu_dang_nhap(ip) VALUES($1),($2)', [phoneKey, ipKey]);
}

// ===== Bước 2–4: kiểm tra số điện thoại rồi gửi mã OTP =====
export async function sendRegisterOtp(body: RequestBody, ip: string) {
  // Bước 2: kiểm tra định dạng số điện thoại.
  const phone = checkPhone(body.phone);

  // Bước 3: số điện thoại đã có tài khoản thì dừng quy trình.
  const existing = await db.query('SELECT 1 FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone]);
  if (existing.rowCount) {
    throw new RegisterError('Số điện thoại đã được đăng ký', 'phone', 409, 'PHONE_REGISTERED');
  }

  // Chống spam: tối đa 5 lần gửi mỗi số, 20 lần mỗi địa chỉ IP trong 15 phút.
  await recordAttempt('send', phone, ip, 5, 20);

  // Chưa hết thời gian chờ gửi lại thì báo số giây còn phải đợi.
  const waiting = await db.query(
    'SELECT ceil(extract(epoch FROM gui_luc + $2::int * interval \'1 second\' - now()))::int AS seconds FROM public.otp_dang_ky WHERE so_dien_thoai=$1 AND NOT da_dung',
    [phone, OTP_RESEND_SECONDS],
  );
  const secondsLeft = waiting.rows[0]?.seconds ?? 0;
  if (secondsLeft > 0) {
    throw new RegisterError(`Vui lòng đợi ${secondsLeft} giây rồi gửi lại mã.`, 'code', 429);
  }

  // Bước 4: tạo mã 6 chữ số, lưu bản băm (ghi đè mã cũ nên mã cũ hết hiệu lực ngay).
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await db.query(
    `INSERT INTO public.otp_dang_ky(so_dien_thoai,ma_hash,het_han,gui_luc,so_lan_sai,token_hash,token_het_han,da_dung)
     VALUES($1,$2,now()+$3::int*interval '1 minute',now(),0,NULL,NULL,false)
     ON CONFLICT (so_dien_thoai) DO UPDATE SET
       ma_hash=EXCLUDED.ma_hash, het_han=EXCLUDED.het_han, gui_luc=EXCLUDED.gui_luc,
       so_lan_sai=0, token_hash=NULL, token_het_han=NULL, da_dung=false`,
    [phone, sha256(phone + ':' + code), OTP_MINUTES],
  );
  await sendOtpSms(phone, code);

  let demoCode: string | null = null;
  if (otpDemoCodeVisible()) {
    demoCode = code;
  }
  return {
    phone,
    message: `Đã gửi mã OTP đến số ${phone}. Mã có hiệu lực ${OTP_MINUTES} phút.`,
    resendAfterSeconds: OTP_RESEND_SECONDS,
    demoCode,
  };
}

// ===== Bước 6: kiểm tra mã OTP =====
export async function verifyRegisterOtp(body: RequestBody, ip: string) {
  const phone = checkPhone(body.phone);
  const code = textOf(body.code);
  if (!/^\d{6}$/.test(code)) {
    throw new RegisterError('Vui lòng nhập mã OTP gồm 6 chữ số.', 'code');
  }
  // Chống dò mã: tối đa 10 lần thử mỗi số, 30 lần mỗi địa chỉ IP trong 15 phút.
  await recordAttempt('verify', phone, ip, 10, 30);

  const client = await db.connect();
  let token = '';
  try {
    await client.query('BEGIN');
    const result = await client.query(
      'SELECT ma_hash, het_han>now() AS con_han, so_lan_sai, da_dung FROM public.otp_dang_ky WHERE so_dien_thoai=$1 FOR UPDATE',
      [phone],
    );
    const row = result.rows[0];
    let valid = false;
    if (row && row.con_han && !row.da_dung && row.so_lan_sai < OTP_MAX_WRONG) {
      valid = row.ma_hash === sha256(phone + ':' + code);
      if (!valid) {
        // Nhập sai: tăng số lần sai (quá 5 lần thì mã này bị khóa, phải gửi lại mã).
        await client.query('UPDATE public.otp_dang_ky SET so_lan_sai=so_lan_sai+1 WHERE so_dien_thoai=$1', [phone]);
      }
    }
    if (valid) {
      // Đúng mã: mã OTP hết hiệu lực, cấp token để hoàn tất form đăng ký (bước 7–9).
      token = randomBytes(32).toString('hex');
      await client.query(
        "UPDATE public.otp_dang_ky SET het_han=now(), token_hash=$2, token_het_han=now()+$3::int*interval '1 minute' WHERE so_dien_thoai=$1",
        [phone, sha256(token), REGISTER_TOKEN_MINUTES],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (!token) {
    throw new RegisterError(OTP_INVALID_MESSAGE, 'code');
  }
  return { phone, token, message: 'Xác thực số điện thoại thành công.' };
}

// ===== Bước 8–9: kiểm tra thông tin và tạo tài khoản =====
export async function registerAccount(body: RequestBody) {
  const phone = checkPhone(body.phone);
  const token = textOf(body.token);
  const name = textOf(body.name).replace(/\s+/g, ' ');
  const email = textOf(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmation = typeof body.confirmation === 'string' ? body.confirmation : '';

  // Bước 8: kiểm tra lại từng ô ở phía server.
  if (!name) {
    throw new RegisterError('Vui lòng nhập họ tên.', 'name');
  }
  if (name.length > 200) {
    throw new RegisterError('Họ tên tối đa 200 ký tự.', 'name');
  }
  if (!email) {
    throw new RegisterError('Vui lòng nhập email.', 'email');
  }
  if (email.length > 200 || !isValidEmail(email)) {
    throw new RegisterError('Email không đúng định dạng.', 'email');
  }
  if (!password) {
    throw new RegisterError('Vui lòng nhập mật khẩu.', 'password');
  }
  if (password.length < 8 || password.length > 128) {
    throw new RegisterError('Mật khẩu phải có từ 8 đến 128 ký tự.', 'password');
  }
  if (!confirmation) {
    throw new RegisterError('Vui lòng nhập lại mật khẩu.', 'confirmation');
  }
  if (password !== confirmation) {
    throw new RegisterError('Mật khẩu nhập lại chưa khớp.', 'confirmation');
  }

  // Mã hóa mật khẩu bằng scrypt (giống cơ chế hiện có) trước khi mở transaction.
  const hash = await hashPassword(password);
  const id = 'TK-' + randomUUID();

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await lockContactPhone(client, phone);

    // Bước 9: số điện thoại phải vừa qua xác thực OTP (token còn hạn, chưa dùng).
    const otp = await client.query(
      'SELECT token_hash, token_het_han>now() AS con_han, da_dung FROM public.otp_dang_ky WHERE so_dien_thoai=$1 FOR UPDATE',
      [phone],
    );
    const row = otp.rows[0];
    if (!row || !token || row.da_dung || !row.con_han || row.token_hash !== sha256(token)) {
      throw new RegisterError('Phiên xác thực số điện thoại đã hết hạn hoặc không hợp lệ. Vui lòng xác thực lại mã OTP.', '', 400, 'OTP_REQUIRED');
    }

    // Kiểm tra lại số điện thoại và email chưa bị tài khoản khác dùng.
    const phoneUsed = await client.query('SELECT 1 FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone]);
    if (phoneUsed.rowCount) {
      throw new RegisterError('Số điện thoại đã được đăng ký', 'phone', 409, 'PHONE_REGISTERED');
    }
    const emailUsed = await client.query('SELECT 1 FROM public.tai_khoan WHERE lower(email)=$1', [email]);
    if (emailUsed.rowCount) {
      throw new RegisterError('Email đã được sử dụng bởi tài khoản khác.', 'email', 409);
    }

    // Số điện thoại đã có trên vé dưới tên người khác thì báo lỗi ở ô họ tên.
    try {
      await assertAccountPhone(client, phone, name, id);
    } catch (error) {
      if (error instanceof ApiError) {
        throw new RegisterError(error.message, 'name', 409);
      }
      throw error;
    }

    // Lưu tài khoản (vai trò Khách hàng, không có tên đăng nhập) và đánh dấu OTP đã dùng.
    await client.query(
      "INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,email,mat_khau_hash) VALUES($1,$2,$3,'Khách hàng',NULL,$4,$5)",
      [id, name, phone, email, hash],
    );
    await client.query('UPDATE public.otp_dang_ky SET da_dung=true WHERE so_dien_thoai=$1', [phone]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  // Tự động đăng nhập cho khách (tạo cookie phiên).
  await createSession(id);
  return { role: 'Khách hàng', message: 'Đăng ký tài khoản thành công' };
}
