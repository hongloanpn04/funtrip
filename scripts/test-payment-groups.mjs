import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomInt,randomUUID,createHmac} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const base=process.env.TEST_BASE_URL??'http://localhost:3100';
const local=host=>['localhost','127.0.0.1','::1','[::1]'].includes(host);
assert.ok(local(new URL(base).hostname)&&!process.env.DATABASE_URL&&local(process.env.PGHOST??'localhost'),'Local test server/database only.');
const {Pool}=require('pg'),db=new Pool(),tag='GP'+randomUUID().slice(0,8),accounts=[],cookies=[],ids=[];
const secret=process.env.TEST_PAYMENT_SECRET??'LOCAL_GROUP_PAYMENT_TEST_SECRET_123456789';
const phone=()=> '08'+String(randomInt(0,100000000)).padStart(8,'0');
async function emails(){try{return (await readFile(process.env.EMAIL_CAPTURE_PATH,'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));}catch{return [];}}
async function waitForMail(ticketId,status=201){for(let i=0;i<80;i++){const found=(await emails()).find(mail=>mail.status===status&&mail.body.subject.includes(ticketId));if(found)return found.body;await delay(250);}throw Error('Missing mocked ticket email for '+ticketId);}
async function api(path,body,cookie=cookies[0],status=200){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json();assert.equal(r.status,status,path+': '+JSON.stringify(data));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
async function book(seats){
 const q=(await api('/api/bookings',{action:'quote',quantity:seats.length,trip:tag,seats})).data;
 const booked=(await api('/api/bookings',{action:'book',quantity:seats.length,trip:tag,seats,expectedTotal:q.total,acknowledgedTickets:ids},cookies[0],201)).data.tickets;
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
async function downloadPDF(id,cookie=cookies[0],status=200,capture) {
 const response=await fetch(base+'/api/tickets/'+id+'/download',{headers:cookie?{cookie}:{}});assert.equal(response.status,status);
 if(status!==200)return;
 assert.equal(response.headers.get('content-type'),'application/pdf');assert.match(response.headers.get('content-disposition'),/^attachment; filename="Funtrip-.*\.pdf"$/);assert.equal(response.headers.get('cache-control'),'private, no-store');
 const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
 const document=await require('pdf-lib').PDFDocument.load(bytes);assert.ok(document.getPageCount()>=1);assert.equal(document.getAuthor(),'Funtrip');
 if(capture&&process.env.TICKET_PDF_CAPTURE_DIR){await mkdir(process.env.TICKET_PDF_CAPTURE_DIR,{recursive:true});await writeFile(path.join(process.env.TICKET_PDF_CAPTURE_DIR,capture),bytes);}
 return document;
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
 for(const quantity of [0,-1,1.5,'2'])await api('/api/bookings',{action:'quote',trip:tag,seats:['01'],quantity},cookies[0],400);
 for(const action of ['quote','book'])await api('/api/bookings',{action,trip:tag,seats:['01'],quantity:2,expectedTotal:3000},cookies[0],400);
 const allSeats=Array.from({length:5},(_,i)=>String(i+1).padStart(2,'0'));
 const fullQuote=(await api('/api/bookings',{action:'quote',trip:tag,seats:allSeats,quantity:5})).data;assert.ok(fullQuote.total>=15000);
 const fullBooking=await book(allSeats);assert.equal(fullBooking.length,5);
 const fullPayment=(await api('/api/payments/group',{tickets:fullBooking.map(t=>t.id)})).data;assert.equal(fullPayment.ticketIds.length,5);assert.equal(fullPayment.amount,fullQuote.total);
 await api('/api/bookings',{action:'quote',trip:tag,seats:['01'],quantity:1},cookies[0],409);
 await api('/api/customer',{action:'cancel',ticket:{id:fullBooking[0].id}});assert.deepEqual(await states(fullBooking.map(t=>t.id)),Array(5).fill('Đã hủy'));
 // One booking holds at most 5 seats per direction.
 for(const action of ['quote','book']){const tooMany=(await api('/api/bookings',{action,trip:tag,seats:[...allSeats,'06'],quantity:6,expectedTotal:18000},cookies[0],400)).data;assert.match(tooMany.message,/tối đa 5 ghế/);}
 const booked=await book(['01','02']),pair=booked.map(t=>t.id),first=pair[0];
 const payment=(await api('/api/payments/'+first)).data;
 assert.deepEqual(payment.ticketIds,pair);assert.equal(payment.amount,booked.reduce((sum,t)=>sum+Number(t.price),0));
 const second=(await api('/api/payments/'+pair[1])).data;assert.equal(second.reference,payment.reference);assert.equal(second.amount,payment.amount);
 const reopened=await Promise.all(Array.from({length:12},()=>api('/api/payments/'+first,{})));
 assert.ok(reopened.every(result=>result.data.reference===payment.reference));
 assert.equal((await api('/api/payments/group',{tickets:pair})).data.reference,payment.reference);
 await api('/api/payments/group',{tickets:pair},cookies[1],403);
 await api('/api/payments/'+first,undefined,cookies[1],403);
 await api('/api/payments/group',{tickets:[first]},cookies[0],409);
 await api('/api/payments/group',{tickets:[first,first]},cookies[0],400);
 await downloadPDF(first,'',401);await downloadPDF(first,cookies[1],403);await downloadPDF(first,cookies[0],409);
 await webhook(payment,{accountNumber:'WRONG'});assert.deepEqual(await states(pair),['Chờ thanh toán','Chờ thanh toán']);
 await webhook(payment,{transferAmount:booked[0].price});assert.deepEqual(await states(pair),['Chờ thanh toán','Chờ thanh toán']);
 const repeated=String(++event);await Promise.all([webhook(payment,{},repeated),webhook(payment,{},repeated)]);
 assert.deepEqual(await states(pair),['Đã thanh toán','Đã thanh toán']);
 if(process.env.EMAIL_CAPTURE_PATH){
  const mail=await waitForMail(first);assert.equal(mail.attachment.length,2);assert.equal(mail.to[0].email,(tag+'0@example.test').toLowerCase());
  assert.match(mail.headers.idempotencyKey,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(pair.every(id=>mail.textContent.includes(id)));assert.equal((await emails()).filter(m=>m.status===201&&m.body.subject.includes(first)).length,1);
 }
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
 // Round trip: one payment; one boarding QR per passenger, reused once in each direction.
 const reverse=tag+'R';
 await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1::text,$1::text,$2,$3,100,60)',[reverse,'Bến thử đến '+tag,'Bến thử đi '+tag]);
 await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1::text,$1::text,'Ghế ngồi',20,1)",[reverse]);
 await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) SELECT $1::text,$1::text,$1::text,ma_tai_xe,gio_xuat_ben+interval '2 hours',gio_xuat_ben+interval '3 hours' FROM public.chuyen_xe WHERE ma_chuyen=$2",[reverse,tag]);
 const selection={quantity:2,trip:tag,seats:['12','13'],returnTrip:reverse,returnSeats:['01','02']};
 const fiveSelection={...selection,quantity:5,seats:['12','13','14','15','16'],returnSeats:['01','02','03','04','05']};
 const fiveQuote=(await api('/api/bookings',{action:'quote',...fiveSelection})).data;
 const fiveTickets=(await api('/api/bookings',{action:'book',...fiveSelection,expectedTotal:fiveQuote.total,acknowledgedTickets:ids},cookies[0],201)).data.tickets;ids.push(...fiveTickets.map(t=>t.id));
 const fivePayment=(await api('/api/payments/group',{tickets:fiveTickets.map(t=>t.id)})).data;assert.equal(fivePayment.ticketIds.length,10);assert.equal(fivePayment.passes.length,5);assert.equal(fivePayment.amount,fiveQuote.total);
 await api('/api/customer',{action:'cancel',ticket:{id:fiveTickets[0].id}});assert.deepEqual(await states(fiveTickets.map(t=>t.id)),Array(10).fill('Đã hủy'));
 await db.query("UPDATE public.phuong_tien SET loai_xe='Limousine' WHERE ma_xe=$1",[reverse]);
 const invalid=(await api('/api/bookings',{action:'quote',...selection},cookies[0],409)).data;assert.match(invalid.message,/cùng loại ghế/);
 const invalidBook=(await api('/api/bookings',{action:'book',...selection,expectedTotal:1,acknowledgedTickets:ids},cookies[0],409)).data;assert.match(invalidBook.message,/cùng loại ghế/);
 for(const [capacity,floors,returnSeats] of [[19,1,['01','02']],[20,2,['A01','A02']]]){
  await db.query("UPDATE public.phuong_tien SET loai_xe='Ghế ngồi',so_cho=$2,so_tang=$3 WHERE ma_xe=$1",[reverse,capacity,floors]);
  const allowed=(await api('/api/bookings',{action:'quote',...selection,returnSeats},cookies[0])).data;assert.ok(allowed.total>0,'Same seat category permits a different bus layout.');
 }
 await db.query('UPDATE public.phuong_tien SET so_cho=24,so_tang=2 WHERE ma_xe=$1',[reverse]);selection.returnSeats=['A01','A02'];
 await api('/api/bookings',{action:'quote',...selection,returnSeats:['01']},cookies[0],400);
 await api('/api/bookings',{action:'quote',...selection,returnTrip:tag},cookies[0],409);
 await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=(SELECT gio_den_du_kien FROM public.chuyen_xe WHERE ma_chuyen=$2),gio_den_du_kien=(SELECT gio_den_du_kien+interval '1 hour' FROM public.chuyen_xe WHERE ma_chuyen=$2) WHERE ma_chuyen=$1",[reverse,tag]);
 await api('/api/bookings',{action:'quote',...selection},cookies[0],409); // Equal to arrival is too early.
 // Overnight: the return date must move to the next Vietnam date.
 const day=new Date(Date.now()+86400000*45).toISOString().slice(0,10);
 await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=$2::timestamptz,gio_den_du_kien=$2::timestamptz+interval '1 hour' WHERE ma_chuyen=$1",[tag,day+'T23:30:00+07:00']);
 await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=(SELECT gio_den_du_kien+interval '1 minute' FROM public.chuyen_xe WHERE ma_chuyen=$2),gio_den_du_kien=(SELECT gio_den_du_kien+interval '1 hour 1 minute' FROM public.chuyen_xe WHERE ma_chuyen=$2) WHERE ma_chuyen=$1",[reverse,tag]);
 const rq=(await api('/api/bookings',{action:'quote',...selection})).data;
 const rt=(await api('/api/bookings',{action:'book',...selection,expectedTotal:rq.total,acknowledgedTickets:ids},cookies[0],201)).data.tickets;ids.push(...rt.map(t=>t.id));
 const rp=(await api('/api/payments/'+rt[0].id)).data;assert.equal(rp.amount,rq.total);assert.equal(rp.ticketIds.length,4);assert.equal(rp.passes.length,2);assert.ok(rp.passes.every(pair=>pair.length===2));
 assert.equal((await api('/api/payments/group',{tickets:rt.map(t=>t.id)})).data.reference,rp.reference);
 await webhook(rp);assert.deepEqual(await states(rt.map(t=>t.id)),Array(4).fill('Đã thanh toán'));
 const pdf=await downloadPDF(rt[0].id,cookies[0],200,'round-trip.pdf');assert.ok(pdf.getTitle().includes(rt[0].id));
 const reversePdf=await downloadPDF(rt[2].id);assert.equal(reversePdf.getTitle(),pdf.getTitle());
 await downloadPDF(first,cookies[0],200,'one-way.pdf');
 const getQR=async id=>{const r=await fetch(base+'/api/tickets/'+id+'/qr',{headers:{cookie:cookies[0]}});assert.equal(r.status,200);return Buffer.from(await r.arrayBuffer());};
 assert.deepEqual(await getQR(rp.passes[0][0]),await getQR(rp.passes[0][1]),'Same QR for both directions of one passenger.');
 assert.notDeepEqual(await getQR(rp.passes[0][0]),await getQR(rp.passes[1][0]),'Different passengers get different round-trip QR.');
 if(process.env.EMAIL_CAPTURE_PATH){const mail=await waitForMail(rt[0].id);assert.equal(mail.attachment.length,2);assert.ok(mail.subject.includes('khứ hồi'));assert.ok(mail.textContent.includes('Lượt đi')&&mail.textContent.includes('Lượt về'));assert.deepEqual(Buffer.from(mail.attachment[0].content,'base64'),await getQR(rp.passes[0][0]));}
 const history=(await api('/api/customer/tickets')).data.tickets;assert.deepEqual(history.find(t=>t.id===rp.passes[0][0]).passIds,rp.passes[0]);
 await db.query("UPDATE public.tai_khoan SET vai_tro='Quản trị viên' WHERE ma_tai_khoan=$1",[accounts[1]]);
 const manual=await book(['16','17']);
 await api('/api/admin/tickets',{action:'pay',ticket:{id:manual[1].id}},cookies[1]);
 assert.deepEqual(await states(manual.map(t=>t.id)),['Đã thanh toán','Đã thanh toán'],'Admin confirmation also confirms the full checkout.');
 if(process.env.EMAIL_CAPTURE_PATH){const mail=await waitForMail(manual[0].id);assert.equal(mail.attachment.length,2);}
 const refundAccount={bankBin:'970436',accountNumber:'00987654321',accountName:'KHACH THU',reason:'Khách hủy vé trước 12 tiếng'};
 const cancelPaid=async id=>(await api('/api/tickets/'+id+'/cancel',refundAccount,cookies[0],201)).data;
 const canceledPass=rp.passes[1];
 await cancelPaid(canceledPass[1]);assert.deepEqual(await states(canceledPass),['Đã thanh toán','Đã hủy'],'Canceling the return leg leaves the outbound usable.');
 assert.deepEqual(await getQR(canceledPass[0]),await getQR(canceledPass[1]),'A one-leg cancellation preserves the existing shared boarding QR.');
 await cancelPaid(canceledPass[0]);assert.equal((await api('/api/payments/'+rt[0].id)).data.passes.length,1,'Fully canceled passenger passes are no longer issued.');
 for(const item of manual)await cancelPaid(item.id);
 const canceledCheckout=(await api('/api/payments/'+manual[0].id)).data;assert.equal(canceledCheckout.ticketStatus,'Đã hủy');assert.equal(canceledCheckout.status,'Đã thanh toán','Bank payment history remains paid after ticket cancellation.');assert.deepEqual(canceledCheckout.passes,[]);
 await downloadPDF(manual[0].id,cookies[0],409);
 const pass=rp.passes[0];
 const unchangedQR=await getQR(pass[0]);
 await api('/api/admin/tickets',{action:'exchange',ticket:{id:pass[0],trip:tag,seat:'15'}},cookies[1]);
 assert.deepEqual(await getQR(pass[0]),unchangedQR,'Round-trip QR remains stable after a seat exchange.');
 await api('/api/admin/tickets',{action:'exchange',ticket:{id:pass[1],trip:tag,seat:'16'}},cookies[1],409);
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:pass[0],trip:tag}},cookies[1]);
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:pass[0],trip:tag}},cookies[1],409);
 assert.deepEqual(await states([pass[1]]),['Đã thanh toán'],'Outbound scan does not consume the return leg.');
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:pass[1],trip:tag}},cookies[1],409);
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:pass[1],trip:reverse}},cookies[1]);
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:pass[1],trip:reverse}},cookies[1],409);
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:single[0].id,trip:tag}},cookies[1]);
 await api('/api/admin/tickets',{action:'check-in',ticket:{id:single[0].id,trip:tag}},cookies[1],409);
 if(process.env.EMAIL_CAPTURE_PATH){
  const retryUser=tag+'retry',registered=await api('/api/auth/register',{username:retryUser,name:'Khách thử gửi lại',phone:phone(),email:'retry-'+tag+'@example.test',password:'RetryMail123!'},'',201);
  accounts.push((await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE ten_dang_nhap=$1',[retryUser])).rows[0].ma_tai_khoan);
  const rq=(await api('/api/bookings',{action:'quote',trip:tag,seats:['14']},registered.cookie)).data;
  const retryTicket=(await api('/api/bookings',{action:'book',trip:tag,seats:['14'],expectedTotal:rq.total},registered.cookie,201)).data.tickets[0];ids.push(retryTicket.id);
  const retryPayment=(await api('/api/payments/'+retryTicket.id,undefined,registered.cookie)).data;
  await webhook(retryPayment);const failed=await waitForMail(retryTicket.id,503);
  assert.equal((await api('/api/payments/'+retryTicket.id,undefined,registered.cookie)).data.ticketStatus,'Đã thanh toán');
  await db.query("UPDATE public.nhat_ky_ve SET thoi_diem=now()-interval '1 second' WHERE ma_ve=$1 AND hanh_dong='Email vé điện tử · Chờ gửi'",[retryTicket.id]);
  const retried=await waitForMail(retryTicket.id);assert.equal(retried.headers.idempotencyKey,failed.headers.idempotencyKey);
  for(let i=0;i<20;i++){if((await api('/api/payments/'+retryTicket.id,undefined,registered.cookie)).data.emailStatus==='sent')break;await delay(100);}
  assert.equal((await api('/api/payments/'+retryTicket.id,undefined,registered.cookie)).data.emailStatus,'sent');
  const all=await emails();assert.ok(!all.some(mail=>mail.body.subject.includes(cancelIds[0])||mail.body.subject.includes(expiredIds[0])),'Canceled/expired payments never send tickets.');
 }
 console.log('PASS: round-trip reversed endpoints; same seat category with different bus capacities/floors; equal seat counts; equal-arrival rejection; overnight return; atomic two-leg pricing/booking/payment; same boarding QR across both legs; one scan per direction; wrong-trip and repeated-scan rejection.');
 console.log('PASS: one total/reference for two seats; atomic confirmation; distinct boarding QR per seat; ownership; short transfer; duplicate/concurrent webhook; cancellation; expiry; late transfer; cancel/payment race; legacy pending grouping; single-seat compatibility. No real money transferred.');
}finally{
 try{
  if(ids.length){await db.query('DELETE FROM public.giao_dich_hoan_tien WHERE hoan_tien_id IN(SELECT id FROM public.hoan_tien WHERE ma_ve=ANY($1::text[]))',[ids]);await db.query('DELETE FROM public.hoan_tien WHERE ma_ve=ANY($1::text[])',[ids]);}
  if(ids.length){await db.query('DELETE FROM public.giao_dich_thanh_toan WHERE thanh_toan_id IN(SELECT id FROM public.thanh_toan WHERE ma_ve=ANY($1::text[]))',[ids]);await db.query('DELETE FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.nhat_ky_ve WHERE ma_ve=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.ve WHERE ma_ve=ANY($1::text[])',[ids]);}
  await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])',[accounts]);await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])',[accounts]);
  await db.query('DELETE FROM public.gia_co_so WHERE ma_gia=$1',[tag]);await db.query('DELETE FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[])',[[tag,tag+'R']]);await db.query('DELETE FROM public.phuong_tien WHERE ma_xe=ANY($1::text[])',[[tag,tag+'R']]);await db.query('DELETE FROM public.tai_xe WHERE ma_tai_xe=$1',[tag]);await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])',[[tag,tag+'R']]);
 }finally{await db.end();}
}
