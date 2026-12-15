import {requireUser} from '@/server/auth';
import {confirmExchange,exchangeOptions,exchangeQuote} from '@/server/ticket-changes';
import {ApiError,errorResponse,text} from '@/server/http';

// GET: trips and free seats the ticket may move to, with the applicable exchange fee tier.
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  try{return Response.json(await exchangeOptions(await requireUser(request),text((await params).id,30)),{headers:{'Cache-Control':'private, no-store'}});}catch(error){return errorResponse(error);}
}
// POST {action:'quote'}: settlement preview. POST {action:'confirm', expectedDifference, bank details if refunded}: exchange.
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const user=await requireUser(request),id=text((await params).id,30),body=await request.json();
    if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Thông tin đổi vé không hợp lệ.');
    if(body.action==='quote')return Response.json(await exchangeQuote(user,id,body),{headers:{'Cache-Control':'private, no-store'}});
    if(body.action==='confirm')return Response.json(await confirmExchange(user,id,body),{status:201});
    throw new ApiError('Thao tác đổi vé không hợp lệ.');
  }catch(error){return errorResponse(error);}
}
