// Kiểm tra 3 quy tắc đặt vé phía server: số điện thoại trên vé, ngừng bán trước giờ chạy, xem giá không bị khóa.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import { createRequire } from 'node:module';
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3100';
const local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname) && !process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Local test server/database only.');
const secret = process.env.TEST_PAYMENT_SECRET ?? 'LOCAL_GROUP_PAYMENT_TEST_SECRET_123456789';
const { Pool } = require('pg'), db = new Pool(), tag = 'BR' + randomBytes(4).toString('hex');
const phone = () => '08' + String(randomInt(0, 100000000)).padStart(8, '0');
const token = randomBytes(32).toString('hex'), tokenHash = createHash('sha256').update(token).digest('hex'), admin = 'funtrip_session=' + token;
const trips = { far: tag + 'F', back: tag + 'B', soon: tag + 'S', open: tag + 'O' };

async function api(path, body, cookie = '', expected = 200, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (expected !== null) assert.equal(response.status, expected, path + ': ' + JSON.stringify(data));
  return { data, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function register(suffix, name, number) {
  const id=tag+suffix, email=(id+'@example.test').toLowerCase();
  await db.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,email,ten_dang_nhap,vai_tro) VALUES($1::text,$2,$3,$4,$1::text,'Khách hàng')",[id,name,number,email]);
  const session=randomBytes(32).toString('hex');
  await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '15 minutes')",[createHash('sha256').update(session).digest('hex'),id]);
  return {id,name,phone:number,email,cookie:'funtrip_session='+session};
}
async function book(customer, selection, contact, expected = 201) {
  const { total } = (await api('/api/bookings', { action: 'quote', ...selection }, customer.cookie)).data;
  const request = { action: 'book', ...selection, expectedTotal: total, ...(contact ? { contact: { email: customer.email, ...contact } } : {}) };
  let result = await api('/api/bookings', request, customer.cookie, null);
  if (result.data.code === 'SAME_DAY_BOOKING') result = await api('/api/bookings', { ...request, acknowledgedTickets: result.data.conflicts.flatMap(item => item.tickets) }, customer.cookie, null);
  assert.equal(result.status, expected, JSON.stringify(result.data));
  return { tickets: result.data.tickets, total };
}
const ticket = async id => (await db.query('SELECT * FROM public.ve WHERE ma_ve=$1', [id])).rows[0];
async function pay(payment) {
  const raw = JSON.stringify({ id: String(Date.now()) + randomInt(100, 999), transferType: 'in', gateway: payment.bank, accountNumber: payment.accountNumber, transferAmount: payment.amount, content: payment.reference, referenceCode: randomBytes(6).toString('hex') });
  const timestamp = String(Math.floor(Date.now() / 1000)), signature = 'sha256=' + createHmac('sha256', secret).update(timestamp + '.' + raw).digest('hex');
  assert.equal((await fetch(base + '/api/webhooks/sepay', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-sepay-timestamp': timestamp, 'x-sepay-signature': signature }, body: raw })).status, 201);
}

try {
  const adminId = (await db.query("SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa LIMIT 1")).rows[0].ma_tai_khoan;
  await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '15 minutes')", [tokenHash, adminId]);
  for (const [id, from, to] of [[tag, 'Bến A ', 'Bến B '], [tag + 'R', 'Bến B ', 'Bến A ']]) await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1::text,$1::text,$2,$3,100,60)', [id, from + tag, to + tag]);
  await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,'Tài xế thử','0901234567','E')", [tag]);
  await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1::text,$1::text,'Ghế ngồi',20,1)", [tag]);
  await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1::text,$1::text,'Ghế ngồi','Tất cả',10000),($2,$1::text,'Ghế ngồi','02',15000)", [tag, tag + 'P']);
  for (const [id, route, wait] of [[trips.far, tag, '30 days'], [trips.back, tag + 'R', '32 days'], [trips.soon, tag, '20 minutes'], [trips.open, tag, '40 minutes']]) await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,$2,$3,$3,now()+$4::interval,now()+$4::interval+interval '1 hour')", [id, route, tag, wait]);
  const a = await register('a', 'Khách A', phone()), b = await register('b', 'Khách B', phone());

  // 1. Tickets always use their owner's contact, including administrator sales.
  const own = (await book(a, { trip: trips.far, seats: ['01'] }, { name: 'Tên giả', phone: b.phone })).tickets[0];
  assert.equal(own.name,a.name);assert.equal(own.phone,a.phone);
  const friend = (await book(b, { trip: trips.far, seats: ['04'] }, { name: a.name, phone: a.phone })).tickets[0];
  assert.equal(friend.name,b.name);assert.equal(friend.phone,b.phone);
  const moved = phone();
  await api('/api/customer/profile', { name: a.name, phone: moved, email: a.email }, a.cookie, 200, 'PUT');
  const contacts=(await db.query('SELECT * FROM public.lien_he_ve WHERE ma_ve=ANY($1::text[])',[[own.id,friend.id]])).rows;
  assert.equal(contacts.find(t=>t.ma_ve===own.id).so_dien_thoai,moved);
  assert.equal(contacts.find(t=>t.ma_ve===friend.id).so_dien_thoai,b.phone);
  const number=phone(),adminBook=(seat)=>api('/api/admin/tickets',{action:'book',ticket:{name:'Tên giả',phone:number,trip:trips.far,seat}},admin,null);
  assert.equal((await adminBook('05')).status,409,'Guest sales require an account first.');
  const d=await register('d','Khách đã đăng ký',number);
  const sold=await adminBook('05');assert.equal(sold.status,200);assert.equal(sold.data.name,d.name);
  assert.equal((await ticket(sold.data.id)).ma_khach_hang,d.id);
  await db.query('UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan=$1',[d.id]);
  assert.equal((await adminBook('06')).status,409,'Locked accounts cannot buy tickets.');

  // 2. Ngừng bán trực tuyến 30 phút trước giờ chạy; tiền về sau giờ chạy không xác nhận vé.
  for (const path of ['/api/bookings', '/api/customer']) await api(path, { action: 'quote', trip: trips.soon, seats: ['01'], seat: '01' }, b.cookie, 400);
  await api('/api/bookings', { action: 'book', trip: trips.soon, seats: ['01'], expectedTotal: 10000 }, b.cookie, 400);
  await api('/api/admin/quote', { trip: trips.soon, seat: '01' }, admin);
  const listed = (await api('/api/catalogue')).data.trips.map(trip => trip.id);
  assert.ok(!listed.includes(trips.soon) && listed.includes(trips.open));
  const late = (await book(b, { trip: trips.open, seats: ['01'] })).tickets[0];
  await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=now()-interval '1 minute' WHERE ma_chuyen=$1", [trips.open]);
  await pay((await api('/api/payments/' + late.id, undefined, b.cookie)).data);
  assert.equal((await ticket(late.id)).trang_thai, 'Chờ thanh toán', 'A receipt after departure never issues a ticket.');
  assert.equal((await db.query('SELECT trang_thai FROM public.thanh_toan WHERE ma_ve=$1', [late.id])).rows[0].trang_thai, 'Cần đối soát');
  await db.query("UPDATE public.thanh_toan SET tao_luc=now()-interval '11 minutes' WHERE ma_ve=$1", [late.id]);
  const refundable = (await api('/api/customer/tickets', undefined, b.cookie)).data.tickets.find(item => item.id === late.id);
  assert.ok(refundable.status === 'Đã hủy' && refundable.latePaymentReceived, 'The customer can request the money back.');

  // 3. Xem giá không chờ khóa bảng; đặt nhiều ghế khứ hồi vẫn đúng giá, thứ tự và cặp vé.
  const holder = await db.connect();
  try {
    await holder.query('BEGIN');
    await holder.query('LOCK TABLE public.ve,public.chuyen_xe IN SHARE ROW EXCLUSIVE MODE');
    const quoted = await Promise.race([api('/api/bookings', { action: 'quote', trip: trips.far, seats: ['07'] }, b.cookie), new Promise(done => setTimeout(() => done(null), 5000))]);
    assert.ok(quoted, 'Viewing a price must not wait for a booking in progress.');
  } finally { await holder.query('ROLLBACK'); holder.release(); }
  const round = { trip: trips.far, seats: ['02', '08', '09'], returnTrip: trips.back, returnSeats: ['03', '02', '01'] };
  const { tickets, total } = await book(b, round);
  assert.deepEqual(tickets.map(item => item.trip + item.seat), [...round.seats.map(seat => trips.far + seat), ...round.returnSeats.map(seat => trips.back + seat)]);
  assert.equal(tickets.reduce((sum, item) => sum + item.price, 0), total);
  const prices = tickets.map(item => item.price), surcharge = prices[1] - 10000;
  assert.equal(prices[0], 15000 + surcharge, 'A fare set for one seat applies to that seat only.');
  assert.equal(prices[2], 10000 + surcharge);
  const payment = (await api('/api/payments/group', { tickets: tickets.map(item => item.id) }, b.cookie)).data;
  assert.equal(payment.amount, total);
  assert.deepEqual(payment.passes, [0, 1, 2].map(i => [tickets[i].id, tickets[i + 3].id]));
  await pay(payment);
  for (const item of tickets) assert.equal((await ticket(item.id)).trang_thai, 'Đã thanh toán');
  if(process.env.EMAIL_CAPTURE_PATH){
    let mail;
    for(let attempt=0;attempt<60&&!mail;attempt++){
      const contents=await readFile(process.env.EMAIL_CAPTURE_PATH,'utf8').catch(()=>'');
      mail=contents.split('\n').filter(Boolean).map(line=>JSON.parse(line)).find(item=>item.body.subject.includes(tickets[0].id));
      if(!mail)await delay(250);
    }
    assert.ok(mail,'Paid round-trip tickets must queue an email.');
    assert.equal(mail.body.to[0].email,b.email);assert.equal(mail.body.to[0].name,b.name);
    assert.equal(mail.body.attachment.length,3);
  }

  await db.query("INSERT INTO public.ma_giam_gia(ma_khuyen_mai,ma_voucher,loai_giam,gia_tri_giam,don_toi_thieu,tu_ngay,den_ngay,gioi_han_luot) VALUES($1::text,upper($1::text),'Phần trăm',10,0,CURRENT_DATE-1,CURRENT_DATE+1,2)", [tag]);
  await api('/api/bookings', { action: 'quote', trip: trips.far, seats: ['10', '11', '12'], voucher: tag }, b.cookie, 409);
  await book(b, { trip: trips.far, seats: ['10', '11'], voucher: tag });
  await api('/api/bookings', { action: 'quote', trip: trips.far, seats: ['12'], voucher: tag }, b.cookie, 400);
  const rush = { action: 'book', trip: trips.far, seats: ['13', '14'], expectedTotal: prices[1] * 2 }, known = (await db.query('SELECT ma_ve FROM public.ve WHERE ma_chuyen=$1', [trips.far])).rows.map(row => row.ma_ve);
  const race = await Promise.all([a, b].map(customer => api('/api/bookings', { ...rush, acknowledgedTickets: known }, customer.cookie, null)));
  assert.deepEqual(race.map(item => item.status).sort(), [201, 409], 'Two customers can never hold the same seats.');
  console.log('PASS: account-derived ticket contacts; admin sales require active customer accounts; online sales close before departure; late receipts stay refundable; prices without table locks; multi-seat round trips, vouchers and concurrent bookings.');
} finally {
  const ids = (await db.query('SELECT ma_ve FROM public.ve WHERE ma_chuyen=ANY($1::text[])', [Object.values(trips)])).rows.map(row => row.ma_ve);
  await db.query('DELETE FROM public.giao_dich_thanh_toan WHERE thanh_toan_id IN(SELECT id FROM public.thanh_toan WHERE ma_ve=ANY($1::text[]))', [ids]);
  for (const table of ['thanh_toan', 'nhat_ky_ve', 've']) await db.query(`DELETE FROM public.${table} WHERE ma_ve=ANY($1::text[])`, [ids]);
  await db.query('DELETE FROM public.ma_giam_gia WHERE ma_khuyen_mai=$1', [tag]);
  await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [Object.values(trips)]);
  await db.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=$1', [tag]);
  await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1', [tag]);
  await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=$1', [tag]);
  await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [[tag, tag + 'R']]);
  const accounts = (await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE ten_dang_nhap LIKE $1', [tag + '%'])).rows.map(row => row.ma_tai_khoan);
  await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[]) OR token_hash=$2', [accounts, tokenHash]);
  await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])', [accounts]);
  await db.end();
}
