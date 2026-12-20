import { adminHandler,hashPassword } from '@/server/auth';
import { db } from '@/server/db';
import { randomUUID } from 'node:crypto';
import { ApiError,text } from '@/server/http';
import { assertAccountPhone, lockContactPhone } from '@/server/customer-contact';
async function createAccount(request: Request) {
 const v=await request.json();
 if(!v||typeof v!=='object'||Array.isArray(v))throw new ApiError('Dữ liệu nhập không hợp lệ.');
 const name=text(v.name),phone=typeof v.phone==='string'?v.phone.trim():'';
 if(v.role!==undefined&&v.role!=='Khách hàng')throw new ApiError('Không được tạo thêm quản trị viên trên website.',403);
 if(!/^0[0-9]{9}$/.test(phone))throw new ApiError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.');
 const email=text(v.email).toLowerCase();
 if(!/^\S+@\S+\.\S+$/.test(email))throw new ApiError('Email không hợp lệ.');
 if(!v.password)throw new ApiError('Vui lòng đặt mật khẩu cho tài khoản mới.');
 const password=await hashPassword(v.password),id='TK-'+randomUUID(),c=await db.connect();
 try {
  await c.query('BEGIN');
  await lockContactPhone(c,phone);
  await c.query('LOCK TABLE public.tai_khoan IN SHARE ROW EXCLUSIVE MODE');
  await assertAccountPhone(c,phone,name,id);
  await c.query("INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,da_khoa,ten_dang_nhap,email,mat_khau_hash) VALUES($1,$2,$3::text,'Khách hàng',false,$3::text,$4,$5)",[id,name,phone,email,password]);
  await c.query('COMMIT');
  return Response.json({id},{status:201});
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
// The account list only changes customer lock status. Profile fields belong to the account owner.
async function updateStatus(request: Request) {
 const body=await request.json();
 if(!body||typeof body!=='object'||Array.isArray(body))throw new ApiError('Dữ liệu nhập không hợp lệ.');
 if(Object.keys(body).some(key=>!['id','locked'].includes(key)))throw new ApiError('Thông tin tài khoản chỉ được xem. Chủ tài khoản tự cập nhật tại Thông tin cá nhân.',403);
 const id=text(body.id,50);
 if(typeof body.locked!=='boolean')throw new ApiError('Trạng thái tài khoản không hợp lệ.');
 const c=await db.connect();
 try {
  await c.query('BEGIN');
  const old=(await c.query('SELECT vai_tro FROM public.tai_khoan WHERE ma_tai_khoan=$1 FOR UPDATE',[id])).rows[0];
  if(!old)throw new ApiError('Tài khoản không còn tồn tại.',404);
  if(old.vai_tro!=='Khách hàng')throw new ApiError('Không được khóa hoặc kích hoạt tài khoản quản trị viên trên website.',403);
  await c.query('UPDATE public.tai_khoan SET da_khoa=$2 WHERE ma_tai_khoan=$1',[id,body.locked]);
  if(body.locked)await c.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1',[id]);
  await c.query('COMMIT');
  return Response.json({id});
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
export const POST=adminHandler(createAccount);export const PUT=adminHandler(updateStatus);
