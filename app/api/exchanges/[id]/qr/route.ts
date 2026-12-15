import {requireUser} from '@/server/auth';
import {exchangeQrResponse} from '@/server/ticket-changes';
import {errorResponse,text} from '@/server/http';

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  try{return await exchangeQrResponse(await requireUser(request),text((await params).id,36));}catch(error){return errorResponse(error);}
}
