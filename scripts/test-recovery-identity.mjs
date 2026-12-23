// Real recovery routes, isolated PostgreSQL database, mocked outbound email only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes,createHash} from 'node:crypto';
const require=createRequire(import.meta.url),ts=require('typescript');
require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local database only.');
const {Client,Pool}=require('pg'),control=new Client(),database='funtrip_recovery_test_'+randomBytes(6).toString('hex');
let db,created=false;
const root=process.cwd(),cache=new Map(),mail=[],originalFetch=globalThis.fetch;
const previousKey=process.env.BREVO_API_KEY,previousSender=process.env.BREVO_SENDER_EMAIL;
process.env.BREVO_API_KEY='test-only';process.env.BREVO_SENDER_EMAIL='sender@example.test';
globalThis.fetch=async(input,options)=>{
  assert.equal(String(input),'https://api.brevo.com/v3/smtp/email','No real network request is permitted in this test.');
  mail.push(JSON.parse(options.body));return new Response('{}',{status:201});
};
function load(relative){
  const file=path.resolve(root,relative);
  if(cache.has(file))return cache.get(file).exports;
  const loadedModule={exports:{}};cache.set(file,loadedModule);
  function dependency(id){
    if(id==='next/headers')return {cookies:async()=>({get:()=>undefined,set:()=>{}})};
    if(id.startsWith('.')||id.startsWith('@/')){
      const target=id.startsWith('@/')?path.resolve(root,id.slice(2)):path.resolve(path.dirname(file),id);
      if(path.relative(root,target).replaceAll('\\','/')==='server/db')return {db};
      return load(path.relative(root,target)+'.ts');
    }
    return require(id);
  }
  new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText)(dependency,loadedModule,loadedModule.exports);
  return loadedModule.exports;
}
try {
  await control.connect();await control.query(`CREATE DATABASE ${database}`);created=true;
  db=new Pool({database});await db.query(fs.readFileSync('database/schema.sql','utf8'));
  const auth=load('server/auth.ts'),recovery=load('app/api/auth/recovery/route.ts'),accountApi=load('app/api/auth/[action]/route.ts');
  const originalPassword='RecoveryOld123!',newPassword='RecoveryNew123!',hash=await auth.hashPassword(originalPassword);
  const accounts=[{id:'ADMIN',phone:'0900011111',email:'admin@example.test',role:'Quản trị viên'},{id:'CUSTOMER',phone:'0900022222',email:'customer@example.test',role:'Khách hàng'}];
  for(const a of accounts)await db.query('INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,email,vai_tro,ten_dang_nhap,mat_khau_hash) VALUES($1::text,$1::text,$2::text,$3,$4,$2::text,$5)',[a.id,a.phone,a.email,a.role,hash]);
  async function call(body,status=200,action){
    // Cases are independent of the separate, unchanged rate-limit behavior.
    await db.query('DELETE FROM public.thu_dang_nhap');
    if(body && (!action || action==='reset')){const owner=accounts.find(a=>a.email.toLowerCase()===String(body.email??'').toLowerCase());const omit=body.omitContext;body={...body,audience:body.audience??(owner?.role==='Quản trị viên'||body.role==='Quản trị viên'?'admin':'customer'),...(!omit?{loginIdentifier:body.loginIdentifier??body.phone??owner?.phone}:{})};delete body.omitContext;}
    const request=new Request('http://localhost/api/auth/'+(action??'recovery'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const response=action?await accountApi.POST(request,{params:Promise.resolve({action})}):await recovery.POST(request);
    const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data;
  }
  const latestCode=()=>mail.at(-1).textContent.match(/\b\d{8}\b/)[0];
  await db.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,email,vai_tro,ten_dang_nhap,mat_khau_hash) VALUES('CUSTOMER2','Second customer','0900044444','second.customer@example.test','Khách hàng','0900044444',$1)",[hash]);
  await call({action:'send',audience:'customer',email:'second.customer@example.test',loginIdentifier:accounts[1].phone},404);
  assert.equal(mail.length,0,'An existing email belonging to a different customer must not receive OTP for the entered phone.');
  const confirm=(a,resetToken)=>({email:a.email,action:'confirm',resetToken,password:newPassword,confirmation:newPassword});
  for(const [index,a] of accounts.entries()){
    const other=accounts[1-index],before=mail.length;
    if(a.role==='Khách hàng'){
      const missing=await call({action:'send',email:a.email,omitContext:true},400);assert.match(missing.message,/số điện thoại/);
      for(const invalid of [a.email,'123','+84900022222','abcdefghij'])await call({action:'send',email:a.email,loginIdentifier:invalid},400);
    }
    await call({action:'send'},400);
    await call({action:'send',email:'invalid-email'},400);
    await call({action:'send',email:a.email,audience:a.role==='Quản trị viên'?'customer':'admin'},404);
    await call({...a,action:'send',email:'unknown@example.test'},404);
    const mismatch=await call({action:'send',email:a.email,loginIdentifier:other.phone},404);
    assert.equal(mismatch.message,a.role==='Quản trị viên'?'Vui lòng nhập email đã được lưu trong thông tin tài khoản quản trị viên.':'Vui lòng nhập email đã dùng khi đăng ký tài khoản.');
    await call({action:'send',email:a.email,loginIdentifier:other.email},a.role==='Khách hàng'?400:404);
    assert.equal(mail.length,before,'Invalid or unknown emails never receive a code.');
    assert.equal((await db.query("SELECT count(*)::int n FROM public.phien_dang_nhap WHERE token_hash LIKE 'reset:%'")).rows[0].n,0);
    const sent=await call({action:'send',email:a.email.toUpperCase(),loginIdentifier:a.phone});
    const code=latestCode();assert.match(code,/^\d{8}$/);assert.equal(mail.at(-1).to[0].email,a.email);assert.ok(!JSON.stringify(sent).includes(code));
    const ttl=Date.parse(sent.expiresAt)-Date.now();assert.ok(ttl>110000&&ttl<=120000);
    await call({email:other.email,action:'verify',code},400);
    await call({email:a.email,action:'verify',code,audience:a.role==='Quản trị viên'?'customer':'admin'},400);
    await call({email:a.email,loginIdentifier:other.phone,action:'verify',code},400);
    const verified=await call({email:a.email,loginIdentifier:a.phone,action:'verify',code});
    await call({...confirm(a,verified.resetToken),audience:a.role==='Quản trị viên'?'customer':'admin'},410);
    await call({...confirm(a,verified.resetToken),loginIdentifier:other.phone},410);
    await call({...confirm(a,verified.resetToken),email:other.email},410);
    assert.equal((await db.query('SELECT mat_khau_hash FROM public.tai_khoan WHERE ma_tai_khoan=$1',[a.id])).rows[0].mat_khau_hash,hash);
    const sessionHash=createHash('sha256').update(randomBytes(32)).digest('hex');
    await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '10 minutes')",[sessionHash,a.id]);
    const peerHash=(await db.query('SELECT mat_khau_hash FROM public.tai_khoan WHERE ma_tai_khoan=$1',[other.id])).rows[0].mat_khau_hash;
    await call({...confirm(a,verified.resetToken),id:other.id,phone:other.phone,loginIdentifier:a.phone});
    assert.equal((await db.query('SELECT mat_khau_hash FROM public.tai_khoan WHERE ma_tai_khoan=$1',[other.id])).rows[0].mat_khau_hash,peerHash,'Email owns the reset; an injected target ID/phone cannot change a different account.');
    await call(confirm(a,verified.resetToken),410);
    assert.equal((await db.query('SELECT count(*)::int n FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1',[a.id])).rows[0].n,0);
    const loginAction=a.role==='Quản trị viên'?'admin-login':'login';
    await call({username:a.phone,password:originalPassword},401,loginAction);
    assert.equal((await call({username:a.phone,password:newPassword},200,loginAction)).role,a.role);
    await call({username:a.email,password:newPassword},a.role==='Quản trị viên'?401:200,loginAction);
  }
  const a=accounts[0],b=accounts[1];
  await call({...a,action:'send'});const oldCode=latestCode();
  await call({...a,action:'send'});await call({...a,action:'verify',code:oldCode},400);
  await db.query("UPDATE public.phien_dang_nhap SET het_han=now()-interval '1 minute' WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset:%'",[a.id]);
  await call({...a,action:'verify',code:latestCode()},400);
  await call({...a,action:'send'});let proof=await call({...a,action:'verify',code:latestCode()});
  await db.query("UPDATE public.phien_dang_nhap SET het_han=now()-interval '1 minute' WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset-proof:%'",[a.id]);
  await call(confirm(a,proof.resetToken),410);
  await call({...a,action:'send'});proof=await call({...a,action:'verify',code:latestCode()});
  await db.query('UPDATE public.tai_khoan SET so_dien_thoai=$2 WHERE ma_tai_khoan=$1',[a.id,'0900033333']);
  await call(confirm(a,proof.resetToken),410);
  await call({...confirm(a,proof.resetToken),phone:'0900033333'},410);
  await db.query('UPDATE public.tai_khoan SET so_dien_thoai=$2,da_khoa=true WHERE ma_tai_khoan=$1',[a.id,a.phone]);
  const before=mail.length;await call({...a,action:'send'},404);assert.equal(mail.length,before);
  await call(confirm(a,proof.resetToken),410);
  await call({phone:b.phone,email:a.email},404,'reset');
  await call({email:b.email,loginIdentifier:a.phone},404,'reset');
  await call({},400,'reset');
  await call({email:b.email},200,'reset');
  assert.deepEqual((await db.query('SELECT ma_tai_khoan FROM public.yeu_cau_mat_khau')).rows,[{ma_tai_khoan:b.id}]);
  console.log('PASS: customer phone/email pair required at every recovery step; email alone and invalid phones rejected; admin recovery preserved; exact mismatch message; unknown emails rejected; OTP/proof account binding; injected IDs cannot target another account; expiry/resend/replay, contact-change invalidation, locked-account rejection, login and session revocation. No real email sent.');
}finally{
  globalThis.fetch=originalFetch;
  if(previousKey===undefined)delete process.env.BREVO_API_KEY;else process.env.BREVO_API_KEY=previousKey;
  if(previousSender===undefined)delete process.env.BREVO_SENDER_EMAIL;else process.env.BREVO_SENDER_EMAIL=previousSender;
  if(db)await db.end();
  if(created)await control.query(`DROP DATABASE ${database} WITH (FORCE)`);
  await control.end();
}
