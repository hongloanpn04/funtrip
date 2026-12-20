import { requireUser } from '@/server/auth';
import { ApiError, errorResponse } from '@/server/http';
import { lookupBankAccount } from '@/server/bank-lookup';

export async function POST(request: Request) {
  try {
    const user = await requireUser(request), body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('Dữ liệu không hợp lệ.');
    return Response.json(await lookupBankAccount(body, user.id), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return errorResponse(error); }
}
