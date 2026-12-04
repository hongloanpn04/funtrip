import { requireUser } from '@/server/auth';
import { errorResponse, text } from '@/server/http';
import { readRefund } from '@/server/refunds';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireUser(request, true);
    const { id } = await context.params;
    return Response.json(await readRefund(text(id, 30)), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return errorResponse(error); }
}
