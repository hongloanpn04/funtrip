import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Pool}=require('pg'),remote=process.argv.includes('--render'),apply=process.argv.includes('--apply');
let config={};
if(remote){const raw=(await readFile('.env.render.local','utf8')).match(/^RENDER_DATABASE_URL\s*=\s*(.+)$/m)?.[1].trim();assert.ok(raw,'Missing Render database configuration.');config={connectionString:raw.replace(/^['"]|['"]$/g,''),ssl:{rejectUnauthorized:true}};}
else assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST||'localhost'),'Local database only unless --render is supplied.');
const db=new Pool(config),client=await db.connect(),nameKey=name=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');
try{
 await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 await client.query('LOCK TABLE public.tai_khoan,public.ve IN SHARE ROW EXCLUSIVE MODE');
 const before=(await client.query('SELECT * FROM public.ve ORDER BY ma_ve')).rows;
 // Only this known demo placeholder is reassigned. Owners, passenger names and financial snapshots stay intact.
 const affected=before.filter(row=>row.so_dien_thoai==='0123456789'),groups=new Map();
 for(const row of affected){const key=nameKey(row.ten_hanh_khach);groups.set(key,[...(groups.get(key)||[]),row]);}
 const used=new Set((await client.query('SELECT so_dien_thoai FROM public.tai_khoan UNION SELECT so_dien_thoai FROM public.ve UNION SELECT so_dien_thoai FROM public.tai_xe')).rows.map(row=>row.so_dien_thoai));
 const changes=[];let serial=1;
 if(groups.size>1)for(const rows of groups.values()){
  let phone;do{phone='010'+String(serial++).padStart(7,'0');}while(used.has(phone));used.add(phone);
  for(const row of rows)changes.push({id:row.ma_ve,before:row.so_dien_thoai,after:phone});
 }
 const source=remote?'render':'local';
 if(!apply){await client.query('ROLLBACK');console.log(JSON.stringify({source,dryRun:true,tickets:changes.length,people:groups.size}));}
 else{
  let backup;
  if(changes.length){const directory=path.join(os.homedir(),'Documents','funtrip-backups');await mkdir(directory,{recursive:true});backup=path.join(directory,`demo-phone-${source}-${new Date().toISOString().replaceAll(':','-')}.json`);await writeFile(backup,JSON.stringify({source,createdAt:new Date().toISOString(),rows:affected,changes},null,2),{flag:'wx'});}
  for(const change of changes){const saved=await client.query('UPDATE public.ve SET so_dien_thoai=$2 WHERE ma_ve=$1 AND so_dien_thoai=$3',[change.id,change.after,change.before]);assert.equal(saved.rowCount,1);}
  const after=(await client.query('SELECT * FROM public.ve ORDER BY ma_ve')).rows,map=new Map(changes.map(change=>[change.id,change.after]));
  assert.deepEqual(after,before.map(row=>map.has(row.ma_ve)?{...row,so_dien_thoai:map.get(row.ma_ve)}:row),'Only demo phone numbers may change.');
  for(const phone of new Set(changes.map(change=>change.after))){const names=new Set(after.filter(row=>row.so_dien_thoai===phone).map(row=>nameKey(row.ten_hanh_khach)));assert.equal(names.size,1);}
  await client.query('COMMIT');console.log(JSON.stringify({source,updatedTickets:changes.length,people:changes.length?groups.size:0,backup}));
 }
}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();await db.end();}
