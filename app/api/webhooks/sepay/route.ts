import { errorResponse } from '@/server/http';
import { readWebhookBody,verifyWebhook,receivePayment } from '@/server/payments';
export async function POST(request:Request){try{const raw=await readWebhookBody(request);verifyWebhook(request,raw);return Response.json(await receivePayment(JSON.parse(raw)),{status:201});}catch(e){return errorResponse(e);}}
