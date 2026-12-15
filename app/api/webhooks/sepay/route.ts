import { ApiError,errorResponse } from '@/server/http';
import { readWebhookBody,verifyWebhook,receivePayment } from '@/server/payments';
import { receiveRefundTransfer } from '@/server/refunds';
import { exchangeReference,receiveExchangePayment } from '@/server/ticket-changes';
export async function POST(request:Request){try{const raw=await readWebhookBody(request);verifyWebhook(request,raw);const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Dữ liệu giao dịch không hợp lệ.');
 // Outgoing: refunds. Incoming with an exchange reference (DV…): price difference of a ticket exchange. Otherwise: ticket payment (FT…).
 const result=body.transferType==='out'?await receiveRefundTransfer(body):body.transferType==='in'&&exchangeReference(body)?await receiveExchangePayment(body):await receivePayment(body);
 return Response.json(result,{status:201});}catch(e){return errorResponse(e);}}
