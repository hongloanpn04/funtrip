import { requireUser } from '@/server/auth';
import { errorResponse, text } from '@/server/http';
import { refundQrResponse } from '@/server/refunds';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireUser(request, true);
    const { id } = await context.params;
    return await refundQrResponse(text(id, 30));
  } catch (error) { return errorResponse(error); }
}
