import { db } from '@/server/db';
import { hashPassword, verifyPassword, createSession, logout, currentUser, checkOrigin, requireUser } from '@/server/auth';
import { ApiError, errorResponse, text } from '@/server/http';
import { createHash } from 'node:crypto';
import { requestRegistration, confirmRegistration, RegistrationPhoneUsed } from '@/server/registration';
import { recoveryIdentity, recoveryIdentityError } from '@/server/recovery-identity';
export async function GET() {try{const user=await currentUser();return Response.json({user});}catch(e){return errorResponse(e);}}
export async function POST(request:Request, context:{params:Promise<{action:string}>}) {
 try {
 checkOrigin(request);const {action}=await context.params;
 if(action==='logout'){await logout();return Response.json({message:'Đã đăng xuất.'});}
 const body=await request.json();
 if(action==='login') {
  const username=text(body.username); const password=typeof body.password==='string'?body.password:'';
  // The forwarded IP can be spoofed, so failed attempts are also counted per login name, which cannot.
  const ip='login:ip:'+(request.headers.get('x-forwarded-for')?.split(',')[0].trim()||'local');
  const account='login:user:'+createHash('sha256').update(username.toLowerCase()).digest('hex');
  const attempts=await db.query("SELECT ip,count(*)::int AS n FROM public.thu_dang_nhap WHERE ip=ANY($1::text[]) AND thoi_diem>now()-interval '15 minutes' GROUP BY ip",[[ip,account]]);
  if(attempts.rows.some(row=>row.n>=(row.ip===ip?30:10)))throw new ApiError('Thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút.',429);
  // A login name may equal another account's phone or email: prefer the exact username, then email, then phone,
  // and accept whichever matching account the password actually belongs to.
  const result=await db.query(`SELECT * FROM public.tai_khoan WHERE lower(ten_dang_nhap)=lower($1) OR lower(email)=lower($1) OR so_dien_thoai=$1
    ORDER BY (lower(ten_dang_nhap)=lower($1)) IS TRUE DESC,(lower(email)=lower($1)) IS TRUE DESC,ma_tai_khoan`,[username]);
  let user:Record<string,string>|undefined;
  const locked=result.rows.some(row=>row.da_khoa);
  for(const row of result.rows){if(!row.da_khoa&&row.mat_khau_hash&&await verifyPassword(password,row.mat_khau_hash)){user=row;break;}}
  if(!user) {
   await db.query('INSERT INTO public.thu_dang_nhap(ip) VALUES($1),($2)',[ip,account]);
   throw new ApiError(locked?'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.':'Tên đăng nhập hoặc mật khẩu không đúng.',locked?403:401);
  }
  // Only this login name's counter is reset; a success on another account must not clear an attacker's IP count.
  await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=$1',[account]);
  await createSession(user.ma_tai_khoan); return Response.json({role:user.vai_tro});
 }
 if(action==='register') {
  if(body.action==='confirm'){
   const id=await confirmRegistration(body);
   await createSession(id);return Response.json({role:'Khách hàng'},{status:201});
  }
  const ip=request.headers.get('x-forwarded-for')?.split(',')[0].trim()||'local';
  return Response.json(await requestRegistration(body,ip),{status:202});
 }
 if(action==='reset') {
  const {email,loginIdentifier}=recoveryIdentity(body);
  const account=(await db.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE lower(email)=$1 AND ($2::text IS NULL OR so_dien_thoai=$2 OR lower(email)=$2) AND NOT da_khoa',[email,loginIdentifier])).rows[0];
  if(!account)throw await recoveryIdentityError(db,loginIdentifier);
  await db.query('INSERT INTO public.yeu_cau_mat_khau(ma_tai_khoan) SELECT $1::text WHERE NOT EXISTS(SELECT 1 FROM public.yeu_cau_mat_khau q WHERE q.ma_tai_khoan=$1::text AND NOT q.da_xu_ly)',[account.ma_tai_khoan]);
  return Response.json({message:'Đã gửi yêu cầu hỗ trợ đặt lại mật khẩu.'});
 }
 if(action==='password') {
  const user=await requireUser(request);const row=(await db.query('SELECT mat_khau_hash FROM public.tai_khoan WHERE ma_tai_khoan=$1',[user.id])).rows[0];
  if(typeof body.currentPassword!=='string'||!row.mat_khau_hash||!await verifyPassword(body.currentPassword,row.mat_khau_hash))throw new ApiError('Mật khẩu hiện tại không đúng.');
  await db.query('UPDATE public.tai_khoan SET mat_khau_hash=$1 WHERE ma_tai_khoan=$2',[await hashPassword(body.password),user.id]);
  await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1',[user.id]);await createSession(user.id);return Response.json({message:'Đã đổi mật khẩu.'});
 }
 throw new ApiError('Không tìm thấy chức năng.',404);
 }catch(e){
  if(e instanceof RegistrationPhoneUsed)return Response.json({message:e.message,code:'PHONE_REGISTERED'},{status:e.status});
  return errorResponse(e);
 }
}
