import { cookies } from 'next/headers';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db';
import { ApiError, errorResponse } from './http';
const scrypt=promisify(scryptCallback);
export async function hashPassword(password: string) {
 if(typeof password!=='string'||password.length<8||password.length>128) throw new ApiError('Mật khẩu phải có từ 8 đến 128 ký tự.');
 const salt=randomBytes(16).toString('hex'); const hash=await scrypt(password,salt,64) as Buffer; return salt+':'+hash.toString('hex');
}
export async function verifyPassword(password: string, stored: string) {
 const [salt,value]=stored.split(':'); if(!salt||!value||password.length>128)return false;
 const actual=await scrypt(password,salt,64) as Buffer; const expected=Buffer.from(value,'hex'); return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
export type User={id:string; name:string; phone:string; role:string; username:string|null; email:string|null};
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');
export async function currentUser():Promise<User|null> {
 const token=(await cookies()).get('funtrip_session')?.value; if(!token)return null;
 const result=await db.query('SELECT a.ma_tai_khoan AS id,a.ho_ten AS name,a.so_dien_thoai AS phone,a.vai_tro AS role,a.ten_dang_nhap AS username,a.email FROM public.phien_dang_nhap p JOIN public.tai_khoan a USING(ma_tai_khoan) WHERE p.token_hash=$1 AND p.het_han>now() AND NOT a.da_khoa',[digest(token)]);
 return result.rows[0]??null;
}
export async function createSession(id:string) {
 const token=randomBytes(32).toString('hex');
 await db.query("INSERT INTO public.phien_dang_nhap VALUES($1,$2,now()+interval '7 days')",[digest(token),id]);
 (await cookies()).set('funtrip_session',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:604800});
}
export async function logout() {
 const jar=await cookies();const token=jar.get('funtrip_session')?.value;
 if(token)await db.query('DELETE FROM public.phien_dang_nhap WHERE token_hash=$1',[digest(token)]);
 jar.delete('funtrip_session');
}
export function checkOrigin(request:Request) {
 const origin=request.headers.get('origin');
 if(origin && new URL(origin).host!==request.headers.get('host') && new URL(origin).host!==new URL(request.url).host) throw new ApiError('Nguồn yêu cầu không hợp lệ.',403);
}
export async function requireUser(request?:Request, admin=false) {
 if(request && !['GET','HEAD'].includes(request.method))checkOrigin(request);
 const user=await currentUser();if(!user)throw new ApiError('Vui lòng đăng nhập.',401);
 if(admin&&user.role!=='Quản trị viên')throw new ApiError('Bạn không có quyền quản trị.',403);
 return user;
}
export function adminHandler(handler:(r:Request)=>Promise<Response>) {
 return async (request:Request)=>{try{await requireUser(request,true);return await handler(request);}catch(e){return errorResponse(e);}};
}
