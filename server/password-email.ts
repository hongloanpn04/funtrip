import { randomInt, createHash, createHmac } from 'node:crypto';
import { db } from './db';
import { hashPassword } from './auth';
import { ApiError, text } from './http';
import { PASSWORD_CODE_MINUTES } from '@/lib/password-recovery';

export const emailRecoveryConfigured = () => !!(process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim());
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const codeHash = (email: string, code: string, passwordHash: string) => 'reset:' + createHmac('sha256', passwordHash).update(email + '\0' + code).digest('hex');
const normalizeEmail = (value: unknown) => {
  const email = text(value, 200).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Email không hợp lệ.');
  return email;
};

// Reuse the existing attempt log; prefixes keep recovery and login limits separate.
async function recordAttempt(kind: 'send' | 'verify', email: string, ip: string) {
  const keys = ['email:' + digest(email), 'ip:' + digest(ip)].map(key => 'recovery:' + kind + ':' + key).sort();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const key of keys) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
    const counts = (await client.query("SELECT ip,count(*)::int AS n FROM public.thu_dang_nhap WHERE ip=ANY($1::text[]) AND thoi_diem>clock_timestamp()-interval '15 minutes' GROUP BY ip", [keys])).rows;
    const limit = kind === 'send' ? 3 : 5;
    if (counts.some(row => row.n >= limit)) throw new ApiError('Đã thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.', 429);
    if (kind === 'send' && (await client.query("SELECT 1 FROM public.thu_dang_nhap WHERE ip=$1 AND thoi_diem>clock_timestamp()-interval '60 seconds' LIMIT 1", ['recovery:send:email:' + digest(email)])).rowCount) throw new ApiError('Vui lòng đợi 60 giây trước khi gửi lại mã.', 429);
    await client.query('INSERT INTO public.thu_dang_nhap(ip) SELECT unnest($1::text[])', [keys]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

async function sendCode(email: string, code: string) {
  let response: Response;
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': process.env.BREVO_API_KEY!.trim(), 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { email: process.env.BREVO_SENDER_EMAIL!.trim(), name: process.env.BREVO_SENDER_NAME?.trim() || 'Funtrip' }, to: [{ email }],
        subject: 'Mã đặt lại mật khẩu Funtrip', textContent: `Mã xác nhận đặt lại mật khẩu Funtrip của bạn: ${code}\nMã có hiệu lực ${PASSWORD_CODE_MINUTES} phút và chỉ dùng một lần. Không chia sẻ mã với người khác. Nếu không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua email này.` }),
      signal: AbortSignal.timeout(10000),
    });
  } catch { throw new ApiError('Chưa gửi được email. Vui lòng thử lại sau hoặc yêu cầu quản trị viên hỗ trợ.', 502); }
  // Never log provider responses: they may contain recipient details or credentials.
  if (!response.ok) throw new ApiError('Chưa gửi được email. Vui lòng thử lại sau hoặc yêu cầu quản trị viên hỗ trợ.', 502);
}

export async function sendRecoveryCode(body: Record<string, unknown>, ip: string) {
  const email = normalizeEmail(body.email);
  if (!emailRecoveryConfigured()) throw new ApiError('Chức năng gửi email chưa được cấu hình. Vui lòng yêu cầu quản trị viên hỗ trợ.', 503);
  await recordAttempt('send', email, ip);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const account = (await client.query('SELECT ma_tai_khoan,mat_khau_hash FROM public.tai_khoan WHERE lower(email)=$1 AND NOT da_khoa FOR UPDATE', [email])).rows[0];
    if (account?.mat_khau_hash) {
      const code = String(randomInt(0, 100000000)).padStart(8, '0');
      // These rows cannot authenticate as sessions: normal session hashes have no prefix.
      await client.query("DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset:%'", [account.ma_tai_khoan]);
      await client.query("INSERT INTO public.phien_dang_nhap(token_hash,ma_tai_khoan,het_han) VALUES($1,$2,clock_timestamp()+$3::int*interval '1 minute')", [codeHash(email, code, account.mat_khau_hash), account.ma_tai_khoan, PASSWORD_CODE_MINUTES]);
      await sendCode(email, code);
    }
    await client.query('COMMIT');
    return { message: `Nếu email đã đăng ký và tài khoản đang hoạt động, mã xác nhận sẽ được gửi đến email đó. Mã có hiệu lực ${PASSWORD_CODE_MINUTES} phút.` };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function confirmRecoveryCode(body: Record<string, unknown>, ip: string) {
  const email = normalizeEmail(body.email), code = text(body.code, 8);
  if (!/^\d{8}$/.test(code)) throw new ApiError('Vui lòng nhập mã xác nhận gồm 8 chữ số.');
  if (body.password !== body.confirmation) throw new ApiError('Mật khẩu nhập lại chưa khớp.');
  // Validate the new password before counting a code attempt.
  const password = await hashPassword(body.password as string);
  await recordAttempt('verify', email, ip);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const account = (await client.query('SELECT ma_tai_khoan,mat_khau_hash FROM public.tai_khoan WHERE lower(email)=$1 AND NOT da_khoa FOR UPDATE', [email])).rows[0];
    const token = account?.mat_khau_hash ? codeHash(email, code, account.mat_khau_hash) : '';
    if (!account || !(await client.query('SELECT 1 FROM public.phien_dang_nhap WHERE token_hash=$1 AND ma_tai_khoan=$2 AND het_han>clock_timestamp()', [token, account.ma_tai_khoan])).rowCount) throw new ApiError('Mã xác nhận không đúng hoặc đã hết hạn. Vui lòng kiểm tra email hoặc gửi lại mã.');
    await client.query('UPDATE public.tai_khoan SET mat_khau_hash=$1 WHERE ma_tai_khoan=$2', [password, account.ma_tai_khoan]);
    await client.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1', [account.ma_tai_khoan]);
    await client.query('UPDATE public.yeu_cau_mat_khau SET da_xu_ly=true WHERE ma_tai_khoan=$1 AND NOT da_xu_ly', [account.ma_tai_khoan]);
    await client.query('COMMIT');
    return { message: 'Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.' };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
