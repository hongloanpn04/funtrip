import type {User} from './auth';
import {db} from './db';
import {ApiError} from './http';
import {expireUnpaidTickets} from './payment-expiry';
import {validateRoundTrip} from './round-trip';
import {exchangeEligibility} from '@/lib/exchange-policy';
import {seatCodesByFloor} from '@/app/admin/_lib/operations';

export async function customerExchangeOptions(user:User,id:string){
  await expireUnpaidTickets();const c=await db.connect();
  try{
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const ticket=(await c.query(`SELECT v.ma_ve AS id,v.ma_khach_hang AS owner,v.ma_chuyen AS trip,v.ma_ghe AS seat,v.gia_ve::float8 AS price,v.trang_thai AS status,v.da_hoan_tien AS refunded,
      t.gio_xuat_ben AS departure,t.trang_thai AS trip_status,r.diem_di AS "from",r.diem_den AS "to",x.loai_xe AS type,clock_timestamp() AS server_now,
      EXISTS(SELECT 1 FROM public.hoan_tien h WHERE h.ma_ve=v.ma_ve) AS refund_pending
      FROM public.ve v JOIN public.chuyen_xe t USING(ma_chuyen) JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe) WHERE v.ma_ve=$1`,[id])).rows[0];
    if(!ticket)throw new ApiError('Không tìm thấy vé.',404);
    if(ticket.owner!==user.id)throw new ApiError('Bạn không có quyền đổi vé này.',403);
    const eligibility=exchangeEligibility(ticket.status,ticket.refunded,ticket.departure,ticket.server_now);
    if(!eligibility.allowed)throw new ApiError(eligibility.reason!,409);
    if(ticket.refund_pending)throw new ApiError('Vé đang xử lý hoàn tiền, không thể đổi.',409);
    if(ticket.trip_status!=='Đã lên lịch')throw new ApiError('Chuyến đã khởi hành, hoàn thành hoặc bị hủy.',409);
    const candidates=(await c.query(`SELECT t.ma_chuyen AS id,t.gio_xuat_ben AS departure,t.gio_den_du_kien AS arrival,r.diem_di AS "from",r.diem_den AS "to",x.loai_xe AS type,x.bien_so AS plate,x.so_cho AS capacity,x.so_tang AS floors
      FROM public.chuyen_xe t JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe)
      WHERE t.trang_thai='Đã lên lịch' AND t.gio_xuat_ben>clock_timestamp() AND r.trang_thai='Đang hoạt động' AND x.trang_thai='Sẵn sàng'
        AND EXISTS(SELECT 1 FROM public.gia_co_so g JOIN public.tuyen_duong priced ON priced.ma_tuyen=g.ma_tuyen
          WHERE g.loai_xe=x.loai_xe AND (
            (lower(btrim(priced.diem_di))=lower(btrim(r.diem_di)) AND lower(btrim(priced.diem_den))=lower(btrim(r.diem_den))) OR
            (lower(btrim(priced.diem_di))=lower(btrim(r.diem_den)) AND lower(btrim(priced.diem_den))=lower(btrim(r.diem_di)))
          ))
      ORDER BY t.gio_xuat_ben,t.ma_chuyen`)).rows;
    const occupied=(await c.query("SELECT ma_chuyen AS trip,ma_ghe AS seat FROM public.ve WHERE ma_chuyen=ANY($1::text[]) AND ma_ve<>$2 AND trang_thai<>'Đã hủy'",[candidates.map(t=>t.id),id])).rows;
    const pair=(await c.query('SELECT ma_ve_luot_di FROM public.thanh_toan WHERE ma_ve=$1',[id])).rows[0]?.ma_ve_luot_di;
    const legs=pair?(await c.query('SELECT v.ma_ve AS id,v.ma_chuyen AS trip FROM public.ve v JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve WHERE p.ma_ve_luot_di=$1',[pair])).rows:[];
    const out=legs.find(t=>t.id===pair),back=legs.find(t=>t.id!==pair),trips=[];
    for(const candidate of candidates){
      if(pair){if(!out||!back)continue;try{await validateRoundTrip(c,id===out.id?candidate.id:out.trip,id===back.id?candidate.id:back.trip);}catch(error){if(error instanceof ApiError)continue;throw error;}}
      const seats=seatCodesByFloor(Number(candidate.capacity),Number(candidate.floors)).flat().filter(seat=>!(candidate.id===ticket.trip&&seat===ticket.seat)&&!occupied.some(o=>o.trip===candidate.id&&o.seat===seat));
      if(seats.length)trips.push({...candidate,seats});
    }
    await c.query('COMMIT');
    return {ticket:{id:ticket.id,trip:ticket.trip,seat:ticket.seat,price:ticket.price,from:ticket.from,to:ticket.to},trips};
  }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
