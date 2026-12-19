// Real PostgreSQL business-flow regression test. Uses a disposable LOCAL database only.
// Email delivery and bank configuration are stubbed; no email or transfer is sent.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
const require=createRequire(import.meta.url),ts=require('typescript');
require('@next/env').loadEnvConfig(process.env.TEST_ENV_DIR??process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local database only.');
const {Client,Pool}=require('pg'),control=new Client(),name='funtrip_change_test_'+randomBytes(6).toString('hex');
let db,created=false;
const root=process.cwd(),cache=new Map(),config={bank:'BIDV',account:'111111111',name:'FUNTRIP TEST'};
function load(relative){
  const file=path.resolve(root,relative);
  if(cache.has(file))return cache.get(file).exports;
  const settlementModule={exports:{}};cache.set(file,settlementModule);
  function dependency(id){
    if(id.startsWith('.')||id.startsWith('@/')){
      const target=id.startsWith('@/')?path.resolve(root,id.slice(2)):path.resolve(path.dirname(file),id);
      const key=path.relative(root,target).replaceAll('\\','/');
      if(key==='server/db')return {db};
      if(key==='server/payments')return {paymentConfig:()=>config};
      if(key==='server/ticket-email')return {queueTicketEmail:async()=>{}};
      return load(path.relative(root,target)+'.ts');
    }
    return require(id);
  }
  new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText)(dependency,settlementModule,settlementModule.exports);
  return settlementModule.exports;
}
const owner={id:'TESTCUSTOMER',role:'Khách hàng'},admin={id:'TESTADMIN',role:'Quản trị viên'};
const bank={bankBin:'970436',accountNumber:'222222222',accountName:'KHACH THU'};
try{
  await control.connect();await control.query(`CREATE DATABASE ${name}`);created=true;
  db=new Pool({database:name});await db.query(fs.readFileSync('database/schema.sql','utf8'));
  await db.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro) VALUES('TESTCUSTOMER','Khách thử','0900000001','Khách hàng'),('TESTADMIN','Quản trị thử','0900000002','Quản trị viên')");
  await db.query("INSERT INTO public.tai_xe VALUES('D','Tài xế thử','0900000003','E','Đang hoạt động')");
  await db.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES('BUS','TEST-000','Limousine',24,1)");
  for(const [id,from,to,fare] of [['AB','Bến A','Bến B',100000],['BA','Bến B','Bến A',100000],['CD','Bến C','Bến D',150000],['EF','Bến E','Bến F',50000]]){
    await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1::text,$1::text,$2,$3,100,120)',[id,from,to]);
    await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$1,'Limousine','Tất cả',$2)",[id,fare]);
  }
  for(const [id,route,hours,status] of [['A','AB',48,'Đã lên lịch'],['B','AB',72,'Đã lên lịch'],['C','CD',60,'Đã lên lịch'],['E','EF',60,'Đã lên lịch'],['R','BA',96,'Đã lên lịch'],['RLATE','BA',120,'Đã lên lịch'],['TOOLATE','AB',130,'Đã lên lịch'],['EARLY','BA',49,'Đã lên lịch'],['LOCKED','AB',11,'Đã lên lịch'],['CLOSED','AB',60,'Đã hủy']]){
    await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien,trang_thai) VALUES($1,$2,'BUS','D',clock_timestamp()+$3::int*interval '1 hour',clock_timestamp()+($3::int+2)*interval '1 hour',$4)",[id,route,hours,status]);
  }
  async function ticket(id,trip,seat,price=100000){await db.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_ghe,ten_hanh_khach,so_dien_thoai,gia_co_so_chot,trang_thai,ma_khach_hang) VALUES($1,$2,$3,'Khách thử','0900000001',$4,'Đã thanh toán',$5)",[id,trip,seat,price,owner.id]);return id;}
  const change=load('server/ticket-changes.ts');
  const read=async id=>(await db.query('SELECT * FROM public.ve WHERE ma_ve=$1',[id])).rows[0];
  const confirm=async(user,id,trip,seat)=>{const quote=await change.exchangeQuote(user,id,{trip,seat});return change.confirmExchange(user,id,{trip,seat,expectedDifference:quote.settlement.difference,...bank});};
  const one=await ticket('VE001','A','01');await ticket('VE002','B','02');
  const options=await change.exchangeOptions(owner,one);
  assert.ok(options.trips.some(t=>t.id==='C'));assert.ok(options.trips.some(t=>t.id==='E'));
  assert.ok(!options.trips.some(t=>['LOCKED','CLOSED'].includes(t.id)));assert.ok(!options.trips.find(t=>t.id==='B').seats.includes('02'));
  await assert.rejects(()=>change.exchangeQuote({...owner,id:admin.id},one,{trip:'B',seat:'01'}),e=>e.status===403);
  await assert.rejects(()=>change.exchangeQuote(owner,one,{trip:'LOCKED',seat:'01'}),e=>e.status===409);
  await assert.rejects(()=>change.exchangeQuote(owner,one,{trip:'B',seat:'02'}),e=>e.status===409);
  const even=await confirm(owner,one,'B','01');assert.equal(even.settlement.kind,'even');assert.equal((await read(one)).trang_thai,'Đã đổi');
  await ticket('VE009','A','01'); // The old seat really was released.
  const pay=await confirm(admin,even.newTicketId,'C','01');assert.equal(pay.settlement.difference,50000);assert.equal(pay.settlement.fee,0);
  assert.equal((await read(even.newTicketId)).trang_thai,'Đã thanh toán');assert.equal((await read(pay.newTicketId)).trang_thai,'Chờ thanh toán');
  const transfer={id:'1001',gateway:config.bank,accountNumber:config.account,content:pay.exchange.reference,transferAmount:40000};
  await change.receiveExchangePayment(transfer);assert.equal((await read(even.newTicketId)).trang_thai,'Đã thanh toán');
  await change.receiveExchangePayment({...transfer,id:'1002',transferAmount:50000});assert.equal((await read(pay.newTicketId)).trang_thai,'Đã thanh toán');
  assert.equal((await read(even.newTicketId)).trang_thai,'Đã đổi');
  const cheaper=await confirm(owner,pay.newTicketId,'E','01');assert.equal(cheaper.settlement.difference,-100000);
  const refund=(await db.query('SELECT * FROM public.hoan_tien WHERE ma_ve=$1',[pay.newTicketId])).rows[0];assert.equal(Number(refund.so_tien),100000);assert.equal(Number(refund.phi_huy),0);
  assert.equal((await read(cheaper.newTicketId)).trang_thai,'Đã thanh toán');
  // A round trip remains a round trip after replacing either leg, including subsequent exchanges.
  const out=await ticket('VE1000','A','10'),back=await ticket('VE1001','R','10');
  for(const id of [out,back])await db.query("INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,trang_thai,ma_nhom,ma_ve_luot_di) VALUES($1::text,$1::text,100000,'BIDV','111','TEST','Đã thanh toán','GROUP1',$2)",[id,out]);
  const paired=await change.exchangeOptions(owner,out);assert.equal(paired.roundTrip,true);assert.ok(!paired.trips.some(t=>['C','E','TOOLATE'].includes(t.id)));
  await assert.rejects(()=>change.exchangeQuote(owner,out,{trip:'C',seat:'10'}),/ngược lại/);
  await assert.rejects(()=>change.exchangeQuote(owner,back,{trip:'EARLY',seat:'10'}),/đến nơi/);
  const newOut=await confirm(owner,out,'B','10');
  assert.equal((await db.query('SELECT ma_ve_luot_di FROM public.thanh_toan WHERE ma_ve=$1',[back])).rows[0].ma_ve_luot_di,newOut.newTicketId);
  assert.equal((await change.exchangeOptions(owner,newOut.newTicketId)).roundTrip,true);
  await assert.rejects(()=>change.exchangeQuote(owner,newOut.newTicketId,{trip:'C',seat:'11'}),/ngược lại/);
  const newBack=await confirm(admin,back,'RLATE','10');
  const pass=load('lib/boarding-pass.ts');
  const legs=(await db.query('SELECT ma_ve AS id,ma_nhom AS "group",ma_ve_luot_di AS pair,id::float8 AS "order" FROM public.thanh_toan WHERE ma_ve=ANY($1::text[])',[[newOut.newTicketId,newBack.newTicketId]])).rows;
  assert.deepEqual(pass.boardingPasses(legs),[[newOut.newTicketId,newBack.newTicketId]]);
  const cancelId=await ticket('VE2000','A','20',2070),refunds=load('server/refunds.ts');
  const cancellation=await refunds.createRefund(owner.id,{ticketId:cancelId,reason:'Hủy thử',...bank},{cancelPaid:true,ownerId:owner.id,expectedRefund:2070});
  assert.equal(cancellation.refund.amount,2070);assert.equal(Number(cancellation.refund.fee),0);assert.equal((await read(cancelId)).trang_thai,'Đã hủy');
  const locked=await ticket('VE2001','LOCKED','20');
  await assert.rejects(()=>refunds.createRefund(admin.id,{ticketId:locked,reason:'Không đủ 12 tiếng',...bank},{cancelPaid:true}),e=>e.status===409);
  await assert.rejects(()=>change.exchangeOptions(owner,locked),e=>e.status===409);
  await assert.rejects(()=>refunds.createRefund(admin.id,{ticketId:locked,reason:'Hoàn thông thường dưới 12 tiếng',...bank}),e=>e.status===409);
  assert.equal((await refunds.readRefund(locked)).eligibility.allowed,false);
  const directId=await ticket('VE2100','B','21');
  await refunds.createRefund(admin.id,{ticketId:directId,reason:'Hoàn thông thường đủ 12 tiếng',...bank});
  await db.query("UPDATE public.chuyen_xe SET gio_xuat_ben=clock_timestamp()+interval '11 hours',gio_den_du_kien=clock_timestamp()+interval '13 hours' WHERE ma_chuyen='B'");
  const existing=await refunds.readRefund(directId);
  assert.equal(existing.eligibility.allowed,false);assert.equal(existing.refund.status,'Chờ chuyển tiền');
  await refunds.createRefund(admin.id,{ticketId:directId,reason:'Hoàn thông thường đủ 12 tiếng',...bank}); // Existing requests remain accessible.
  await refunds.receiveRefundTransfer({id:'3001',transferType:'out',gateway:config.bank,accountNumber:config.account,
    transferAmount:existing.refund.amount,content:existing.refund.reference,referenceCode:'TEST-REFUND-AFTER-DEADLINE',
    transactionDate:new Date(Date.now()+7*3600000).toISOString().slice(0,19).replace('T',' ')});
  assert.equal((await refunds.readRefund(directId)).refund.status,'Đã hoàn tiền','A request created before the deadline can be completed after it.');
  const zero=await ticket('VE2002','A','21',0);
  await load('server/tickets.ts').mutateTicket(owner,{action:'cancel',ticket:{id:zero}},true);
  assert.equal((await read(zero)).trang_thai,'Đã hủy');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.hoan_tien WHERE ma_ve=$1',[zero])).rows[0].n,0);
  console.log('PASS: real PostgreSQL exchange flows for customer/admin, cross-route and repeated changes, held/released seats, payment difference, refund difference and round-trip links.');
}finally{
  if(db)await db.end();
  if(created)await control.query(`DROP DATABASE ${name} WITH (FORCE)`);
  await control.end();
}
