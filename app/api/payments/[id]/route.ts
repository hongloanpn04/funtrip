import { requirePaymentAccess } from '@/server/payment-access';
import { errorResponse, text } from '@/server/http';
import { openPayment, paymentStatus } from '@/server/payments';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const id=text((await params).id,30); await requirePaymentAccess(request,id); return Response.json(await paymentStatus(id), {headers:{'Cache-Control':'no-store'}}); }
  catch(e) { return errorResponse(e); }
}
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try { const id=text((await params).id,30); await requirePaymentAccess(request,id); return Response.json(await openPayment(id)); }
  catch(e) { return errorResponse(e); }
}
