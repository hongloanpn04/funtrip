import { ticketContactSql } from './ticket-contact-sql';
import QRCode from 'qrcode';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {db} from './db';
import {boardingCode,boardingPasses,type PassLeg} from '@/lib/boarding-pass';

const pending='Email vé điện tử · Chờ gửi',sent='Email vé điện tử · Đã gửi';
const configured=()=>!!(process.env.BREVO_API_KEY?.trim()&&process.env.BREVO_SENDER_EMAIL?.trim());
const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const money=(value:number)=>value.toLocaleString('vi-VN')+'đ';
const date=(value:string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(value));

// This audit entry is committed with payment, so process restarts cannot lose the mail job.
// Only new confirmations are queued; old paid tickets are never sent in bulk on startup.
export async function queueTicketEmail(c:PoolClient,ticketId:string) {
 await c.query(`INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong)
 SELECT $1::text,$2::text WHERE NOT EXISTS(SELECT 1 FROM public.nhat_ky_ve WHERE ma_ve=$1::text AND hanh_dong IN ($2::text,$3::text))`,[ticketId,pending,sent]);
}

type MailLeg=PassLeg&{name:string;email:string;note:string|null;trip:string;seat:string;from:string;to:string;depart:string;arrive:string;price:number;status:string};
async function message(c:PoolClient,ticketId:string,jobId:string) {
 const {rows}=await c.query(`SELECT v.ma_ve AS id,p.ma_nhom AS "group",p.ma_ve_luot_di AS pair,p.id::float8 AS "order",
 ${ticketContactSql('v','ten_hanh_khach')} AS name,a.email,v.ghi_chu AS note,v.ma_chuyen AS trip,v.ma_ghe AS seat,v.gia_ve::float8 AS price,v.trang_thai AS status,
 r.diem_di AS "from",r.diem_den AS "to",t.gio_xuat_ben AS depart,t.gio_den_du_kien AS arrive
 FROM public.thanh_toan p JOIN public.ve v ON v.ma_ve=p.ma_ve LEFT JOIN public.tai_khoan a ON a.ma_tai_khoan=v.ma_khach_hang
 JOIN public.chuyen_xe t ON t.ma_chuyen=v.ma_chuyen JOIN public.tuyen_duong r ON r.ma_tuyen=t.ma_tuyen
 WHERE p.ma_ve=$1 OR p.ma_nhom=(SELECT ma_nhom FROM public.thanh_toan WHERE ma_ve=$1) ORDER BY p.id`,[ticketId]);
 const legs=rows as MailLeg[],recipient=legs.find(leg=>leg.id===ticketId)??legs[0];
 if(!recipient)return null;
 const email=recipient.email||recipient.note?.match(/(?:^|\n)Email liên hệ: ([^\r\n]+)/)?.[1]?.trim();
 if(!/^\S+@\S+\.\S+$/.test(email??''))return null;
 const passes=boardingPasses(legs),roundTrip=passes.some(pass=>pass.length===2),attachments:{name:string;content:string}[]=[];
 const sections:string[]=[],text:string[]=[];
 for(const ids of passes){
  const filename='Funtrip-'+ids[0]+'.png';
  attachments.push({name:filename,content:(await QRCode.toBuffer(boardingCode(ids),{width:240,margin:2,errorCorrectionLevel:'M'})).toString('base64')});
  const details=ids.map((id,index)=>{const leg=legs.find(item=>item.id===id)!;
   const title=ids.length===2?(index===0?'Lượt đi':'Lượt về'):'Chuyến đi';
   const line=`${title}: ${leg.from} → ${leg.to}\nKhởi hành: ${date(leg.depart)} · Chuyến ${leg.trip} · Ghế ${leg.seat}\nMã vé: ${leg.id} · ${leg.status} · ${money(Number(leg.price))}`;
   text.push(line);return `<h3>${title}</h3><p>${escapeHtml(leg.from)} → ${escapeHtml(leg.to)}</p><p>Khởi hành: <strong>${escapeHtml(date(leg.depart))}</strong><br>Chuyến ${escapeHtml(leg.trip)} · Ghế <strong>${escapeHtml(leg.seat)}</strong><br>Mã vé: ${escapeHtml(leg.id)} · ${escapeHtml(leg.status)}<br>${money(Number(leg.price))}</p>`;
  }).join('');
  sections.push(`<section style="border:1px solid #bfdbfe;border-radius:14px;padding:20px;margin:20px 0"><h2>${ids.length===2?'Vé khứ hồi':'Vé điện tử'} · ${escapeHtml(ids[0])}</h2>${details}<p><strong>QR soát vé: ${filename}</strong> (tệp đính kèm). ${ids.length===2?'Dùng cùng mã QR này cho lượt đi và lượt về, mỗi chiều một lượt.':'Mã QR được soát một lượt cho chuyến đi này.'}</p></section>`);
 }
 const total=legs.reduce((sum,leg)=>sum+Number(leg.price),0),link='https://funtrip.onrender.com/ve-cua-toi';
 const hash=createHash('sha256').update('funtrip-ticket-mail:'+jobId).digest('hex');
 const key=`${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;
 return {sender:{email:process.env.BREVO_SENDER_EMAIL!.trim(),name:process.env.BREVO_SENDER_NAME?.trim()||'Funtrip'},to:[{email,name:recipient.name}],
  subject:`Vé điện tử Funtrip${roundTrip?' khứ hồi':''} · ${passes.map(pass=>pass[0]).join(', ')}`,
  headers:{idempotencyKey:key},attachment:attachments,
  textContent:`FUNTRIP\nXin chào ${recipient.name}. Thanh toán đã được xác nhận: ${money(total)}.\n\n${text.join('\n\n')}\n\nQR soát vé nằm trong các tệp PNG đính kèm. ${roundTrip?'Vé khứ hồi dùng cùng một QR cho hai lượt, mỗi chiều một lần.':''}\nVui lòng có mặt trước giờ khởi hành 15 phút.\nXem vé: ${link}`,
  htmlContent:`<!doctype html><html lang="vi"><body style="font-family:Arial,sans-serif;color:#173d76;background:#f4f7fb;padding:20px"><main style="max-width:640px;margin:auto;background:white;padding:24px;border-radius:18px"><h1>Funtrip · Vé điện tử</h1><p>Xin chào ${escapeHtml(recipient.name)},</p><p>Thanh toán đã được xác nhận. Tổng tiền: <strong>${money(total)}</strong>.</p>${sections.join('')}<p>Vui lòng có mặt trước giờ khởi hành 15 phút.</p><p><a href="${link}">Xem vé của tôi</a></p></main></body></html>`};
}

async function deliverOne() {
 const c=await db.connect();
 try {
  await c.query('BEGIN');
  const job=(await c.query('SELECT ma_nhat_ky,ma_ve FROM public.nhat_ky_ve WHERE hanh_dong=$1 AND thoi_diem<=clock_timestamp() ORDER BY thoi_diem,ma_nhat_ky FOR UPDATE SKIP LOCKED LIMIT 1',[pending])).rows[0];
  if(!job){await c.query('COMMIT');return false;}
  try {
   const payload=await message(c,job.ma_ve,String(job.ma_nhat_ky));
   if(!payload){await c.query('UPDATE public.nhat_ky_ve SET hanh_dong=$2 WHERE ma_nhat_ky=$1',[job.ma_nhat_ky,'Email vé điện tử · Thiếu email nhận hợp lệ']);}
   else {
    const response=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':process.env.BREVO_API_KEY!.trim(),'Content-Type':'application/json',accept:'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
    if(!response.ok){const result=await response.json().catch(()=>({}));if(response.status!==400||result.code!=='duplicate_parameter'||!/idempotency/i.test(String(result.message)))throw Error('Mail provider unavailable');}
    await c.query('UPDATE public.nhat_ky_ve SET hanh_dong=$2,thoi_diem=clock_timestamp() WHERE ma_nhat_ky=$1',[job.ma_nhat_ky,sent]);
   }
  }catch{
   // No provider responses, email addresses or credentials go into logs.
   await c.query("UPDATE public.nhat_ky_ve SET thoi_diem=clock_timestamp()+interval '1 minute' WHERE ma_nhat_ky=$1",[job.ma_nhat_ky]);
   await c.query('INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong) VALUES($1,$2)',[job.ma_ve,'Email vé điện tử · Gửi chưa thành công, đang chờ thử lại']);
  }
  await c.query('COMMIT');return true;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}

const worker=globalThis as unknown as {ticketEmailTimer?:ReturnType<typeof setInterval>;ticketEmailRunning?:boolean};
export function startTicketEmailWorker() {
 if(worker.ticketEmailTimer)return;
 const tick=async()=>{if(worker.ticketEmailRunning||!configured())return;worker.ticketEmailRunning=true;try{for(let i=0;i<5;i++)if(!await deliverOne())break;}catch{console.error('Không thể xử lý hàng đợi email vé điện tử.');}finally{worker.ticketEmailRunning=false;}};
 void tick();worker.ticketEmailTimer=setInterval(()=>void tick(),5000);worker.ticketEmailTimer.unref();
}

export async function ticketEmailStatus(ticketId:string):Promise<'sent'|'pending'|'unavailable'|null> {
 const result=await db.query(`SELECT n.hanh_dong FROM public.nhat_ky_ve n WHERE n.ma_ve=(
 SELECT root.ma_ve FROM public.thanh_toan p JOIN public.thanh_toan root ON root.ma_thanh_toan=coalesce(p.ma_nhom,p.ma_thanh_toan) WHERE p.ma_ve=$1
 ) AND n.hanh_dong LIKE 'Email vé điện tử · %' ORDER BY (n.hanh_dong=$2) DESC,n.ma_nhat_ky DESC LIMIT 1`,[ticketId,sent]);
 const action=result.rows[0]?.hanh_dong;
 return !action?null:action===sent?'sent':action.includes('Thiếu email')?'unavailable':'pending';
}
