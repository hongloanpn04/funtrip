// Test against a disposable LOCAL database, never the user's application database.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {migrateDatabase} from './migrate-database.mjs';

const require=createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.env.TEST_ENV_DIR??process.cwd());
assert.ok(!process.env.DATABASE_URL&&['localhost','127.0.0.1','::1'].includes(process.env.PGHOST??'localhost'),'Local PostgreSQL only.');
const {Client}=require('pg'),control=new Client();
const name='funtrip_schema_test_'+randomBytes(6).toString('hex');
let client,created=false;
try {
  await control.connect();
  await control.query(`CREATE DATABASE ${name}`);created=true;
  client=new Client({database:name});await client.connect();
  await client.query(await fs.readFile(new URL('../database/schema.sql',import.meta.url),'utf8'));
  await client.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,mat_khau_hash) VALUES('KEEP','Existing admin','0900000001','Quản trị viên','existing-admin','unchanged-password-hash')");
  await client.query("INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES('R','Keep route','A','B',100,120)");
  await client.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES('D','Keep driver','0900000002','E')");
  await client.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES('V','KEEP-001','Limousine',24,1)");
  await client.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES('T','R','V','D',now()+interval '2 days',now()+interval '2 days 2 hours')");
  await client.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,trang_thai,ma_khach_hang) VALUES('VE001','T','Keep passenger','0900000001','01',100000,'Đã thanh toán','KEEP'),('VE002','T','Keep history','0900000001','02',100000,'Đã hủy','KEEP')");
  const tables=['tai_khoan','tuyen_duong','tai_xe','phuong_tien','chuyen_xe','ve'];
  async function snapshot(){const result={};for(const table of tables)result[table]=(await client.query(`SELECT * FROM public.${table} ORDER BY 1`)).rows;return result;}
  const before=await snapshot();
  // Reproduce the deployed database: the code references exchange tables that were not migrated.
  await client.query('DROP TABLE public.giao_dich_doi_ve,public.doi_ve');
  await client.query('ALTER TABLE public.hoan_tien DROP COLUMN loai,DROP COLUMN tien_da_tra,DROP COLUMN ty_le_phi,DROP COLUMN phi_huy,DROP COLUMN huy_luc');
  await assert.rejects(()=>client.query('SELECT 1 FROM public.doi_ve'),error=>error.code==='42P01');
  await migrateDatabase(client);
  assert.equal((await client.query("SELECT to_regclass('public.doi_ve') IS NOT NULL AND to_regclass('public.giao_dich_doi_ve') IS NOT NULL AS ok")).rows[0].ok,true);
  await client.query('SELECT loai,tien_da_tra,ty_le_phi,phi_huy,huy_luc FROM public.hoan_tien LIMIT 0');
  assert.deepEqual(await snapshot(),before,'Migration must preserve accounts, password hashes, paid tickets and cancelled-ticket history.');
  await migrateDatabase(client);
  assert.deepEqual(await snapshot(),before,'Repeated startup must not add seed data or overwrite application records.');
  console.log('PASS: missing-table reproduction, schema repair, new refund columns, unchanged accounts/tickets/history and repeatable startup.');
}finally{
  if(client)await client.end();
  if(created)await control.query(`DROP DATABASE ${name} WITH (FORCE)`);
  await control.end();
}
