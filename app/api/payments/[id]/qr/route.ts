import { requirePaymentAccess } from '@/server/payment-access';
import { errorResponse, text } from '@/server/http';
import { paymentQrResponse } from '@/server/payment-qr';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try { const id=text((await params).id,30);await requirePaymentAccess(request,id);return await paymentQrResponse(id); }
  catch(e) { return errorResponse(e); }
}
