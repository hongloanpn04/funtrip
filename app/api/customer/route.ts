import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { expireUnpaidTickets } from '@/server/payment-expiry';
import { errorResponse,ApiError,text } from '@/server/http';
import { routeSelect,vehicleSelect,tripSelect,ticketSelect } from '@/server/state';
import { quote,mutateTicket } from '@/server/tickets';
import { ONLINE_SALES_CLOSE_MINUTES } from '@/lib/booking-cutoff';
export async function GET(request:Request) {
 try {const user=await requireUser(request);
 await expireUnpaidTickets();
 const routes=(await db.query('SELECT '+routeSelect+' FROM public.tuyen_duong')).rows;
 const vehicles=(await db.query('SELECT '+vehicleSelect+' FROM public.phuong_tien')).rows;
 const trips=(await db.query("SELECT "+tripSelect+" FROM public.chuyen_xe WHERE (trang_thai='Đã lên lịch' AND gio_xuat_ben>now()) OR EXISTS(SELECT 1 FROM public.ve v WHERE v.ma_chuyen=chuyen_xe.ma_chuyen AND v.ma_khach_hang=$1) ORDER BY gio_xuat_ben",[user.id])).rows;
 const tickets=(await db.query('SELECT '+ticketSelect+', (SELECT gio_xuat_ben FROM public.chuyen_xe t WHERE t.ma_chuyen=ve.ma_chuyen) AS departure FROM public.ve WHERE ma_khach_hang=$1 ORDER BY ngay_dat DESC,ma_ve DESC',[user.id])).rows;
 const occupied=(await db.query("SELECT ma_chuyen AS trip,ma_ghe AS seat FROM public.ve WHERE trang_thai NOT IN ('Đã hủy','Đã đổi') AND ma_chuyen IN(SELECT ma_chuyen FROM public.chuyen_xe WHERE gio_xuat_ben>now())")).rows;
 return Response.json({user,operations:{routes,vehicles,trips,drivers:[]},tickets,occupied});
 }catch(e){return errorResponse(e);}
}
export async function POST(request:Request) {
 try {const user=await requireUser(request);const body=await request.json();
 if(body.action==='quote'){const c=await db.connect();try{return Response.json(await quote(c,text(body.trip,20),text(body.seat,10),String(body.voucher??'').trim(),ONLINE_SALES_CLOSE_MINUTES));}finally{c.release();}}
 // Bookings go through /api/bookings, which always creates the payment record that expires unpaid seats.
 if(body.action!=='cancel')throw new ApiError('Thao tác không hợp lệ.');
 return Response.json(await mutateTicket(user,body,true));
 }catch(e){return errorResponse(e);}
}
