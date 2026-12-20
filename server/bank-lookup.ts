import { createHash } from 'node:crypto';
import { db } from './db';
import { ApiError, text } from './http';
import { refundBanks } from '@/lib/refund-banks';

type Bank = { bin: string; code: string; name: string };
let directory: { banks: Bank[]; expires: number } | undefined;
let token: { value: string; expires: number } | undefined;
const names = new Map<string, { name: string; expires: number }>();
export const bankLookupConfigured = () => !!(
  (process.env.CASSO_APP_ID?.trim() && process.env.CASSO_APP_SECRET?.trim()) ||
  (process.env.VIETQR_CLIENT_ID?.trim() && process.env.VIETQR_API_KEY?.trim())
);

export async function bankDirectory(): Promise<Bank[]> {
  if (directory && directory.expires > Date.now()) return directory.banks;
  try {
    const response = await fetch('https://api.vietqr.io/v3/banks', { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    const body = await response.json();
    if (!response.ok || body.code !== '00' || !Array.isArray(body.data)) throw Error('Bank directory unavailable');
    const banks: Bank[] = [], seen = new Set<string>();
    for (const value of body.data) {
      if (!value || !/^\d{6}$/.test(String(value.bin)) || seen.has(String(value.bin)) || typeof value.code !== 'string' || typeof value.shortName !== 'string') continue;
      seen.add(String(value.bin));banks.push({ bin: String(value.bin), code: value.code, name: value.shortName });
    }
    if (!banks.length) throw Error('Empty bank directory');
    banks.sort((a,b) => a.name.localeCompare(b.name, 'vi'));
    directory = { banks, expires: Date.now() + 86400000 };
    return banks;
  } catch {
    // A temporary directory outage must not remove the existing bank selector.
    const banks = directory?.banks ?? [...refundBanks];
    directory = { banks, expires: Date.now() + 60000 };
    return banks;
  }
}

async function accessToken() {
  if (token && token.expires > Date.now()) return token.value;
  const response = await fetch('https://openapi.casso.vn/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ app_id: process.env.CASSO_APP_ID!.trim(), app_secret: process.env.CASSO_APP_SECRET!.trim() }),
  });
  const body = await response.json();
  if (!response.ok || typeof body.access_token !== 'string') throw new ApiError('Dịch vụ tra cứu chưa được cấp quyền. Vui lòng liên hệ quản trị viên.', 503);
  token = { value: body.access_token, expires: Date.now() + Math.max(1, Math.min(Number(body.expires_in) || 900, 900) - 30) * 1000 };
  return token.value;
}

async function limitLookup(actor: string) {
  const key = 'bank-lookup:' + createHash('sha256').update(actor).digest('hex'), c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
    const row = (await c.query("SELECT count(*)::int n FROM public.thu_dang_nhap WHERE ip=$1 AND thoi_diem>clock_timestamp()-interval '15 minutes'", [key])).rows[0];
    if (row.n >= 30) throw new ApiError('Đã tra cứu quá nhiều lần. Vui lòng thử lại sau 15 phút.', 429);
    await c.query('INSERT INTO public.thu_dang_nhap(ip) VALUES($1)', [key]);
    await c.query('COMMIT');
  } catch (error) { await c.query('ROLLBACK');throw error; } finally { c.release(); }
}

export async function lookupBankAccount(body: Record<string, unknown>, actor: string) {
  const bankBin = text(body.bankBin, 6), accountNumber = text(body.accountNumber, 19);
  if (!/^\d{6}$/.test(bankBin) || !/^\d{6,19}$/.test(accountNumber)) throw new ApiError('Chọn ngân hàng và nhập số tài khoản gồm 6–19 chữ số.');
  if (!bankLookupConfigured()) throw new ApiError('Chưa cấu hình dịch vụ tra cứu tên chủ tài khoản.', 503);
  if (!(await bankDirectory()).some(bank => bank.bin === bankBin)) throw new ApiError('Ngân hàng không hợp lệ.');
  const key = createHash('sha256').update(bankBin + ':' + accountNumber).digest('hex'), cached = names.get(key);
  if (cached && cached.expires > Date.now()) return { bankBin, accountNumber, accountName: cached.name };
  await limitLookup(actor);
  try {
    const modern = !!(process.env.CASSO_APP_ID?.trim() && process.env.CASSO_APP_SECRET?.trim());
    const headers: Record<string,string> = { 'Content-Type': 'application/json' };
    if (modern) headers.Authorization = 'Bearer ' + await accessToken();
    else { headers['x-client-id'] = process.env.VIETQR_CLIENT_ID!.trim();headers['x-api-key'] = process.env.VIETQR_API_KEY!.trim(); }
    const response = await fetch(modern ? 'https://openapi.casso.vn/paykit/v1/lookup' : 'https://api.vietqr.io/v2/lookup', {
      method: 'POST', headers, body: JSON.stringify({ bin: Number(bankBin), accountNumber }), signal: AbortSignal.timeout(8000), cache: 'no-store',
    });
    const data = await response.json();
    if (response.status === 401) token = undefined;
    if ([401,403].includes(response.status)) throw new ApiError('Dịch vụ tra cứu chưa được cấp quyền. Vui lòng liên hệ quản trị viên.', 503);
    if (response.status === 429) throw new ApiError('Dịch vụ tra cứu đã hết lượt hoặc đang bận. Vui lòng thử lại sau.', 503);
    const name = typeof data.data?.accountName === 'string' ? data.data.accountName.trim() : '';
    if (!response.ok || data.code !== '00' || !name || name.length > 80 || /[*•…]/.test(name)) throw new ApiError('Không tra được đầy đủ tên chủ tài khoản. Vui lòng kiểm tra ngân hàng, số tài khoản hoặc thử lại sau.', 422);
    if (names.size >= 500) names.clear();
    names.set(key, { name, expires: Date.now() + 300000 });
    return { bankBin, accountNumber, accountName: name };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Provider responses can contain account details; never log or return them.
    throw new ApiError('Chưa kết nối được dịch vụ tra cứu. Vui lòng thử lại.', 502);
  }
}
