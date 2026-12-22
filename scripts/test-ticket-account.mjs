// Real database and real route handlers in a disposable LOCAL database.
// Authentication and external email/payment services are isolated at their module boundaries.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
const require=createRequire(import.meta.url),ts=require('typescript');
require('@next/env').loadEnvConfig(process.env.TEST_ENV_DIR??process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Disposable local database only.');
const {Client,Pool}=require('pg'),control=new Client(),database='funtrip_contact_test_'+randomBytes(6).toString('hex');
const root=process.cwd(),cache=new Map(),sent=[],pdfLegs=[];
let db,created=false,currentUser;
function load(relative){
 const file=path.resolve(root,relative);
 if(cache.has(file))return cache.get(file).exports;
 const entry={exports:{}};cache.set(file,entry);
 function dependency(id){
  if(id.startsWith('.')||id.startsWith('@/')){
   const target=id.startsWith('@/')?path.resolve(root,id.slice(2)):path.resolve(path.dirname(file),id);
   const key=path.relative(root,target).replaceAll('\\','/');
   if(key==='server/db')return {db};
   if(key==='server/auth')return {requireUser:async()=>{if(!currentUser)throw new (load('server/http.ts').ApiError)('Unauthenticated',401);return currentUser;}};
   if(key==='server/payments')return {paymentConfig:()=>({bank:'TEST',account:'111111111',name:'FUNTRIP TEST'})};
   if(key==='server/ticket-email')return {queueTicketEmail:async(_c,id)=>sent.push(id)};
   if(key==='server/ticket-pdf')return {ticketPdf:async legs=>{pdfLegs.push(...legs);return Buffer.from('%PDF-test');}};
   return load(path.relative(root,target)+'.ts');
  }
  return require(id);
 }
 new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText)(dependency,entry,entry.exports);
 return entry.exports;
}
const customer={id:'C',role:'Khách hàng'},admin={id:'A',role:'Quản trị viên'};
const request=body=>new Request('http://localhost/api/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function invoke(handler,body,status=200){const response=await handler(request(body));const result=await response.json();assert.equal(response.status,status,JSON.stringify(result));return result;}
try{
 await control.connect();await control.query(`CREATE DATABASE ${database}`);created=true;
 db=new Pool({database});await db.query(fs.readFileSync('database/schema.sql','utf8'));
 // Fresh installs and seeds must work after the duplicate columns were removed.
 await db.query(fs.readFileSync('database/seed.sql','utf8'));
 await db.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,email,vai_tro) VALUES('C','Khách một','0800000001','one@example.test','Khách hàng'),('B','Khách hai','0800000002','two@example.test','Khách hàng'),('A','Admin','0800000003','admin@example.test','Quản trị viên')");
 await db.query("INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES('R','Contact test','Bến riêng A','Bến riêng B',100,120)");
 await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,so_tien) VALUES('G','R','Limousine',10000)");
 for(const [id,hours] of [['T',800],['T2',824]])await db.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES($1,'R','X001','TX001',now()+$2::int*interval '1 hour',now()+($2::int+2)*interval '1 hour')",[id,hours]);
 const booking=load('app/api/bookings/route.ts').POST,profile=load('app/api/customer/profile/route.ts').PUT;
 await invoke(booking,{action:'quote',trip:'T',seats:['01']},401);
 currentUser=customer;
 const quote=await invoke(booking,{action:'quote',trip:'T',seats:['01']});
 const malicious={name:'Tên giả',phone:'0800000002',email:'attacker@example.test'};
 const result=await invoke(booking,{action:'book',trip:'T',seats:['01'],expectedTotal:quote.total,contact:malicious},201);
 const ticket=result.tickets[0];assert.equal(ticket.name,'Khách một');assert.equal(ticket.phone,'0800000001');
 assert.equal((await db.query('SELECT ma_khach_hang FROM public.ve WHERE ma_ve=$1',[ticket.id])).rows[0].ma_khach_hang,customer.id);
 const before=(await db.query('SELECT * FROM public.ve WHERE ma_ve=$1',[ticket.id])).rows[0];
 for(const invalid of [{name:'',phone:'0800000004',email:'new@example.test'},{name:'Tên mới',phone:'123',email:'new@example.test'},{name:'Tên mới',phone:'0800000004',email:''}])await invoke(profile,invalid,400);
 await invoke(profile,{name:'Tên mới',phone:'0800000002',email:'new@example.test'},409);
 await invoke(profile,{name:'Tên mới',phone:'0800000004',email:'two@example.test'},409);
 await invoke(profile,{name:'Tên mới',phone:'0800000004',email:'new@example.test'});
 assert.deepEqual((await db.query('SELECT * FROM public.ve WHERE ma_ve=$1',[ticket.id])).rows[0],before,'Updating contact must not change ticket, fare snapshots or ownership.');
 const historyResponse=await load('app/api/customer/tickets/route.ts').GET(new Request('http://localhost/api/customer/tickets'));
 assert.equal(historyResponse.status,200);
 const history=(await historyResponse.json()).tickets.find(row=>row.id===ticket.id);
 assert.equal(history.name,'Tên mới');assert.equal(history.phone,'0800000004');
 const {mutateTicket}=load('server/tickets.ts');
 const issued=await mutateTicket(admin,{action:'create',ticket:{id:'ADMINSALE',phone:'0800000004',name:'Fake',trip:'T',seat:'02',price:10000}});
 assert.equal(issued.name,'Tên mới');assert.equal(issued.phone,'0800000004');
 const blocked=phone=>assert.rejects(()=>mutateTicket(admin,{action:'create',ticket:{id:'BLOCKED',phone,trip:'T',seat:'03',price:10000}}),error=>error.status===409);
 await blocked('0800000099');await blocked('0800000003');
 await db.query("UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan='B'");await blocked('0800000002');
 await db.query("UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan='C'");
 await invoke(booking,{action:'book',trip:'T2',seats:['01'],expectedTotal:10000},401);
 await db.query("UPDATE public.tai_khoan SET da_khoa=false WHERE ma_tai_khoan='C'");
 const state=await load('server/state.ts').snapshot();assert.equal(state.tickets.find(row=>row.id===issued.id).name,'Tên mới');
 const download=await load('app/api/tickets/[id]/download/route.ts').GET(new Request('http://localhost/api/tickets/ADMINSALE/download'),{params:Promise.resolve({id:issued.id})});
 assert.equal(download.status,200);assert.equal(pdfLegs[0].name,'Tên mới');assert.equal(pdfLegs[0].phone,'0800000004');
 currentUser={id:'B',role:'Khách hàng'};
 assert.equal((await load('app/api/tickets/[id]/download/route.ts').GET(new Request('http://localhost/api/test'),{params:Promise.resolve({id:issued.id})})).status,403);
 currentUser=admin;await invoke(booking,{action:'quote',trip:'T',seats:['04']},403);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM public.ve WHERE ma_ve=$1',['BLOCKED'])).rows[0].n,0);
 console.log('PASS: fresh seed; account-owned checkout; spoofed contact ignored; profile validation/uniqueness; synchronized customer/admin/PDF details; unchanged ticket prices/ownership; missing/locked/admin accounts rejected; PDF access isolation.');
}finally{
 if(db)await db.end();
 if(created)await control.query(`DROP DATABASE ${database} WITH (FORCE)`);
 await control.end();
}
