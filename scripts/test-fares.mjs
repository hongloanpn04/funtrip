import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname), 'Run fare tests against a local server only.');
assert.ok(!process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Run fare tests against the local PostgreSQL database only.');
const { Pool } = require('pg');
const db = new Pool();
const tag = Date.now().toString();
const routeIds = 'ABCDEF'.split('').map(suffix => 'FR' + tag + suffix);
const tripIds = ['FT' + tag + 'A', 'FT' + tag + 'B', 'FT' + tag + 'D'];
const vehicleId = 'FV' + tag;
const token = randomBytes(32).toString('hex');
const tokenHash = createHash('sha256').update(token).digest('hex');
const cookie = 'funtrip_session=' + token;
const fare = (route, amount = 160000, vehicle = 'Giường nằm') => ({ section: 'base', entry: { id: '', route, vehicle, amount } });

async function request(path, body, method = 'POST', expected = 200, auth = cookie) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { cookie: auth } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const value = await response.json();
  if (expected !== null) assert.equal(response.status, expected, path + ': ' + JSON.stringify(value));
  return { status: response.status, value };
}
const save = (body, expected = 201, method = 'POST') => request('/api/admin/fares', body, method, expected);
const catalogue = async () => (await request('/api/catalogue', undefined, 'GET')).value;
const quote = async trip => (await request('/api/bookings', { action: 'quote', trip, seats: ['A01'] })).value;

