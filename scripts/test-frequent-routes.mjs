import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomInt } from 'node:crypto';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const base=process.env.TEST_BASE_URL??'http://localhost:3100',local=host=>['localhost','127.0.0.1','::1','[::1]'].includes(host);
assert.ok(local(new URL(base).hostname)&&!process.env.DATABASE_URL&&local(process.env.PGHOST??'localhost'),'Local test server and database only.');
const {Pool}=require('pg'),db=new Pool(),tag=Date.now().toString(),accounts=[],ticketIds=[],routeIds=['A','B','C','D'].map(s=>'FQ'+tag+s),tripIds=Array.from({length:9},(_,i)=>'FQT'+tag+i),vehicleId='FQV'+tag;
async function api(path,body,cookie='',expected=200){const response=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();assert.equal(response.status,expected,JSON.stringify(data));return{data,cookie:response.headers.get('set-cookie')?.split(';')[0]};}
let serial=0;
async function booking(owner,index,ageMinutes,status,seats){
 const createdAt=new Date(Date.now()-ageMinutes*60000).toISOString();
 for(const seat of seats){const id='FQ'+tag+(++serial);ticketIds.push(id);
  await db.query('INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,trang_thai,ma_khach_hang) VALUES($1,$2,$3,$4,$5,1000,$6,$7)',[id,tripIds[index],owner.name,owner.phone,seat,status,owner.id]);
  await db.query("INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,tao_luc) VALUES($1,$2,1000,'TEST','0000001','TEST',$3)",[id,'FQP'+tag+serial,createdAt]);
 }
}
try{
 await api('/api/customer/frequent-routes',undefined,'',401);
 for(let i=0;i<2;i++){const username='freq'+tag+i,phone='09'+String(randomInt(0,100000000)).padStart(8,'0'),name='Khách kiểm tra tần suất';const result=await api('/api/auth/register',{username,name,phone,email:username+'@example.test',password:'TestFrequent123!'},'',201);const row=(await db.query('SELECT ma_tai_khoan AS id FROM public.tai_khoan WHERE ten_dang_nhap=$1',[username])).rows[0];accounts.push({...row,name,phone,cookie:result.cookie});}
 const driver=(await db.query("SELECT ma_tai_xe FROM public.tai_xe WHERE trang_thai='Đang hoạt động' LIMIT 1")).rows[0];assert.ok(driver);
 assert.deepEqual((await api('/api/customer/frequent-routes',undefined,accounts[0].cookie)).data.routes,[],'Do not suggest untravelled routes.');
 const a='Bến A '+tag,b='Bến B '+tag,c='Bến C '+tag,d='Bến D '+tag,e='Bến E '+tag,f='Bến F '+tag,endpoints=[[a,b],[b,a],[c,d],[e,f]];
 await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,'Ghế ngồi',10,1)",[vehicleId,'FQ-'+tag]);
 for(let i=0;i<4;i++)await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,100,120)',[routeIds[i],endpoints[i].join(' - '),...endpoints[i]]);
 const tripRoutes=[0,0,1,2,2,2,0,2,3];
 for(let i=0;i<tripIds.length;i++)await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,$2,$3,$4,now()+($5::int*interval '1 day'),now()+($5::int*interval '1 day')+interval '2 hours')",[tripIds[i],routeIds[tripRoutes[i]],vehicleId,driver.ma_tai_xe,14+i]);
 await booking(accounts[0],0,8*1440,'Đã lên xe',['01','02']);
 await booking(accounts[0],1,7*1440,'Đã lên xe',['03']);
 await booking(accounts[0],2,3*1440,'Đã lên xe',['01']);
 await booking(accounts[0],3,2*1440,'Đã lên xe',['01']);
 await booking(accounts[0],4,1440,'Đã lên xe',['02']);
 await booking(accounts[0],6,30,'Chờ thanh toán',['04']);
 await booking(accounts[0],6,1,'Đã hủy',['05']);
 await booking(accounts[1],0,5,'Đã lên xe',['06']);
 await booking(accounts[1],7,5,'Đã thanh toán',['07']);
 const first=(await api('/api/customer/frequent-routes',undefined,accounts[0].cookie)).data.routes;
 assert.deepEqual(first.map(row=>[row.from,row.to,row.count]),[[c,d,2],[a,b,2],[b,a,1]],'Rank all travelled routes by distinct trip count, then most recent travel; multiple seats on one trip count once.');
 await booking(accounts[0],8,1,'Đã lên xe',['01']);
 const topThree=(await api('/api/customer/frequent-routes',undefined,accounts[0].cookie)).data.routes;
 assert.deepEqual(topThree.map(row=>[row.from,row.to,row.count]),[[c,d,2],[a,b,2],[e,f,1]],'Only return the three most travelled routes, using recency to break ties.');
 await booking(accounts[0],5,1,'Chờ thanh toán',['03']);
 assert.equal((await api('/api/customer/frequent-routes',undefined,accounts[0].cookie)).data.routes[0].count,2,'A pending booking is not a travelled journey.');
 await db.query("UPDATE public.ve SET trang_thai='Đã lên xe' WHERE ma_chuyen=$1 AND ma_khach_hang=$2",[tripIds[5],accounts[0].id]);
 assert.equal((await api('/api/customer/frequent-routes',undefined,accounts[0].cookie)).data.routes[0].count,3,'A boarded trip counts as a travelled journey.');
 const other=(await api('/api/customer/frequent-routes',undefined,accounts[1].cookie)).data.routes;assert.deepEqual(other,[{from:a,to:b,count:1}],'Suggestions never include another customer history.');
 assert.deepEqual(Object.keys(other[0]).sort(),['count','from','to']);
 console.log('PASS: only the top three personal travelled routes; distinct journeys then recency; multiple seats count once; paid/pending/canceled and untravelled routes excluded; histories isolated; anonymous access denied.');
}finally{
 if(ticketIds.length){await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve=ANY($1::text[])',[ticketIds]);await db.query('DELETE FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])',[ticketIds]);await db.query('DELETE FROM public.ve WHERE ma_ve=ANY($1::text[])',[ticketIds]);}
 await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])',[tripIds]);await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1',[vehicleId]);await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])',[routeIds]);
 if(accounts.length){const ids=accounts.map(row=>row.id);await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])',[ids]);}await db.end();
}
