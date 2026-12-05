import { requireUser } from '@/server/auth';
import { ApiError, errorResponse, text } from '@/server/http';
import { groupPayments } from '@/server/payments';
import { expireUnpaidTickets } from '@/server/payment-expiry';

export async function POST(request:Request) {
 try {
  const user=await requireUser(request),body=await request.json();
  if(!Array.isArray(body.tickets))throw new ApiError('Thiếu danh sách vé.');
  const ids=body.tickets.map((id:unknown)=>text(id,30));
  await expireUnpaidTickets();
  return Response.json(await groupPayments(ids,user.id),{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return errorResponse(e);}
}
