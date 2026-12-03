import { requireUser } from '@/server/auth';
import { errorResponse,text } from '@/server/http';
import { paymentQrResponse } from '@/server/payment-qr';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
 try{await requireUser(request,true);return await paymentQrResponse(text((await params).id,30));}
 catch(e){return errorResponse(e);}
}
