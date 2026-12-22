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
  const ticket = tag + 'VE';
  await db.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_khach_hang,ma_ghe,gia_co_so_chot,trang_thai) VALUES($1,$2,(SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Khách hàng' AND NOT da_khoa LIMIT 1),'01',10000,'Đã hủy')", [ticket, scheduled]);
  const blocked = await remove(used, 409);
  assert.ok(blocked.value.message.includes(scheduled));
  assert.equal(await count('gia_co_so', 'ma_tuyen', used), 1);
  await db.query("UPDATE public.chuyen_xe SET trang_thai='Đã hủy' WHERE ma_chuyen=$1", [scheduled]);
  await remove(used, 409);
  for (const status of ['Chờ thanh toán', 'Đã thanh toán', 'Đã lên xe', 'Đã hủy']) {
    await db.query('UPDATE public.ve SET trang_thai=$2 WHERE ma_ve=$1', [ticket, status]);
    for (const path of ['/api/tuyen_duong?id=' + used, '/api/tai_xe?id=' + tag, '/api/phuong_tien?id=' + tag, '/api/chuyen_xe?id=' + scheduled]) {
      const protectedRecord = await api(path, 'DELETE', undefined, 409);
      assert.ok(protectedRecord.value.message.includes(ticket));
    }
  }
  const tripBlocked = await api('/api/chuyen_xe?id=' + scheduled, 'DELETE', undefined, 409);
  assert.match(tripBlocked.value.message, /kể cả vé đã hủy/);
  assert.equal(await count('gia_co_so', 'ma_tuyen', used), 1);
  await db.query('DELETE FROM public.ve WHERE ma_ve=$1', [ticket]);
  await api('/api/chuyen_xe?id=' + scheduled, 'DELETE', undefined, 200);
  assert.equal((await remove(used, 200)).value.deletedFares, 1);
  for (const kind of ['drivers', 'vehicles']) {
    const suffix = kind === 'drivers' ? 'F' : 'G', resource = tag + suffix, parentRoute = await route(suffix);
    await price(parentRoute);
    await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,'Tài xế thử','0901234567','E')", [resource]);
    await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho) VALUES($1,$2,'Ghế ngồi',10)", [resource, resource]);
    for (let i = 0; i < 2; i++) {
      const childId = resource + i; tripIds.push(childId);
      await db.query('INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien,trang_thai) VALUES($1,$2,$3,$3,$4,$5,$6)', [childId, parentRoute, resource, new Date(Date.now() + (40 + i) * 86400000), new Date(Date.now() + (40 + i) * 86400000 + 7200000), i ? 'Đã hủy' : 'Đã lên lịch']);
    }
    const cascade = await api((kind === 'drivers' ? '/api/tai_xe' : '/api/phuong_tien') + '?id=' + resource, 'DELETE', undefined, 200);
    assert.equal(cascade.value.deletedTrips, 2);
    assert.equal(cascade.value.deletedFares, 0);
    assert.equal(await count('chuyen_xe', 'ma_tuyen', parentRoute), 0);
    assert.equal(await count('gia_co_so', 'ma_tuyen', parentRoute), 1, 'Shared route pricing is preserved.');
    assert.equal(await count(kind === 'drivers' ? 'phuong_tien' : 'tai_xe', kind === 'drivers' ? 'ma_xe' : 'ma_tai_xe', resource), 1);
  }
  const racing = await route('D'); await price(racing);
  const [newTrip, deleteRoute] = await Promise.all([api('/api/chuyen_xe', 'POST', trip(racing), null), remove(racing, null)]);
  assert.ok([201, 400].includes(newTrip.status));
  assert.equal(deleteRoute.status, 200);
  assert.equal(await count('gia_co_so', 'ma_tuyen', racing), 0);
  assert.equal(await count('chuyen_xe', 'ma_tuyen', racing), 0);
  for (let i = 0; i < 3; i++) {
    const pricing = await route('E' + i);
    const [savedFare, removedRoute] = await Promise.all([price(pricing, 'Ghế ngồi', null), remove(pricing, 200)]);
    assert.ok([201, 404].includes(savedFare.status));
    assert.equal(removedRoute.status, 200);
    assert.equal(await count('gia_co_so', 'ma_tuyen', pricing), 0);
  }
  const bookingRoute = await route('H'); await price(bookingRoute);
  const bookingTrip = (await api('/api/chuyen_xe', 'POST', { ...trip(bookingRoute), depart: new Date(Date.now() + 180 * 86400000).toISOString(), arrive: new Date(Date.now() + 180 * 86400000 + 7200000).toISOString() }, 201)).value.id;
  const quoted = (await api('/api/bookings', 'POST', { action: 'quote', trip: bookingTrip, seats: ['01'] }, 200, customerCookie)).value;
  const history = (await api('/api/customer/tickets', 'GET', undefined, 200, customerCookie)).value.tickets;
  const [order, deleting] = await Promise.all([
    api('/api/bookings', 'POST', { action: 'book', trip: bookingTrip, seats: ['01'], expectedTotal: quoted.total, acknowledgedTickets: history.map(ticket => ticket.id) }, null, customerCookie),
    remove(bookingRoute, null),
  ]);
  assert.ok((order.status === 201 && deleting.status === 409) || (order.status === 400 && deleting.status === 200));
  assert.equal(await count('ve', 'ma_chuyen', bookingTrip), order.status === 201 ? 1 : 0);
  assert.equal(await count('tuyen_duong', 'ma_tuyen', bookingRoute), order.status === 201 ? 1 : 0);
  console.log('PASS: admin-only deletion; routes/prices and empty descendant trips removed atomically; driver/vehicle cascades preserve shared routes and pricing; any order status blocks all four parent deletions; concurrent trip/fare creation and booking-vs-delete races preserve order integrity.');
} finally {
  try {
    if (tripIds.length) {
      await db.query('DELETE FROM public.thanh_toan WHERE ma_ve IN (SELECT ma_ve FROM public.ve WHERE ma_chuyen=ANY($1::text[]))', [tripIds]);
      await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve IN (SELECT ma_ve FROM public.ve WHERE ma_chuyen=ANY($1::text[]))', [tripIds]);
      await db.query('DELETE FROM public.ve WHERE ma_chuyen=ANY($1::text[])', [tripIds]);
      await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [tripIds]);
    }
    if (routeIds.length) { await db.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=ANY($1::text[])', [routeIds]); await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [routeIds]); }
    await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=ANY($1::text[])', [[tag, tag + 'F', tag + 'G']]);
    await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=ANY($1::text[])', [[tag, tag + 'F', tag + 'G']]);
    if (sessions.length) await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=ANY($1::text[])', [sessions]);
  } finally { await db.end(); }
}
