// Converts single-deck 24- and 34-seat Limousines to two decks and renames the seats on their tickets
// (01 -> A01, ..., first upper seat -> B01) in one transaction. Safe to run again: converted buses are skipped.
// Usage: node scripts/convert-limousine-decks.mjs          (preview only, everything is rolled back)
//        node scripts/convert-limousine-decks.mjs --apply  (saves the changes)
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Client}=require('pg');
const apply=process.argv.includes('--apply');
const url=process.env.DATABASE_URL?.trim(),db=new Client(url?{connectionString:url}:{});
try {
 await db.connect();
 await db.query('BEGIN');
 // Same locks as booking, so no ticket can be sold with an old seat code in between.
 await db.query('LOCK TABLE public.tuyen_duong,public.tai_xe,public.phuong_tien,public.chuyen_xe,public.ve,public.ma_giam_gia IN SHARE ROW EXCLUSIVE MODE');
 const buses=(await db.query(`UPDATE public.phuong_tien SET so_tang=2
  WHERE loai_xe='Limousine' AND so_cho IN (24,34) AND so_tang=1 RETURNING ma_xe,so_cho`)).rows.sort((a,b)=>a.ma_xe.localeCompare(b.ma_xe));
 const ids=buses.map(bus=>bus.ma_xe);
 console.log(`Buses converted: ${buses.length}`,buses.map(bus=>`${bus.ma_xe} (${bus.so_cho})`).join(', '));
 const fares=await db.query("SELECT 1 FROM public.gia_co_so WHERE loai_xe='Limousine' AND pham_vi_ghe<>'Tất cả' LIMIT 1");
 if(fares.rowCount)throw new Error('Some Limousine fares apply to single seats; review those seat codes first.');
 const tickets=(await db.query(`SELECT v.ma_ve,v.ma_chuyen,t.ma_xe,v.ma_ghe,x.so_cho FROM public.ve v
  JOIN public.chuyen_xe t USING(ma_chuyen) JOIN public.phuong_tien x USING(ma_xe) WHERE t.ma_xe=ANY($1::text[]) ORDER BY v.ma_ve`,[ids])).rows;
 for(const ticket of tickets){
  const number=/^\d{1,2}$/.test(ticket.ma_ghe)?Number(ticket.ma_ghe):0,perDeck=ticket.so_cho/2;
  if(number<1||number>ticket.so_cho)throw new Error(`Ticket ${ticket.ma_ve} has an unexpected seat code: ${ticket.ma_ghe}`);
  const seat=number<=perDeck?'A'+String(number).padStart(2,'0'):'B'+String(number-perDeck).padStart(2,'0');
  await db.query('UPDATE public.ve SET ma_ghe=$2 WHERE ma_ve=$1',[ticket.ma_ve,seat]);
  console.log(`  ${ticket.ma_ve} · ${ticket.ma_chuyen} · ${ticket.ma_xe}: ${ticket.ma_ghe} -> ${seat}`);
 }
 console.log(`Tickets renamed: ${tickets.length}`);
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(apply?'Saved.':'Preview only, nothing was saved. Run again with --apply to save.');
}catch(error){await db.query('ROLLBACK').catch(()=>{});console.error(error.message);process.exitCode=1;}
finally{await db.end();}
