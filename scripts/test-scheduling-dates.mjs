import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomBytes,createHash} from 'node:crypto';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());const base=process.env.TEST_BASE_URL??'http://localhost:3100';
assert.ok(['localhost','127.0.0.1','::1'].includes(new URL(base).hostname)&&!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local server and database only.');
const {Pool}=require('pg'),db=new Pool(),tag=Date.now().toString(),route='DTR'+tag,vehicle='DTX'+tag,pastTrip='DTP'+tag,created=[],token=randomBytes(32).toString('hex'),hash=createHash('sha256').update(token).digest('hex'),cookie='funtrip_session='+token;
const iso=offset=>new Date(Date.now()+offset*3600000).toISOString();
async function save(body,method,expected){const response=await fetch(base+'/api/chuyen_xe',{method,headers:{'Content-Type':'application/json',cookie},body:JSON.stringify(body)});const data=await response.json();assert.equal(response.status,expected,JSON.stringify(data));return data;}
try{
 const admin=(await db.query("SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa LIMIT 1")).rows[0],driver=(await db.query("SELECT ma_tai_xe FROM public.tai_xe WHERE trang_thai='Đang hoạt động' LIMIT 1")).rows[0];assert.ok(admin&&driver);await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '15 minutes')",[hash,admin.ma_tai_khoan]);
 await db.query("INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,'Date test','Date A','Date B',100,120)",[route]);await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,'Ghế ngồi',10,1)",[vehicle,'DT-'+tag]);
 const body={route,vehicle,driver:driver.ma_tai_xe,status:'Đã lên lịch'};
 assert.match((await save({...body,depart:iso(-48),arrive:iso(-46)},'POST',400)).message,/quá khứ/);
 const future=await save({...body,depart:iso(24*800),arrive:iso(24*800+2)},'POST',201);created.push(future.id);
 const old={...body,id:pastTrip,originalId:pastTrip,depart:iso(-96),arrive:iso(-94),status:'Hoàn thành'};
 await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien,trang_thai) VALUES($1,$2,$3,$4,$5,$6,'Hoàn thành')",[pastTrip,route,vehicle,driver.ma_tai_xe,old.depart,old.arrive]);
 assert.match((await save({...old,arrive:iso(-93)},'PUT',400)).message,/quá khứ/,'Cannot choose another past arrival even on an old trip.');
 await save(old,'PUT',200);assert.equal((await db.query('SELECT trang_thai FROM public.chuyen_xe WHERE ma_chuyen=$1',[pastTrip])).rows[0].trang_thai,'Hoàn thành','Unchanged historical timestamps remain usable for existing record maintenance.');
 console.log('PASS: new past departures rejected; changed past arrival rejected; future schedules accepted; existing historical timestamps preserved when unchanged.');
}finally{await db.query('DELETE FROM public.chuyen_xe WHERE ma_tuyen=$1',[route]);await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1',[vehicle]);await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=$1',[route]);await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1',[hash]);await db.end();}
