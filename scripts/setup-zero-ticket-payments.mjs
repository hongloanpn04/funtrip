import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const remote=process.argv.includes('--render');
const raw=remote?fs.readFileSync('.env.render.local','utf8').match(/^RENDER_DATABASE_URL\s*=\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g,''):null;
if(remote&&!raw)throw Error('Missing Render database configuration.');
const db=new(require('pg').Client)(remote?{connectionString:raw,ssl:{rejectUnauthorized:true}}:{});
try{await db.connect();await db.query(fs.readFileSync('database/allow-zero-ticket-payments.sql','utf8'));console.log('Zero-value ticket payment records enabled; existing amounts preserved.');}finally{await db.end();}
