import {requireUser} from '@/server/auth';
import {createRefund} from '@/server/refunds';
import {ApiError,errorResponse} from '@/server/http';

export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const user=await requireUser(request),{id}=await params,body=await request.json();
    if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Thông tin hủy vé không hợp lệ.');
    const result=await createRefund(user.id,{...body,ticketId:id},{cancelPaid:true,...(user.role==='Quản trị viên'?{}:{ownerId:user.id})});
    return Response.json({message:'Đã hủy vé và trả ghế. Yêu cầu hoàn tiền đã được gửi đến quản trị viên.',refundStatus:result.refund?.status},{status:result.reused?200:201});
  } catch(error) {return errorResponse(error);}
}
