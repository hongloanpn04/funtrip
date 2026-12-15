import { adminHandler } from '@/server/auth';
import { db } from '@/server/db';
import { randomUUID } from 'node:crypto';
import { saveBaseFare } from '@/server/fares';
import { saveSurcharge } from '@/server/surcharges';
import { isWeekendSurcharge } from '@/lib/surcharges';
import { todayInVietnam } from '@/lib/dates';
import { ApiError,amount,text } from '@/server/http';
const configs={base:{table:'gia_co_so',key:'ma_gia',columns:['ma_tuyen','loai_xe','pham_vi_ghe','so_tien']},surcharge:{table:'phu_thu',key:'ma_phu_thu',columns:['loai_phu_thu','tu_ngay','den_ngay','so_tien']},voucher:{table:'ma_giam_gia',key:'ma_khuyen_mai',columns:['ma_voucher','loai_giam','gia_tri_giam','gioi_han_luot','tu_ngay','den_ngay','dieu_kien','don_toi_thieu']}};
async function write(request:Request) {
 const body=await request.json();if(!Object.hasOwn(configs,body.section))throw new ApiError('Nhóm giá không hợp lệ.');
 const section=body.section as keyof typeof configs,cfg=configs[section],v=body.entry;
 const editing=request.method==='PUT',id=editing?text(v.id,30):section==='base'?'':({surcharge:'PT',voucher:'KM'}[section]+'-'+randomUUID().replaceAll('-','').slice(0,24));
 let values:unknown[];
 if(section==='base') {if(!['Limousine','Giường nằm','Ghế ngồi'].includes(v.vehicle))throw new ApiError('Loại xe không hợp lệ.');const savedId=await saveBaseFare(id,text(v.route,20),v.vehicle,amount(v.amount),editing);return Response.json({id:savedId},{status:editing?200:201});}
 else {
  const weekly=section==='surcharge'&&isWeekendSurcharge(text(v.kind));
  const start=weekly?'2000-01-01':text(v.start,10),end=weekly?'9999-12-31':text(v.end,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<start)throw new ApiError('Khoảng ngày không hợp lệ.');
  // A running entry keeps its past start date when edited; new or moved dates must be from today on.
  const savedStart=editing?(await db.query('SELECT to_char(tu_ngay,\'YYYY-MM-DD\') AS start FROM public.'+cfg.table+' WHERE '+cfg.key+'=$1',[id])).rows[0]?.start:undefined;
  if(!weekly&&((start<todayInVietnam()&&start!==savedStart)||end<todayInVietnam()))throw new ApiError('Vui lòng chọn ngày từ hôm nay trở đi.');
  if(section==='surcharge'){const savedId=await saveSurcharge(id,text(v.kind),start,end,amount(v.amount),editing);return Response.json({id:savedId},{status:editing?200:201});}
  else {const kind=v.kind==='Số tiền cố định'?'Số tiền':v.kind;const n=Number(v.amount);if(!['Phần trăm','Số tiền'].includes(kind)||!Number.isFinite(n)||n<=0|| (kind==='Phần trăm'&&n>100)||(kind==='Số tiền'&&!Number.isSafeInteger(n)))throw new ApiError('Mức giảm không hợp lệ.');values=[text(v.code,50).toUpperCase(),kind,n,amount(v.quota,1),start,end,String(v.terms??''),amount(v.minimum??0)];}
 }
 const result=editing?await db.query('UPDATE public.'+cfg.table+' SET '+cfg.columns.map((k,i)=>k+'=$'+(i+2)).join(',')+' WHERE '+cfg.key+'=$1 RETURNING '+cfg.key,[id,...values]):await db.query('INSERT INTO public.'+cfg.table+' ('+[cfg.key,...cfg.columns].join(',')+') VALUES ('+[id,...values].map((_,i)=>'$'+(i+1)).join(',')+') RETURNING '+cfg.key,[id,...values]);
 if(!result.rowCount)throw new ApiError('Cấu hình không còn tồn tại.',404);return Response.json({id},{status:editing?200:201});
}
export const POST=adminHandler(write);export const PUT=adminHandler(write);
export const DELETE=adminHandler(async(request)=>{const url=new URL(request.url),section=url.searchParams.get('section');if(!section||!Object.hasOwn(configs,section))throw new ApiError('Nhóm giá không hợp lệ.');const cfg=configs[section as keyof typeof configs],id=text(url.searchParams.get('id'),30);if(section==='surcharge'){const row=(await db.query('SELECT loai_phu_thu FROM public.phu_thu WHERE ma_phu_thu=$1',[id])).rows[0];if(row&&isWeekendSurcharge(row.loai_phu_thu))throw new ApiError('Nhập mức 0 đồng trong cấu hình cuối tuần để tắt phụ thu.');}const result=await db.query('DELETE FROM public.'+cfg.table+' WHERE '+cfg.key+'=$1 RETURNING '+cfg.key,[id]);if(!result.rowCount)throw new ApiError('Không tìm thấy cấu hình.',404);return Response.json({ok:true});});
