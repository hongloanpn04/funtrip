import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(process.cwd());
const base = process.env.TEST_BASE_URL ?? 'http://localhost:3000';
const local = host => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
assert.ok(local(new URL(base).hostname), 'Run route tests against a local server only.');
assert.ok(!process.env.DATABASE_URL?.trim() && local(process.env.PGHOST ?? 'localhost'), 'Use local PostgreSQL only.');
const { Pool } = require('pg');
const db = new Pool();
const tag = Date.now().toString();
const marker = 'Bến kiểm tra tuyến ' + tag;
const token = randomBytes(32).toString('hex');
const tokenHash = createHash('sha256').update(token).digest('hex');
const cookie = 'funtrip_session=' + token;
const ids = [];
const entry = (from, to) => ({ name: from + ' - ' + to, from, to, distance: '100', duration: '120', status: 'Đang hoạt động' });

async function request(body, expected, method = 'POST', auth = cookie) {
  const response = await fetch(base + '/api/tuyen_duong', {
    method, headers: { 'Content-Type': 'application/json', ...(auth ? { cookie: auth } : {}) }, body: JSON.stringify(body),
  });
  const value = await response.json();
  if (response.status === 201 && value.ma_tuyen) ids.push(value.ma_tuyen);
  if (expected !== null) assert.equal(response.status, expected, JSON.stringify(value));
  return { status: response.status, value };
}
const edit = (id, body) => ({ ...body, id, originalId: id });
const metrics=async id=>(await db.query('SELECT quang_duong_km::float8 AS distance,thoi_gian_phut AS duration FROM public.tuyen_duong WHERE ma_tuyen=$1',[id])).rows[0];

try {
  const admin = (await db.query("SELECT ma_tai_khoan FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa LIMIT 1")).rows[0];
  assert.ok(admin, 'Need an active local administrator.');
  await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '10 minutes')", [tokenHash, admin.ma_tai_khoan]);
  const [a, b, c, d, e, f, g, h] = 'ABCDEFGH'.split('').map(letter => marker + letter);
  await request(entry(a, b), 401, 'POST', '');
  const first = (await request(entry(a, b), 201)).value;
  assert.match(first.ma_tuyen, /^T\d+$/);
  for (const body of [entry(a, b), entry('  ' + a.toUpperCase() + '  ', b.toLowerCase()), { ...entry(a, b), name: 'Tên tuyến khác' }]) {
    const duplicate = (await request(body, 409)).value;
    assert.ok(duplicate.message.includes(first.ma_tuyen), 'The error identifies the existing route.');
    assert.match(duplicate.message, /theo chiều này/);
  }
  const reverse = (await request({...entry(b,a),distance:'200',duration:'90'}, 201)).value;
  assert.notEqual(reverse.ma_tuyen, first.ma_tuyen);
  assert.equal(reverse.diem_di,b);assert.equal(reverse.diem_den,a);
  assert.deepEqual(await metrics(first.ma_tuyen),{distance:200,duration:90},'Creating the reverse direction synchronizes its metrics.');
  await request(entry(a, '  ' + a.toUpperCase() + '  '), 400);
  const second = (await request(entry(c, d), 201)).value;
  await request(edit(first.ma_tuyen, { ...entry(a, b), name: 'Đã sửa tên tuyến', distance: '150' }), 200, 'PUT');
  assert.deepEqual(await metrics(reverse.ma_tuyen),{distance:150,duration:120},'Forward edits update reverse distance and minutes.');
  await request(edit(reverse.ma_tuyen,{...entry(b,a),distance:'175',duration:'95'}),200,'PUT');
  assert.deepEqual(await metrics(first.ma_tuyen),{distance:175,duration:95},'Reverse edits update the forward direction.');
  const concurrentEdits=await Promise.all([
    request(edit(first.ma_tuyen,{...entry(a,b),distance:'225',duration:'180'}),200,'PUT'),
    request(edit(reverse.ma_tuyen,{...entry(b,a),distance:'230',duration:'210'}),200,'PUT'),
  ]);assert.ok(concurrentEdits.every(result=>result.status===200));
  const consistent=await metrics(first.ma_tuyen);assert.deepEqual(await metrics(reverse.ma_tuyen),consistent);assert.ok((consistent.distance===225&&consistent.duration===180)||(consistent.distance===230&&consistent.duration===210));
  await request(edit(first.ma_tuyen,{...entry(a,b),distance:'0',duration:'30'}),400,'PUT');
  assert.deepEqual(await metrics(first.ma_tuyen),consistent);assert.deepEqual(await metrics(reverse.ma_tuyen),consistent);
  assert.deepEqual(await metrics(second.ma_tuyen),{distance:100,duration:120},'Unrelated route metrics are not changed.');
  await request(edit(first.ma_tuyen, entry(b, a)), 409, 'PUT');
  await request(edit(second.ma_tuyen, entry(b, a)), 409, 'PUT');
  const original = (await db.query('SELECT diem_di,diem_den FROM public.tuyen_duong WHERE ma_tuyen=$1', [second.ma_tuyen])).rows[0];
  assert.deepEqual(original, { diem_di: c, diem_den: d }, 'Rejected edits preserve the original endpoints.');
  await request(edit(second.ma_tuyen, entry(d, c)), 200, 'PUT');
  assert.deepEqual((await db.query('SELECT diem_di,diem_den FROM public.tuyen_duong WHERE ma_tuyen=$1',[second.ma_tuyen])).rows[0],{diem_di:d,diem_den:c},'A route can be reversed when that direction is not already configured.');
  await request(edit('MISSING-' + tag.slice(-8), entry(c, e)), 404, 'PUT');
  const simultaneous = await Promise.all([request(entry(e, f), null), request(entry(f, e), null)]);
  assert.deepEqual(simultaneous.map(result => result.status).sort(), [201, 201]);
  const concurrentCount = await db.query('SELECT count(*)::int AS n FROM public.tuyen_duong WHERE diem_di=ANY($1::text[]) AND diem_den=ANY($1::text[])', [[e, f]]);
  assert.equal(concurrentCount.rows[0].n, 2);
  const duplicateSaves = await Promise.all([request(entry(g,h),null),request(entry(g,h),null)]);
  assert.deepEqual(duplicateSaves.map(result=>result.status).sort(),[201,409]);
  await request(edit(first.ma_tuyen, { ...entry(a, b), status: 'Tạm ngưng' }), 200, 'PUT');
  await request(entry(a, b), 409);
  await request(edit(reverse.ma_tuyen,{...entry(b,a),distance:'175'}),200,'PUT');
  const legacyId = 'RL' + tag;
  ids.push(legacyId);
  await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,100,120)', [legacyId, a + ' - ' + b, a, b]);
  await request(edit(first.ma_tuyen, { ...entry(a, b), distance: '175' }), 200, 'PUT');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [[first.ma_tuyen, legacyId]])).rows[0].n, 2);
  console.log('PASS: two-way distance/duration synchronization on create and edit; atomic concurrent edits; invalid edits preserve both directions; unrelated routes preserved; separate directional IDs; duplicate checks; case/whitespace handling; inactive and legacy routes preserved.');
} finally {
  try {
    if (ids.length) await db.query('DELETE FROM public.tuyen_duong WHERE ma_tuyen=ANY($1::text[])', [ids]);
  } finally {
    await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1', [tokenHash]);
    await db.end();
  }
}
