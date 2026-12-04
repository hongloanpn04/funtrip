import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
const require=createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const {Pool}=require('pg');
const db=new Pool();
const base=process.env.TEST_BASE_URL??'http://localhost:3000';
const tag=String(Date.now()).slice(-8), ticketIds=[], accountIds=[];
let customerCookie='', otherCookie='';
async function api(path,body,cookie='',expected=200){
 const response=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const value=await response.json();assert.equal(response.status,expected,`${path}: ${JSON.stringify(value)}`);
 return {value,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
try {
 for(let i=0;i<2;i++){
  const username=`merge${tag}${i}`;
  const result=await api('/api/auth/register',{username,name:'Kiểm tra hợp nhất',phone:`08${tag.slice(0,7)}${i}`,email:username+'@example.test',password:'MergeTest123!'},'',201);
  const row=(await db.query('SELECT ma_tai_khoan FROM tai_khoan WHERE ten_dang_nhap=$1',[username])).rows[0];accountIds.push(row.ma_tai_khoan);
  if(i===0)customerCookie=result.cookie;else otherCookie=result.cookie;
 }
 const {value:catalogue}=await api('/api/catalogue');
 assert.ok(catalogue.routes.length);
 let trip,seats;
 for(const t of catalogue.trips){const vehicle=catalogue.vehicles.find(v=>v.id===t.vehicle);const perFloor=Math.ceil(Number(vehicle.capacity)/Number(vehicle.floors));const available=Array.from({length:Number(vehicle.capacity)},(_,i)=>(Number(vehicle.floors)>1?(i<perFloor?'A':'B'):'')+String(i%perFloor+1).padStart(2,'0')).filter(s=>!catalogue.occupied.some(o=>o.trip===t.id&&o.seat===s));if(available.length>=2){trip=t;seats=available.slice(0,2);break}}
 assert.ok(trip,'Need a future trip with two free seats and configured fare.');
 await api('/api/bookings',{action:'quote',trip:trip.id,seats},'',401);
 const {value:quote}=await api('/api/bookings',{action:'quote',trip:trip.id,seats},customerCookie);
 assert.ok(quote.total>0);
 const booking={action:'book',trip:trip.id,seats,name:'Kiểm tra hợp nhất',phone:'0901234567',email:'merge@example.test',expectedTotal:quote.total};
 await api('/api/bookings',{...booking,expectedTotal:0},customerCookie,409);
 const {value:booked}=await api('/api/bookings',booking,customerCookie,201);
 ticketIds.push(...booked.tickets.map(t=>t.id));assert.equal(ticketIds.length,2);assert.ok(ticketIds.every(id=>/^VE\d+$/.test(id)));
 await api('/api/bookings',booking,customerCookie,409);
 const first=ticketIds[0];
 const history=(await api('/api/customer/tickets',undefined,customerCookie)).value;
 assert.equal(history.tickets.length,2);
 assert.equal((await api('/api/customer/tickets',undefined,otherCookie)).value.tickets.length,0);
 const deadline=history.tickets.find(t=>t.id===first).expiresAt;
 assert.equal(Date.parse(deadline)-Date.parse(history.tickets.find(t=>t.id===first).createdAt),600000);
 await api('/api/payments/'+first,undefined,'',401);
 await api('/api/payments/'+first,undefined,otherCookie,403);
 await api('/api/payments/'+first+'/qr',undefined,otherCookie,403);
 const {value:payment}=await api('/api/payments/'+first,undefined,customerCookie);
 const again=(await api('/api/payments/'+first,{},customerCookie)).value;assert.equal(again.reference,payment.reference);assert.equal(again.expiresAt,deadline);
 const eventId=String(9000000000000+Date.now());
 const body={id:eventId,transferType:'in',gateway:payment.bank,accountNumber:payment.accountNumber,transferAmount:payment.amount,content:payment.reference,referenceCode:'MERGE-'+tag};
 const raw=JSON.stringify(body),timestamp=String(Math.floor(Date.now()/1000));
 const signature='sha256='+createHmac('sha256',process.env.SEPAY_WEBHOOK_SECRET).update(timestamp+'.'+raw).digest('hex');
 const webhook=()=>fetch(base+'/api/webhooks/sepay',{method:'POST',headers:{'Content-Type':'application/json','x-sepay-timestamp':timestamp,'x-sepay-signature':signature},body:raw});
 assert.equal((await webhook()).status,201);assert.equal((await webhook()).status,201);
 assert.equal((await api('/api/payments/'+first,undefined,customerCookie)).value.ticketStatus,'Đã thanh toán');
 const count=await db.query('SELECT count(*)::int n FROM giao_dich_thanh_toan WHERE sepay_id=$1',[eventId]);assert.equal(count.rows[0].n,1);
 const qr=await fetch(base+'/api/tickets/'+first+'/qr',{headers:{cookie:customerCookie}});assert.equal(qr.status,200);assert.ok(qr.headers.get('content-type').startsWith('image/'));
 await db.query("UPDATE thanh_toan SET tao_luc=clock_timestamp()-interval '11 minutes' WHERE ma_ve=$1",[ticketIds[1]]);
 // The expiry worker may hold the row briefly; verify the deadline immediately and wait for its commit.
 let expired=(await api('/api/payments/'+ticketIds[1],undefined,customerCookie)).value;
 assert.equal(expired.expired,true);
 for(let attempt=0;expired.ticketStatus!=='Đã hủy'&&attempt<20;attempt++){await delay(250);expired=(await api('/api/payments/'+ticketIds[1],undefined,customerCookie)).value;}
 assert.equal(expired.ticketStatus,'Đã hủy');
 await api('/api/payments/'+ticketIds[1],{},customerCookie,409);
 const expiredHistory=(await api('/api/customer/tickets',undefined,customerCookie)).value;
 assert.equal(expiredHistory.tickets.find(t=>t.id===ticketIds[1]).expiredByTimeout,true);
 assert.equal((await api('/api/catalogue')).value.occupied.some(o=>o.trip===trip.id&&o.seat===seats[1]),false);
 const singleQuote=(await api('/api/bookings',{action:'quote',trip:trip.id,seats:[seats[1]]},customerCookie)).value;
 const replacementRequest={...booking,seats:[seats[1]],expectedTotal:singleQuote.total};
 const warning=(await api('/api/bookings',replacementRequest,customerCookie,409)).value;
 assert.equal(warning.code,'SAME_DAY_BOOKING');
 assert.deepEqual(warning.conflicts.flatMap(c=>c.tickets),[first]);
 const replacement=(await api('/api/bookings',{...replacementRequest,acknowledgedTickets:[first]},customerCookie,201)).value.tickets[0];
 ticketIds.push(replacement.id);
 await api('/api/customer',{action:'cancel',ticket:{id:replacement.id,note:'Hủy thanh toán kiểm thử'}},otherCookie,403);
 await api('/api/customer',{action:'cancel',ticket:{id:replacement.id,note:'Hủy thanh toán kiểm thử'}},customerCookie);
 await api('/api/payments/'+replacement.id,{},customerCookie,409);
 assert.equal((await api('/api/catalogue')).value.occupied.some(o=>o.trip===trip.id&&o.seat===seats[1]),false);
 await api('/api/auth/reset',{email:'merge'+tag+'0@example.test'});
 assert.equal((await db.query('SELECT count(*)::int n FROM yeu_cau_mat_khau WHERE ma_tai_khoan=$1 AND NOT da_xu_ly',[accountIds[0]])).rows[0].n,1);
 const {value:mine}=await api('/api/customer',undefined,customerCookie);assert.equal(mine.tickets.length,3);
 console.log('PASS: public catalogue; atomic multi-seat booking; server pricing; ownership; signed payment; duplicate webhook; electronic ticket; history ownership; original countdown; expiry/manual cancellation; manual password reset requests. No real money transferred.');
} finally {
 if(accountIds.length){const rows=await db.query('SELECT ma_ve FROM ve WHERE ma_khach_hang=ANY($1::text[])',[accountIds]);const ids=rows.rows.map(r=>r.ma_ve);if(ids.length){await db.query('DELETE FROM giao_dich_thanh_toan WHERE thanh_toan_id IN(SELECT id FROM thanh_toan WHERE ma_ve=ANY($1::text[]))',[ids]);await db.query('DELETE FROM thanh_toan WHERE ma_ve=ANY($1::text[])',[ids]);await db.query('DELETE FROM nhat_ky_ve WHERE ma_ve=ANY($1::text[])',[ids]);await db.query('DELETE FROM ve WHERE ma_ve=ANY($1::text[])',[ids]);}await db.query('DELETE FROM phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])',[accountIds]);await db.query('DELETE FROM yeu_cau_mat_khau WHERE ma_tai_khoan=ANY($1::text[])',[accountIds]);await db.query('DELETE FROM tai_khoan WHERE ma_tai_khoan=ANY($1::text[])',[accountIds]);}
 await db.end();
}
