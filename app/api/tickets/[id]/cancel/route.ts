import {requireUser} from '@/server/auth';
import {createRefund} from '@/server/refunds';
import {ApiError,errorResponse} from '@/server/http';
import {db} from '@/server/db';
import {mutateTicket} from '@/server/tickets';
import {cancellationPreview} from '@/server/ticket-changes';
import {text} from '@/server/http';

// GET: eligibility and itemised settlement (amount paid, fee tier, refund) shown before confirming.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {return Response.json(await cancellationPreview(await requireUser(request),text((await params).id,30)),{headers:{'Cache-Control':'private, no-store'}});}
  catch(error) {return errorResponse(error);}
}

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const user=await requireUser(request),{id}=await params,body=await request.json();
    if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Thông tin hủy vé không hợp lệ.');
    const ticket=(await db.query('SELECT gia_ve FROM public.ve WHERE ma_ve=$1',[id])).rows[0];
    if(ticket&&Number(ticket.gia_ve)===0){
      await mutateTicket(user,{action:'cancel',ticket:{id}},user.role!=='Quản trị viên');
      return Response.json({message:'Đã hủy vé 0đ và trả ghế. Không phát sinh hoàn tiền.',refundStatus:null});
    }
    const result=await createRefund(user.id,{...body,ticketId:id},{cancelPaid:true,...(body.expectedRefund!==undefined?{expectedRefund:Number(body.expectedRefund)}:{}),...(user.role==='Quản trị viên'?{}:{ownerId:user.id})});
    return Response.json({message:`Đã hủy vé và trả ghế. Yêu cầu hoàn ${(result.refund?.amount??0).toLocaleString('vi-VN')}đ (đã trừ phí hủy ${result.refund?.feePercent??0}%) đã được gửi đến quản trị viên.`,refundStatus:result.refund?.status},{status:result.reused?200:201});
  } catch(error) {return errorResponse(error);}
}
