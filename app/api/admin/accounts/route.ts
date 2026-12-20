import { adminHandler,hashPassword } from '@/server/auth';
import { db } from '@/server/db';
import { randomUUID } from 'node:crypto';
import { ApiError,text } from '@/server/http';
import { assertLoginName } from '@/server/login-name';
import { assertAccountPhone, lockContactPhone, syncAccountPhone } from '@/server/customer-contact';
async function write(request:Request) {
 const v=await request.json(),editing=request.method==='PUT';const name=text(v.name),phone=text(v.phone,10),locked=v.locked===true;
 if(!/^0[0-9]{9}$/.test(phone))throw new ApiError('Số điện thoại không hợp lệ.');
 const username=text(v.username||phone,50);
 // Omitted email on a partial update (e.g. lock/unlock) preserves the existing address.
 // A submitted blank address must never erase the customer's recovery email.
 const emailOmitted=editing&&v.email===undefined;
 if(!emailOmitted&&(typeof v.email!=='string'||!v.email.trim()))throw new ApiError('Vui lòng nhập email. Không được để trống email tài khoản.');
 const email=emailOmitted?null:text(v.email).toLowerCase();
 if(email&&!/^\S+@\S+\.\S+$/.test(email))throw new ApiError('Email không hợp lệ.');
 const password=v.password?await hashPassword(v.password):null;if(!editing&&!password)throw new ApiError('Vui lòng đặt mật khẩu cho tài khoản mới.');
 const id=editing?text(v.id,50):'TK-'+randomUUID(),c=await db.connect();
 try{await c.query('BEGIN');await lockContactPhone(c,phone);await c.query('LOCK TABLE public.tai_khoan IN SHARE ROW EXCLUSIVE MODE');
 const old=editing?(await c.query('SELECT * FROM public.tai_khoan WHERE ma_tai_khoan=$1',[id])).rows[0]:null;
 if(editing&&!old)throw new ApiError('Tài khoản không còn tồn tại.',404);
 // An administrator may choose the role at creation; it cannot be reassigned later.
 const role=editing?old.vai_tro:(v.role??'Khách hàng');
 if(!['Quản trị viên','Khách hàng'].includes(role))throw new ApiError('Loại tài khoản không hợp lệ.');
 // Accept an unchanged role from older clients, but reject any attempted reassignment.
 if(editing&&v.role!==undefined&&v.role!==role)throw new ApiError('Chức năng thay đổi vai trò tài khoản không được hỗ trợ.',403);
 // Existing usernames are kept as they are; only a new or changed one must be unambiguous.
 if(!editing||String(old.ten_dang_nhap??'').toLowerCase()!==username.toLowerCase())assertLoginName(username,phone);
 if(editing&&typeof v.originalPhone==='string'&&v.originalPhone!==old.so_dien_thoai)throw new ApiError('Số điện thoại của khách vừa thay đổi. Vui lòng tải lại trang trước khi lưu.',409);
 await assertAccountPhone(c,phone,name,id);
 if(old?.vai_tro==='Quản trị viên'&&!old.da_khoa&&old.mat_khau_hash&&locked){const n=await c.query("SELECT count(*)::int AS n FROM public.tai_khoan WHERE vai_tro='Quản trị viên' AND NOT da_khoa AND mat_khau_hash IS NOT NULL");if(n.rows[0].n<=1)throw new ApiError('Phải giữ ít nhất một quản trị viên đang hoạt động.',409);}
 if(editing)await c.query('UPDATE public.tai_khoan SET ho_ten=$2,so_dien_thoai=$3,da_khoa=$4,ten_dang_nhap=$5,email=coalesce($6,email),mat_khau_hash=coalesce($7,mat_khau_hash) WHERE ma_tai_khoan=$1',[id,name,phone,locked,username,email,password]);
 else await c.query('INSERT INTO public.tai_khoan(ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro,da_khoa,ten_dang_nhap,email,mat_khau_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,name,phone,role,locked,username,email,password]);
 if(editing)await syncAccountPhone(c,id,{name:old.ho_ten,phone:old.so_dien_thoai},phone);
 if(editing&&(password||locked))await c.query('DELETE FROM public.phien_dang_nhap WHERE ma_tai_khoan=$1',[id]);
 if(password)await c.query('UPDATE public.yeu_cau_mat_khau SET da_xu_ly=true WHERE ma_tai_khoan=$1',[id]);
 await c.query('COMMIT');return Response.json({id},{status:editing?200:201});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
export const POST=adminHandler(write);export const PUT=adminHandler(write);
