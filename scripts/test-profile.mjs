import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomInt, randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname), 'Use a local test server.');
assert.ok(!process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Use local PostgreSQL only.');
const { Pool } = require('pg'), db = new Pool(), accounts = [], cookies = [], extraTicketIds = [];
const tag = randomUUID().slice(0, 8), phone = () => '09' + String(randomInt(0, 100000000)).padStart(8, '0');
async function api(path, body, cookie = '', expected = 200, method = 'POST', extraHeaders = {}) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), ...extraHeaders }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  assert.equal(response.status, expected, path + ': ' + JSON.stringify(data));
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
try {
  for (const email of ['', 'invalid-email']) await api('/api/auth/register', { username: 'missing-email-' + tag, name: 'Khách kiểm tra', phone: phone(), email, password: 'ProfileTest123!' }, '', 400);
  for (let i = 0; i < 2; i++) {
    const username = 'profile-' + tag + i;
    const result = await api('/api/auth/register', { username, name: 'Khách kiểm tra ' + i, phone: phone(), email: username + '@example.test', password: 'ProfileTest123!' }, '', 201);
    const account = (await db.query('SELECT * FROM public.tai_khoan WHERE ten_dang_nhap=$1', [username])).rows[0];
    accounts.push(account); cookies.push(result.cookie);
  }
  const profile = { name: 'Tên đã cập nhật', phone: phone(), email: 'updated-' + tag + '@example.test' };
  await api('/api/customer/profile', profile, '', 401, 'PUT');
  await api('/api/customer/profile', profile, cookies[0], 403, 'PUT', { origin: 'https://other.example.test' });
  for (const invalid of [{ ...profile, name: ' ' }, { ...profile, phone: '12345' }, { ...profile, email: '' }, { ...profile, email: 'not-an-email' }, null]) await api('/api/customer/profile', invalid, cookies[0], 400, 'PUT');
  let result = (await api('/api/customer/profile', { ...profile, phone: accounts[1].so_dien_thoai }, cookies[0], 409, 'PUT')).data;
  assert.match(result.message, /Số điện thoại/);
  result = (await api('/api/customer/profile', { ...profile, email: accounts[1].email.toUpperCase() }, cookies[0], 409, 'PUT')).data;
  assert.match(result.message, /Email/);
  const updated = (await api('/api/customer/profile', { ...profile, name: '  ' + profile.name + '  ', email: profile.email.toUpperCase(), id: accounts[1].ma_tai_khoan, role: 'Quản trị viên', username: 'changed', password: 'Changed123!' }, cookies[0], 200, 'PUT')).data.user;
  assert.equal(updated.id, accounts[0].ma_tai_khoan);
  for (const field of ['name', 'phone', 'email']) assert.equal(updated[field], profile[field]);
  const saved = (await db.query('SELECT * FROM public.tai_khoan WHERE ma_tai_khoan=$1', [accounts[0].ma_tai_khoan])).rows[0];
  for (const field of ['vai_tro', 'ten_dang_nhap', 'mat_khau_hash', 'da_khoa']) assert.equal(saved[field], accounts[0][field]);
  assert.deepEqual((await db.query('SELECT * FROM public.tai_khoan WHERE ma_tai_khoan=$1', [accounts[1].ma_tai_khoan])).rows[0], accounts[1]);
  const me = (await api('/api/auth/me', undefined, cookies[0], 200, 'GET')).data.user;
  assert.equal(me.name, profile.name);
  for (const username of [profile.phone, profile.email]) await api('/api/auth/login', { username, password: 'ProfileTest123!' });
  const catalogue = (await api('/api/catalogue', undefined, '', 200, 'GET')).data;
  let trip, seats;
  for (const candidate of catalogue.trips) {
    const vehicle = catalogue.vehicles.find(v => v.id === candidate.vehicle), floor = Math.ceil(Number(vehicle.capacity) / Number(vehicle.floors));
    const available = Array.from({ length: Number(vehicle.capacity) }, (_, i) => (Number(vehicle.floors) > 1 ? (i < floor ? 'A' : 'B') : '') + String(i % floor + 1).padStart(2, '0')).filter(seat => !catalogue.occupied.some(o => o.trip === candidate.id && o.seat === seat));
    if (available.length > 1) { trip = candidate; seats = available.slice(0, 2); break; }
  }
  assert.ok(trip, 'Need a future priced local trip with two seats.');
  const quote = (await api('/api/bookings', { action: 'quote', trip: trip.id, seats: [seats[0]] }, cookies[0])).data;
  const payload = { action: 'book', trip: trip.id, seats: [seats[0]], expectedTotal: quote.total, name: 'Tên giả mạo', phone: '0901234567', email: 'fake@example.test' };
  await db.query('UPDATE public.tai_khoan SET email=NULL WHERE ma_tai_khoan=$1', [accounts[0].ma_tai_khoan]);
  await api('/api/bookings', payload, cookies[0], 400);
  await api('/api/customer', { action: 'create', ticket: { trip: trip.id, seat: seats[1] } }, cookies[0], 400);
  assert.equal((await db.query('SELECT count(*)::int n FROM public.ve WHERE ma_khach_hang=$1', [accounts[0].ma_tai_khoan])).rows[0].n, 0);
  await api('/api/customer/profile', profile, cookies[0], 200, 'PUT');
  const booked = (await api('/api/bookings', payload, cookies[0], 201)).data.tickets[0];
  const first = (await db.query('SELECT ten_hanh_khach,so_dien_thoai,ghi_chu FROM public.ve WHERE ma_ve=$1', [booked.id])).rows[0];
  assert.deepEqual(first, { ten_hanh_khach: profile.name, so_dien_thoai: profile.phone, ghi_chu: 'Email liên hệ: ' + profile.email });
  const originalTicket=(await db.query('SELECT * FROM public.ve WHERE ma_ve=$1',[booked.id])).rows[0];
  const fixtures=[
    {id:'PM'+tag,name:profile.name,phone:profile.phone,owner:null},
    {id:'PL'+tag,name:profile.name,phone:phone(),owner:accounts[0].ma_tai_khoan},
    {id:'PG'+tag,name:'Người được đặt giùm',phone:phone(),owner:accounts[0].ma_tai_khoan},
    {id:'PO'+tag,name:accounts[1].ho_ten,phone:accounts[1].so_dien_thoai,owner:accounts[1].ma_tai_khoan},
  ];
  for(const item of fixtures){extraTicketIds.push(item.id);await db.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,trang_thai,ma_khach_hang) VALUES($1,$2,$3,$4,$5,1000,'Đã hủy',$6)",[item.id,trip.id,item.name,item.phone,seats[0],item.owner]);}
  const next = { name: 'Tên cập nhật lần hai', phone: phone(), email: 'next-' + tag + '@example.test' };
  await api('/api/customer/profile', next, cookies[0], 200, 'PUT');
  assert.deepEqual((await db.query('SELECT ten_hanh_khach,so_dien_thoai,ghi_chu FROM public.ve WHERE ma_ve=$1', [booked.id])).rows[0], {...first,so_dien_thoai:next.phone}, 'Existing tickets use the new contact phone while preserving passenger and booking information.');
  for(const item of fixtures){const row=(await db.query('SELECT so_dien_thoai,ma_khach_hang FROM public.ve WHERE ma_ve=$1',[item.id])).rows[0];assert.equal(row.so_dien_thoai,[fixtures[0].id,fixtures[1].id].includes(item.id)?next.phone:item.phone);assert.equal(row.ma_khach_hang,item.owner,'Phone synchronization never changes booking ownership.');}
  const second = (await api('/api/customer', { action: 'create', ticket: { trip: trip.id, seat: seats[1], name: 'Tên giả', phone: '0901234567' } }, cookies[0], 201)).data;
  const newTicket = (await db.query('SELECT ten_hanh_khach,so_dien_thoai FROM public.ve WHERE ma_ve=$1', [second.id])).rows[0];
  assert.deepEqual(newTicket, { ten_hanh_khach: next.name, so_dien_thoai: next.phone });
  await db.query("UPDATE public.tai_khoan SET vai_tro='Quản trị viên' WHERE ma_tai_khoan=$1", [accounts[0].ma_tai_khoan]);
  await api('/api/customer/profile', profile, cookies[0], 403, 'PUT');
  const adminPhone=phone(),edit={id:accounts[0].ma_tai_khoan,name:next.name,phone:adminPhone,role:'Quản trị viên',locked:false,username:accounts[0].ten_dang_nhap,email:next.email,originalPhone:next.phone};
  await api('/api/admin/accounts',edit,cookies[0],200,'PUT');
  await api('/api/admin/accounts',{...edit,phone:phone()},cookies[0],409,'PUT');
  await api('/api/admin/accounts',{...edit,originalPhone:adminPhone,phone:phone(),email:accounts[1].email},cookies[0],409,'PUT');
  const state=(await api('/api/admin/state',undefined,cookies[0],200,'GET')).data;
  assert.equal(state.accounts.find(item=>item.id===accounts[0].ma_tai_khoan).phone,adminPhone);
  for(const id of [booked.id,second.id,fixtures[0].id,fixtures[1].id])assert.equal(state.tickets.find(item=>item.id===id).phone,adminPhone,'All admin views read the same new contact phone.');
  for(const item of fixtures.slice(2))assert.equal(state.tickets.find(ticket=>ticket.id===item.id).phone,item.phone,'Do not overwrite another passenger contact or another account.');
  assert.deepEqual((await db.query('SELECT * FROM public.ve WHERE ma_ve=$1',[booked.id])).rows[0],{...originalTicket,so_dien_thoai:adminPhone},'Contact synchronization changes only the phone, preserving price snapshots, payment state and trip/seat/owner details.');
  console.log('PASS: profile and admin phone changes propagate atomically to owned/legacy/manual contact records; account/ticket admin views agree; other passengers and ownership preserved; stale admin edits rejected; duplicate-email rollback preserves synchronized numbers; auth and booking profile protections pass.');
} finally {
  const ids = accounts.map(a => a.ma_tai_khoan);
  try {
    if (ids.length) {
      const tickets = [...new Set([...extraTicketIds,...(await db.query('SELECT ma_ve FROM public.ve WHERE ma_khach_hang=ANY($1::text[])', [ids])).rows.map(t => t.ma_ve)])];
      if (tickets.length) {
        await db.query('DELETE FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])', [tickets]);
        await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve=ANY($1::text[])', [tickets]);
        await db.query('DELETE FROM public.ve WHERE ma_ve=ANY($1::text[])', [tickets]);
      }
      await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])', [ids]);
      await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])', [ids]);
    }
  } finally { await db.end(); }
}
