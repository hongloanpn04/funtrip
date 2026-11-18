import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { db } from './db';
import { expireUnpaidTickets } from './payment-expiry';
import { ApiError } from './http';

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
 const amount=Number(ticket.gia_ve);if(!Number.isSafeInteger(amount)||amount<=0)throw new ApiError('Vé không có số tiền cần chuyển khoản.');
 let payment=(await client.query('SELECT * FROM public.thanh_toan WHERE ma_ve=$1',[ticketId])).rows[0];
 if(!payment){const reference='FT'+String(randomInt(100000000000,1000000000000));payment=(await client.query('INSERT INTO public.thanh_toan(ma_ve,ma_thanh_toan,so_tien,ngan_hang,so_tai_khoan,ten_chu_tai_khoan) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[ticketId,reference,amount,config.bank,config.account,config.name])).rows[0];}
 if(Number(payment.so_tien)!==amount)throw new ApiError('Số tiền vé đã thay đổi. Cần đối soát trước khi tạo QR.',409);
 await client.query('COMMIT');return paymentDto(payment,ticket.trang_thai);
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
export async function paymentStatus(ticketId:string) {
 await expireUnpaidTickets();
 const result=await db.query('SELECT p.*,v.trang_thai AS ticket_status FROM public.thanh_toan p JOIN public.ve v ON v.ma_ve=p.ma_ve WHERE p.ma_ve=$1',[ticketId]);
 if(!result.rowCount)throw new ApiError('Chưa tạo QR thanh toán cho vé.',404);
 return paymentDto(result.rows[0],result.rows[0].ticket_status);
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
 if(!candidate||account!==candidate.so_tai_khoan||bank.toLowerCase()!==String(candidate.ngan_hang).toLowerCase())return {success:true,ignored:true};
 const client=await db.connect();
 try {
 await client.query('BEGIN');
 // Match lock order with ticket operations: ticket first, then payment.
 const ticket=(await client.query('SELECT * FROM public.ve WHERE ma_ve=$1 FOR UPDATE',[candidate.ma_ve])).rows[0];
 const payment=(await client.query('SELECT * FROM public.thanh_toan WHERE id=$1 FOR UPDATE',[candidate.id])).rows[0];
 let result='Đã thanh toán',note='Đúng mã thanh toán, tài khoản nhận và số tiền.';
 if(amount!==Number(payment.so_tien)||amount!==Number(ticket.gia_ve)){result='Cần đối soát';note='Số tiền nhận không khớp số tiền vé.';}
 else if(ticket.trang_thai==='Đã hủy'){result='Cần đối soát';note='Tiền về sau khi vé đã bị hủy.';}
 else if(payment.trang_thai==='Đã thanh toán'){result='Cần đối soát';note='Có thêm giao dịch chuyển tiền cho vé đã thanh toán.';}
 else if(Date.now()>=new Date(payment.tao_luc).getTime()+10*60*1000){result='Cần đối soát';note='Giao dịch nhận sau thời hạn thanh toán 10 phút.';}
 else if(ticket.trang_thai!=='Chờ thanh toán'){result='Vé đã thanh toán';note='Vé đã được xác nhận thanh toán trước khi nhận thông báo này.';}
 const inserted=await client.query('INSERT INTO public.giao_dich_thanh_toan(sepay_id,thanh_toan_id,ma_tham_chieu,ngan_hang,so_tai_khoan,so_tien,noi_dung,ket_qua,ghi_chu) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING sepay_id',[eventId,payment.id,String(body.referenceCode??'').trim()||null,bank,account,amount,content.slice(0,2000),result,note]);
 if(!inserted.rowCount){await client.query('COMMIT');return {success:true,duplicate:true};}
 if(result==='Đã thanh toán') {
  await client.query("UPDATE public.ve SET trang_thai='Đã thanh toán' WHERE ma_ve=$1",[ticket.ma_ve]);
  await client.query("UPDATE public.thanh_toan SET trang_thai='Đã thanh toán',thanh_toan_luc=now() WHERE id=$1",[payment.id]);
 }else if(result==='Vé đã thanh toán')await client.query("UPDATE public.thanh_toan SET trang_thai='Đã thanh toán',thanh_toan_luc=now() WHERE id=$1",[payment.id]);
 else await client.query("UPDATE public.thanh_toan SET trang_thai='Cần đối soát' WHERE id=$1",[payment.id]);
 await client.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong) VALUES($1,$2)',[ticket.ma_ve,'SePay · '+result+' · giao dịch '+eventId+' · '+note]);
 await client.query('COMMIT');return {success:true};
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
