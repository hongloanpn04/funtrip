import { requireUser } from '@/server/auth';
import { errorResponse,text } from '@/server/http';
import { openPayment,paymentStatus } from '@/server/payments';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {try{await requireUser(request,true);return Response.json(await openPayment(text((await params).id,30)));}catch(e){return errorResponse(e);}}
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {try{await requireUser(request,true);return Response.json(await paymentStatus(text((await params).id,30)));}catch(e){return errorResponse(e);}}
