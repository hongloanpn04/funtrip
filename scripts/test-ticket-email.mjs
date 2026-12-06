import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Use local PostgreSQL only.');
const temp=await mkdtemp(path.join(tmpdir(),'funtrip-ticket-mail-test-')),capture=path.join(temp,'messages.jsonl'),preload=path.join(temp,'mock-brevo.cjs');
const port=process.env.TICKET_EMAIL_TEST_PORT??'3111',base='http://localhost:'+port;
let server,logs='';
try{
 await writeFile(preload,`const fs=require('node:fs');const original=globalThis.fetch;const counts=new Map();globalThis.fetch=async function(input,options){const url=typeof input==='string'?input:input?.url;if(url==='https://api.brevo.com/v3/smtp/email'){const body=JSON.parse(options.body),key=body.headers.idempotencyKey,count=counts.get(key)||0;counts.set(key,count+1);const status=body.to[0].email.startsWith('retry-')&&count===0?503:201;fs.appendFileSync(${JSON.stringify(capture)},JSON.stringify({body,status})+'\\n');return new Response(JSON.stringify(status===201?{messageId:'mock'}:{code:'service_unavailable'}),{status});}return original(input,options);};`);
 server=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-p',port],{cwd:process.cwd(),windowsHide:true,env:{...process.env,SEPAY_BANK:'TEST',SEPAY_ACCOUNT_NUMBER:'0000001',SEPAY_ACCOUNT_NAME:'LOCAL TEST',SEPAY_WEBHOOK_SECRET:'LOCAL_GROUP_PAYMENT_TEST_SECRET_123456789',BREVO_API_KEY:'test-only-not-a-real-key',BREVO_SENDER_EMAIL:'verified@example.test',NODE_OPTIONS:(process.env.NODE_OPTIONS??'')+' --require='+JSON.stringify(preload)},stdio:['ignore','pipe','pipe']});
 server.stdout.on('data',data=>logs=(logs+data).slice(-5000));server.stderr.on('data',data=>logs=(logs+data).slice(-5000));
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch(base+'/api/auth/recovery')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await delay(500);}
 assert.ok(ready,'Email test server did not start: '+logs);
 const child=spawn(process.execPath,[process.env.TEST_SCRIPT||'scripts/test-payment-groups.mjs'],{cwd:process.cwd(),windowsHide:true,env:{...process.env,TEST_BASE_URL:base,EMAIL_CAPTURE_PATH:capture},stdio:['ignore','inherit','inherit']});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});assert.equal(code,0,'Payment/round-trip/email integration checks failed. '+logs);
 console.log('PASS: mocked Brevo delivery; QR attachments; persistent email job; retry after provider failure; one email per confirmed checkout; no real emails or money sent.');
}finally{
 if(server&&server.exitCode===null){server.kill();await new Promise(resolve=>server.once('exit',resolve));}
 const resolved=path.resolve(temp),root=path.resolve(tmpdir())+path.sep;assert.ok(resolved.startsWith(root)&&path.basename(resolved).startsWith('funtrip-ticket-mail-test-'));
 await rm(resolved,{recursive:true,force:true});
}
