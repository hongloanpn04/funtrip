// Exercise the real account API and authentication against a disposable local PostgreSQL database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes,createHash} from 'node:crypto';
const require=createRequire(import.meta.url),ts=require('typescript');
require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local database only.');
const {Client,Pool}=require('pg'),control=new Client(),name='funtrip_bank_lookup_test_'+randomBytes(6).toString('hex');
let db,created=false,activeToken='';
const root=process.cwd(),cache=new Map();
const originalFetch=globalThis.fetch;let mode='success',calls=0,tokenCalls=0;
for(const key of ['CASSO_APP_ID','CASSO_APP_SECRET','VIETQR_CLIENT_ID','VIETQR_API_KEY'])delete process.env[key];
globalThis.fetch=async(url,options)=>{
 if(String(url)==='https://api.vietqr.io/v3/banks')return Response.json({code:'00',data:[{bin:'970418',code:'BIDV',shortName:'BIDV'},{bin:'970999',code:'TEST',shortName:'Test Bank'}]});
 if(String(url)==='https://openapi.casso.vn/oauth/token'){tokenCalls++;return Response.json({access_token:'test-token',expires_in:900});}
 assert.ok(['https://api.vietqr.io/v2/lookup','https://openapi.casso.vn/paykit/v1/lookup'].includes(String(url)),'No real provider call.');calls++;
 const body=JSON.parse(options.body);assert.equal(typeof body.accountNumber,'string');assert.equal(body.bin,970418);
 if(String(url).includes('openapi'))assert.equal(options.headers.Authorization,'Bearer test-token');
 else assert.equal(options.headers['x-api-key'],'test-only');
 if(mode==='offline')throw Error('Provider error must remain private');
 if(mode==='unauthorized')return Response.json({}, {status:401});
 if(mode==='quota')return Response.json({}, {status:429});
 return Response.json(mode==='invalid'?{code:'42',data:null}:{code:'00',data:{accountName:mode==='masked'?'NGUYEN ***':'NGUYEN VAN TEST'}});
};
function load(relative){
  const file=path.resolve(root,relative);
  if(cache.has(file))return cache.get(file).exports;
  const loadedModule={exports:{}};cache.set(file,loadedModule);
  function dependency(id){
    if(id==='next/headers')return {cookies:async()=>({get:key=>key==='funtrip_session'&&activeToken?{value:activeToken}:undefined})};
    if(id.startsWith('.')||id.startsWith('@/')){
      const target=id.startsWith('@/')?path.resolve(root,id.slice(2)):path.resolve(path.dirname(file),id);
      if(path.relative(root,target).replaceAll('\\','/')==='server/db')return {db};
      if(path.relative(root,target).replaceAll('\\','/')==='server/payments')return {paymentConfig:()=>({bank:'VCB',account:'000000',name:'TEST'})};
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
 const catalogue=load('app/api/banks/route.ts'),route=load('app/api/bank-account/lookup/route.ts'),lookup=load('server/bank-lookup.ts');
 async function session(id,role,phone){await db.query('INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro) VALUES($1,$2,$3,$2::text)',[id,role,phone]);const token=randomBytes(32).toString('hex');await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '10 minutes')",[createHash('sha256').update(token).digest('hex'),id]);return token;}
 const admin=await session('ADMIN','Quản trị viên','0900011111'),customer=await session('CUSTOMER','Khách hàng','0900022222');
 async function request(body,status=200,origin){const response=await route.POST(new Request('http://localhost/api/bank-account/lookup',{method:'POST',headers:{'content-type':'application/json',...(origin?{origin}:{})},body:JSON.stringify(body)}));const data=await response.json();assert.equal(response.status,status,JSON.stringify(data));return data;}
 assert.equal((await catalogue.GET()).status,401);await request({bankBin:'970418',accountNumber:'123456'},401);
 activeToken=customer;
 const list=await(await catalogue.GET()).json();assert.equal(list.lookupAvailable,false);assert.equal(list.banks.length,2);
 await request({bankBin:'970418',accountNumber:'123456'},503);assert.equal(calls,0);
 process.env.VIETQR_CLIENT_ID='test-only';process.env.VIETQR_API_KEY='test-only';
 await request({bankBin:'970418',accountNumber:'123456'},403,'https://other.example.test');
 for(const accountNumber of ['12345','12345678901234567890','12abc56','123 456'])await request({bankBin:'970418',accountNumber},400);
 await request({bankBin:'123456',accountNumber:'123456'},400);
 const found=await request({bankBin:'970418',accountNumber:'123456'});assert.equal(found.accountName,'NGUYEN VAN TEST');assert.equal(calls,1);
 await request({bankBin:'970418',accountNumber:'123456'});assert.equal(calls,1,'Reuse recent matching bank/account lookup.');
 activeToken=admin;
 const wrong=await request({bankBin:'970418',accountNumber:'123456'});assert.equal(wrong.accountName,found.accountName);
 const refunds=load('server/refunds.ts');
 const canonical=await refunds.refundAccount({bankBin:'970418',accountNumber:'123456',accountName:'FORGED NAME'},'ADMIN');assert.equal(canonical.accountName,found.accountName,'Refund creation must use the provider name rather than submitted text.');
 delete process.env.VIETQR_CLIENT_ID;delete process.env.VIETQR_API_KEY;
 const manual=await refunds.refundAccount({bankBin:'970999',accountNumber:'123456',accountName:'MANUAL NAME'},'ADMIN');assert.equal(manual.accountName,'MANUAL NAME');assert.equal(manual.bank.name,'Test Bank','New API banks are accepted by server validation too.');
 process.env.VIETQR_CLIENT_ID='test-only';process.env.VIETQR_API_KEY='test-only';
 for(const [kind,status,num] of [['invalid',422,'123457'],['masked',422,'123458'],['offline',502,'123459'],['unauthorized',503,'123460'],['quota',503,'123461']]){mode=kind;const error=await request({bankBin:'970418',accountNumber:num},status);assert.ok(!JSON.stringify(error).includes('Provider error must remain private'));}
 mode='success';process.env.CASSO_APP_ID='test-only';process.env.CASSO_APP_SECRET='test-only';
 await request({bankBin:'970418',accountNumber:'123462'});await request({bankBin:'970418',accountNumber:'123463'});assert.equal(tokenCalls,1,'Cache OAuth token on server.');
 const key='bank-lookup:'+createHash('sha256').update('ADMIN').digest('hex');await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=$1',[key]);await db.query('INSERT INTO public.thu_dang_nhap(ip) SELECT $1 FROM generate_series(1,30)',[key]);
 await request({bankBin:'970418',accountNumber:'123464'},429);
 await db.query("UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan='ADMIN'");await request({bankBin:'970418',accountNumber:'123465'},401);
 assert.equal((await lookup.bankDirectory()).length,2);
 console.log('PASS: API bank list, authenticated customer/admin lookup, no-key mode, validation, CSRF/locked rejection, provider failures/masked names, cache, OAuth and quota. No real account lookup or transfer sent.');
}finally{
 globalThis.fetch=originalFetch;
 if(db)await db.end();if(created)await control.query(`DROP DATABASE ${name} WITH (FORCE)`);await control.end();
}
