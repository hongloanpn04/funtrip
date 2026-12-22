import { ticketContactSql } from '@/server/ticket-contact-sql';
import {requireUser} from '@/server/auth';
import {db} from '@/server/db';
import {ApiError,errorResponse} from '@/server/http';
import {paymentPasses} from '@/server/boarding-passes';
import {ticketPdf,type PdfTicketLeg} from '@/server/ticket-pdf';

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const user=await requireUser(request),{id}=await params;
    const anchor=(await db.query('SELECT ma_khach_hang FROM public.ve WHERE ma_ve=$1',[id])).rows[0];
    if(!anchor)throw new ApiError('Không tìm thấy vé.',404);
    if(user.role!=='Quản trị viên'&&anchor.ma_khach_hang!==user.id)throw new ApiError('Không có quyền tải vé.',403);
    const passes=await paymentPasses(id),ids=passes.find(pass=>pass.includes(id))??[id];
    const {rows}=await db.query(`SELECT v.ma_ve AS id,v.ma_khach_hang AS owner,${ticketContactSql('v','ten_hanh_khach')} AS name,${ticketContactSql('v','so_dien_thoai')} AS phone,
      v.ma_chuyen AS trip,v.ma_ghe AS seat,v.gia_ve::float8 AS price,v.trang_thai AS status,
      r.diem_di AS "from",r.diem_den AS "to",c.gio_xuat_ben AS departure,c.gio_den_du_kien AS arrival,x.loai_xe AS vehicle,x.bien_so AS plate
      FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen
      JOIN public.tuyen_duong r ON r.ma_tuyen=c.ma_tuyen JOIN public.phuong_tien x ON x.ma_xe=c.ma_xe
      WHERE v.ma_ve=ANY($1::text[])`,[ids]);
    if(rows.length!==ids.length)throw new ApiError('Thông tin vé không còn đầy đủ.',409);
    if(user.role!=='Quản trị viên'&&rows.some(row=>row.owner!==user.id))throw new ApiError('Không có quyền tải vé.',403);
    if(!rows.some(row=>['Đã thanh toán','Đã lên xe'].includes(row.status)))throw new ApiError('Chỉ tải vé đã thanh toán hoặc đã lên xe.',409);
    const legs=ids.map(ticketId=>rows.find(row=>row.id===ticketId)!) as PdfTicketLeg[];
    const file=await ticketPdf(legs);
    return new Response(new Uint8Array(file),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="Funtrip-${ids[0].replace(/[^a-zA-Z0-9-]/g,'')}.pdf"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  } catch(error) {return errorResponse(error);}
}
