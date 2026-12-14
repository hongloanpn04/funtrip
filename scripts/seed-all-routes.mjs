// Tạo tuyến, giá cơ sở và chuyến xe cho MỌI cặp bến (đi và về), trừ đi tới chính nó.
// Chạy: npm run db:all-routes            (mặc định lên lịch 30 ngày tới)
//       npm run db:all-routes -- --days=45
// Máy chủ production cũng tự chạy việc này khi khởi động và mỗi ngày (xem instrumentation.ts).
// Chạy lại an toàn: chỉ thêm tuyến còn thiếu, chỉ lên lịch cho chiều sắp hết chuyến.
import {createRequire} from 'node:module';
import {seedAllRoutes} from '../server/route-seed.mjs';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Client}=require('pg');

const days=Number(process.argv.find(a=>a.startsWith('--days='))?.slice(7)??30);
const url=process.env.DATABASE_URL?.trim();
const db=new Client(url?{connectionString:url}:{});
await db.connect();
try{
  const added=await seedAllRoutes(db,{days});
  if(!added)console.log('Một tiến trình khác đang tạo dữ liệu tuyến, bỏ qua.');
  else{
    console.log(`${added.stations} bến → ${added.stations*(added.stations-1)} chiều tuyến.`);
    console.log(`Đã thêm: ${added.routes} tuyến, ${added.fares} giá cơ sở, ${added.vehicles} xe, ${added.drivers} tài xế, ${added.trips} chuyến (đủ ${days} ngày từ ngày mai).`);
  }
}finally{await db.end();}
