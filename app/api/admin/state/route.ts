import { adminHandler,requireUser } from '@/server/auth';
import { snapshot } from '@/server/state';
export const GET=adminHandler(async(request)=>Response.json({...await snapshot(),actorId:(await requireUser(request,true)).id}));
