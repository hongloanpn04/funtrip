import fs from 'node:fs';
import {createRequire} from 'node:module';
import {randomBytes,scryptSync} from 'node:crypto';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Client}=require('pg'),db=new Client();
try {
 await db.connect();
 for(const file of ['database/schema.sql']) {await db.query(fs.readFileSync(file,'utf8'));console.log('Applied',file);}
 if(process.argv.includes('--seed'))for(const file of ['database/seed.sql']){await db.query(fs.readFileSync(file,'utf8'));console.log('Applied',file);}
 const existing=await db.query("SELECT 1 FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa AND mat_khau_hash IS NOT NULL LIMIT 1");
 if(!existing.rowCount){
 const password=process.env.BOOTSTRAP_ADMIN_PASSWORD;
 if(!password||password.length<8||password.length>128)throw new Error('Set BOOTSTRAP_ADMIN_PASSWORD (8–128 characters) in .env.local and rerun.');
 const salt=randomBytes(16).toString('hex'),hash=salt+':'+scryptSync(password,salt,64).toString('hex');
 const result=await db.query("SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa ORDER BY (ma_tai_khoan='TK004') DESC LIMIT 1");
 if(result.rowCount)await db.query("UPDATE public.tai_khoan SET ten_dang_nhap='admin',mat_khau_hash=$1 WHERE ma_tai_khoan=$2",[hash,result.rows[0].ma_tai_khoan]);
 else await db.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,mat_khau_hash) VALUES('TK-ADMIN','Quản trị viên','0900000000','Quản trị viên','admin',$1)",[hash]);
 console.log('Initial administrator created: admin.');
 }
 console.log('Database ready. Existing records were preserved.');
}finally{await db.end();}
