import { adminHandler, requireUser } from '@/server/auth';
import { createRefund } from '@/server/refunds';
import { ApiError } from '@/server/http';

export const POST = adminHandler(async request => {
  const body = await request.json();
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('Dữ liệu hoàn tiền không hợp lệ.');
  const result = await createRefund((await requireUser(request, true)).id, body);
  return Response.json(result, { status: result.reused ? 200 : 201 });
});