try {
  const admin = (await db.query("SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa LIMIT 1")).rows[0];
  const driver = (await db.query("SELECT ma_tai_xe FROM public.tai_xe WHERE trang_thai='Đang hoạt động' LIMIT 1")).rows[0];
  assert.ok(admin && driver, 'Need an active local administrator and driver.');
  await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '15 minutes')", [tokenHash, admin.ma_tai_khoan]);
  const stations = ['A', 'B', 'C', 'D', 'E', 'F'].map(letter => 'Bến kiểm tra ' + tag + letter);
  const endpoints = [[stations[0], stations[1]], [stations[1], stations[0]], ['  ' + stations[0].toUpperCase() + '  ', stations[1].toLowerCase()], [stations[2], stations[3]], [stations[4], stations[5]], [stations[5], stations[4]]];
  for (let i = 0; i < routeIds.length; i++) {
    await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,100,120)', [routeIds[i], endpoints[i].join(' - '), ...endpoints[i]]);
  }
  await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,'Giường nằm',8,2)", [vehicleId, 'TEST-' + tag]);
  for (let i = 0; i < tripIds.length; i++) {
    await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,$2,$3,$4,now()+interval '14 days',now()+interval '14 days 2 hours')", [tripIds[i], routeIds[[0, 1, 3][i]], vehicleId, driver.ma_tai_xe]);
  }
  assert.equal((await catalogue()).trips.some(trip => tripIds.includes(trip.id)), false, 'Unpriced trips stay hidden.');
  await request('/api/admin/fares', fare(routeIds[0]), 'POST', 401, '');
  const first = await save(fare(routeIds[0]));
  assert.match(first.value.id, /^G[0-9]{3,}$/, 'New base fares have short sequential codes.');
  for (const route of routeIds.slice(0, 3)) {
    const duplicate = await save(fare(route), 409);
    assert.match(duplicate.value.message, /cả hai chiều/);
  }
  const priced = await catalogue();
  for (const id of tripIds.slice(0, 2)) {
    assert.equal(priced.trips.find(trip => trip.id === id)?.base, 160000, 'Both directions share the displayed fare.');
    assert.equal((await quote(id)).base, 160000, 'Both directions share the server quote.');
  }
  assert.equal(priced.trips.some(trip => trip.id === tripIds[2]), false);
  await save(fare(routeIds[0], 300000, 'Limousine'));
  const unrelated = await save(fare(routeIds[3], 90000));
  await save({ ...fare(routeIds[1]), entry: { ...fare(routeIds[1]).entry, id: unrelated.value.id } }, 409, 'PUT');
  assert.equal(Number((await db.query('SELECT so_tien FROM public.gia_co_so WHERE ma_gia=$1', [unrelated.value.id])).rows[0].so_tien), 90000, 'Rejected edits preserve the original price.');
  const simultaneous = await Promise.all([save(fare(routeIds[4], 110000), null), save(fare(routeIds[5], 220000), null)]);
  assert.deepEqual(simultaneous.map(result => result.status).sort(), [201, 409]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.gia_co_so WHERE ma_tuyen=ANY($1::text[])', [routeIds.slice(4)])).rows[0].n, 1);
  const differentPairs = await Promise.all([save(fare(routeIds[0], 99000, 'Ghế ngồi')), save(fare(routeIds[3], 98000, 'Limousine'))]);
  assert.equal(new Set(differentPairs.map(result => result.value.id)).size, 2);
  for (const result of differentPairs) assert.match(result.value.id, /^G[0-9]{3,}$/);
  await save({ section: 'base', entry: { id: first.value.id, route: routeIds[0], vehicle: 'Giường nằm', amount: 170000 } }, 200, 'PUT');
  assert.equal((await quote(tripIds[1])).base, 170000);
  const legacyId = 'FL' + tag;
  await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,so_tien) VALUES($1,$2,'Giường nằm',2000)", [legacyId, routeIds[1]]);
  await save({ section: 'base', entry: { id: first.value.id, route: routeIds[0], vehicle: 'Giường nằm', amount: 175000 } }, 200, 'PUT');
  assert.equal((await quote(tripIds[0])).base, 175000);
  assert.equal((await quote(tripIds[1])).base, 2000, 'Legacy prices are not silently overwritten.');
  assert.equal((await catalogue()).trips.find(trip => trip.id === tripIds[1]).base, 2000);
  const migration = await readFile('database/normalize-base-fare-codes.sql', 'utf8');
  const body = migration.slice(migration.indexOf('LOCK TABLE'), migration.lastIndexOf('COMMIT;'));
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const longCode = 'G-' + randomBytes(12).toString('hex');
    await client.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$2,'Giường nằm','ZZ99',123456)", [longCode, routeIds[0]]);
    const fields = 'ma_tuyen,loai_xe,pham_vi_ghe,so_tien::text';
    const before = (await client.query('SELECT '+fields+' FROM public.gia_co_so ORDER BY ma_tuyen,loai_xe,pham_vi_ghe')).rows;
    await client.query(body);
    assert.deepEqual((await client.query('SELECT '+fields+' FROM public.gia_co_so ORDER BY ma_tuyen,loai_xe,pham_vi_ghe')).rows,before,'Renaming codes preserves every route, vehicle, seat scope and amount.');
    const normalized = (await client.query("SELECT ma_gia FROM public.gia_co_so WHERE ma_tuyen=$1 AND pham_vi_ghe='ZZ99'",[routeIds[0]])).rows[0].ma_gia;
    assert.match(normalized,/^G[0-9]{3,}$/);
    await client.query(body);
    assert.equal((await client.query("SELECT ma_gia FROM public.gia_co_so WHERE ma_tuyen=$1 AND pham_vi_ghe='ZZ99'",[routeIds[0]])).rows[0].ma_gia,normalized,'Code migration is idempotent.');
  } finally { await client.query('ROLLBACK'); client.release(); }
  console.log('PASS: short sequential fare codes; concurrent codes unique across route pairs; idempotent UUID-code migration preserves amounts and routes; unpriced trips hidden; duplicate/reversed/renamed routes blocked; separate vehicle types allowed; edits preserved; shared catalogue and quotes; legacy prices unchanged.');
} finally {
  try {
    await db.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=ANY($1::text[])', [routeIds]);
    await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [tripIds]);
    await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1', [vehicleId]);
    await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [routeIds]);
  } finally {
    await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1', [tokenHash]);
    await db.end();
  }
}
