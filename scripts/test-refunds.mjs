import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, createHash, createHmac } from 'node:crypto';
const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000', local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname) && !process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Refund tests only run on a local server and database.');
const { Pool } = require('pg'), db = new Pool(), tag = 'RF' + randomBytes(4).toString('hex'), tokens = [], ticketIds = [];
let counter = 0, adminCookie, customerCookie, adminId, customerId;
async function session(role) {
  const account = (await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro=$1 AND NOT da_khoa LIMIT 1', [role])).rows[0]; assert.ok(account);
  const token = randomBytes(32).toString('hex'), hash = createHash('sha256').update(token).digest('hex'); tokens.push(hash);
  await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '10 minutes')", [hash, account.ma_tai_khoan]);
  return { cookie: 'funtrip_session=' + token, id: account.ma_tai_khoan };
}
async function api(path, body, expected = 200, cookie = adminCookie, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const value = await response.json();
  if (expected !== null) assert.equal(response.status, expected, path + ': ' + value.message);
  return value;
}
async function webhook(body, signed = true) {
  const raw = JSON.stringify(body), timestamp = String(Math.floor(Date.now() / 1000));
  const response = await fetch(base + '/api/webhooks/sepay', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(signed ? { 'x-sepay-timestamp': timestamp, 'x-sepay-signature': 'sha256=' + createHmac('sha256', process.env.SEPAY_WEBHOOK_SECRET).update(timestamp + '.' + raw).digest('hex') } : {}) }, body: raw });
  assert.equal(response.status, signed ? 201 : 401); return response.json();
}
const transactionDate = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'medium', hour12: false }).format(new Date());
const outgoing = (reference, extra = {}) => ({ id: String(8000000000000 + Date.now() + ++counter), gateway: process.env.SEPAY_BANK, accountNumber: process.env.SEPAY_ACCOUNT_NUMBER, transferType: 'out', transferAmount: 3000, transactionDate: transactionDate(), referenceCode: tag + '-' + counter, content: reference, ...extra });
const input = ticketId => ({ ticketId, bankBin: '970436', accountNumber: '00987654321', accountName: 'NGUYEN VAN TEST', reason: 'Khách yêu cầu hoàn vé thử', amount: 1 });
async function ticket(suffix, status = 'Đã thanh toán', trip = tag) {
  const id = tag + suffix; ticketIds.push(id);
  await db.query('INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,trang_thai,ma_khach_hang) VALUES($1,$2,$3,$4,$5,3000,$6,$7)', [id, trip, 'Khách thử hoàn tiền', '0901234567', String(ticketIds.length).padStart(2, '0'), status, customerId]);
  return id;
}
const state = async id => (await db.query('SELECT trang_thai,da_hoan_tien FROM public.ve WHERE ma_ve=$1', [id])).rows[0];
try {
  ({ cookie: adminCookie, id: adminId } = await session('Quản trị viên')); ({ cookie: customerCookie, id: customerId } = await session('Khách hàng'));
  assert.ok(adminId && customerId);
  await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,100,60)', [tag, 'Tuyến thử hoàn', 'Bến đi ' + tag, 'Bến đến ' + tag]);
  await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,'Tài xế thử','0901234567','E')", [tag]);
  await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho) VALUES($1,$2,'Ghế ngồi',20)", [tag, tag]);
  for (const [id, hours] of [[tag, 48], [tag + 'L', 1]]) await db.query('INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,$2,$2,$2,clock_timestamp()+$3::int*interval \'1 hour\',clock_timestamp()+($3::int+2)*interval \'1 hour\')', [id, tag, hours]);
  await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$1,'Ghế ngồi','Tất cả',3000)",[tag]);
  const lateExchange=await ticket('XL','Đã thanh toán',tag+'L');
  await api('/api/admin/tickets',{action:'exchange',ticket:{id:lateExchange,trip:tag,seat:'20'}},409);
  assert.equal((await db.query('SELECT ma_chuyen FROM public.ve WHERE ma_ve=$1',[lateExchange])).rows[0].ma_chuyen,tag+'L','Late exchange must preserve original trip.');
  const timelyExchange=await ticket('XE');
  await api('/api/admin/tickets',{action:'exchange',ticket:{id:timelyExchange,trip:tag,seat:'19'}});
  assert.equal((await db.query('SELECT ma_ghe FROM public.ve WHERE ma_ve=$1',[timelyExchange])).rows[0].ma_ghe,'19');
  const primary = await ticket('A'), wrongAmount = await ticket('B'), wrongTime = await ticket('C'), parallel = await ticket('D');
  const pending = await ticket('P', 'Chờ thanh toán'), boarded = await ticket('E', 'Đã lên xe'), canceled = await ticket('X', 'Đã hủy'), oldRefund = await ticket('O'), late = await ticket('L', 'Đã thanh toán', tag + 'L');
  await db.query('UPDATE public.ve SET da_hoan_tien=true WHERE ma_ve=$1', [oldRefund]);
  const {refundEligibility}=await import('../lib/refund-policy.ts');
  const boundary=new Date('2027-01-01T00:00:00Z'),departure=new Date(boundary.getTime()+12*3600000);
  assert.equal(refundEligibility('Đã thanh toán',false,departure,boundary).allowed,true);
  assert.equal(refundEligibility('Đã thanh toán',false,departure,new Date(boundary.getTime()+1)).allowed,false);
  const customerCancel=await ticket('CC'),adminCancel=await ticket('AC'),wrongOwner=await ticket('WO');
  await db.query('UPDATE public.ve SET ma_khach_hang=$2 WHERE ma_ve=$1',[wrongOwner,adminId]);
  const cancelPath=id=>'/api/tickets/'+encodeURIComponent(id)+'/cancel';
  await api(cancelPath(customerCancel),input(customerCancel),401,'');
  await api(cancelPath(wrongOwner),input(wrongOwner),403,customerCookie);
  for(const id of [pending,boarded,canceled,oldRefund,late])await api(cancelPath(id),input(id),409,customerCookie);
  await api(cancelPath(customerCancel),{...input(customerCancel),bankBin:'000000'},400,customerCookie);
  assert.equal((await state(customerCancel)).trang_thai,'Đã thanh toán','Invalid refund details must not cancel the ticket.');
  const canceledRequests=await Promise.all([api(cancelPath(customerCancel),input(customerCancel),null,customerCookie),api(cancelPath(customerCancel),input(customerCancel),null,customerCookie)]);
  assert.ok(canceledRequests.every(result=>result.refundStatus==='Chờ chuyển tiền'));
  assert.deepEqual(await state(customerCancel),{trang_thai:'Đã hủy',da_hoan_tien:false});
  const cancelRefund=(await api('/api/admin/refunds/'+customerCancel)).refund;
  assert.equal((await db.query('SELECT count(*)::int n FROM public.hoan_tien WHERE ma_ve=$1',[customerCancel])).rows[0].n,1);
  assert.equal((await db.query("SELECT count(*)::int n FROM public.ve WHERE ma_ve=$1 AND trang_thai<>'Đã hủy'",[customerCancel])).rows[0].n,0,'Canceled seat is available before the bank refund completes.');
  await api('/api/admin/tickets',{action:'check-in',ticket:{id:customerCancel,trip:tag}},409);
  await api('/api/admin/tickets',{action:'exchange',ticket:{id:customerCancel,trip:tag,seat:'20'}},409);
  const canceledQr=await fetch(base+'/api/admin/refunds/'+customerCancel+'/qr',{headers:{cookie:adminCookie}});assert.equal(canceledQr.status,200);
  await webhook(outgoing(cancelRefund.reference));assert.deepEqual(await state(customerCancel),{trang_thai:'Đã hủy',da_hoan_tien:true});
  await api(cancelPath(adminCancel),input(adminCancel),201,adminCookie);assert.deepEqual(await state(adminCancel),{trang_thai:'Đã hủy',da_hoan_tien:false});
  const cancelHistory=(await api('/api/customer/tickets',undefined,200,customerCookie)).tickets.find(t=>t.id===adminCancel);assert.equal(cancelHistory.status,'Đã hủy');assert.equal(cancelHistory.refundStatus,'Chờ chuyển tiền');
  await api('/api/admin/refunds/' + primary, undefined, 401, '');
  await api('/api/admin/refunds/' + primary, undefined, 403, customerCookie);
  await api('/api/admin/refunds', input(primary), 401, ''); await api('/api/admin/refunds', input(primary), 403, customerCookie);
  for (const id of [pending, boarded, canceled, oldRefund, late]) await api('/api/admin/refunds', input(id), 409);
  for (const invalid of [{ ...input(primary), bankBin: '000000' }, { ...input(primary), accountNumber: 'bad account' }, { ...input(primary), reason: '' }]) await api('/api/admin/refunds', invalid, 400);
  await api('/api/admin/refunds', input('MISSING-' + tag), 404);
  await api('/api/admin/tickets', { action: 'refund', ticket: { id: primary, note: 'Không được giả lập hoàn' } }, 409);
  assert.equal((await db.query('SELECT count(*)::int n FROM public.hoan_tien WHERE ma_ve=ANY($1::text[])', [ticketIds])).rows[0].n, 2);
  const first = (await api('/api/admin/refunds', input(primary), 201)).refund;
  assert.match(first.reference, /^RF\d{12}$/); assert.equal(first.amount, 3000, 'Client amount is ignored.');
  assert.equal(first.status, 'Chờ chuyển tiền'); assert.deepEqual(await state(primary), { trang_thai: 'Đã thanh toán', da_hoan_tien: false });
  const again = await api('/api/admin/refunds', input(primary), 200); assert.equal(again.refund.reference, first.reference); assert.equal(again.reused, true);
  await api('/api/admin/refunds', { ...input(primary), accountNumber: '00000000001' }, 409);
  for (const action of ['check-in', 'exchange']) await api('/api/admin/tickets', { action, ticket: { id: primary, trip: tag, seat: '20' } }, 409);
  await api('/api/admin/refunds/' + primary + '/qr', undefined, 403, customerCookie);
  const qr = await fetch(base + '/api/admin/refunds/' + primary + '/qr', { headers: { cookie: adminCookie } });
  assert.equal(qr.status, 200); assert.ok(qr.headers.get('content-type')?.startsWith('image/'));
  const image = await require('sharp')(Buffer.from(await qr.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const decoded = require('jsqr')(new Uint8ClampedArray(image.data), image.info.width, image.info.height);
  assert.ok(decoded, 'The refund QR decodes.'); for (const content of ['970436', '00987654321', first.reference, '3000']) assert.ok(decoded.data.includes(content));
  const simultaneous = await Promise.all([api('/api/admin/refunds', input(parallel), null), api('/api/admin/refunds', input(parallel), null)]);
  // Read back by ticket: concurrent retries can only create one persistent reference.
  assert.deepEqual(simultaneous.map(result => result.reused).sort(), [false, true]);
  assert.equal(simultaneous[0].refund.id, simultaneous[1].refund.id);
  const parallelRefund = (await api('/api/admin/refunds/' + parallel)).refund;
  assert.equal((await db.query('SELECT count(*)::int n FROM public.hoan_tien WHERE ma_ve=$1', [parallel])).rows[0].n, 1);
  const valid = outgoing(first.reference);
  await webhook(valid, false);
  for (const ignored of [outgoing(first.reference, { accountNumber: '000000' }), outgoing(first.reference, { gateway: 'UNKNOWN' }), outgoing(first.reference, { transferType: 'in' }), outgoing(first.reference + ' ' + parallelRefund.reference)]) assert.equal((await webhook(ignored)).ignored, true);
  assert.equal((await state(primary)).da_hoan_tien, false);
  await webhook(valid); assert.deepEqual(await state(primary), { trang_thai: 'Đã hủy', da_hoan_tien: true });
  assert.equal((await api('/api/admin/refunds/' + primary)).refund.status, 'Đã hoàn tiền');
  assert.equal((await webhook(valid)).duplicate, true);
  assert.equal((await webhook({ ...valid, id: outgoing(first.reference).id })).duplicate, true);
  assert.equal((await db.query('SELECT count(*)::int n FROM public.giao_dich_hoan_tien WHERE hoan_tien_id=$1', [first.id])).rows[0].n, 1);
  await api('/api/admin/refunds/' + primary + '/qr', undefined, 409);
  const wrong = (await api('/api/admin/refunds', input(wrongAmount), 201)).refund;
  await webhook(outgoing(wrong.reference, { transferAmount: 2000 }));
  assert.equal((await api('/api/admin/refunds/' + wrongAmount)).refund.status, 'Cần đối soát'); assert.equal((await state(wrongAmount)).da_hoan_tien, false);
  await webhook(outgoing(wrong.reference)); assert.equal((await state(wrongAmount)).da_hoan_tien, false, 'An earlier mismatch requires reconciliation, not another automatic refund claim.');
  await api('/api/admin/refunds/' + wrongAmount + '/qr', undefined, 409);
  const timed = (await api('/api/admin/refunds', input(wrongTime), 201)).refund;
  await webhook(outgoing(timed.reference, { transactionDate: '2000-01-01 00:00:00' })); assert.equal((await state(wrongTime)).da_hoan_tien, false);
  await webhook(outgoing(first.reference)); assert.equal((await state(primary)).da_hoan_tien, true); assert.equal((await api('/api/admin/refunds/' + primary)).refund.status, 'Cần đối soát');
  const adminState = await api('/api/admin/state'); assert.equal(adminState.tickets.find(ticket => ticket.id === primary).refunded, true);
  const customerHistory = await api('/api/customer/tickets', undefined, 200, customerCookie); assert.equal(customerHistory.tickets.find(ticket => ticket.id === primary).refunded, true);
  // A saved bank QR can still be paid after checkout cancellation.
  // Use signed fixture webhooks only; never send a real bank transfer.
  const lateA=await ticket('LA','Đã hủy'),lateB=await ticket('LB','Đã hủy');
  const refA='FT'+String(700000000000+Date.now()%100000000000);
  const refB='FT'+String(Number(refA.slice(2))+1);
  await db.query(`INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,ma_nhom,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan) VALUES($1,$2,$2,3000,$3,$4,'LOCAL TEST'),($5,$6,$2,3000,$3,$4,'LOCAL TEST')`,[lateA,refA,process.env.SEPAY_BANK,process.env.SEPAY_ACCOUNT_NUMBER,lateB,refB]);
  const requestPath=id=>'/api/tickets/'+encodeURIComponent(id)+'/refund-request';
  await api(requestPath(lateA),input(lateA),409,customerCookie);
  const incoming={...outgoing(refA),transferType:'in',transferAmount:6000};
  await webhook(incoming,false);
  await api(requestPath(lateA),input(lateA),409,customerCookie);
  await webhook(incoming);await webhook(incoming); // retries must not double the receipt
  let lateHistory=(await api('/api/customer/tickets',undefined,200,customerCookie)).tickets;
  assert.ok(lateHistory.find(t=>t.id===lateA).latePaymentReceived);
  assert.ok(lateHistory.find(t=>t.id===lateB).latePaymentReceived);
  const lateAdmin=(await api('/api/admin/state')).tickets.find(t=>t.id===lateA);
  assert.equal(lateAdmin.latePaymentReceived,true);
  await api(requestPath(lateA),input(lateA),401,'');
  await db.query('UPDATE public.ve SET ma_khach_hang=$2 WHERE ma_ve=$1',[lateA,adminId]);
  await api(requestPath(lateA),input(lateA),403,customerCookie);
  await db.query('UPDATE public.ve SET ma_khach_hang=$2 WHERE ma_ve=$1',[lateA,customerId]);
  // Late-payment recovery is not a paid-ticket cancellation: the 12-hour limit does not apply.
  await db.query(`UPDATE public.chuyen_xe SET gio_xuat_ben=clock_timestamp()-interval '2 hours',gio_den_du_kien=clock_timestamp()-interval '1 hour' WHERE ma_chuyen=$1`,[tag]);
  const lateRequests=await Promise.all([api(requestPath(lateA),{...input(lateA),amount:1},null,customerCookie),api(requestPath(lateA),input(lateA),null,customerCookie)]);
  assert.ok(lateRequests.every(r=>r.refundStatus==='Chờ chuyển tiền'));
  const lateRefund=(await api('/api/admin/refunds/'+lateA)).refund;
  assert.equal(lateRefund.amount,3000);assert.equal(lateRefund.reason,'Chuyển tiền sau khi hủy thanh toán');
  assert.equal((await db.query('SELECT count(*)::int n FROM public.hoan_tien WHERE ma_ve=$1',[lateA])).rows[0].n,1);
  await api(requestPath(lateA),{...input(lateA),accountNumber:'111111'},409,customerCookie);
  await webhook(outgoing(lateRefund.reference));
  assert.deepEqual(await state(lateA),{trang_thai:'Đã hủy',da_hoan_tien:true});
  lateHistory=(await api('/api/customer/tickets',undefined,200,customerCookie)).tickets;
  assert.equal(lateHistory.find(t=>t.id===lateA).refundStatus,'Đã hoàn tiền');
  assert.equal(lateHistory.find(t=>t.id===lateB).refunded,false);
  await api(requestPath(lateA),input(lateA),409,customerCookie);
  await webhook({...incoming,id:String(Number(incoming.id)+500),referenceCode:tag+'-extra',transferAmount:1});
  await api(requestPath(lateB),input(lateB),409,customerCookie); // extra/mismatched receipts need reconciliation
  assert.equal((await state(lateB)).trang_thai,'Đã hủy');
  const bothA=await ticket('BA','Đã hủy'),bothB=await ticket('BB','Đã hủy');
  const refC='FT'+String(Number(refA.slice(2))+2),refD='FT'+String(Number(refA.slice(2))+3);
  await db.query(`INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,ma_nhom,ma_ve_luot_di,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan) VALUES($1,$2,$2,$1,3000,$3,$4,'LOCAL TEST'),($5,$6,$2,$1,3000,$3,$4,'LOCAL TEST')`,[bothA,refC,process.env.SEPAY_BANK,process.env.SEPAY_ACCOUNT_NUMBER,bothB,refD]);
  await webhook({...outgoing(refC),transferType:'in',transferAmount:6000});
  const bothBody={...input(bothA),bothLegs:true,amount:1};
  await api(requestPath(lateB),bothBody,409,customerCookie); // unrelated single ticket cannot become a pair
  await db.query('UPDATE public.ve SET ma_khach_hang=$2 WHERE ma_ve=$1',[bothB,adminId]);
  await api(requestPath(bothA),bothBody,403,customerCookie);
  assert.equal((await db.query('SELECT count(*)::int n FROM public.hoan_tien WHERE ma_ve=ANY($1::text[])',[[bothA,bothB]])).rows[0].n,0,'One invalid leg rolls back both requests.');
  await db.query('UPDATE public.ve SET ma_khach_hang=$2 WHERE ma_ve=$1',[bothB,customerId]);
  const together=await Promise.all([api(requestPath(bothA),bothBody,null,customerCookie),api(requestPath(bothA),bothBody,null,customerCookie)]);
  assert.ok(together.every(r=>r.refundStatus==='Chờ chuyển tiền'));
  const bothRefunds=(await db.query('SELECT * FROM public.hoan_tien WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve',[[bothA,bothB]])).rows;
  assert.equal(bothRefunds.length,2);assert.equal(bothRefunds.reduce((sum,r)=>sum+Number(r.so_tien),0),6000);
  assert.ok(bothRefunds.every(r=>r.so_tai_khoan_nhan===bothBody.accountNumber&&r.ten_nguoi_nhan===bothBody.accountName));
  await api(requestPath(bothA),{...bothBody,accountNumber:'111111'},409,customerCookie);
  for(const r of bothRefunds)await webhook(outgoing(r.ma_hoan));
  assert.equal((await state(bothA)).da_hoan_tien,true);assert.equal((await state(bothB)).da_hoan_tien,true);
  console.log('PASS: one form creates both paired refund requests atomically; ownership on both legs; failed second leg leaves no request; shared recipient and server amounts; concurrent retries do not duplicate; outgoing confirmations remain per leg.');
  console.log('PASS: verified late grouped payment; customer ownership/auth; unsigned webhook rejected; no receipt cannot request; fixed per-ticket amounts; concurrency/dedup; no cutoff for late receipt; refund confirmation on both sides; repeated transfers require reconciliation; canceled seats never restored.');
  console.log('PASS: refund eligibility and deadlines; admin authorization; fixed server amount and recipient; stable retry/concurrent requests; QR decoded with recipient/amount/reference; no premature refund or ticket cancellation; pending refund blocks exchange/check-in; signed outgoing matching and dedup; incorrect transfers require reconciliation; history reflects confirmed refund. No money transferred.');
} finally {
  try {
    if (ticketIds.length) {
      await db.query('DELETE FROM public.giao_dich_hoan_tien WHERE hoan_tien_id IN (SELECT id FROM public.hoan_tien WHERE ma_ve=ANY($1::text[]))', [ticketIds]);
      await db.query('DELETE FROM public.hoan_tien WHERE ma_ve=ANY($1::text[])', [ticketIds]);
      await db.query('DELETE FROM public.giao_dich_thanh_toan WHERE thanh_toan_id IN (SELECT id FROM public.thanh_toan WHERE ma_ve=ANY($1::text[]))',[ticketIds]);
      await db.query('DELETE FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])',[ticketIds]);
      await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve=ANY($1::text[])', [ticketIds]); await db.query('DELETE FROM public.ve WHERE ma_ve=ANY($1::text[])', [ticketIds]);
    }
    await db.query('DELETE FROM public.gia_co_so WHERE ma_gia=$1',[tag]);
    await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [[tag, tag + 'L']]);
    await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1', [tag]); await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=$1', [tag]); await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=$1', [tag]);
    if (tokens.length) await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=ANY($1::text[])', [tokens]);
  } finally { await db.end(); }
}
