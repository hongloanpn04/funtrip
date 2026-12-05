import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomBytes,createHash,randomInt} from 'node:crypto';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const base=process.env.TEST_BASE_URL??'http://localhost:3100';
assert.ok(['localhost','127.0.0.1','::1'].includes(new URL(base).hostname)&&!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local test database and server only.');
const {Pool}=require('pg'),db=new Pool(),tag=Date.now().toString(),prefix='phone'+tag,routeId='PHR'+tag,tripId='PHT'+tag,vehicleId='PHX'+tag,token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex'),adminCookie='funtrip_session='+token;
const phone=()=> '09'+String(randomInt(0,100000000)).padStart(8,'0');let serial=0;
async function api(url,body,cookie='',method='POST',expected=200){const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});const data=await response.json();if(expected!==null)assert.equal(response.status,expected,JSON.stringify(data));return{status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};}
const registration=(suffix,name,number)=>({username:prefix+suffix,name,phone:number,email:prefix+suffix+'@example.test',password:'PhoneTest123!'});
const issue=(name,number,seat)=>api('/api/admin/tickets',{action:'create',ticket:{id:'PHV'+tag+(++serial),name,phone:number,trip:tripId,seat,price:2000}},adminCookie,'POST',null);
try{
 const admin=(await db.query("SELECT ma_tai_khoan,ho_ten,so_dien_thoai FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa LIMIT 1")).rows[0],driver=(await db.query("SELECT ma_tai_xe FROM public.tai_xe WHERE trang_thai='Đang hoạt động' LIMIT 1")).rows[0];assert.ok(admin&&driver);
 await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '15 minutes')",[hash,admin.ma_tai_khoan]);
 const a=registration('A','Khách A',phone()),b=registration('B','Khách B',phone());const customerA=await api('/api/auth/register',a,'','POST',201),customerB=await api('/api/auth/register',b,'','POST',201);
 const bId=(await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE ten_dang_nhap=$1',[b.username])).rows[0].ma_tai_khoan;
 await api('/api/auth/register',registration('DUPADMIN','Tên khác',admin.so_dien_thoai),'','POST',409);
 await api('/api/admin/accounts',{...registration('DUPUSER','Tên khác',a.phone),role:'Quản trị viên'},adminCookie,'POST',409);
 await api('/api/admin/accounts',{...b,id:bId,phone:admin.so_dien_thoai,role:'Quản trị viên'},adminCookie,'PUT',409);
 await api('/api/customer/profile',{name:b.name,phone:admin.so_dien_thoai,email:b.email},customerB.cookie,'PUT',409);
 await db.query("INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,'Test phone','Bến A phone','Bến B phone',100,120)",[routeId]);
 await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,'Ghế ngồi',20,1)",[vehicleId,'PH-'+tag]);
 await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,$2,$3,$4,now()+interval '30 days',now()+interval '30 days 2 hours')",[tripId,routeId,vehicleId,driver.ma_tai_xe]);
 await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,so_tien) VALUES($1,$2,'Ghế ngồi',2000)",['PHG'+tag,routeId]);
 assert.equal((await issue('Tên giả',a.phone,'01')).status,409,'Admin cannot override a customer identity.');
 assert.equal((await issue('Tên giả',admin.so_dien_thoai,'01')).status,409,'Admin phone has the same identity rule.');
 const known=await issue('  KHÁCH A  ',a.phone,'01');assert.equal(known.status,200);assert.equal(known.data.name,a.name);
 await api('/api/customer/profile',{name:'Khách A đã sửa tên',phone:a.phone,email:a.email},customerA.cookie,'PUT',200);
 assert.equal((await issue(a.name,a.phone,'07')).status,409);
 assert.equal((await issue('Khách A đã sửa tên',a.phone,'07')).status,200,'One account can correct its own name.');
 const guestPhone=phone();assert.equal((await issue('Khách vãng lai',guestPhone,'02')).status,200);assert.equal((await issue('Người khác',guestPhone,'03')).status,409);
 const repeat=await issue('KHÁCH VÃNG LAI',guestPhone,'03');assert.equal(repeat.status,200);assert.equal(repeat.data.name,'Khách vãng lai','One person can have multiple tickets with the same phone.');
 await api('/api/auth/register',registration('GUEST','Người khác',guestPhone),'','POST',409);
 await api('/api/customer/profile',{name:b.name,phone:guestPhone,email:b.email},customerB.cookie,'PUT',409);
 const racePhone=phone(),race=await Promise.all([issue('Người một',racePhone,'04'),issue('Người hai',racePhone,'05')]);assert.deepEqual(race.map(row=>row.status).sort(),[200,409]);
 const crossPhone=phone(),cross=await Promise.all([api('/api/auth/register',registration('RACE','Khách đăng ký',crossPhone),'','POST',null),issue('Khách xuất vé',crossPhone,'06')]);assert.ok(cross[0].status===201&&cross[1].status===409||cross[0].status===409&&cross[1].status===200,'Registration and ticket issuance serialize the same phone.');
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.ve WHERE ma_chuyen=$1 AND ma_ghe=$2',[tripId,'01'])).rows[0].n,1);
 console.log('PASS: one phone per identity across administrator/customer registration, account editing, profiles and ticket issuance; known names canonicalized; multiple tickets per person allowed; guest conflicts blocked; concurrent different identities cannot claim one phone.');
}finally{
 await db.query('DELETE FROM public.thanh_toan WHERE ma_ve IN(SELECT ma_ve FROM public.ve WHERE ma_chuyen=$1)',[tripId]);await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve IN(SELECT ma_ve FROM public.ve WHERE ma_chuyen=$1)',[tripId]);await db.query('DELETE FROM public.ve WHERE ma_chuyen=$1',[tripId]);await db.query('DELETE FROM public.gia_co_so WHERE ma_tuyen=$1',[routeId]);await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=$1',[tripId]);await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1',[vehicleId]);await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=$1',[routeId]);
 const ids=(await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE ten_dang_nhap LIKE $1',[prefix+'%'])).rows.map(row=>row.ma_tai_khoan);if(ids.length){await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])',[ids]);}await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1',[hash]);await db.end();
}
