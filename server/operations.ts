import { db } from './db';
import type { PoolClient } from 'pg';
import { nextCode } from './codes';
import { deleteOperation } from './operation-delete';
import { errorResponse } from './http';

type Kind = 'drivers' | 'vehicles' | 'trips';
class InputError extends Error { constructor(message: string, public status = 400) { super(message); } }
const config = {
 drivers: { table: 'tai_xe', key: 'ma_tai_xe', columns: ['ho_ten','so_dien_thoai','hang_bang_lai','trang_thai'], fields: ['name','phone','license','status'], select: 'ma_tai_xe AS id, ho_ten AS name, so_dien_thoai AS phone, hang_bang_lai AS license, trang_thai AS status' },
 vehicles: { table: 'phuong_tien', key: 'ma_xe', columns: ['bien_so','loai_xe','so_cho','so_tang','trang_thai'], fields: ['plate','type','capacity','floors','status'], select: 'ma_xe AS id, bien_so AS plate, loai_xe AS type, so_cho::text AS capacity, so_tang::text AS floors, trang_thai AS status' },
 trips: { table: 'chuyen_xe', key: 'ma_chuyen', columns: ['ma_tuyen','ma_xe','ma_tai_xe','gio_xuat_ben','gio_den_du_kien','trang_thai'], fields: ['route','vehicle','driver','depart','arrive','status'], select: "ma_chuyen AS id, ma_tuyen AS route, ma_xe AS vehicle, ma_tai_xe AS driver, gio_xuat_ben AS depart, gio_den_du_kien AS arrive, trang_thai AS status, (SELECT count(*)::text FROM public.ve WHERE ve.ma_chuyen=chuyen_xe.ma_chuyen AND ve.trang_thai NOT IN ('Đã hủy','Đã đổi')) AS tickets" },
};
async function guard(c: PoolClient, kind: Kind, v: Record<string,string>, old?: Record<string,unknown>) {
 const inList = (key: string, values: string[]) => { if (!values.includes(v[key])) throw new InputError('Thông tin ' + key + ' không hợp lệ.'); };
 if (kind === 'drivers') {
  if (!/^0[0-9]{9}$/.test(v.phone)) throw new InputError('Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0.');
  inList('license',['D','E','FC']); inList('status',['Đang hoạt động','Tạm nghỉ']);
 }
 if (kind === 'vehicles') {
  inList('type',['Limousine','Giường nằm','Ghế ngồi']); inList('status',['Sẵn sàng','Bảo trì']);
  if (!Number.isInteger(Number(v.capacity)) || Number(v.capacity)<1 || Number(v.capacity)>50 || !['1','2'].includes(v.floors) || Number(v.capacity)<Number(v.floors)) throw new InputError('Số ghế phải từ 1 đến 50, số tầng là 1 hoặc 2 và mỗi tầng có ít nhất một ghế.');
  if (v.type==='Limousine' && Number(v.capacity)<Number(v.floors)*3) throw new InputError('Limousine cần ít nhất 3 ghế mỗi tầng để hàng cuối đủ 3 ghế.');
  if (old && ['type','capacity','floors'].some(k=>String(old[k])!==v[k])) {
   const used=await c.query("SELECT 1 FROM public.ve v JOIN public.chuyen_xe t ON t.ma_chuyen=v.ma_chuyen WHERE t.ma_xe=$1 AND v.trang_thai NOT IN ('Đã hủy','Đã đổi') LIMIT 1",[v.id]);
   if(used.rowCount) throw new InputError('Xe đã có vé đặt; không thể thay đổi loại xe, số ghế hoặc số tầng.',409);
  }
 }
 if (kind !== 'trips' && old && (v.status==='Tạm nghỉ'||v.status==='Bảo trì')) {
  const key=kind==='drivers'?'ma_tai_xe':'ma_xe';
  const used=await c.query("SELECT 1 FROM public.chuyen_xe WHERE " + key + "=$1 AND trang_thai IN ('Đã lên lịch','Đang chạy') LIMIT 1",[v.id]);
  if(used.rowCount) throw new InputError('Đang được phân công chuyến, không thể đổi trạng thái này.',409);
 }
 if (kind === 'trips') {
  inList('status',['Đã lên lịch','Đang chạy','Hoàn thành','Đã hủy']);
  const dep=Date.parse(v.depart), arr=Date.parse(v.arrive);
  const previousTime=(key:string)=>{const value=old?.[key];return value instanceof Date?value.getTime():Date.parse(String(value));};
  if(!Number.isFinite(dep)||!Number.isFinite(arr)||arr<=dep) throw new InputError('Giờ đến phải sau giờ xuất bến.');
  if(dep<Date.now() && (!old||previousTime('depart')!==dep)) throw new InputError('Giờ xuất bến mới không được ở quá khứ.');
  if(arr<Date.now() && (!old||previousTime('arrive')!==arr)) throw new InputError('Giờ đến dự kiến mới không được ở quá khứ.');
  const hasTickets=await c.query("SELECT 1 FROM public.ve WHERE ma_chuyen=$1 AND trang_thai NOT IN ('Đã hủy','Đã đổi') LIMIT 1",[v.id]);
  if(old && hasTickets.rowCount && (v.status==='Đã hủy'||['route','vehicle'].some(k=>old[k]!==v[k])||previousTime('depart')!==dep)) throw new InputError('Chuyến đã có vé; không thể đổi tuyến, xe, giờ xuất bến hoặc hủy chuyến.',409);
  if(v.status==='Đã lên lịch'||v.status==='Đang chạy') {
   const available=await c.query("SELECT 1 FROM public.tuyen_duong r, public.phuong_tien x, public.tai_xe d WHERE r.ma_tuyen=$1 AND x.ma_xe=$2 AND d.ma_tai_xe=$3 AND r.trang_thai='Đang hoạt động' AND x.trang_thai='Sẵn sàng' AND d.trang_thai='Đang hoạt động'",[v.route,v.vehicle,v.driver]);
   if(!available.rowCount) throw new InputError('Tuyến, xe hoặc tài xế không tồn tại hoặc không sẵn sàng.');
   const overlap=await c.query("SELECT ma_chuyen FROM public.chuyen_xe WHERE ma_chuyen<>$1 AND (ma_xe=$2 OR ma_tai_xe=$3) AND trang_thai IN ('Đã lên lịch','Đang chạy') AND gio_xuat_ben<$5::timestamptz AND gio_den_du_kien>$4::timestamptz LIMIT 1",[v.id,v.vehicle,v.driver,v.depart,v.arrive]);
   if(overlap.rowCount) throw new InputError('Xe hoặc tài xế trùng lịch chuyến ' + overlap.rows[0].ma_chuyen + '.',409);
  }
 }
}
function fail(error: unknown) {
 if(error instanceof InputError) return Response.json({message:error.message},{status:error.status});
 const code=(error as {code?:string})?.code;
 if(code==='23505') return Response.json({message:'Mã hoặc biển số đã tồn tại.'},{status:409});
 if(code==='23503') return Response.json({message:'Dữ liệu đang được sử dụng hoặc bản ghi liên quan không tồn tại. Không thể thực hiện thao tác.'},{status:409});
 if(error instanceof SyntaxError || ['23514','22003','22007','22008','22001'].includes(code??'')) return Response.json({message:'Dữ liệu nhập không hợp lệ.'},{status:400});
 console.error('Operations API:',error);
 return Response.json({message:'Không thể xử lý dữ liệu. Vui lòng thử lại.'},{status:500});
}
export function operationsApi(kind: Kind) {
 const cfg=config[kind];
 return {
  async GET() { try { return Response.json((await db.query('SELECT '+cfg.select+' FROM public.'+cfg.table+' ORDER BY '+cfg.key)).rows); } catch(e) { return fail(e); } },
  async write(request: Request) {
   let c: PoolClient | undefined;
   try {
    const body=await request.json();
    if(!body||typeof body!=='object'||Array.isArray(body)) throw new InputError('Dữ liệu không hợp lệ.');
    const editing=request.method==='PUT';
    const v:Record<string,string>={};
    for(const key of [...(editing?['id']:[]),...cfg.fields]) { if(typeof body[key]!=='string' && typeof body[key]!=='number') throw new InputError('Thiếu thông tin bắt buộc.'); v[key]=String(body[key]).trim(); if(!v[key]) throw new InputError('Vui lòng nhập đầy đủ thông tin.'); }
    if(editing&&v.id.length>20) throw new InputError('Mã tối đa 20 ký tự.');
    if(editing && body.originalId!==v.id) throw new InputError('Không được thay đổi mã khi sửa.');
    c=await db.connect(); await c.query('BEGIN');
    // Serialize schedule and ticket checks with all writes to these tables.
    await c.query('LOCK TABLE public.tuyen_duong, public.tai_xe, public.phuong_tien, public.chuyen_xe, public.ve IN SHARE ROW EXCLUSIVE MODE');
    if(!editing) v.id=await nextCode(c,kind);
    let old;
    if(editing) { old=(await c.query('SELECT '+cfg.select+' FROM public.'+cfg.table+' WHERE '+cfg.key+'=$1',[v.id])).rows[0]; if(!old) throw new InputError('Bản ghi không còn tồn tại.',404); }
    await guard(c,kind,v,old);
    const values=[v.id,...cfg.fields.map(k=>v[k])];
    if(editing) await c.query('UPDATE public.'+cfg.table+' SET '+cfg.columns.map((col,i)=>col+'=$'+(i+2)).join(',')+' WHERE '+cfg.key+'=$1',values);
    else await c.query('INSERT INTO public.'+cfg.table+' ('+[cfg.key,...cfg.columns].join(',')+') VALUES ('+values.map((_,i)=>'$'+(i+1)).join(',')+')',values);
    const result=await c.query('SELECT '+cfg.select+' FROM public.'+cfg.table+' WHERE '+cfg.key+'=$1',[v.id]);
    await c.query('COMMIT'); return Response.json(result.rows[0],{status:editing?200:201});
   } catch(e) { if(c) await c.query('ROLLBACK'); return fail(e); } finally { c?.release(); }
  },
  async DELETE(request: Request) {
   try { return Response.json(await deleteOperation(kind,new URL(request.url).searchParams.get('id')?.trim()??'')); }
   catch(e) { return errorResponse(e); }
  },
 };
}
