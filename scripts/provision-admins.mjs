// Opt-in administrator provisioning outside the website. Existing accounts/passwords are never overwritten.
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export async function provisionAdmins(client, candidates) {
  if(!Array.isArray(candidates)||candidates.length>4)throw new Error('Administrator setup must be an array of up to four candidates.');
  const normalized=candidates.map(value=>{
    const name=String(value.name??'').trim(),phone=String(value.phone??'').trim(),email=String(value.email??'').trim().toLowerCase(),hash=String(value.passwordHash??'');
    if(!name||name.length>200||!/^0[0-9]{9}$/.test(phone)||!/^\S+@\S+\.\S+$/.test(email)||email.length>200||!/^([0-9a-f]{32}):([0-9a-f]{128})$/.test(hash))throw new Error('Invalid administrator setup entry.');
    return {name,phone,email,hash};
  });
  await client.query('BEGIN');
  try {
    await client.query('LOCK TABLE public.tai_khoan IN SHARE ROW EXCLUSIVE MODE');
    let count=(await client.query("SELECT count(*)::int AS n FROM public.tai_khoan WHERE vai_tro='Quản trị viên'")).rows[0].n;
    if(count>4)throw new Error('More than four administrators already exist. No accounts were changed.');
    const added=[];
    for(const candidate of normalized){
      if(count===4)break;
      const owners=(await client.query('SELECT so_dien_thoai,vai_tro FROM public.tai_khoan WHERE so_dien_thoai=$1 OR lower(email)=$2 OR lower(ten_dang_nhap)=$1',[candidate.phone,candidate.email])).rows;
      if(owners.length){
        if(owners.length===1&&owners[0].vai_tro==='Quản trị viên'&&owners[0].so_dien_thoai===candidate.phone)continue;
        throw new Error('An administrator setup phone/email conflicts with an existing account. No accounts were changed.');
      }
      await client.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,email,mat_khau_hash) VALUES($1,$2,$3::text,'Quản trị viên',$3::text,$4,$5)",['TK-'+randomUUID(),candidate.name,candidate.phone,candidate.email,candidate.hash]);
      added.push(candidate.phone);count++;
    }
    if(count!==4)throw new Error('Not enough administrator setup entries to reach four accounts. No accounts were changed.');
    await client.query('COMMIT');
    return {count,added};
  }catch(error){await client.query('ROLLBACK');throw error;}
}

async function main(){
  const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
  if(!process.env.FUNTRIP_ADMIN_SETUP?.trim())return;
  const candidates=JSON.parse(process.env.FUNTRIP_ADMIN_SETUP);
  const {Client}=require('pg'),url=process.env.DATABASE_URL?.trim();
  const client=new Client({...url?{connectionString:url}:{},connectionTimeoutMillis:30000});
  try{await client.connect();const result=await provisionAdmins(client,candidates);console.log(`Administrator setup ready: ${result.count} accounts (${result.added.length} added). Existing passwords preserved.`);}
  finally{await client.end();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('Administrator setup failed:',error.message);process.exitCode=1;});
