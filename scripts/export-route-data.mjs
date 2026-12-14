// Xuất toàn bộ tuyến đường và giá cơ sở trong database ra database/routes.json.
// Chạy: npm run db:export-routes   rồi commit và push file đó.
// Máy chủ production tự nạp file khi khởi động: thêm tuyến/giá còn thiếu và cập nhật theo file.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {exportRouteData} from '../server/route-data.mjs';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Client}=require('pg');

const url=process.env.DATABASE_URL?.trim();
const db=new Client(url?{connectionString:url}:{});
await db.connect();
try{
  const data=await exportRouteData(db);
  fs.writeFileSync('database/routes.json',JSON.stringify(data,null,2)+'\n');
  console.log(`Đã xuất ${data.tuyen.length} tuyến, ${data.tuyen.reduce((n,t)=>n+t.gia.length,0)} giá cơ sở ra database/routes.json.`);
}finally{await db.end();}
