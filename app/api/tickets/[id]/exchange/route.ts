import {requireUser} from '@/server/auth';
import {customerExchangeOptions} from '@/server/customer-exchange';
import {mutateTicket} from '@/server/tickets';
import {ApiError,errorResponse,text} from '@/server/http';

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  try{return Response.json(await customerExchangeOptions(await requireUser(request),(await params).id),{headers:{'Cache-Control':'private, no-store'}});}catch(error){return errorResponse(error);}
}
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const user=await requireUser(request),{id}=await params,body=await request.json();
    if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Thông tin đổi vé không hợp lệ.');
    const ticket=await mutateTicket(user,{action:'exchange',ticket:{id,trip:text(body.trip,20),seat:text(body.seat,10)}},true);
    return Response.json({message:'Đã đổi chuyến/ghế. Giá vé và mã QR được giữ nguyên.',ticket});
  }catch(error){return errorResponse(error);}
}
