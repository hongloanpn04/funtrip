import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomInt,randomUUID,createHmac} from 'node:crypto';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const base=process.env.TEST_BASE_URL??'http://localhost:3100';
const local=host=>['localhost','127.0.0.1','::1','[::1]'].includes(host);
assert.ok(local(new URL(base).hostname)&&!process.env.DATABASE_URL&&local(process.env.PGHOST??'localhost'),'Local test server/database only.');
const {Pool}=require('pg'),db=new Pool(),tag='GP'+randomUUID().slice(0,8),accounts=[],cookies=[],ids=[];
const secret=process.env.TEST_PAYMENT_SECRET??'LOCAL_GROUP_PAYMENT_TEST_SECRET_123456789';
const phone=()=> '08'+String(randomInt(0,100000000)).padStart(8,'0');
async function api(path,body,cookie=cookies[0],status=200){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json();assert.equal(r.status,status,path+': '+JSON.stringify(data));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
async function book(seats){
 const q=(await api('/api/bookings',{action:'quote',trip:tag,seats})).data;
 const booked=(await api('/api/bookings',{action:'book',trip:tag,seats,expectedTotal:q.total,acknowledgedTickets:ids},cookies[0],201)).data.tickets;
 ids.push(...booked.map(t=>t.id));return booked;
}
let event=BigInt(Date.now())*100n;
async function webhook(payment,changes={},eventId=String(++event)){
 const body={id:eventId,transferType:'in',gateway:payment.bank,accountNumber:payment.accountNumber,transferAmount:payment.amount,content:payment.reference,referenceCode:tag+'-'+eventId,...changes};
 const raw=JSON.stringify(body),timestamp=String(Math.floor(Date.now()/1000));
 const signature='sha256='+createHmac('sha256',secret).update(timestamp+'.'+raw).digest('hex');
 const r=await fetch(base+'/api/webhooks/sepay',{method:'POST',headers:{'Content-Type':'application/json','x-sepay-timestamp':timestamp,'x-sepay-signature':signature},body:raw});
 assert.equal(r.status,201,await r.text());return eventId;
}
const states=async selected=>(await db.query('SELECT trang_thai FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve',[selected])).rows.map(t=>t.trang_thai);
try{
 for(let i=0;i<2;i++){
  const username=tag+i,result=await api('/api/auth/register',{username,name:'Khách thử thanh toán '+i,phone:phone(),email:username+'@example.test',password:'GroupTest123!'},'',201);
  accounts.push((await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE ten_dang_nhap=$1',[username])).rows[0].ma_tai_khoan);cookies.push(result.cookie);
 }
 await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1::text,$1::text,$2,$3,100,60)',[tag,'Bến thử đi '+tag,'Bến thử đến '+tag]);
 await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,'Tài xế thử',$2,'E')",[tag,phone()]);
 await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1::text,$1::text,'Ghế ngồi',20,1)",[tag]);
 await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1::text,$1::text,$1::text,$1::text,now()+interval '40 days',now()+interval '40 days 1 hour')",[tag]);
 await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1::text,$1::text,'Ghế ngồi','Tất cả',3000)",[tag]);
 const booked=await book(['01','02']),pair=booked.map(t=>t.id),first=pair[0];
 const payment=(await api('/api/payments/'+first)).data;
 assert.deepEqual(payment.ticketIds,pair);assert.equal(payment.amount,booked.reduce((sum,t)=>sum+Number(t.price),0));
 const second=(await api('/api/payments/'+pair[1])).data;assert.equal(second.reference,payment.reference);assert.equal(second.amount,payment.amount);
 const reopened=await Promise.all(Array.from({length:12},()=>api('/api/payments/'+first,{})));
 assert.ok(reopened.every(result=>result.data.reference===payment.reference),'Concurrent QR reopen preserves the group without exhausting database connections.');
 assert.equal((await api('/api/payments/group',{tickets:pair})).data.reference,payment.reference);
 await api('/api/payments/group',{tickets:pair},cookies[1],403);
 await api('/api/payments/'+first,undefined,cookies[1],403);
 await api('/api/payments/group',{tickets:[first]},cookies[0],409);
 await api('/api/payments/group',{tickets:[first,first]},cookies[0],400);
 await webhook(payment,{accountNumber:'WRONG'});assert.deepEqual(await states(pair),['Chờ thanh toán','Chờ thanh toán']);
 await webhook(payment,{transferAmount:booked[0].price});assert.deepEqual(await states(pair),['Chờ thanh toán','Chờ thanh toán']);
 const repeated=String(++event);await Promise.all([webhook(payment,{},repeated),webhook(payment,{},repeated)]);
 assert.deepEqual(await states(pair),['Đã thanh toán','Đã thanh toán']);
 assert.equal((await db.query('SELECT count(*)::int n FROM public.giao_dich_thanh_toan WHERE sepay_id=$1',[repeated])).rows[0].n,1);
 const qr=[];
 for(const id of pair){const r=await fetch(base+'/api/tickets/'+id+'/qr',{headers:{cookie:cookies[0]}});assert.equal(r.status,200);qr.push(Buffer.from(await r.arrayBuffer()));}
 assert.notDeepEqual(qr[0],qr[1],'Each seat has a different boarding QR.');
 assert.equal((await api('/api/payments/'+pair[1])).data.ticketStatus,'Đã thanh toán');
 const canceled=await book(['03','04']),cancelIds=canceled.map(t=>t.id),cancelPayment=(await api('/api/payments/'+cancelIds[0])).data;
 await api('/api/customer',{action:'cancel',ticket:{id:cancelIds[1]}},cookies[1],403);
 await api('/api/customer',{action:'cancel',ticket:{id:cancelIds[1]}});assert.deepEqual(await states(cancelIds),['Đã hủy','Đã hủy']);
 await webhook(cancelPayment);assert.deepEqual(await states(cancelIds),['Đã hủy','Đã hủy']);
 const expired=await book(['05','06']),expiredIds=expired.map(t=>t.id),late=(await api('/api/payments/'+expiredIds[0])).data;
 await db.query("UPDATE public.thanh_toan SET tao_luc=now()-interval '11 minutes' WHERE ma_ve=ANY($1::text[])",[expiredIds]);
 await api('/api/payments/'+expiredIds[0]);await webhook(late);assert.deepEqual(await states(expiredIds),['Đã hủy','Đã hủy']);
 const raced=await book(['07','08']),racedIds=raced.map(t=>t.id),racePayment=(await api('/api/payments/'+racedIds[0])).data;
 const cancel=fetch(base+'/api/customer',{method:'POST',headers:{'Content-Type':'application/json',cookie:cookies[0]},body:JSON.stringify({action:'cancel',ticket:{id:racedIds[0]}})});
 const [cancelResult]=await Promise.all([cancel,webhook(racePayment)]);assert.ok([200,409].includes(cancelResult.status));
 assert.equal(new Set(await states(racedIds)).size,1,'No half-paid group when cancel races the webhook.');
 const legacy=await book(['09','10']),legacyIds=legacy.map(t=>t.id);
 await db.query('UPDATE public.thanh_toan SET ma_nhom=NULL WHERE ma_ve=ANY($1::text[])',[legacyIds]);
 const legacyPayment=(await api('/api/payments/group',{tickets:legacyIds})).data;assert.equal(legacyPayment.ticketIds.length,2);await webhook(legacyPayment);assert.deepEqual(await states(legacyIds),['Đã thanh toán','Đã thanh toán']);
 const single=await book(['11']),singlePayment=(await api('/api/payments/'+single[0].id)).data;assert.equal(singlePayment.ticketIds.length,1);await webhook(singlePayment);assert.deepEqual(await states([single[0].id]),['Đã thanh toán']);
 console.log('PASS: one total/reference for two seats; atomic confirmation; distinct boarding QR per seat; ownership; short transfer; duplicate/concurrent webhook; cancellation; expiry; late transfer; cancel/payment race; legacy pending grouping; single-seat compatibility. No real money transferred.');
}finally{
 try{
  if(ids.length){await db.query('DELETE FROM public.giao_dich_thanh_toan WHERE thanh_toan_id IN(SELECT id FROM public.thanh_toan WHERE ma_ve=ANY($1::text[]))',[ids]);await db.query('DELETE FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.ve WHERE ma_ve=ANY($1::text[])',[ids]);}
  await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])',[accounts]);await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])',[accounts]);
  await db.query('DELETE FROM public.gia_co_so WHERE ma_gia=$1',[tag]);await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])',[[tag,tag+'R']]);await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=$1',[tag]);await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=$1',[tag]);await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])',[[tag,tag+'R']]);
 }finally{await db.end();}
}

