import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomInt, randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname), 'Use a local test server.');
assert.ok(!process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Use local PostgreSQL only.');
const { Pool } = require('pg'), db = new Pool();
const tag = 'WD' + randomUUID().slice(0, 8), accounts = [], cookies = [];
const tripIds = Array.from({ length: 6 }, (_, i) => tag + i);
const phone = () => '08' + String(randomInt(0, 100000000)).padStart(8, '0');
const shiftDay = (date, count) => new Date(Date.parse(date + 'T12:00:00Z') + count * 86400000).toISOString().slice(0, 10);
const day = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
async function post(path, body, cookie = '', expected = 200) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const data = await response.json();
  if (expected !== null) assert.equal(response.status, expected, path + ': ' + JSON.stringify(data));
  return { data, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function book(trip, seats, cookie, expected, acknowledgedTickets) {
  const quote = (await post('/api/bookings', { action: 'quote', trip, seats }, cookie)).data;
  return post('/api/bookings', { action: 'book', trip, seats, expectedTotal: quote.total, acknowledgedTickets }, cookie, expected);
}
const acknowledged = result => result.data.conflicts.flatMap(conflict => conflict.tickets);
async function ticketCount() { return (await db.query('SELECT count(*)::int n FROM public.ve WHERE ma_khach_hang=ANY($1::text[])', [accounts])).rows[0].n; }

try {
  for (let i = 0; i < 2; i++) {
    const username = tag + i;
    const result = await post('/api/auth/register', { username, name: 'Khách thử cảnh báo', phone: phone(), email: username + '@example.test', password: 'WarningTest123!' }, '', 201);
    accounts.push((await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE ten_dang_nhap=$1', [username])).rows[0].ma_tai_khoan);
    cookies.push(result.cookie);
  }
  await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,100,60)', [tag, 'Tuyến thử cảnh báo', 'Bến thử đi ' + tag, 'Bến thử đến ' + tag]);
  await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,'Tài xế thử',$2,'E')", [tag, phone()]);
  await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,'Ghế ngồi',10,1)", [tag, tag]);
  await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$1,'Ghế ngồi','Tất cả',10000)", [tag]);
  const departures = [day + 'T15:00:00+07:00', day + 'T19:00:00+07:00', shiftDay(day, 1) + 'T00:30:00+07:00', day + 'T00:30:00+07:00', shiftDay(day, 2) + 'T09:00:00+07:00', shiftDay(day, 2) + 'T15:00:00+07:00'];
  for (let i = 0; i < tripIds.length; i++) await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,$2,$2,$2,$3,$4)", [tripIds[i], tag, departures[i], new Date(Date.parse(departures[i]) + 3600000)]);
  const unauth = await post('/api/bookings', { action: 'book', trip: tripIds[0], seats: ['01'] }, '', 401);
  assert.ok(!unauth.data.conflicts);
  const first = (await book(tripIds[0], ['01', '02'], cookies[0], 201)).data.tickets;
  const before = await ticketCount();
  const warning = await book(tripIds[1], ['01'], cookies[0], 409);
  assert.equal(warning.data.code, 'SAME_DAY_BOOKING');
  assert.equal(warning.data.conflicts.length, 1, 'Multiple seats on one trip are grouped.');
  assert.deepEqual(warning.data.conflicts[0].tickets.sort(), first.map(t => t.id).sort());
  assert.equal(Date.parse(warning.data.conflicts[0].departure), Date.parse(departures[0]));
  assert.equal(await ticketCount(), before, 'Warning creates no ticket or seat hold.');
  assert.equal((await db.query('SELECT count(*)::int n FROM public.thanh_toan p JOIN public.ve v ON v.ma_ve=p.ma_ve WHERE v.ma_khach_hang=$1', [accounts[0]])).rows[0].n, 2);
  assert.equal((await db.query('SELECT count(*)::int n FROM public.nhat_ky_ve n JOIN public.ve v ON v.ma_ve=n.ma_ve WHERE v.ma_khach_hang=$1', [accounts[0]])).rows[0].n, 2);
  await book(tripIds[1], ['02'], cookies[1], 201); // Another account's tickets do not produce a warning.
  await book(tripIds[2], ['01'], cookies[0], 201); // Same UTC date, next date in Vietnam.
  const midnightWarning = await book(tripIds[3], ['01'], cookies[0], 409); // Previous UTC date, same date in Vietnam.
  assert.deepEqual(acknowledged(midnightWarning).sort(), first.map(t => t.id).sort());
  const early = (await book(tripIds[3], ['01'], cookies[0], 201, acknowledged(midnightWarning))).data.tickets[0];
  const changed = await book(tripIds[1], ['01'], cookies[0], 409, acknowledged(warning));
  assert.ok(acknowledged(changed).includes(early.id), 'A newly booked ticket requires another acknowledgement.');
  const continued = (await book(tripIds[1], ['01'], cookies[0], 201, acknowledged(changed))).data.tickets[0];
  await db.query("UPDATE public.ve SET trang_thai=CASE WHEN ma_ve=$1 THEN 'Đã thanh toán' WHEN ma_ve=$2 THEN 'Đã hủy' ELSE 'Đã lên xe' END WHERE ma_ve=ANY($3::text[])", [first[0].id, first[1].id, [first[0].id, first[1].id, continued.id]]);
  await db.query("UPDATE public.thanh_toan SET tao_luc=clock_timestamp()-interval '11 minutes' WHERE ma_ve=$1", [early.id]);
  const filtered = await book(tripIds[0], ['03'], cookies[0], 409);
  assert.deepEqual(acknowledged(filtered).sort(), [first[0].id, continued.id].sort(), 'Paid and boarded tickets count; canceled and expired tickets do not.');
  await db.query("UPDATE public.ve SET trang_thai='Đã thanh toán' WHERE ma_ve=$1", [early.id]);
  await db.query("UPDATE public.chuyen_xe SET trang_thai='Đã hủy' WHERE ma_chuyen=$1", [tripIds[3]]);
  const canceledTrip = await book(tripIds[0], ['03'], cookies[0], 409);
  assert.ok(!acknowledged(canceledTrip).includes(early.id));
  await db.query("UPDATE public.ve SET trang_thai='Đã hủy' WHERE ma_khach_hang=$1", [accounts[1]]);
  await book(tripIds[0], ['04'], cookies[1], 201, []); // Only canceled tickets: no confirmation required.
  const simultaneous = await Promise.all([book(tripIds[4], ['01'], cookies[0], null), book(tripIds[5], ['01'], cookies[0], null)]);
  assert.deepEqual(simultaneous.map(r => r.status).sort(), [201, 409]);
  const stopped = simultaneous.find(r => r.status === 409), nextTrip = tripIds[simultaneous[0].status === 409 ? 4 : 5];
  assert.equal(stopped.data.code, 'SAME_DAY_BOOKING');
  await book(nextTrip, ['01'], cookies[0], 201, acknowledged(stopped));
  console.log('PASS: same-day reminder with original trip/time; pending/paid/boarded tickets; Vietnam date boundaries; ownership; grouped seats; no booking on warning; explicit continuation; fresh warning after new conflict; canceled/expired exclusions; concurrent bookings. No money transferred.');
} finally {
  try {
    if (accounts.length) {
      const tickets = (await db.query('SELECT ma_ve FROM public.ve WHERE ma_khach_hang=ANY($1::text[])', [accounts])).rows.map(t => t.ma_ve);
      if (tickets.length) {
        await db.query('DELETE FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])', [tickets]);
        await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve=ANY($1::text[])', [tickets]);
        await db.query('DELETE FROM public.ve WHERE ma_ve=ANY($1::text[])', [tickets]);
      }
      await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])', [accounts]);
      await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])', [accounts]);
    }
    await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [tripIds]);
    await db.query('DELETE FROM public.gia_co_so WHERE ma_gia=$1', [tag]);
    await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1', [tag]);
    await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=$1', [tag]);
    await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=$1', [tag]);
  } finally { await db.end(); }
}
