import { requireUser } from '@/server/auth';
import { createRefund, requestRoundTripRefund } from '@/server/refunds';
import { ApiError, errorResponse } from '@/server/http';

export async function POST(request: Request, { params }: { params: Promise<{id:string}> }) {
  try {
    const user=await requireUser(request),{id}=await params,body=await request.json();
    if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Thông tin nhận hoàn tiền không hợp lệ.');
    const result=body.bothLegs===true?await requestRoundTripRefund(user.id,{...body,ticketId:id}):await createRefund(user.id,{...body,ticketId:id,reason:'Chuyển tiền sau khi hủy thanh toán'},
      {latePayment:true,ownerId:user.id});
    return Response.json({message:body.bothLegs===true?'Yêu cầu hoàn tiền cả hai lượt đã được gửi đến quản trị viên.':'Yêu cầu hoàn tiền đã được gửi đến quản trị viên.',refundStatus:result.refund?.status},{status:result.reused?200:201});
  } catch(error) { return errorResponse(error); }
}
