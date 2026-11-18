import { adminHandler,requireUser } from '@/server/auth';
import { mutateTicket } from '@/server/tickets';
export const POST=adminHandler(async(request)=>Response.json(await mutateTicket(await requireUser(request,true),await request.json())));
