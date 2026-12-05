import QRCode from 'qrcode';
import { requireUser } from '@/server/auth';
import { db } from '@/server/db';
import { ApiError,errorResponse } from '@/server/http';
import { paymentPasses } from '@/server/boarding-passes';
import { boardingCode } from '@/lib/boarding-pass';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
 try{const user=await requireUser(request);const {id}=await params;
 const ticket=(await db.query('SELECT ma_khach_hang,trang_thai FROM public.ve WHERE ma_ve=$1',[id])).rows[0];
 if(!ticket)throw new ApiError('Không tìm thấy vé.',404);
 if(user.role!=='Quản trị viên'&&ticket.ma_khach_hang!==user.id)throw new ApiError('Không có quyền xem vé.',403);
 const passes=await paymentPasses(id),ids=passes.find(pass=>pass.includes(id))??[id];
 const png=await QRCode.toBuffer(boardingCode(ids),{width:240,margin:2,errorCorrectionLevel:'M'});
 return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){return errorResponse(e);}
}
