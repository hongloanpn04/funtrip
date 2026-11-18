import { adminHandler } from '@/server/auth';
import { operationsApi } from '@/server/operations';
const api = operationsApi('vehicles');
export const GET = adminHandler(api.GET);
export const POST = adminHandler(api.write);
export const PUT = adminHandler(api.write);
export const DELETE = adminHandler(api.DELETE);
