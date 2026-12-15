import { db } from '@/server/db';
import { hashPassword, verifyPassword, createSession, logout, currentUser, checkOrigin, requireUser } from '@/server/auth';
import { ApiError, errorResponse, text } from '@/server/http';
import { createHash, randomUUID } from 'node:crypto';
import { assertLoginName } from '@/server/login-name';
import { assertAccountPhone, lockContactPhone } from '@/server/customer-contact';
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
  for(const row of result.rows){if(!row.da_khoa&&row.mat_khau_hash&&await verifyPassword(password,row.mat_khau_hash)){user=row;break;}}
  if(!user) {await db.query('INSERT INTO public.thu_dang_nhap(ip) VALUES($1),($2)',[ip,account]);throw new ApiError('Thông tin đăng nhập không đúng hoặc tài khoản đã bị khóa.',401);}
  // Only this login name's counter is reset; a success on another account must not clear an attacker's IP count.
  await db.query('DELETE FROM public.thu_dang_nhap WHERE ip=$1',[account]);
  await createSession(user.ma_tai_khoan); return Response.json({role:user.vai_tro});
 }
 if(action==='register') {
  const username=text(body.username,50),name=text(body.name),phone=text(body.phone,10),email=text(body.email).toLowerCase();
  if(!/^0[0-9]{9}$/.test(phone)||!/^\S+@\S+\.\S+$/.test(email))throw new ApiError('Số điện thoại hoặc email không hợp lệ.');
  assertLoginName(username,phone);
  const hash=await hashPassword(body.password);
  const id='TK-'+randomUUID();
  const client=await db.connect();
  try{await client.query('BEGIN');await lockContactPhone(client,phone);await assertAccountPhone(client,phone,name,id);
   await client.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,ten_dang_nhap,email,mat_khau_hash) VALUES($1,$2,$3,'Khách hàng',$4,$5,$6)",[id,name,phone,username,email,hash]);await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  await createSession(id);return Response.json({role:'Khách hàng'},{status:201});
 }
 if(action==='reset') {
  const email=text(body.email).toLowerCase();
  await db.query('INSERT INTO public.yeu_cau_mat_khau(ma_tai_khoan) SELECT ma_tai_khoan FROM public.tai_khoan a WHERE lower(email)=$1 AND NOT EXISTS(SELECT 1 FROM public.yeu_cau_mat_khau q WHERE q.ma_tai_khoan=a.ma_tai_khoan AND NOT q.da_xu_ly)',[email]);
  return Response.json({message:'Nếu email đã đăng ký, yêu cầu đã được gửi đến quản trị viên để hỗ trợ đặt lại mật khẩu.'});
 }
 if(action==='password') {
  const user=await requireUser(request);const row=(await db.query('SELECT mat_khau_hash FROM public.tai_khoan WHERE ma_tai_khoan=$1',[user.id])).rows[0];
  if(typeof body.currentPassword!=='string'||!row.mat_khau_hash||!await verifyPassword(body.currentPassword,row.mat_khau_hash))throw new ApiError('Mật khẩu hiện tại không đúng.');
  await db.query('UPDATE public.tai_khoan SET mat_khau_hash=$1 WHERE ma_tai_khoan=$2',[await hashPassword(body.password),user.id]);
  await db.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1',[user.id]);await createSession(user.id);return Response.json({message:'Đã đổi mật khẩu.'});
 }
 throw new ApiError('Không tìm thấy chức năng.',404);
 }catch(e){return errorResponse(e);}
}
