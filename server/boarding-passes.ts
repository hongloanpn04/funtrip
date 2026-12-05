import { db } from './db';
import { boardingPasses, type PassLeg } from '@/lib/boarding-pass';
export async function paymentPasses(ticketId:string) {
 const {rows}=await db.query(`SELECT p.ma_ve AS id,p.ma_nhom AS "group",p.id::float8 AS "order",p.ma_ve_luot_di AS pair
 FROM public.thanh_toan p WHERE p.ma_ve=$1 OR p.ma_nhom=(SELECT ma_nhom FROM public.thanh_toan WHERE ma_ve=$1) ORDER BY p.id`,[ticketId]);
 return boardingPasses(rows as PassLeg[]);
}
