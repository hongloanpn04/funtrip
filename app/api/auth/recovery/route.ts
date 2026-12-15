import { checkOrigin } from '@/server/auth';
import { ApiError, errorResponse } from '@/server/http';
import { emailRecoveryConfigured, sendRecoveryCode, verifyRecoveryCode, confirmRecoveryCode } from '@/server/password-email';
import { PASSWORD_CODE_MINUTES } from '@/lib/password-recovery';

export async function GET() {
  return Response.json({ configured: emailRecoveryConfigured(), expiresInSeconds: PASSWORD_CODE_MINUTES * 60 }, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError('Dữ liệu nhập không hợp lệ.');
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
    if (body.action === 'send') return Response.json(await sendRecoveryCode(body, ip));
    if (body.action === 'verify') return Response.json(await verifyRecoveryCode(body, ip));
    if (body.action === 'confirm') return Response.json(await confirmRecoveryCode(body, ip));
    throw new ApiError('Thao tác không hợp lệ.');
  } catch (error) { return errorResponse(error); }
}
