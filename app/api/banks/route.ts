import { requireUser } from '@/server/auth';
import { errorResponse } from '@/server/http';
import { bankDirectory, bankLookupConfigured } from '@/server/bank-lookup';

export async function GET() {
  try {
    await requireUser();
    return Response.json({ banks: await bankDirectory(), lookupAvailable: bankLookupConfigured() }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return errorResponse(error); }
}
