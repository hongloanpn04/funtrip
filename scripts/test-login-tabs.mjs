// Exercise the real account API and authentication against a disposable local PostgreSQL database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes,createHash} from 'node:crypto';
const require=createRequire(import.meta.url),ts=require('typescript');
require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local database only.');
const {Client,Pool}=require('pg'),control=new Client(),name='funtrip_login_tabs_test_'+randomBytes(6).toString('hex');
let db,created=false,activeToken='';
const root=process.cwd(),cache=new Map(),issued=[];
function load(relative){
  const file=path.resolve(root,relative);
  if(cache.has(file))return cache.get(file).exports;
  const loadedModule={exports:{}};cache.set(file,loadedModule);
  function dependency(id){
    if(id==='next/headers')return {cookies:async()=>({get:key=>key==='funtrip_session'&&activeToken?{value:activeToken}:undefined,set:(key,value)=>issued.push({key,value})})};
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
 const auth=load('server/auth.ts'),api=load('app/api/auth/[action]/route.ts'),profile=load('app/api/admin/profile/route.ts');
 const password='TabLoginTest123!',hash=await auth.hashPassword(password);
 for(const [id,role,phone,username,email] of [['ADMIN','Quản trị viên','0900011111','provided.admin','admin@example.test'],['CUSTOMER','Khách hàng','0900022222','old-customer','customer@example.test'],['ADMIN_NO_EMAIL','Quản trị viên','0900033333','provided.noemail',null]])await db.query('INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,vai_tro,so_dien_thoai,ten_dang_nhap,email,mat_khau_hash) VALUES($1::text,$1::text,$2,$3,$4,$5,$6)',[id,role,phone,username,email,hash]);
 async function login(action,username,status,extra={}){const before=issued.length;const response=await api.POST(new Request('http://localhost/api/auth/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password,...extra})}),{params:Promise.resolve({action})});const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));assert.equal(issued.length,before+(status===200?1:0),'Wrong-role/invalid credentials must not issue any session.');return data;}
 assert.equal((await login('login','0900022222',200)).role,'Khách hàng');
 await login('login','CUSTOMER@EXAMPLE.TEST',200);
 await login('login','provided.admin',401);await login('login','admin@example.test',401);await login('login','0900011111',401);
 await login('login','provided.admin',401,{role:'Quản trị viên',audience:'admin'});
 await login('admin-login','0900022222',401);await login('admin-login','customer@example.test',401);
 await login('admin-login','admin@example.test',401);await login('admin-login','0900011111',401);
 await login('admin-login','provided.admin',401,{password:'wrong'});
 assert.equal((await login('admin-login','PROVIDED.ADMIN',200)).role,'Quản trị viên');activeToken=issued.at(-1).value;
 const edit=await profile.PUT(new Request('http://localhost/api/admin/profile',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Admin contact updated',phone:'0900099999',email:'new-admin@example.test'})}));assert.equal(edit.status,200,JSON.stringify(await edit.json()));
 assert.equal((await db.query("SELECT ten_dang_nhap FROM public.tai_khoan WHERE ma_tai_khoan='ADMIN'")).rows[0].ten_dang_nhap,'provided.admin');
 await login('admin-login','provided.admin',200);await login('admin-login','0900099999',401);
 await login('admin-login','provided.noemail',200);
 await db.query("UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan='ADMIN'");const locked=await login('admin-login','provided.admin',403);assert.match(locked.message,/đã bị khóa/);
 console.log('PASS: customer phone/email vs assigned admin username, wrong-role API isolation with no session, no-email provisioned admin sign-in, assigned username unchanged after contact edit, passwords preserved and locked rejection.');
}finally{if(db)await db.end();if(created)await control.query(`DROP DATABASE ${name} WITH (FORCE)`);await control.end();}
