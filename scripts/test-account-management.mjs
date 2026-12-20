// Exercise the real account API and authentication against a disposable local PostgreSQL database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes,createHash} from 'node:crypto';
import {provisionAdmins} from './provision-admins.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local database only.');
const {Client,Pool}=require('pg'),control=new Client(),name='funtrip_accounts_test_'+randomBytes(6).toString('hex');
let db,created=false,activeToken='';
const root=process.cwd(),cache=new Map();
function load(relative){
  const file=path.resolve(root,relative);
  if(cache.has(file))return cache.get(file).exports;
  const loadedModule={exports:{}};cache.set(file,loadedModule);
  function dependency(id){
    if(id==='next/headers')return {cookies:async()=>({get:key=>key==='funtrip_session'&&activeToken?{value:activeToken}:undefined})};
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
try{
  await control.connect();await control.query(`CREATE DATABASE ${name}`);created=true;
  db=new Pool({database:name});await db.query(fs.readFileSync('database/schema.sql','utf8'));
  const auth=load('server/auth.ts'),api=load('app/api/admin/accounts/route.ts');
  const password=await auth.hashPassword('AccountTest123!');
  for(const [id,role,phone] of [['ADMIN1','Quản trị viên','0900000001'],['ADMIN2','Quản trị viên','0900000002'],['CUSTOMER','Khách hàng','0900000003']]){
    await db.query('INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,mat_khau_hash) VALUES($1,$2,$3,$2,$4,$5)',[id,role,phone,id.toLowerCase(),password]);
  }
  const setupClient=await db.connect();
  try{
    const candidates=[7,8,9].map(n=>({name:'Admin '+n,phone:'090000000'+n,email:'admin'+n+'@example.test',passwordHash:password}));
    assert.equal((await provisionAdmins(setupClient,candidates)).count,4);
    assert.equal((await provisionAdmins(setupClient,candidates)).added.length,0,'Repeated setup never creates a fifth admin or resets existing passwords.');
    assert.equal((await db.query("SELECT count(*)::int n FROM public.tai_khoan WHERE vai_tro='Quản trị viên'")).rows[0].n,4);
  }finally{setupClient.release();}
  async function session(id){const token=randomBytes(32).toString('hex');await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '10 minutes')",[createHash('sha256').update(token).digest('hex'),id]);return token;}
  const adminToken=await session('ADMIN1'),customerToken=await session('CUSTOMER');
  const read=async id=>(await db.query('SELECT * FROM public.tai_khoan WHERE ma_tai_khoan=$1',[id])).rows[0];
  async function call(method,body,status){const response=await api[method](new Request('http://localhost/api/admin/accounts',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data;}
  const draft={name:'Khách mới',phone:'0900000004',username:'newcustomer',email:'newcustomer@example.test',password:'AccountTest123!'};
  await call('POST',draft,401);
  activeToken=customerToken;await call('POST',draft,403);await call('POST',{...draft,role:'Quản trị viên'},403);
  activeToken=adminToken;
  for(const phone of [undefined,null,'','090000001','09000000001','1900000004','09abcdef01','090 000004'])await call('POST',{...draft,phone},400);
  for(const email of [undefined,null,'','   ','invalid-email'])await call('POST',{...draft,email},400);
  await call('POST',{...draft,role:'Không hợp lệ'},403);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.tai_khoan WHERE so_dien_thoai='0900000004'")).rows[0].n,0);
  const createdAccount=await call('POST',draft,201);assert.equal((await read(createdAccount.id)).vai_tro,'Khách hàng');
  assert.equal((await read(createdAccount.id)).ten_dang_nhap,draft.phone,'Server must derive username from phone, ignoring a custom username.');
  await call('PUT',{id:createdAccount.id,name:draft.name,phone:'0900000006',email:draft.email,username:'ignored-name'},200);
  assert.equal((await read(createdAccount.id)).ten_dang_nhap,'0900000006','Changing the phone must update the login name.');
  await call('PUT',{id:createdAccount.id,name:draft.name,phone:draft.phone,email:draft.email},200);
  for(const phone of ['090000001','09000000001','1900000004','09abcdef01'])await call('PUT',{id:createdAccount.id,name:draft.name,phone,email:draft.email},400);
  assert.equal((await read(createdAccount.id)).so_dien_thoai,draft.phone,'Invalid phone edits must leave account data unchanged.');
  await call('POST',{...draft,name:'Quản trị mới',phone:'0900000005',email:'newadmin@example.test',role:'Quản trị viên'},403);
  assert.equal((await db.query("SELECT count(*)::int n FROM public.tai_khoan WHERE vai_tro='Quản trị viên'")).rows[0].n,4);
  await call('PUT',{id:createdAccount.id,name:draft.name,phone:draft.phone,locked:true},200);
  assert.equal((await read(createdAccount.id)).email,draft.email,'Locking customers without an email field must preserve the address.');
  const edit={id:'CUSTOMER',name:'Khách đã cập nhật',phone:'0900000003',username:'customer',locked:false};
  await call('PUT',{...edit,role:'Quản trị viên'},403);assert.equal((await read('CUSTOMER')).vai_tro,'Khách hàng');
  assert.equal((await read('CUSTOMER')).ho_ten,'Khách hàng','Rejected role changes are atomic.');
  await call('PUT',edit,200);assert.equal((await read('CUSTOMER')).ho_ten,edit.name);assert.equal((await read('CUSTOMER')).vai_tro,'Khách hàng');
  await call('PUT',{...edit,email:'customer@example.test'},200);
  for(const email of [null,'','   ','invalid-email'])await call('PUT',{...edit,email},400);
  assert.equal((await read('CUSTOMER')).email,'customer@example.test','Blank or invalid updates must not erase the recovery email.');
  await call('PUT',{...edit,email:'NEWCUSTOMER@example.test'},409);
  assert.equal((await read('CUSTOMER')).email,'customer@example.test','Duplicate email rejection must be atomic.');
  await call('PUT',{...edit,role:'Khách hàng'},200); // Older clients may submit the unchanged role.
  await call('PUT',{...edit,locked:true},200);assert.equal((await read('CUSTOMER')).da_khoa,true);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.phien_dang_nhap WHERE ma_tai_khoan='CUSTOMER'")).rows[0].n,0);
  await call('PUT',edit,200);assert.equal((await read('CUSTOMER')).da_khoa,false);
  await session('CUSTOMER');await call('PUT',{...edit,password:'NewAccountPass123!'},200);
  assert.ok(await auth.verifyPassword('NewAccountPass123!',(await read('CUSTOMER')).mat_khau_hash));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.phien_dang_nhap WHERE ma_tai_khoan='CUSTOMER'")).rows[0].n,0);
  const adminEdit={id:'ADMIN2',name:'Quản trị viên',phone:'0900000002',username:'admin2',locked:false};
  await call('PUT',{...adminEdit,role:'Khách hàng'},403);assert.equal((await read('ADMIN2')).vai_tro,'Quản trị viên');
  const adminBefore=await read('ADMIN2');
  await call('PUT',{...adminEdit,name:'Quản trị cập nhật'},403);
  await call('PUT',{...adminEdit,locked:true},403);
  await call('PUT',{...adminEdit,locked:false},403);
  await call('PUT',{...adminEdit,password:'ForbiddenPassword123!'},403);
  assert.deepEqual(await read('ADMIN2'),adminBefore,'Admin edits, lock/unlock and password changes must be rejected atomically.');
  await call('PUT',{id:'ADMIN1',name:'Quản trị viên',phone:'0900000001',username:'admin1',locked:true},403);
  assert.equal((await read('ADMIN1')).da_khoa,false);
  const otherAdminToken=await session('ADMIN2');activeToken=otherAdminToken;
  assert.equal((await auth.currentUser()).role,'Quản trị viên');
  await db.query("UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan='ADMIN2'");
  await db.query("DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan='ADMIN2'");
  assert.equal(await auth.currentUser(),null,'Emergency locking outside the website revokes admin access.');
  console.log('PASS: four-admin setup without password changes or a fifth account, customer-only creation, admin edits/lock/unlock/reset forbidden (including self), emergency database lock, valid unique email/phone, customer management and session revocation.');
}finally{
  if(db)await db.end();
  if(created)await control.query(`DROP DATABASE ${name} WITH (FORCE)`);
  await control.end();
}
