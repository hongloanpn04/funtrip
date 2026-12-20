import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { db } from './db';
import { hashPassword } from './auth';
import { ApiError, text } from './http';
import { assertAccountPhone, lockContactPhone } from './customer-contact';

const MINUTES = 5;
export class RegistrationPhoneUsed extends ApiError {
  constructor() { super('Số điện thoại đã được đăng ký. Vui lòng quay lại đăng nhập.', 409); }
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const codeHash = (id: string, code: string, passwordHash: string) => createHmac('sha256', passwordHash).update(id + '\0' + code).digest('hex');
const challengeId = (value: unknown) => {
  const id = text(value, 36);
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)) throw new ApiError('Phiên đăng ký không hợp lệ. Vui lòng nhập lại thông tin.');
  return id;
};

async function available(client: PoolClient, username: string, email: string, phone: string, name: string, id: string) {
  if ((await client.query('SELECT 1 FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone])).rowCount) throw new RegistrationPhoneUsed();
  if ((await client.query('SELECT 1 FROM public.tai_khoan WHERE lower(ten_dang_nhap)=lower($1) OR lower(email)=$2', [username, email])).rowCount) throw new ApiError('Số điện thoại hoặc email đã được sử dụng.', 409);
  await assertAccountPhone(client, phone, name, id);
}

// These counters commit independently of delivery so failed sends cannot bypass the limits.
async function limitSend(email: string, ip: string) {
  const keys = ['register:email:' + digest(email), 'register:ip:' + digest(ip)];
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    for (const key of [...keys].sort()) await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
    const rows = (await c.query("SELECT ip,count(*)::int AS n FROM public.thu_dang_nhap WHERE ip=ANY($1::text[]) AND thoi_diem>clock_timestamp()-interval '15 minutes' GROUP BY ip", [keys])).rows;
    if (rows.some(row => row.n >= (row.ip === keys[0] ? 3 : 10))) throw new ApiError('Đã gửi mã quá nhiều lần. Vui lòng đợi 15 phút.', 429);
    await c.query('INSERT INTO public.thu_dang_nhap(ip) SELECT unnest($1::text[])', [keys]);
    await c.query('COMMIT');
  } catch (error) { await c.query('ROLLBACK'); throw error; }
  finally { c.release(); }
}

async function sendCode(email: string, code: string) {
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY!.trim(), 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { email: process.env.BREVO_SENDER_EMAIL!.trim(), name: process.env.BREVO_SENDER_NAME?.trim() || 'Funtrip' }, to: [{ email }], subject: 'Mã xác nhận đăng ký Funtrip', textContent: `Mã OTP đăng ký tài khoản Funtrip: ${code}\nMã có hiệu lực ${MINUTES} phút, chỉ dùng một lần. Không chia sẻ mã với người khác. Nếu không đăng ký tài khoản, bạn có thể bỏ qua email này.` }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Delivery failed');
  } catch { throw new ApiError('Chưa gửi được OTP qua email. Vui lòng thử lại sau.', 502); }
}

export async function requestRegistration(body: Record<string, unknown>, ip: string) {
  if (!process.env.BREVO_API_KEY?.trim() || !process.env.BREVO_SENDER_EMAIL?.trim()) throw new ApiError('Chức năng gửi OTP qua email chưa được cấu hình. Vui lòng liên hệ quản trị viên.', 503);
  const resend = body.action === 'resend';
  const previous = resend ? (await db.query('SELECT * FROM public.dang_ky_otp WHERE id=$1', [challengeId(body.challengeId)])).rows[0] : null;
  if (resend && !previous) throw new ApiError('Phiên đăng ký đã kết thúc. Vui lòng nhập lại thông tin.', 410);
  const name = previous?.name ?? text(body.name);
  const phone = previous?.phone ?? text(body.phone, 10), email = previous?.email ?? text(body.email).toLowerCase();
  const username = phone;
  if (!/^0[0-9]{9}$/.test(phone) || !/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Số điện thoại hoặc email không hợp lệ.');
  if (!resend && body.password !== body.confirmation) throw new ApiError('Mật khẩu nhập lại chưa khớp.');
  const passwordHash = previous?.password_hash ?? await hashPassword(body.password as string);
  await limitSend(email, ip);
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['registration:' + email]);
    const pending = (await c.query('SELECT *, sent_at>clock_timestamp()-interval \'60 seconds\' AS cooling FROM public.dang_ky_otp WHERE email=$1 FOR UPDATE', [email])).rows[0];
    if (resend && pending?.id !== previous.id) throw new ApiError('Mã đã được thay thế. Vui lòng nhập lại thông tin.', 410);
    if (pending?.cooling) throw new ApiError('Vui lòng đợi 60 giây trước khi gửi lại OTP.', 429);
    const id = randomUUID(), code = String(randomInt(0, 1000000)).padStart(6, '0');
    await available(c, username, email, phone, name, id);
    await c.query('DELETE FROM public.dang_ky_otp WHERE email=$1 OR expires_at<clock_timestamp()-interval \'1 day\'', [email]);
    const saved = (await c.query(`INSERT INTO public.dang_ky_otp(id,username,name,phone,email,password_hash,code_hash,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '5 minutes') RETURNING expires_at`, [id, username, name, phone, email, passwordHash, codeHash(id, code, passwordHash)])).rows[0];
    await sendCode(email, code);
    await c.query('COMMIT');
    return { challengeId: id, email, expiresAt: saved.expires_at, resendAfterSeconds: 60, message: `Đã gửi OTP đến ${email}. Mã có hiệu lực ${MINUTES} phút.` };
  } catch (error) { await c.query('ROLLBACK'); throw error; }
  finally { c.release(); }
}

export async function confirmRegistration(body: Record<string, unknown>) {
  const id = challengeId(body.challengeId), code = text(body.code, 6);
  if (!/^\d{6}$/.test(code)) throw new ApiError('Vui lòng nhập OTP gồm 6 chữ số.');
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const pending = (await c.query('SELECT *, expires_at>clock_timestamp() AS valid FROM public.dang_ky_otp WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!pending || !pending.valid) throw new ApiError('OTP đã hết hạn hoặc phiên đăng ký đã kết thúc. Vui lòng gửi lại mã.', 410);
    if (pending.attempts >= 5) throw new ApiError('Bạn đã nhập sai OTP 5 lần. Vui lòng gửi lại mã.', 429);
    if (pending.code_hash !== codeHash(id, code, pending.password_hash)) {
      await c.query('UPDATE public.dang_ky_otp SET attempts=attempts+1 WHERE id=$1', [id]);
      await c.query('COMMIT');
      throw new ApiError('OTP không đúng. Vui lòng kiểm tra lại email.');
    }
    const accountId = 'TK-' + randomUUID();
    await lockContactPhone(c, pending.phone);
    await available(c, pending.phone, pending.email, pending.phone, pending.name, accountId);
    await c.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,email,mat_khau_hash) VALUES($1,$2,$3,'Khách hàng',$4,$5,$6)", [accountId, pending.name, pending.phone, pending.phone, pending.email, pending.password_hash]);
    await c.query('DELETE FROM public.dang_ky_otp WHERE id=$1', [id]);
    await c.query('COMMIT');
    return accountId;
  } catch (error) { await c.query('ROLLBACK'); throw error; }
  finally { c.release(); }
}
