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
  const schema=await fs.readFile(new URL('../database/schema.sql',import.meta.url),'utf8');
  // Reproduce the legacy schema before account-based ticket contacts existed.
  const legacy=schema.slice(0,schema.indexOf('-- Ticket contacts now come'))+'COMMIT;';
  await client.query(legacy);
  await client.query("ALTER TABLE public.ve ADD COLUMN ten_hanh_khach text NOT NULL, ADD COLUMN so_dien_thoai varchar(10) NOT NULL");
  await client.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,mat_khau_hash) VALUES('KEEP','Existing customer','0900000001','Khách hàng','existing-customer','unchanged-password-hash')");
  await client.query("INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES('R','Keep route','A','B',100,120)");
  await client.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES('D','Keep driver','0900000002','E')");
  await client.query("INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES('V','KEEP-001','Limousine',24,1)");
  await client.query("INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien) VALUES('T','R','V','D',now()+interval '2 days',now()+interval '2 days 2 hours')");
  await client.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ten_hanh_khach,so_dien_thoai,ma_ghe,gia_co_so_chot,trang_thai,ma_khach_hang) VALUES('VE001','T','Keep passenger','0900000001','01',100000,'Đã thanh toán','KEEP'),('VE002','T','Keep history','0900000001','02',100000,'Đã hủy',NULL)");
  await client.query("INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan) VALUES('VE001','FT123456789012',100000,'TEST','111111','Test receiver')");
  await client.query("ALTER TABLE public.giao_dich_thanh_toan DROP CONSTRAINT giao_dich_thanh_toan_ket_qua_check, ADD CONSTRAINT giao_dich_thanh_toan_ket_qua_check CHECK(ket_qua IN ('Đã thanh toán','Cần đối soát','Vé đã thanh toán'))");
  await client.query(`INSERT INTO public.giao_dich_thanh_toan(sepay_id,thanh_toan_id,ma_tham_chieu,ngan_hang,so_tai_khoan,so_tien,noi_dung,ket_qua,ghi_chu)
    SELECT n,p.id,'REF-'||n,'TEST','111111',100000,'FT123456789012',
      CASE n WHEN 1 THEN 'Vé đã thanh toán' WHEN 2 THEN 'Đã thanh toán' ELSE 'Cần đối soát' END,'Original note '||n
    FROM public.thanh_toan p CROSS JOIN generate_series(1,3) n WHERE p.ma_ve='VE001'`);
  const originalReceipts=(await client.query('SELECT * FROM public.giao_dich_thanh_toan ORDER BY sepay_id')).rows;
  const expectedReceipts=originalReceipts.map(row=>row.ket_qua==='Vé đã thanh toán'?{...row,ket_qua:'Cần đối soát',ghi_chu:row.ghi_chu+'\nChuẩn hóa kết quả cũ "Vé đã thanh toán": cần đối soát giao dịch nhận cho vé đã thanh toán.'}:row);
  const tables=['tai_khoan','tuyen_duong','tai_xe','phuong_tien','chuyen_xe','ve'];
  async function snapshot(){const result={};for(const table of tables)result[table]=(await client.query(`SELECT * FROM public.${table} ORDER BY 1`)).rows;return result;}
  const contacts=(await client.query('SELECT ma_ve,ten_hanh_khach,so_dien_thoai FROM public.ve ORDER BY ma_ve')).rows;
  const before=await snapshot();
  before.ve=before.ve.map(row=>{const ticket={...row};delete ticket.ten_hanh_khach;delete ticket.so_dien_thoai;return ticket;});
  // Reproduce the deployed database: the code references exchange tables that were not migrated.
  await client.query('DROP TABLE public.giao_dich_doi_ve,public.doi_ve');
  await client.query('ALTER TABLE public.hoan_tien DROP COLUMN loai,DROP COLUMN tien_da_tra,DROP COLUMN ty_le_phi,DROP COLUMN phi_huy,DROP COLUMN huy_luc');
  await assert.rejects(()=>client.query('SELECT 1 FROM public.doi_ve'),error=>error.code==='42P01');
  await migrateDatabase(client);
  assert.deepEqual((await client.query('SELECT * FROM public.giao_dich_thanh_toan ORDER BY sepay_id')).rows,expectedReceipts,'Normalize the legacy result while preserving original notes, references, amounts and receipt timestamps.');
  assert.equal((await client.query("SELECT to_regclass('public.doi_ve') IS NOT NULL AND to_regclass('public.giao_dich_doi_ve') IS NOT NULL AS ok")).rows[0].ok,true);
  await client.query('SELECT loai,tien_da_tra,ty_le_phi,phi_huy,huy_luc FROM public.hoan_tien LIMIT 0');
  assert.deepEqual(await snapshot(),before,'Migration must preserve accounts, password hashes, paid tickets and cancelled-ticket history.');
  await migrateDatabase(client);
  assert.deepEqual((await client.query('SELECT * FROM public.giao_dich_thanh_toan ORDER BY sepay_id')).rows,expectedReceipts,'Repeated migration must not append the note twice.');
  await assert.rejects(()=>client.query("UPDATE public.giao_dich_thanh_toan SET ket_qua='Vé đã thanh toán' WHERE sepay_id=1"),error=>error.constraint==='giao_dich_thanh_toan_ket_qua_check');
  assert.deepEqual(await snapshot(),before,'Repeated startup must not add seed data or overwrite application records.');
  assert.equal((await client.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema='public' AND table_name='ve' AND column_name IN('ten_hanh_khach','so_dien_thoai')")).rows[0].n,0);
  assert.deepEqual((await client.query('SELECT ma_ve,ten_hanh_khach,so_dien_thoai FROM public.lien_he_ve_cu ORDER BY ma_ve')).rows,contacts);
  await client.query("UPDATE public.tai_khoan SET ho_ten='Updated customer',so_dien_thoai='0900000003' WHERE ma_tai_khoan='KEEP'");
  assert.deepEqual((await client.query("SELECT ten_hanh_khach,so_dien_thoai FROM public.lien_he_ve WHERE ma_ve='VE001'")).rows[0],{ten_hanh_khach:'Updated customer',so_dien_thoai:'0900000003'});
  assert.equal((await client.query("SELECT ten_hanh_khach FROM public.lien_he_ve WHERE ma_ve='VE002'")).rows[0].ten_hanh_khach,'Keep history');
  await client.query("UPDATE public.ve SET ghi_chu='Legacy ticket still works' WHERE ma_ve='VE002'");
  await assert.rejects(()=>client.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_ghe,gia_co_so_chot) VALUES('GUEST','T','03',1000)"),error=>error.constraint==='ve_can_tai_khoan');
  await client.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_ghe,gia_co_so_chot,ma_khach_hang) VALUES('NEW','T','03',1000,'KEEP')");
  await assert.rejects(()=>client.query("UPDATE public.ve SET ma_khach_hang=NULL WHERE ma_ve='NEW'"),error=>error.constraint==='ve_can_tai_khoan');
  await client.query("UPDATE public.tai_khoan SET da_khoa=true WHERE ma_tai_khoan='KEEP'");
  await assert.rejects(()=>client.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_ghe,gia_co_so_chot,ma_khach_hang) VALUES('LOCKED','T','04',1000,'KEEP')"),error=>error.constraint==='ve_can_tai_khoan');
  await client.query("UPDATE public.tai_khoan SET da_khoa=false,vai_tro='Quản trị viên' WHERE ma_tai_khoan='KEEP'");
  await assert.rejects(()=>client.query("INSERT INTO public.ve(ma_ve,ma_chuyen,ma_ghe,gia_co_so_chot,ma_khach_hang) VALUES('ADMIN','T','04',1000,'KEEP')"),error=>error.constraint==='ve_can_tai_khoan');
  console.log('PASS: archived contacts, profile-derived ticket identity, old guest history retained, active customer required, no ownership removal; missing-table reproduction, schema repair, new refund columns, unchanged accounts/tickets/history and repeatable startup.');
}finally{
  if(client)await client.end();
  if(created)await control.query(`DROP DATABASE ${name} WITH (FORCE)`);
  await control.end();
}
