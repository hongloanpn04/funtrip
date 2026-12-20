import { randomBytes, randomInt, createHash, createHmac } from 'node:crypto';
import { db } from './db';
import { hashPassword } from './auth';
import { ApiError, text } from './http';
import { PASSWORD_CODE_MINUTES } from '@/lib/password-recovery';
import { recoveryIdentity, recoveryIdentityError } from './recovery-identity';

const RESET_PROOF_MINUTES = 15;

export const emailRecoveryConfigured = () => !!(process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim());
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const codeHash = (email: string, phone: string, code: string, passwordHash: string) => 'reset:' + createHmac('sha256', passwordHash).update(email + '\0' + phone + '\0' + code).digest('hex');
const proofHash = (email: string, phone: string, proof: string, passwordHash: string) => 'reset-proof:' + createHmac('sha256', passwordHash).update(email + '\0' + phone + '\0' + proof).digest('hex');
const recoveryCode = (value: unknown) => {
  const code = text(value, 8);
  if (!/^\d{8}$/.test(code)) throw new ApiError('Vui lòng nhập mã xác nhận gồm 8 chữ số.');
  return code;
};

// Reuse the existing attempt log; prefixes keep recovery and login limits separate.
async function recordAttempt(email: string, ip: string, scope: 'verify' | 'send' = 'verify', limits = { email: 5, ip: 5 }) {
  const emailKey = `recovery:${scope}:email:` + digest(email), ipKey = `recovery:${scope}:ip:` + digest(ip);
  const keys = [emailKey, ipKey].sort();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const key of keys) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
    const counts = (await client.query("SELECT ip,count(*)::int AS n FROM public.thu_dang_nhap WHERE ip=ANY($1::text[]) AND thoi_diem>clock_timestamp()-interval '15 minutes' GROUP BY ip", [keys])).rows;
    if (counts.some(row => row.n >= (row.ip === emailKey ? limits.email : limits.ip))) throw new ApiError('Đã thử quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.', 429);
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
  const { email, loginIdentifier } = recoveryIdentity(body);
  if (!emailRecoveryConfigured()) throw new ApiError('Chức năng gửi email chưa được cấu hình. Vui lòng yêu cầu quản trị viên hỗ trợ.', 503);
  // Count failed lookups as well so repeatedly submitting unknown emails is rate limited.
  await recordAttempt(email, ip, 'send', { email: 3, ip: 10 });
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const account = (await client.query('SELECT ma_tai_khoan,mat_khau_hash,so_dien_thoai FROM public.tai_khoan WHERE lower(email)=$1 AND ($2::text IS NULL OR so_dien_thoai=$2 OR lower(email)=$2) AND NOT da_khoa FOR UPDATE', [email, loginIdentifier])).rows[0];
    if (!account?.mat_khau_hash) throw await recoveryIdentityError(client, loginIdentifier);
    const code = String(randomInt(0, 100000000)).padStart(8, '0');
    // These rows cannot authenticate as sessions: normal session hashes have no prefix.
    await client.query("DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1 AND (token_hash LIKE 'reset:%' OR token_hash LIKE 'reset-proof:%')", [account.ma_tai_khoan]);
    const saved = (await client.query("INSERT INTO public.phien_dang_nhap(token_hash,ma_tai_khoan,het_han) VALUES($1,$2,clock_timestamp()+$3::int*interval '1 minute') RETURNING het_han", [codeHash(email, account.so_dien_thoai, code, account.mat_khau_hash), account.ma_tai_khoan, PASSWORD_CODE_MINUTES])).rows[0];
    const expiresAt = new Date(saved.het_han).toISOString();
    await sendCode(email, code);
    await client.query('COMMIT');
    return { expiresAt, message: `Đã gửi mã xác nhận đến email đã đăng ký. Mã có hiệu lực ${PASSWORD_CODE_MINUTES} phút.` };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function verifyRecoveryCode(body: Record<string, unknown>, ip: string) {
  const { email, loginIdentifier } = recoveryIdentity(body), code = recoveryCode(body.code);
  await recordAttempt(email, ip);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const account = (await client.query('SELECT ma_tai_khoan,mat_khau_hash,so_dien_thoai FROM public.tai_khoan WHERE lower(email)=$1 AND ($2::text IS NULL OR so_dien_thoai=$2 OR lower(email)=$2) AND NOT da_khoa FOR UPDATE', [email, loginIdentifier])).rows[0];
    const token = account?.mat_khau_hash ? codeHash(email, account.so_dien_thoai, code, account.mat_khau_hash) : '';
    const saved = account ? (await client.query('SELECT 1 FROM public.phien_dang_nhap WHERE token_hash=$1 AND ma_tai_khoan=$2 AND het_han>clock_timestamp()', [token, account.ma_tai_khoan])).rowCount : 0;
    if (!saved) throw new ApiError('Mã xác nhận không đúng hoặc đã hết hạn. Vui lòng kiểm tra email hoặc gửi lại mã.');
    const resetToken = randomBytes(32).toString('hex');
    await client.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1', [token]);
    // The verified, one-use reset proof gives the user time to choose a password, but not indefinitely.
    const proof = (await client.query("INSERT INTO public.phien_dang_nhap(token_hash,ma_tai_khoan,het_han) VALUES($1,$2,clock_timestamp()+$3::int*interval '1 minute') RETURNING het_han", [proofHash(email, account.so_dien_thoai, resetToken, account.mat_khau_hash), account.ma_tai_khoan, RESET_PROOF_MINUTES])).rows[0];
    await client.query('COMMIT');
    return { resetToken, expiresAt: new Date(proof.het_han).toISOString() };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function confirmRecoveryCode(body: Record<string, unknown>, ip: string) {
  const { email, loginIdentifier } = recoveryIdentity(body), usingProof = body.resetToken !== undefined;
  const proof = usingProof ? text(body.resetToken, 64) : '';
  if (usingProof && !/^[0-9a-f]{64}$/.test(proof)) throw new ApiError('Phiên đặt lại mật khẩu không hợp lệ. Vui lòng nhận mã mới.', 410);
  const code = usingProof ? '' : recoveryCode(body.code);
  if (body.password !== body.confirmation) throw new ApiError('Mật khẩu nhập lại chưa khớp.');
  // Validate the new password before counting a code attempt.
  const password = await hashPassword(body.password as string);
  if (!usingProof) await recordAttempt(email, ip);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const account = (await client.query('SELECT ma_tai_khoan,mat_khau_hash,so_dien_thoai FROM public.tai_khoan WHERE lower(email)=$1 AND ($2::text IS NULL OR so_dien_thoai=$2 OR lower(email)=$2) AND NOT da_khoa FOR UPDATE', [email, loginIdentifier])).rows[0];
    const token = account?.mat_khau_hash ? (usingProof ? proofHash(email, account.so_dien_thoai, proof, account.mat_khau_hash) : codeHash(email, account.so_dien_thoai, code, account.mat_khau_hash)) : '';
    if (!account || !(await client.query('SELECT 1 FROM public.phien_dang_nhap WHERE token_hash=$1 AND ma_tai_khoan=$2 AND het_han>clock_timestamp()', [token, account.ma_tai_khoan])).rowCount) throw new ApiError(usingProof ? 'Phiên đặt lại mật khẩu không còn hợp lệ. Vui lòng nhận mã mới.' : 'Mã xác nhận không đúng hoặc đã hết hạn. Vui lòng kiểm tra email hoặc gửi lại mã.', usingProof ? 410 : 400);
    await client.query('UPDATE public.tai_khoan SET mat_khau_hash=$1 WHERE ma_tai_khoan=$2', [password, account.ma_tai_khoan]);
    await client.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1', [account.ma_tai_khoan]);
    await client.query('UPDATE public.yeu_cau_mat_khau SET da_xu_ly=true WHERE ma_tai_khoan=$1 AND NOT da_xu_ly', [account.ma_tai_khoan]);
    await client.query('COMMIT');
    return { message: 'Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.' };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
