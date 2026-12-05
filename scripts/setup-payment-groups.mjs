import { createRequire } from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const remote=process.argv.includes('--render');
const env=remote?Object.fromEntries(fs.readFileSync('.env.render.local','utf8').split(/\r?\n/).filter(line=>line&&!line.startsWith('#')&&line.includes('=')).map(line=>{const i=line.indexOf('=');return [line.slice(0,i),line.slice(i+1).replace(/^['"]|['"]$/g,'')];})):{};
if(remote&&!env.RENDER_DATABASE_URL)throw Error('Missing Render database configuration.');
const {Client}=require('pg'),db=new Client(remote?{connectionString:env.RENDER_DATABASE_URL,ssl:{rejectUnauthorized:false}}:{});
try {
 await db.connect();
 await db.query('BEGIN');
 await db.query('ALTER TABLE public.thanh_toan ADD COLUMN IF NOT EXISTS ma_nhom varchar(30)');
 await db.query('CREATE INDEX IF NOT EXISTS ix_thanh_toan_nhom ON public.thanh_toan(ma_nhom) WHERE ma_nhom IS NOT NULL');
 await db.query('COMMIT');
 console.log('Payment grouping ready; existing tickets and amounts preserved.');
}finally{await db.end();}
