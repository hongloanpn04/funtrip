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
const mixedFeeIds=['MX'+tag+'A','MX'+tag+'B'];
const voucherIds = [], voucherTicketId = 'VF' + tag;
let feeId = 'FEE' + tag;
let weekendBeforeEdit = [];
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
  const dates=(await db.query("SELECT to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date-1,'YYYY-MM-DD') AS past,to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date+1,'YYYY-MM-DD') AS future")).rows[0];
  for(const section of ['surcharge','voucher']) {
    const invalid=await save({section,entry:{kind:section==='surcharge'?'Ngày lễ / Tết':'Số tiền cố định',amount:'1000',start:dates.past,end:dates.future,code:'PAST'+tag,quota:'10',minimum:'0',terms:''}},400);
    assert.match(invalid.value.message,/từ hôm nay/,'New administrator date ranges cannot start in the past.');
  }
  const stations = ['A', 'B', 'C', 'D', 'E', 'F'].map(letter => 'Bến kiểm tra ' + tag + letter);
  const endpoints = [[stations[0], stations[1]], [stations[1], stations[0]], ['  ' + stations[0].toUpperCase() + '  ', stations[1].toLowerCase()], [stations[2], stations[3]], [stations[4], stations[5]], [stations[5], stations[4]]];
  for (let i = 0; i < routeIds.length; i++) {
    if(i<2){
      const created=await request('/api/tuyen_duong',{name:endpoints[i].join(' - '),from:endpoints[i][0],to:endpoints[i][1],distance:'100',duration:'120',status:'Đang hoạt động'},'POST',201);
      routeIds[i]=created.value.ma_tuyen;
    }else await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,100,120)', [routeIds[i], endpoints[i].join(' - '), ...endpoints[i]]);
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
  const reverseBefore=(await db.query('SELECT gio_xuat_ben,gio_den_du_kien FROM public.chuyen_xe WHERE ma_chuyen=$1',[tripIds[1]])).rows[0];
  try {
    await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=(SELECT gio_xuat_ben+interval '1 day' FROM public.chuyen_xe WHERE ma_chuyen=$2),gio_den_du_kien=(SELECT gio_den_du_kien+interval '1 day' FROM public.chuyen_xe WHERE ma_chuyen=$2) WHERE ma_chuyen=$1",[tripIds[1],tripIds[0]]);
    const highest=Number((await db.query('SELECT coalesce(max(so_tien),0) AS amount FROM public.phu_thu')).rows[0].amount)+123;
    for(const [index,label] of ['Phụ thu lượt đi thử','Phụ thu lượt về thử'].entries())await db.query("INSERT INTO public.phu_thu(ma_phu_thu,loai_phu_thu,tu_ngay,den_ngay,so_tien) SELECT $1,$2,(gio_xuat_ben AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,(gio_xuat_ben AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,$3 FROM public.chuyen_xe WHERE ma_chuyen=$4",[mixedFeeIds[index],label,highest,tripIds[index]]);
    const mixed=(await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01'],returnTrip:tripIds[1],returnSeats:['A01']})).value;
    assert.equal(mixed.fee,highest*2);
    assert.ok(mixed.feeLabel.includes('Phụ thu lượt đi thử')&&mixed.feeLabel.includes('Phụ thu lượt về thử'),'Round-trip surcharge label must describe both legs.');
  } finally {
    await db.query('DELETE FROM public.phu_thu WHERE ma_phu_thu=ANY($1::text[])',[mixedFeeIds]);
    await db.query('UPDATE public.chuyen_xe SET gio_xuat_ben=$2,gio_den_du_kien=$3 WHERE ma_chuyen=$1',[tripIds[1],reverseBefore.gio_xuat_ben,reverseBefore.gio_den_du_kien]);
  }
  const plain=await quote(tripIds[0]),subtotal=plain.base+plain.fee;
  await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=now()+interval '121 days',gio_den_du_kien=now()+interval '121 days 2 hours' WHERE ma_chuyen=$1",[tripIds[2]]);
  const isolatedDate=(await db.query("SELECT (gio_xuat_ben AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS date FROM public.chuyen_xe WHERE ma_chuyen=$1",[tripIds[2]])).rows[0].date;
  const surchargeAmount=Number((await db.query('SELECT coalesce(max(so_tien),0)::text AS amount FROM public.phu_thu')).rows[0].amount)+123;
  feeId=(await save({section:'surcharge',entry:{kind:'Ngày lễ / Tết',start:isolatedDate,end:isolatedDate,amount:String(surchargeAmount)}})).value.id;
  const voucherEntries=[
    ['PERCENT','Phần trăm',10,0,100,0,1],['FIXED','Số tiền',1000,0,100,0,1],
    ['MINIMUM','Số tiền',1000,subtotal+1,100,0,1],['EXPIRED','Số tiền',1000,0,100,-2,-1],
    ['FUTURE','Số tiền',1000,0,100,1,2],['LIMITED','Số tiền',1000,0,1,0,1],
    ['USED','Số tiền',1000,0,1,0,1],['FREE','Phần trăm',100,0,100,0,1],
    ['EXACT','Số tiền',1000,subtotal,100,0,1],
  ];
  const voucherCodes={};
  for(const [suffix,kind,value,minimum,quota,start,end] of voucherEntries){
    const id='VT'+tag+suffix,code='TEST'+tag+suffix;voucherIds.push(id);voucherCodes[suffix]=code;
    await db.query("INSERT INTO public.ma_giam_gia(ma_khuyen_mai,ma_voucher,loai_giam,gia_tri_giam,gioi_han_luot,tu_ngay,den_ngay,don_toi_thieu) VALUES($1,$2,$3,$4,$5,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date+$6::int,(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date+$7::int,$8)",[id,code,kind,value,quota,start,end,minimum]);
  }
  await db.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_khach_hang,ma_ghe,gia_co_so_chot,ma_khuyen_mai,tien_giam_chot,trang_thai) VALUES($1,$2,(SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Khách hàng' AND NOT da_khoa LIMIT 1),'B04',$3,$4,1000,'Đã thanh toán')",[voucherTicketId,tripIds[0],subtotal,'VT'+tag+'USED']);
  const options=(await quote(tripIds[0])).vouchers;
  for(const suffix of ['PERCENT','FIXED','LIMITED','EXACT','FREE'])assert.ok(options.some(option=>option.code===voucherCodes[suffix]),suffix+' should be available.');
  for(const suffix of ['MINIMUM','EXPIRED','FUTURE','USED'])assert.equal(options.some(option=>option.code===voucherCodes[suffix]),false,suffix+' should not be offered.');
  await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01'],voucher:voucherCodes.MINIMUM},'POST',400);
  await request('/api/bookings',{action:'book',trip:tripIds[0],seats:['A01'],voucher:voucherCodes.MINIMUM,expectedTotal:0},'POST',400);
  const exact=(await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01'],voucher:voucherCodes.EXACT})).value;
  assert.equal(exact.discount,1000,'The exact minimum qualifies.');
  assert.equal(options.find(option=>option.code===voucherCodes.PERCENT).discount,Math.round(subtotal*.1));
  const discounted=(await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01'],voucher:voucherCodes.FIXED})).value;
  assert.equal(discounted.discount,1000);assert.equal(discounted.total,plain.total-1000);
  const multiple=(await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01','A02']})).value;
  assert.equal(multiple.vouchers.find(option=>option.code===voucherCodes.FIXED).discount,2000);
  assert.equal(multiple.vouchers.some(option=>option.code===voucherCodes.MINIMUM),false,'Combining under-minimum tickets must not unlock a per-ticket voucher.');
  await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01','A02'],voucher:voucherCodes.MINIMUM},'POST',400);
  assert.equal(multiple.vouchers.some(option=>option.code===voucherCodes.LIMITED),false,'Insufficient remaining uses for the chosen seats.');
  await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01','A02'],voucher:voucherCodes.LIMITED},'POST',409);
  await request('/api/bookings',{action:'quote',trip:tripIds[0],seats:['A01'],voucher:voucherCodes.EXPIRED},'POST',400);
  await db.query("UPDATE public.ve SET trang_thai='Đã hủy' WHERE ma_ve=$1",[voucherTicketId]);
  assert.ok((await quote(tripIds[0])).vouchers.some(option=>option.code===voucherCodes.USED),'Canceled tickets release voucher uses.');
  await save(fare(routeIds[0], 300000, 'Limousine'));
  const unrelated = await save(fare(routeIds[3], 90000));
  const withFee=await quote(tripIds[2]);assert.equal(withFee.fee,surchargeAmount);assert.equal(withFee.feeLabel,'Ngày lễ / Tết');
  const nextDate=new Date(new Date(isolatedDate+'T00:00:00Z').getTime()+86400000).toISOString().slice(0,10);
  await save({section:'surcharge',entry:{id:feeId,kind:'Ngày lễ / Tết',start:nextDate,end:nextDate,amount:String(surchargeAmount)}},200,'PUT');
  const otherFee=(await db.query("SELECT loai_phu_thu,so_tien FROM public.phu_thu WHERE (lower(btrim(loai_phu_thu))='cuối tuần' AND extract(isodow FROM $1::date) IN(5,6,7)) OR (lower(btrim(loai_phu_thu))<>'cuối tuần' AND $1::date BETWEEN tu_ngay AND den_ngay) ORDER BY so_tien DESC,ma_phu_thu LIMIT 1",[isolatedDate])).rows[0];
  const withoutFee=await quote(tripIds[2]);assert.equal(withoutFee.feeLabel,Number(otherFee?.so_tien??0)>0?otherFee.loai_phu_thu:null,'No surcharge means no surcharge label.');
  const monday=(await db.query("SELECT date_trunc('week',(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')+interval '121 days')::date::text AS date")).rows[0].date;
  await db.query("UPDATE public.phu_thu SET loai_phu_thu='Cuối tuần',tu_ngay='2020-01-01',den_ngay='2020-01-02',so_tien=$2 WHERE ma_phu_thu=$1",[feeId,surchargeAmount+1]);
  const duplicateWeekend=await save({section:'surcharge',entry:{kind:'Cuối tuần',amount:'500'}},409);
  assert.match(duplicateWeekend.value.message,/cuối tuần đã có/,'One weekly rule, with no dates required.');
  await save({section:'surcharge',entry:{kind:'Ngày lễ / Tết',amount:'500'}},400);
  await request('/api/admin/fares?section=surcharge&id='+feeId,undefined,'DELETE',400);
  for(let day=0;day<14;day++){
    await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=(($2::date+$3::int)+time '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',gio_den_du_kien=(($2::date+$3::int)+time '10:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' WHERE ma_chuyen=$1",[tripIds[2],monday,day]);
    const q=await quote(tripIds[2]);if(day%7>=4){assert.equal(q.fee,surchargeAmount+1);assert.equal(q.feeLabel,'Cuối tuần');}else assert.notEqual(q.feeLabel?.toLowerCase().trim(),'cuối tuần','Monday through Thursday must not have a weekend surcharge.');
    assert.equal((await catalogue()).trips.find(trip=>trip.id===tripIds[2]).fee,q.fee,'Catalogue and checkout apply the same weekly surcharge rule.');
  }
  for(const [day,time,weekend]of [[3,'23:59',false],[4,'00:00',true],[6,'23:59',true],[7,'00:00',false]]){
    await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=(($2::date+$3::int)+$4::time) AT TIME ZONE 'Asia/Ho_Chi_Minh',gio_den_du_kien=((($2::date+$3::int)+$4::time) AT TIME ZONE 'Asia/Ho_Chi_Minh')+interval '2 hours' WHERE ma_chuyen=$1",[tripIds[2],monday,day,time]);
    const q=await quote(tripIds[2]);assert.equal(q.feeLabel==='Cuối tuần',weekend,'Weekday boundaries use Vietnam departure time.');
  }
  weekendBeforeEdit=(await db.query("SELECT ma_phu_thu,loai_phu_thu,so_tien::text FROM public.phu_thu WHERE lower(btrim(loai_phu_thu))='cuối tuần' AND ma_phu_thu<>$1",[feeId])).rows;
  await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=($2::date+4+time '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',gio_den_du_kien=($2::date+4+time '10:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' WHERE ma_chuyen=$1",[tripIds[2],monday]);
  await save({section:'surcharge',entry:{id:feeId,kind:'Cuối tuần',amount:String(surchargeAmount+2)}},200,'PUT');
  assert.equal((await quote(tripIds[2])).fee,surchargeAmount+2,'Changing the one weekly amount needs no date range.');
  assert.equal((await db.query("SELECT count(DISTINCT so_tien)::int AS n FROM public.phu_thu WHERE lower(btrim(loai_phu_thu))='cuối tuần'")).rows[0].n,1,'Legacy weekly rows follow the same single configuration.');
  await save({section:'surcharge',entry:{id:feeId,kind:'Cuối tuần',amount:'0'}},200,'PUT');
  assert.notEqual((await quote(tripIds[2])).feeLabel,'Cuối tuần','Zero disables the weekly fee without deleting referenced rules.');
  const changedPair=await request('/api/tuyen_duong',{id:routeIds[0],originalId:routeIds[0],name:endpoints[3].slice().reverse().join(' - '),from:endpoints[3][1],to:endpoints[3][0],distance:'100',duration:'120',status:'Đang hoạt động'},'PUT',409);
  assert.match(changedPair.value.message,/cả hai chiều/,'Moving a priced route cannot create conflicting fares on an existing pair.');
  assert.deepEqual((await db.query('SELECT diem_di,diem_den FROM public.tuyen_duong WHERE ma_tuyen=$1',[routeIds[0]])).rows[0],{diem_di:endpoints[0][0],diem_den:endpoints[0][1]});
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
  console.log('PASS: weekly Friday/Saturday/Sunday surcharge repeats beyond legacy dates, uses Vietnam midnight boundaries, has a single editable amount without dates and supports zero to disable; holiday date ranges still apply; catalogue and checkout agree; shared fares, vouchers, concurrency and legacy fare protections pass.');
} finally {
  try {
    for(const row of weekendBeforeEdit)await db.query('UPDATE public.phu_thu SET loai_phu_thu=$2,so_tien=$3 WHERE ma_phu_thu=$1',[row.ma_phu_thu,row.loai_phu_thu,row.so_tien]);
    await db.query('DELETE FROM public.ve WHERE ma_ve=$1',[voucherTicketId]);
    if(voucherIds.length)await db.query('DELETE FROM public.ma_giam_gia WHERE ma_khuyen_mai=ANY($1::text[])',[voucherIds]);
    await db.query('DELETE FROM public.phu_thu WHERE ma_phu_thu=$1',[feeId]);
    await db.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=ANY($1::text[])', [routeIds]);
    await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])', [tripIds]);
    await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1', [vehicleId]);
    await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [routeIds]);
  } finally {
    await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1', [tokenHash]);
    await db.end();
  }
}
