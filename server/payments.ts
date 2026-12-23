import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { db } from './db';
import { expireUnpaidTickets } from './payment-expiry';
import { ApiError } from './http';
import { boardingPasses } from '@/lib/boarding-pass';
import { CANCELED_RECEIPT_NOTE,DEPARTED_RECEIPT_NOTE } from './late-payment';
import { queueTicketEmail,ticketEmailStatus } from './ticket-email';

export function paymentConfig() {
 const bank=process.env.SEPAY_BANK?.trim(), account=process.env.SEPAY_ACCOUNT_NUMBER?.trim(), name=process.env.SEPAY_ACCOUNT_NAME?.trim();
 if(!bank||!account||!name||!process.env.SEPAY_WEBHOOK_SECRET||process.env.SEPAY_WEBHOOK_SECRET.length<32)throw new ApiError('Chưa cấu hình thanh toán SePay trên máy chủ.',503);
 if(!/^[A-Za-z0-9]+$/.test(bank)||! /^[A-Za-z0-9]{1,19}$/.test(account))throw new ApiError('Cấu hình tài khoản nhận tiền không hợp lệ.',503);
 return {bank,account,name};
}
export async function readWebhookBody(request:Request) {
 const reader=request.body?.getReader();if(!reader)throw new ApiError('Thiếu dữ liệu giao dịch.');
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();throw new ApiError('Dữ liệu quá lớn.',413);}chunks.push(value);}}finally{reader.releaseLock();}
 return Buffer.concat(chunks).toString('utf8');
}
export function verifyWebhook(request:Request,raw:string) {
 const secret=process.env.SEPAY_WEBHOOK_SECRET;if(!secret||secret.length<32)throw new ApiError('Webhook chưa được cấu hình.',503);
 const timestamp=request.headers.get('x-sepay-timestamp')??'',signature=request.headers.get('x-sepay-signature')??'';
 if(!/^\d{10}$/.test(timestamp)||Math.abs(Date.now()/1000-Number(timestamp))>300||!/^sha256=[a-f0-9]{64}$/i.test(signature))throw new ApiError('Chữ ký giao dịch không hợp lệ.',401);
 const expected=createHmac('sha256',secret).update(timestamp+'.'+raw).digest();
 const supplied=Buffer.from(signature.slice(7),'hex');if(supplied.length!==expected.length||!timingSafeEqual(expected,supplied))throw new ApiError('Chữ ký giao dịch không hợp lệ.',401);
}
function paymentDto(row:Record<string,unknown>,ticketStatus:string) {
 const expiresAt=new Date(new Date(row.tao_luc as string | Date).getTime()+10*60*1000).toISOString();
 return {id:String(row.id),ticketId:row.ma_ve,reference:row.ma_thanh_toan,amount:Number(row.so_tien),bank:row.ngan_hang,accountNumber:row.so_tai_khoan,accountName:row.ten_chu_tai_khoan,status:row.trang_thai,ticketStatus,expiresAt,serverTime:new Date().toISOString(),expired:Date.now()>=new Date(expiresAt).getTime()};
}
export async function openPayment(ticketId:string) {
 await expireUnpaidTickets();
 const config=paymentConfig(),client=await db.connect();
 try {
 await client.query('BEGIN');const ticket=(await client.query('SELECT ma_ve,gia_ve,trang_thai FROM public.ve WHERE ma_ve=$1 FOR UPDATE',[ticketId])).rows[0];
 if(!ticket)throw new ApiError('Không tìm thấy vé.',404);
 if(ticket.trang_thai!=='Chờ thanh toán')throw new ApiError('Chỉ tạo QR cho vé đang chờ thanh toán.',409);
 // A seat held by an exchange is paid by its price difference, never by a full-fare QR.
 if((await client.query('SELECT 1 FROM public.doi_ve WHERE ma_ve_moi=$1',[ticketId])).rowCount)throw new ApiError('Vé được tạo từ yêu cầu đổi vé. Vui lòng thanh toán phần chênh lệch trong mục đổi vé.',409);
 const amount=Number(ticket.gia_ve);if(!Number.isSafeInteger(amount)||amount<=0)throw new ApiError('Vé không có số tiền cần chuyển khoản.');
 let payment=(await client.query('SELECT * FROM public.thanh_toan WHERE ma_ve=$1',[ticketId])).rows[0];
 if(!payment){const reference='FT'+String(randomInt(100000000000,1000000000000));
  // The seat is held for 10 minutes from the booking, not from the first time the QR is opened.
  payment=(await client.query(`INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan,tao_luc)
   VALUES($1::varchar,$2,$3,$4,$5,$6,coalesce((SELECT min(n.thoi_diem) FROM public.nhat_ky_ve n WHERE n.ma_ve=$1::varchar AND n.hanh_dong IN ('Khách hàng đặt vé','Quản trị viên đặt vé')),now())) RETURNING *`,[ticketId,reference,amount,config.bank,config.account,config.name])).rows[0];}
 if(Number(payment.so_tien)!==amount)throw new ApiError('Số tiền vé đã thay đổi. Cần đối soát trước khi tạo QR.',409);
 await client.query('COMMIT');return paymentStatus(ticketId);
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
export async function paymentStatus(ticketId:string) {
 await expireUnpaidTickets();
 const result=await db.query('SELECT p.*,v.trang_thai AS ticket_status FROM public.thanh_toan p JOIN public.ve v ON v.ma_ve=p.ma_ve WHERE p.ma_ve=$1',[ticketId]);
 if(!result.rowCount)throw new ApiError('Chưa tạo QR thanh toán cho vé.',404);
 const anchor=result.rows[0];
 if(!anchor.ma_nhom)return {...paymentDto(anchor,anchor.ticket_status),ticketIds:[ticketId],passes:[[ticketId]],emailStatus:['Đã thanh toán','Đã lên xe'].includes(anchor.ticket_status)?await ticketEmailStatus(ticketId):null};
 const members=(await db.query('SELECT p.*,v.trang_thai AS ticket_status FROM public.thanh_toan p JOIN public.ve v ON v.ma_ve=p.ma_ve WHERE p.ma_nhom=$1 ORDER BY p.ma_ve',[anchor.ma_nhom])).rows;
 const first=members.reduce((a,b)=>new Date(a.tao_luc).getTime()<new Date(b.tao_luc).getTime()?a:b);
 const paid=members.every(p=>['Đã thanh toán','Đã lên xe'].includes(p.ticket_status))||members.every(p=>p.trang_thai==='Đã thanh toán');
 const pending=members.every(p=>p.ticket_status==='Chờ thanh toán');
 const usable=members.some(p=>['Đã thanh toán','Đã lên xe'].includes(p.ticket_status));
 const passes=boardingPasses(members.map(p=>({id:String(p.ma_ve),group:p.ma_nhom,pair:p.ma_ve_luot_di,order:Number(p.id)}))).filter(pass=>pass.some(id=>members.some(p=>p.ma_ve===id&&!['Đã hủy','Đã đổi'].includes(p.ticket_status))));
 return {...paymentDto({...first,ma_thanh_toan:anchor.ma_nhom,so_tien:members.reduce((sum,p)=>sum+Number(p.so_tien),0),trang_thai:members.some(p=>p.trang_thai==='Cần đối soát')?'Cần đối soát':paid?'Đã thanh toán':'Chờ thanh toán'},paid&&usable?'Đã thanh toán':pending?'Chờ thanh toán':'Đã hủy'),ticketId,ticketIds:members.map(p=>String(p.ma_ve)),passes,emailStatus:paid&&usable?await ticketEmailStatus(ticketId):null};
}
// Also lets an existing pending multi-seat checkout move to one QR without changing its fares.
export async function groupPayments(ids:string[],userId:string) {
 if(ids.length<1||new Set(ids).size!==ids.length)throw new ApiError('Danh sách vé thanh toán không hợp lệ.');
 const c=await db.connect();
 try {
  await c.query('BEGIN');
  await c.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
  const tickets=(await c.query('SELECT * FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
  if(tickets.length!==ids.length||tickets.some(t=>t.ma_khach_hang!==userId))throw new ApiError('Không có quyền thanh toán các vé này.',403);
  const rows=(await c.query('SELECT * FROM public.thanh_toan WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
  if(rows.length!==ids.length)throw new ApiError('Chưa có thông tin thanh toán cho các vé.',409);
  const groups=new Set(rows.map(p=>p.ma_nhom));
  if(groups.size===1&&rows[0].ma_nhom){
   const members=(await c.query('SELECT ma_ve FROM public.thanh_toan WHERE ma_nhom=$1',[rows[0].ma_nhom])).rows;
   if(members.some(p=>!ids.includes(p.ma_ve)))throw new ApiError('Vui lòng thanh toán toàn bộ các ghế trong cùng lần đặt.',409);
  }else if(ids.length>1){
   if(new Set(tickets.map(t=>t.ma_chuyen)).size!==1)throw new ApiError('Chỉ gộp vé cũ trên cùng chuyến. Vé khứ hồi được tạo chung từ bước đặt vé.',409);
   if(rows.some(p=>p.ma_nhom||p.trang_thai!=='Chờ thanh toán')||tickets.some(t=>t.trang_thai!=='Chờ thanh toán'))throw new ApiError('Không thể gộp các vé đã thanh toán, đã hủy hoặc thuộc lần đặt khác.',409);
   const events=await c.query('SELECT 1 FROM public.giao_dich_thanh_toan WHERE thanh_toan_id=ANY($1::bigint[]) LIMIT 1',[rows.map(p=>p.id)]);
   if(events.rowCount)throw new ApiError('Đã có giao dịch, vui lòng đối soát trước khi gộp vé.',409);
   if(new Set(rows.map(p=>[p.ngan_hang,p.so_tai_khoan,p.ten_chu_tai_khoan].join('|'))).size!==1)throw new ApiError('Các vé không cùng tài khoản nhận thanh toán.',409);
   const earliest=rows.reduce((a,b)=>new Date(a.tao_luc).getTime()<new Date(b.tao_luc).getTime()?a:b).tao_luc;
   await c.query('UPDATE public.thanh_toan SET ma_nhom=$2,tao_luc=$3 WHERE ma_ve=ANY($1::text[])',[ids,rows[0].ma_thanh_toan,earliest]);
  }
  await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 return paymentStatus(ids[0]);
}
export async function receivePayment(body:Record<string,unknown>) {
 paymentConfig();
 await expireUnpaidTickets();
 if(body.transferType!=='in')return {success:true,ignored:true};
 const eventId=String(body.id??'');if(!/^\d{1,18}$/.test(eventId))throw new ApiError('Mã giao dịch không hợp lệ.');
 const amount=Number(body.transferAmount);if(!Number.isSafeInteger(amount)||amount<=0)throw new ApiError('Số tiền giao dịch không hợp lệ.');
 const content=String(body.content??''),code=String(body.code??'');
 const references=Array.from(new Set((code+' '+content).toUpperCase().match(/FT[0-9]{12}(?![0-9])/g)??[]));
 if(references.length!==1)return {success:true,ignored:true};
 const reference=references[0],bank=String(body.gateway??'').trim(),account=String(body.accountNumber??'').trim();
 const candidate=(await db.query('SELECT * FROM public.thanh_toan WHERE ma_thanh_toan=$1',[reference])).rows[0];
 if(!candidate||(candidate.ma_nhom&&candidate.ma_nhom!==reference)||account!==candidate.so_tai_khoan||bank.toLowerCase()!==String(candidate.ngan_hang).toLowerCase())return {success:true,ignored:true};
 const client=await db.connect();
 try {
 await client.query('BEGIN');
 // Match lock order with ticket operations: ticket first, then payment.
 // Serialize with booking/cancellation and lock every seat before confirming any of them.
 await client.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
 const current=(await client.query('SELECT * FROM public.thanh_toan WHERE id=$1',[candidate.id])).rows[0];
 if(current.ma_nhom&&current.ma_nhom!==reference){await client.query('COMMIT');return {success:true,ignored:true};}
 const members=(await client.query('SELECT * FROM public.thanh_toan WHERE ma_ve=$1 OR ($2::text IS NOT NULL AND ma_nhom=$2) ORDER BY ma_ve',[current.ma_ve,current.ma_nhom])).rows;
 const ids=members.map(p=>p.ma_ve);
 const tickets=(await client.query('SELECT * FROM public.ve WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
 const locked=(await client.query('SELECT * FROM public.thanh_toan WHERE ma_ve=ANY($1::text[]) ORDER BY ma_ve FOR UPDATE',[ids])).rows;
 const payment=locked.find(p=>String(p.id)===String(candidate.id))!;
 const total=locked.reduce((sum,p)=>sum+Number(p.so_tien),0);
 const ticketTotal=tickets.reduce((sum,t)=>sum+Number(t.gia_ve),0);
 const closed=(await client.query("SELECT 1 FROM public.chuyen_xe WHERE ma_chuyen=ANY($1::text[]) AND (gio_xuat_ben<=clock_timestamp() OR trang_thai<>'Đã lên lịch') LIMIT 1",[tickets.map(t=>t.ma_chuyen)])).rowCount;
 let result='Đã thanh toán',note='Đúng mã thanh toán, tài khoản nhận và số tiền.';
 if(amount!==total||amount!==ticketTotal||tickets.length!==locked.length){result='Cần đối soát';note='Số tiền nhận không khớp tổng tiền các vé.';}
 else if(tickets.some(t=>t.trang_thai==='Đã hủy')){result='Cần đối soát';note=CANCELED_RECEIPT_NOTE;}
 else if(locked.some(p=>p.trang_thai==='Đã thanh toán')){result='Cần đối soát';note='Có thêm giao dịch chuyển tiền cho vé đã thanh toán.';}
 else if(locked.some(p=>Date.now()>=new Date(p.tao_luc).getTime()+10*60*1000)){result='Cần đối soát';note='Giao dịch nhận sau thời hạn thanh toán 10 phút.';}
 else if(tickets.some(t=>t.trang_thai!=='Chờ thanh toán')){result='Cần đối soát';note='Trạng thái một hoặc nhiều vé đã thay đổi. Không xác nhận một phần giao dịch.';}
 else if(closed){result='Cần đối soát';note=DEPARTED_RECEIPT_NOTE;}
 const inserted=await client.query('INSERT INTO public.giao_dich_thanh_toan(sepay_id,thanh_toan_id,ma_tham_chieu,ngan_hang,so_tai_khoan,so_tien,noi_dung,ket_qua,ghi_chu) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING sepay_id',[eventId,payment.id,String(body.referenceCode??'').trim()||null,bank,account,amount,content.slice(0,2000),result,note]);
 if(!inserted.rowCount){await client.query('COMMIT');return {success:true,duplicate:true};}
 if(result==='Đã thanh toán') {
  await client.query("UPDATE public.ve SET trang_thai='Đã thanh toán' WHERE ma_ve=ANY($1::text[])",[ids]);
  await client.query("UPDATE public.thanh_toan SET trang_thai='Đã thanh toán',thanh_toan_luc=now() WHERE ma_ve=ANY($1::text[])",[ids]);
  await queueTicketEmail(client,candidate.ma_ve);
 }else await client.query("UPDATE public.thanh_toan SET trang_thai='Cần đối soát' WHERE ma_ve=ANY($1::text[])",[ids]);
 await client.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong) SELECT unnest($1::text[]),$2',[ids,'SePay · '+result+' · giao dịch '+eventId+' · '+note]);
 await client.query('COMMIT');return {success:true};
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
