import { requireUser } from '@/server/auth';
import { errorResponse,ApiError,text } from '@/server/http';
import { paymentStatus } from '@/server/payments';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
 try{await requireUser(request,true);const payment=await paymentStatus(text((await params).id,30));if(payment.ticketStatus!=='Chờ thanh toán'||payment.status==='Đã thanh toán')throw new ApiError('Vé không còn chờ thanh toán.',409);
 if(payment.expired)throw new ApiError('Đã hết thời gian thanh toán 10 phút.',409);
 const url=new URL('https://vietqr.app/img');url.search=new URLSearchParams({bank:String(payment.bank),acc:String(payment.accountNumber),amount:String(payment.amount),des:String(payment.reference)}).toString();
 const result=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!result.ok||!result.headers.get('content-type')?.startsWith('image/'))throw new ApiError('Không thể tải QR thanh toán. Vui lòng thử lại.',502);
 return new Response(await result.arrayBuffer(),{headers:{'Content-Type':result.headers.get('content-type')!,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){return errorResponse(e);}
}
