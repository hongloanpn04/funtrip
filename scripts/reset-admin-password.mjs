// Resets the "admin" administrator's password when it is lost (db:setup never overwrites an existing one).
// Usage: set BOOTSTRAP_ADMIN_PASSWORD (8–128 characters), then run npm run db:reset-admin.
import {createRequire} from 'node:module';
import {randomBytes,scryptSync,createHash} from 'node:crypto';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Client}=require('pg');
const url=process.env.DATABASE_URL?.trim(),db=new Client(url?{connectionString:url}:{});
const password=process.env.BOOTSTRAP_ADMIN_PASSWORD;
if(!password||password.length<8||password.length>128){console.error('Set BOOTSTRAP_ADMIN_PASSWORD (8–128 characters) in .env.local and rerun.');process.exit(1);}
try {
 await db.connect();
 const found=await db.query("SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Quản trị viên' ORDER BY (lower(ten_dang_nhap)='admin') IS TRUE DESC,da_khoa,(ma_tai_khoan='TK004') DESC LIMIT 1");
 if(!found.rowCount)throw new Error('No administrator account exists. Run npm run db:setup instead.');
 const id=found.rows[0].ma_tai_khoan,salt=randomBytes(16).toString('hex'),hash=salt+':'+scryptSync(password,salt,64).toString('hex');
 await db.query('BEGIN');
 const taken=await db.query("SELECT 1 FROM public.tai_khoan WHERE lower(ten_dang_nhap)='admin' AND ma_tai_khoan<>$1",[id]);
 if(taken.rowCount)throw new Error('Another account already uses the login name admin.');
 await db.query("UPDATE public.tai_khoan SET ten_dang_nhap='admin',mat_khau_hash=$1,da_khoa=false WHERE ma_tai_khoan=$2",[hash,id]);
 // Sign out old sessions and clear the failed-attempt lockout for this login name.
 await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1',[id]);
 await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=$1',['login:user:'+createHash('sha256').update('admin').digest('hex')]);
 await db.query('COMMIT');
 console.log(`Administrator password reset. Sign in at /login with username admin (account ${id}).`);
}catch(error){await db.query('ROLLBACK').catch(()=>{});console.error(error.message);process.exitCode=1;}
finally{await db.end();}
