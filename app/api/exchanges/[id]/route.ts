import {requireUser} from '@/server/auth';
import {cancelExchange,exchangeStatus} from '@/server/ticket-changes';
import {errorResponse,text} from '@/server/http';

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  try{return Response.json(await exchangeStatus(await requireUser(request),text((await params).id,36)),{headers:{'Cache-Control':'private, no-store'}});}catch(error){return errorResponse(error);}
}
// Gives up a pending exchange (releases the held seat, keeps the original ticket).
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){
  try{return Response.json(await cancelExchange(await requireUser(request),text((await params).id,36)));}catch(error){return errorResponse(error);}
}
