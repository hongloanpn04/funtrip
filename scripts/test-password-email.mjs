import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL?.trim() && ['localhost','127.0.0.1','::1'].includes(process.env.PGHOST ?? 'localhost'), 'Only run with local PostgreSQL.');
const { Pool } = require('pg'), db = new Pool(), tag = randomBytes(5).toString('hex'), ids = [], temp = await mkdtemp(path.join(tmpdir(), 'funtrip-mail-test-'));
const capture = path.join(temp, 'mail.jsonl'), preload = path.join(temp, 'mock-brevo.cjs'), base = 'http://localhost:' + (process.env.EMAIL_TEST_PORT ?? '3101');
let server, logs = '', attempts = [];
const credentials = index => ({ username: 'email-' + tag + index, name: 'Khách thử email', phone: '09' + String(randomInt(0,100000000)).padStart(8,'0'), email: 'email-' + tag + index + '@example.test', password: 'OldPassword123!' });
async function api(route, body, expected = 200, headers = {}) {
  const response = await fetch(base + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': tag, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json(); if(expected!==null)assert.equal(response.status, expected, route + ': ' + JSON.stringify(data)); return { data, status:response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function messages() { try { return (await readFile(capture,'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch { return []; } }
const latestCode = async email => (await messages()).filter(mail => mail.to[0].email === email).at(-1)?.textContent.match(/\b\d{8}\b/)[0];
const send = email => api('/api/auth/recovery', { action:'send',email });
const confirm = (email, code, extra = {}, expected = 200) => api('/api/auth/recovery', { action:'confirm',email,code,password:'NewPassword123!',confirmation:'NewPassword123!',...extra }, expected);
const rateKeys = email => ['send','verify'].flatMap(kind => ['email:' + createHash('sha256').update(email).digest('hex'), 'ip:' + createHash('sha256').update(tag).digest('hex')].map(key => 'recovery:' + kind + ':' + key));
async function resetLimits(email) { const keys = rateKeys(email); attempts.push(...keys); await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=ANY($1::text[])',[keys]); }
try {
  // Test-only process preload. Application code has no mock endpoint or mail bypass.
  await writeFile(preload, `const fs=require('node:fs');const fetchOriginal=globalThis.fetch;globalThis.fetch=async function(input,options){if(String(input)==='https://api.brevo.com/v3/smtp/email'){const body=JSON.parse(options.body);if(body.to[0].email.startsWith('fail-'))return new Response('{}',{status:401});fs.appendFileSync(${JSON.stringify(capture)},JSON.stringify(body)+'\\n');return new Response(JSON.stringify({messageId:'mock'}),{status:201});}return fetchOriginal(input,options);};`);
  server = spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','-p',new URL(base).port],{cwd:process.cwd(),windowsHide:true,env:{...process.env,BREVO_API_KEY:'test-only-not-a-real-key',BREVO_SENDER_EMAIL:'verified@example.test',NODE_OPTIONS:(process.env.NODE_OPTIONS ?? '')+' --require='+JSON.stringify(preload)},stdio:['ignore','pipe','pipe']});
  server.stdout.on('data', chunk => { logs = (logs + chunk).slice(-8000); }); server.stderr.on('data', chunk => { logs = (logs + chunk).slice(-8000); });
  let ready = false; for(let i=0;i<60;i++){try{const r=await fetch(base+'/api/auth/recovery');if(r.ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await delay(500);}
  assert.ok(ready,'Local email test server did not start: '+logs);
  assert.equal((await api('/api/auth/recovery')).data.configured,true);
  assert.equal((await api('/api/auth/recovery')).data.expiresInSeconds,120);
  const accounts=[];for(let i=0;i<5;i++){const input=credentials(i);const result=await api('/api/auth/register',input,201);const account=(await db.query('SELECT * FROM public.tai_khoan WHERE ten_dang_nhap=$1',[input.username])).rows[0];ids.push(account.ma_tai_khoan);accounts.push({...input,id:account.ma_tai_khoan,cookie:result.cookie,hash:account.mat_khau_hash});}
  const a=accounts[0],b=accounts[1],c=accounts[2],d=accounts[3],e=accounts[4];
  await api('/api/auth/recovery',{action:'send',email:a.email},403,{origin:'https://other.example.test'});
  await api('/api/auth/recovery',{action:'send',email:'bad-email'},400);
  await resetLimits(a.email); const result=await send(a.email),code=await latestCode(a.email);
  assert.match(code,/^\d{8}$/);assert.ok(!JSON.stringify(result).includes(code));
  const row=(await db.query("SELECT * FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset:%'",[a.id])).rows[0];assert.ok(row);assert.ok(!row.token_hash.includes(code));const lifetime=Date.parse(row.het_han)-Date.now();assert.ok(lifetime>110000&&lifetime<=120000,'Recovery code expires in 2 minutes.');assert.match((await messages()).find(mail=>mail.to[0].email===a.email).textContent,/2 phút/);assert.match(result.data.message,/2 phút/);
  assert.equal((await api('/api/auth/me',undefined,200,{cookie:'funtrip_session='+code})).data.user,null);
  await confirm(b.email,code,{},400);await confirm(a.email,code,{confirmation:'different'},400);
  await resetLimits(a.email);const simultaneous=await Promise.all([confirm(a.email,code,{},null),confirm(a.email,code,{},null)]);assert.deepEqual(simultaneous.map(result=>result.status).sort(),[200,400]);assert.equal((await api('/api/auth/me',undefined,200,{cookie:a.cookie})).data.user,null);
  await confirm(a.email,code,{},400);await api('/api/auth/login',{username:a.username,password:a.password},401);await api('/api/auth/login',{username:a.username,password:'NewPassword123!'});
  assert.equal((await db.query('SELECT count(*)::int n FROM public.phien_dang_nhap WHERE token_hash=$1',[row.token_hash])).rows[0].n,0);
  // Separate screens: a valid code is exchanged for an opaque reset-only proof.
  await resetLimits(e.email);await send(e.email);const stepCode=await latestCode(e.email);
  const proof=(await api('/api/auth/recovery',{action:'verify',email:e.email,code:stepCode})).data;
  assert.match(proof.resetToken,/^[a-f0-9]{64}$/);assert.equal(proof.expiresAt,null);
  assert.equal((await db.query("SELECT het_han='infinity'::timestamptz AS no_deadline FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset-proof:%'",[e.id])).rows[0].no_deadline,true);
  assert.equal((await db.query('SELECT mat_khau_hash FROM public.tai_khoan WHERE ma_tai_khoan=$1',[e.id])).rows[0].mat_khau_hash,e.hash,'Verifying a code does not change the password.');
  await api('/api/auth/recovery',{action:'verify',email:e.email,code:stepCode},400);
  assert.equal((await api('/api/auth/me',undefined,200,{cookie:'funtrip_session='+proof.resetToken})).data.user,null);
  await confirm(b.email,'',{resetToken:proof.resetToken},410);
  await confirm(e.email,'',{resetToken:proof.resetToken,confirmation:'different'},400);
  const completed=await Promise.all([confirm(e.email,'',{resetToken:proof.resetToken},null),confirm(e.email,'',{resetToken:proof.resetToken},null)]);
  assert.deepEqual(completed.map(result=>result.status).sort(),[200,410]);
  assert.equal((await api('/api/auth/me',undefined,200,{cookie:e.cookie})).data.user,null);
  await resetLimits(e.email);await send(e.email);const verified=(await api('/api/auth/recovery',{action:'verify',email:e.email,code:await latestCode(e.email)})).data;
  // A proof from the preceding deployment still works after its former deadline.
  await db.query("UPDATE public.phien_dang_nhap SET het_han=clock_timestamp()-interval '1 day' WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset-proof:%'",[e.id]);await confirm(e.email,'',{resetToken:verified.resetToken});
  await confirm(e.email,'',{resetToken:verified.resetToken},410);
  await resetLimits(e.email);await send(e.email);const replacedProof=(await api('/api/auth/recovery',{action:'verify',email:e.email,code:await latestCode(e.email)})).data;
  await resetLimits(e.email);await send(e.email);await confirm(e.email,'',{resetToken:replacedProof.resetToken},410);
  await resetLimits(b.email);await send(b.email);const oldCode=await latestCode(b.email);await send(b.email);const replacement=await latestCode(b.email);assert.notEqual(replacement,oldCode);await confirm(b.email,oldCode,{},400);
  await db.query("UPDATE public.phien_dang_nhap SET het_han=clock_timestamp()-interval '1 minute' WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset:%'",[b.id]);await confirm(b.email,replacement,{},400);
  await api('/api/auth/recovery',{action:'verify',email:b.email,code:replacement},400);
  await resetLimits(b.email);await send(b.email);const rateCode=await latestCode(b.email),wrong=rateCode==='00000000'?'11111111':'00000000';
  for(let i=0;i<5;i++)await confirm(b.email,wrong,{},400);await confirm(b.email,rateCode,{},429);
  await resetLimits(c.email);await send(c.email);const invalidated=await latestCode(c.email);await api('/api/auth/password',{currentPassword:c.password,password:'ChangedPassword123!'},200,{cookie:c.cookie});await confirm(c.email,invalidated,{},400);
  await resetLimits(d.email);await send(d.email);const lockedCode=await latestCode(d.email);await db.query('UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan=$1',[d.id]);await confirm(d.email,lockedCode,{},400);
  const unknown='unknown-'+tag+'@example.test';await resetLimits(unknown);const before=(await messages()).length;assert.equal((await send(unknown)).data.message,result.data.message);assert.equal((await messages()).length,before);
  for(let i=0;i<5;i++)await send(unknown);assert.equal((await db.query('SELECT count(*)::int n FROM public.thu_dang_nhap WHERE ip=ANY($1::text[])',[rateKeys(unknown).filter(key=>key.includes(':send:'))])).rows[0].n,0,'Sending codes has no app cooldown or send counter.');
  await db.query('UPDATE public.tai_khoan SET email=$1 WHERE ma_tai_khoan=$2',['fail-'+tag+'@example.test',c.id]);const fail='fail-'+tag+'@example.test';await resetLimits(fail);await api('/api/auth/recovery',{action:'send',email:fail},502);assert.equal((await db.query("SELECT count(*)::int n FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1 AND token_hash LIKE 'reset:%'",[c.id])).rows[0].n,0);
  console.log('PASS: separate code verification/password reset; immediate unrestricted sending in the app; email code expires after 2 minutes, verified one-use proof has no deadline, email binding, replay/resend protection; no ERD changes; mocked Brevo delivery; legacy reset supported; code-guess protection; session revocation; provider failure rollback. No real email sent.');
} finally {
  if(server?.pid){if(process.platform==='win32')await new Promise(resolve=>spawn('taskkill',['/PID',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}).on('exit',resolve));else server.kill('SIGTERM');}
  if(ids.length){await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.yeu_cau_mat_khau WHERE ma_tai_khoan=ANY($1::text[])',[ids]);await db.query('DELETE FROM public.tai_khoan WHERE ma_tai_khoan=ANY($1::text[])',[ids]);}
  if(attempts.length)await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=ANY($1::text[])',[attempts]);await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=$1',[tag]);await db.end();
  const resolved=path.resolve(temp);assert.ok(resolved.startsWith(path.resolve(tmpdir())+path.sep)&&path.basename(resolved).startsWith('funtrip-mail-test-'));await rm(resolved,{recursive:true,force:true});
}
