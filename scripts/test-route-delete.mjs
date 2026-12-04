import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname) && !process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Use a local server and PostgreSQL only.');
const { Pool } = require('pg'), db = new Pool(), tag = 'RD' + randomUUID().slice(0, 8), routeIds = [], tripIds = [], sessions = [];
let adminCookie, customerCookie;
async function session(role) {
  const user = (await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro=$1 AND NOT da_khoa LIMIT 1', [role])).rows[0];
  assert.ok(user);
  const token = randomBytes(32).toString('hex'), hash = createHash('sha256').update(token).digest('hex'); sessions.push(hash);
  await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '10 minutes')", [hash, user.ma_tai_khoan]);
  return 'funtrip_session=' + token;
}
async function api(path, method, body, expected, cookie = adminCookie) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const value = await response.json();
  if (expected !== null) assert.equal(response.status, expected, JSON.stringify(value));
  if (response.status === 201 && path === '/api/tuyen_duong') routeIds.push(value.ma_tuyen);
  if (response.status === 201 && path === '/api/chuyen_xe') tripIds.push(value.id);
  return { status: response.status, value };
}
const remove = (id, expected, cookie = adminCookie) => api('/api/tuyen_duong?id=' + encodeURIComponent(id), 'DELETE', undefined, expected, cookie);
async function route(suffix) {
  return (await api('/api/tuyen_duong', 'POST', { name: 'Tuyến thử xóa ' + suffix, from: 'Bến đi ' + tag + suffix, to: 'Bến đến ' + tag + suffix, distance: '100', duration: '120', status: 'Đang hoạt động' }, 201)).value.ma_tuyen;
}
async function price(id, type = 'Ghế ngồi', expected = 201) {
  return api('/api/admin/fares', 'POST', { section: 'base', entry: { route: id, vehicle: type, amount: '10000' } }, expected);
}
const count = async (table, key, id) => (await db.query('SELECT count(*)::int n FROM public.' + table + ' WHERE ' + key + '=$1', [id])).rows[0].n;
const trip = id => ({ route: id, vehicle: tag, driver: tag, depart: new Date(Date.now() + 30 * 86400000).toISOString(), arrive: new Date(Date.now() + 30 * 86400000 + 7200000).toISOString(), status: 'Đã lên lịch' });
try {
  adminCookie = await session('Quản trị viên'); customerCookie = await session('Khách hàng');
  const unused = await route('A');
  await price(unused); await price(unused, 'Limousine');
  await remove(unused, 401, ''); await remove(unused, 403, customerCookie);
  assert.equal(await count('gia_co_so', 'ma_tuyen', unused), 2);
  const deleted = await remove(unused, 200);
  assert.equal(deleted.value.deletedFares, 2);
  assert.equal(await count('tuyen_duong', 'ma_tuyen', unused), 0);
  assert.equal(await count('gia_co_so', 'ma_tuyen', unused), 0);
  await remove(unused, 404); await remove('', 400);
  assert.equal((await remove(await route('B'), 200)).value.deletedFares, 0);
  await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,'Tài xế thử','0901234567','E')", [tag]);
  await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho) VALUES($1,$2,'Ghế ngồi',10)", [tag, tag]);
  const used = await route('C'); await price(used);
  const scheduled = (await api('/api/chuyen_xe', 'POST', trip(used), 201)).value.id;
  const blocked = await remove(used, 409);
  assert.ok(blocked.value.message.includes(scheduled));
  assert.equal(await count('gia_co_so', 'ma_tuyen', used), 1);
  await db.query("UPDATE public.chuyen_xe SET trang_thai='Đã hủy' WHERE ma_chuyen=$1", [scheduled]);
  await remove(used, 409);
  const ticket = tag + 'VE';
  await db.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,trang_thai) VALUES($1,$2,'Khách thử','0901234567','01',10000,'Đã hủy')", [ticket, scheduled]);
  const tripBlocked = await api('/api/chuyen_xe?id=' + scheduled, 'DELETE', undefined, 409);
  assert.match(tripBlocked.value.message, /kể cả vé đã hủy/);
  assert.equal(await count('gia_co_so', 'ma_tuyen', used), 1);
  await db.query('DELETE FROM public.ve WHERE ma_ve=$1', [ticket]);
  await api('/api/chuyen_xe?id=' + scheduled, 'DELETE', undefined, 200);
  assert.equal((await remove(used, 200)).value.deletedFares, 1);
  const racing = await route('D'); await price(racing);
  const [newTrip, deleteRoute] = await Promise.all([api('/api/chuyen_xe', 'POST', trip(racing), null), remove(racing, null)]);
  assert.ok((newTrip.status === 201 && deleteRoute.status === 409) || (newTrip.status === 400 && deleteRoute.status === 200));
  assert.equal(await count('gia_co_so', 'ma_tuyen', racing), deleteRoute.status === 409 ? 1 : 0);
  for (let i = 0; i < 3; i++) {
    const pricing = await route('E' + i);
    const [savedFare, removedRoute] = await Promise.all([price(pricing, 'Ghế ngồi', null), remove(pricing, 200)]);
    assert.ok([201, 404].includes(savedFare.status));
    assert.equal(removedRoute.status, 200);
    assert.equal(await count('gia_co_so', 'ma_tuyen', pricing), 0);
  }
  console.log('PASS: admin-only deletion; unused route and all attached prices removed together; missing/invalid IDs; routes with scheduled/canceled trips blocked and prices preserved; trip ticket history protected; concurrent trip/fare creation cannot leave orphaned data.');
} finally {
  try {
    if (tripIds.length) { await db.query('DELETE FROM public.ve WHERE ma_chuyen=ANY($1::text[])', [tripIds]); await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [tripIds]); }
    if (routeIds.length) { await db.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=ANY($1::text[])', [routeIds]); await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [routeIds]); }
    await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1', [tag]);
    await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=$1', [tag]);
    if (sessions.length) await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=ANY($1::text[])', [sessions]);
  } finally { await db.end(); }
}
