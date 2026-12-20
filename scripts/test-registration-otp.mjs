// Integration test with disposable local PostgreSQL and a mocked mail provider.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile, mkdir, mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL?.trim() && ['localhost','127.0.0.1','::1'].includes(process.env.PGHOST ?? 'localhost'), 'Local PostgreSQL only.');
const { Client } = require('pg'), control = new Client();
const database = 'funtrip_otp_test_' + randomBytes(6).toString('hex');
const temp = await mkdtemp(path.join(tmpdir(), 'funtrip-otp-test-'));
const capture = path.join(temp, 'mail.jsonl'), preload = path.join(temp, 'mail.cjs');
const base = 'http://localhost:' + (process.env.OTP_TEST_PORT ?? '3108');
let server, db, created = false, logs = '';
let counter = 0;
const input = () => { const n = ++counter; return { name: 'Khách thử OTP', phone: '090000' + String(n).padStart(4,'0'), email: 'otp-' + n + '@example.test', password: 'Registration123!', confirmation: 'Registration123!' }; };
async function api(body, status = 200, headers = {}) {
  const response = await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'Content-Type':'application/json', 'x-forwarded-for':'otp-local-test', ...headers }, body:JSON.stringify(body) });
  const data = await response.json();
  if(status !== null)assert.equal(response.status, status, JSON.stringify(data));
  return { data, status:response.status, cookie:response.headers.get('set-cookie') };
}
async function mails() { try { return (await readFile(capture,'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)); } catch { return []; } }
async function code(email) { return (await mails()).filter(mail=>mail.to[0].email===email).at(-1).textContent.match(/\b\d{6}\b/)[0]; }
async function start(body) { return (await api(body,202)).data; }
async function confirm(challenge, otp, status = 201, extra = {}) { return api({action:'confirm',challengeId:challenge.challengeId,code:otp,...extra},status); }
async function resetLimits() { await db.query('DELETE FROM public.thu_dang_nhap'); }
try {
  await control.connect();await control.query(`CREATE DATABASE ${database}`);created=true;
  db=new Client({database});await db.connect();await db.query(await readFile(new URL('../database/schema.sql',import.meta.url),'utf8'));
  // Copy the real route and its dependencies, isolating Next's build/lock files from the running app.
  await mkdir(path.join(temp,'app/api/auth/[action]'),{recursive:true});
  await cp(path.join(process.cwd(),'app/api/auth/[action]/route.ts'),path.join(temp,'app/api/auth/[action]/route.ts'));
  await mkdir(path.join(temp,'app/api/auth/recovery'),{recursive:true});
  await cp(path.join(process.cwd(),'app/api/auth/recovery/route.ts'),path.join(temp,'app/api/auth/recovery/route.ts'));
  await mkdir(path.join(temp,'server'));await mkdir(path.join(temp,'lib'));
  for(const file of ['registration.ts','auth.ts','db.ts','http.ts','login-name.ts','customer-contact.ts','password-email.ts','recovery-identity.ts'])await cp(path.join(process.cwd(),'server',file),path.join(temp,'server',file));
  for(const file of ['customer-contact.ts','password-recovery.ts'])await cp(path.join(process.cwd(),'lib',file),path.join(temp,'lib',file));
  await writeFile(path.join(temp,'app/layout.tsx'),'export default function Layout({children}:{children:React.ReactNode}){return <html><body>{children}</body></html>}');
  await writeFile(path.join(temp,'app/page.tsx'),'export default function Page(){return <p>OTP test</p>}');
  await writeFile(path.join(temp,'package.json'),JSON.stringify({private:true,dependencies:{next:require('next/package.json').version,react:require('react/package.json').version,'react-dom':require('react-dom/package.json').version}}));
  await writeFile(path.join(temp,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ES2017',lib:['dom','esnext'],skipLibCheck:true,strict:true,noEmit:true,esModuleInterop:true,module:'esnext',moduleResolution:'bundler',jsx:'react-jsx',paths:{'@/*':['./*']}}}));
  await writeFile(path.join(temp,'next.config.mjs'),'export default {devIndicators:false};');
  const { symlink } = await import('node:fs/promises');
  await symlink(path.join(process.cwd(),'node_modules'),path.join(temp,'node_modules'),'junction');
  await writeFile(preload,`const fs=require('node:fs');const original=globalThis.fetch;globalThis.fetch=async(input,options)=>{if(String(input)==='https://api.brevo.com/v3/smtp/email'){const body=JSON.parse(options.body);if(body.to[0].email.startsWith('fail-'))return new Response('{}',{status:401});fs.appendFileSync(${JSON.stringify(capture)},JSON.stringify(body)+'\\n');return new Response('{}',{status:201});}return original(input,options);};`);
  server=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','-p',new URL(base).port],{cwd:temp,windowsHide:true,env:{...process.env,PGDATABASE:database,DATABASE_URL:'',BREVO_API_KEY:'test-only',BREVO_SENDER_EMAIL:'verified@example.test',NODE_OPTIONS:(process.env.NODE_OPTIONS??'')+' --require='+JSON.stringify(preload)},stdio:['ignore','pipe','pipe']});
  server.stdout.on('data',chunk=>{logs=(logs+chunk).slice(-8000);});server.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-8000);});
  let ready=false;for(let i=0;i<90;i++){try{if((await fetch(base+'/api/auth/me')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await delay(500);}
  assert.ok(ready,'Test server failed: '+logs);
  const a=input();
  await api(a,403,{origin:'https://other.example.test'});
  await api({...a,confirmation:'wrong'},400);
  const first=await start(a), firstCode=await code(a.email);
  assert.match(firstCode,/^\d{6}$/);assert.ok(!JSON.stringify(first).includes(firstCode));
  assert.equal((await db.query('SELECT count(*)::int n FROM public.tai_khoan')).rows[0].n,0,'Sending OTP must not create an account.');
  await api({phone:a.phone,password:a.password,action:'confirm'},400);
  const stored=(await db.query('SELECT * FROM public.dang_ky_otp WHERE id=$1',[first.challengeId])).rows[0];
  assert.notEqual(stored.password_hash,a.password);assert.notEqual(stored.code_hash,firstCode);
  const lifetime=Date.parse(first.expiresAt)-Date.now();assert.ok(lifetime>110000&&lifetime<=120000,'Registration OTP has the same 2-minute lifetime as recovery.');assert.match((await mails())[0].textContent,/2 phút/);
  await confirm(first,firstCode==='000000'?'111111':'000000',400);
  const both=await Promise.all([confirm(first,firstCode,null,{role:'Quản trị viên',email:'forged@example.test'}),confirm(first,firstCode,null)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[201,410]);assert.ok(both.find(r=>r.status===201).cookie?.includes('funtrip_session='));
  const account=(await db.query('SELECT * FROM public.tai_khoan')).rows[0];
  assert.equal(account.email,a.email);assert.equal(account.vai_tro,'Khách hàng');assert.equal(account.ten_dang_nhap,a.phone);
  const mailCount=(await mails()).length;
  const duplicate=await api({...input(),phone:a.phone},409);
  assert.equal(duplicate.data.code,'PHONE_REGISTERED');assert.match(duplicate.data.message,/quay lại đăng nhập/);
  assert.equal((await mails()).length,mailCount,'An existing phone is rejected before sending any OTP.');
  const login=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:a.phone,password:a.password})});assert.equal(login.status,200);
  async function tryLogin(username,password){return fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});}
  assert.equal((await tryLogin(a.email,a.password)).status,200,'Customers may sign in with their registered email.');
  assert.equal((await tryLogin(a.email.toUpperCase(),a.password)).status,200,'Email login is case insensitive.');
  for(const [username,password] of [[a.phone,'WrongPassword123!'],['0999999988',a.password]]){
    const rejected=await tryLogin(username,password);assert.equal(rejected.status,401);assert.equal((await rejected.json()).message,'Tên đăng nhập hoặc mật khẩu không đúng.');assert.equal(rejected.headers.get('set-cookie'),null);
  }
  await db.query('UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan=$1',[account.ma_tai_khoan]);
  const lockedLogin=await tryLogin(a.phone,a.password);assert.equal(lockedLogin.status,403);assert.match((await lockedLogin.json()).message,/Tài khoản đã bị khóa/);assert.equal(lockedLogin.headers.get('set-cookie'),null);
  const lockedEmailLogin=await tryLogin(a.email,a.password);assert.equal(lockedEmailLogin.status,403);assert.equal(lockedEmailLogin.headers.get('set-cookie'),null,'Email login must not bypass an account lock.');
  await db.query('UPDATE public.tai_khoan SET da_khoa=false WHERE ma_tai_khoan=$1',[account.ma_tai_khoan]);
  assert.equal((await tryLogin(a.phone,a.password)).status,200,'Unlocked accounts can sign in again.');
  await start({...input(),email:a.email}).then(()=>assert.fail('Duplicate accepted'),error=>assert.match(error.message,/409/));
  const b=input(), old=await start({...b,username:'ignored-custom-name'}), oldCode=await code(b.email);
  await resetLimits();
  const replacement=await start({action:'resend',challengeId:old.challengeId});
  await confirm(old,oldCode,410);await confirm(replacement,await code(b.email));
  assert.equal((await db.query('SELECT ten_dang_nhap FROM public.tai_khoan WHERE email=$1',[b.email])).rows[0].ten_dang_nhap,b.phone,'The server ignores a custom username and uses the verified registration phone.');
  const c=input(), expired=await start(c);await db.query("UPDATE public.dang_ky_otp SET expires_at=now()-interval '1 minute' WHERE id=$1",[expired.challengeId]);await confirm(expired,await code(c.email),410);
  const d=input(), locked=await start(d), right=await code(d.email), wrong=right==='000000'?'111111':'000000';
  for(let i=0;i<5;i++)await confirm(locked,wrong,400);await confirm(locked,right,429);
  await resetLimits();const unlocked=await start({action:'resend',challengeId:locked.challengeId});await confirm(unlocked,await code(d.email));
  const race=input(), pending=await start(race);await db.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,ten_dang_nhap,email) VALUES('conflict','Other','0999999999','conflict',$1)",[race.email]);await confirm(pending,await code(race.email),409);
  await resetLimits();const failed={...input(),email:'fail-provider@example.test'};await api(failed,502);assert.equal((await db.query('SELECT 1 FROM public.dang_ky_otp WHERE email=$1',[failed.email])).rowCount,0);
  await resetLimits();const limited=input();let challenge=await start(limited);for(let i=0;i<2;i++){challenge=await start({action:'resend',challengeId:challenge.challengeId});}await api({action:'resend',challengeId:challenge.challengeId},429);
  // Both screens must count down to the server's real OTP expiry, including after resending.
  for(const email of [a.email,a.email]){
    const response=await fetch(base+'/api/auth/recovery',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-for':'otp-local-test'},body:JSON.stringify({action:'send',email,loginIdentifier:a.phone})});
    assert.equal(response.status,200);const result=await response.json();
    const remaining=Date.parse(result.expiresAt)-Date.now();assert.ok(remaining>110000&&remaining<=120000);
    if(email===a.email){
      const expiry=(await db.query("SELECT het_han FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset:%'",[account.ma_tai_khoan])).rows[0].het_han;
      assert.equal(result.expiresAt,new Date(expiry).toISOString(),'Recovery countdown must match the stored OTP expiry.');
    }
  }
  const beforeUnknown=(await mails()).length;
  const unknown=await fetch(base+'/api/auth/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'send',email:'unknown@example.test',loginIdentifier:a.phone})});
  assert.equal(unknown.status,404);assert.match((await unknown.json()).message,/Vui lòng nhập email đã dùng khi đăng ký tài khoản/);
  assert.equal((await mails()).length,beforeUnknown,'Unregistered recovery email must not send mail or continue as success.');
  const recoveryCode=(await mails()).filter(mail=>mail.to[0].email===a.email).at(-1).textContent.match(/\b\d{8}\b/)[0];
  const wrongEmailVerify=await fetch(base+'/api/auth/recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'verify',email:b.email,loginIdentifier:b.phone,code:recoveryCode})});
  assert.equal(wrongEmailVerify.status,400,'A code sent to one email must not verify another account.');
  console.log('PASS: OTP required before account creation, correct email/password binding, customer-only role, session/login, wrong/expired/reused codes, concurrent confirmation, immediate resend, 2-minute expiry, invalidation/send limits, five-attempt lock, duplicate race and delivery failure. No real email sent.');
} finally {
  if(server?.pid){if(process.platform==='win32')await new Promise(resolve=>spawn('taskkill',['/PID',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('exit',resolve));else server.kill('SIGTERM');}
  if(db)await db.end();if(created)await control.query(`DROP DATABASE ${database} WITH (FORCE)`);await control.end();
  const resolved=path.resolve(temp);assert.ok(resolved.startsWith(path.resolve(tmpdir())+path.sep)&&path.basename(resolved).startsWith('funtrip-otp-test-'));
  // Remove the junction itself before recursive cleanup; never traverse the workspace dependency directory.
  await rm(path.join(temp,'node_modules'),{force:true,recursive:true});
  await rm(resolved,{recursive:true,force:true});
}
