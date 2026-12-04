import { ApiError,errorResponse } from '@/server/http';
import { readWebhookBody,verifyWebhook,receivePayment } from '@/server/payments';
import { receiveRefundTransfer } from '@/server/refunds';
export async function POST(request:Request){try{const raw=await readWebhookBody(request);verifyWebhook(request,raw);const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Dữ liệu giao dịch không hợp lệ.');return Response.json(await (body.transferType==='out'?receiveRefundTransfer(body):receivePayment(body)),{status:201});}catch(e){return errorResponse(e);}}
