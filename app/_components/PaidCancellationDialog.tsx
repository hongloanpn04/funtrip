'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {refundBanks} from '@/lib/refund-banks';
import {CHANGE_LOCK_HOURS,type CancellationSettlement} from '@/lib/ticket-change-policy';
import {CancellationBreakdown} from './TicketChangeBreakdown';
import styles from './PaidCancellationDialog.module.css';
import changeStyles from './TicketChange.module.css';

type Preview={eligibility:{allowed:boolean;reason:string|null;hoursLeft:number};settlement:CancellationSettlement|null};

export type CancelableTicket={id:string;price:number;trip:string;seat:string;phone?:string};
export default function PaidCancellationDialog({ticket,onClose,onSaved,lateRefund=false,returnTicket}:{lateRefund?:boolean;returnTicket?:CancelableTicket;ticket:CancelableTicket;onClose:()=>void;onSaved:(message:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null),pending=useRef(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  // A paid cancellation is previewed by the server: amount paid, fee tier and refund (or why it is blocked).
  const [preview,setPreview]=useState<Preview>(),[previewError,setPreviewError]=useState('');
  useEffect(()=>{const element=dialog.current;element?.showModal();return()=>element?.close();},[]);
  useEffect(()=>{
    if(lateRefund||ticket.price===0)return;
    const controller=new AbortController();
    fetch('/api/tickets/'+encodeURIComponent(ticket.id)+'/cancel',{cache:'no-store',signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể tính số tiền hoàn.');setPreview(data);})
      .catch(e=>{if(!controller.signal.aborted)setPreviewError(e instanceof Error?e.message:'Không thể tính số tiền hoàn.');});
    return()=>controller.abort();
  },[ticket.id,ticket.price,lateRefund]);
  const feeBased=!lateRefund&&ticket.price>0,refundable=lateRefund?ticket.price>0:!!preview?.settlement&&preview.settlement.refund>0;
  const blocked=feeBased&&(!preview||!preview.eligibility.allowed);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(pending.current)return;
    const body=Object.fromEntries(new FormData(event.currentTarget));pending.current=true;setBusy(true);setError('');
    try{
      const response=await fetch('/api/tickets/'+encodeURIComponent(ticket.id)+(lateRefund?'/refund-request':'/cancel'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,bothLegs:!!returnTicket,...(feeBased&&preview?.settlement?{expectedRefund:preview.settlement.refund}:{})})});
      const data=await response.json();if(!response.ok)throw Error(data.message||(lateRefund?'Không thể gửi yêu cầu hoàn tiền.':'Không thể hủy vé.'));
      onSaved(data.message);onClose();
    }catch(e){setError(e instanceof Error?e.message:'Không thể kết nối. Vui lòng kiểm tra trạng thái vé trước khi thử lại.');}
    finally{pending.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="paid-cancellation-title" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
    <h2 id="paid-cancellation-title">{lateRefund?(returnTicket?'Yêu cầu hoàn tiền cả hai lượt ·':'Yêu cầu hoàn tiền ·'):'Hủy vé'} {ticket.id}</h2>
    <p>{returnTicket?'Lượt đi: ':''}{ticket.trip} · Ghế {ticket.seat}</p>{returnTicket&&<p>Lượt về: {returnTicket.trip} · Ghế {returnTicket.seat}</p>}
    {!feeBased&&<p className={styles.amount}>Số tiền được hoàn: <strong>{(ticket.price+(returnTicket?.price??0)).toLocaleString('vi-VN')}đ</strong></p>}
    {feeBased&&!preview&&!previewError&&<p role="status">Đang kiểm tra điều kiện hủy và số tiền hoàn…</p>}
    {previewError&&<p role="alert" className={changeStyles.reason}>{previewError}</p>}
    {preview&&!preview.eligibility.allowed&&<p role="alert" className={changeStyles.reason}>{preview.eligibility.reason}</p>}
    {preview?.settlement&&<CancellationBreakdown settlement={preview.settlement} hoursLeft={preview.eligibility.hoursLeft}/>}
    {lateRefund?<><p>Đã nhận tiền sau khi hủy thanh toán. Vé vẫn bị hủy và ghế đã được trả.</p><p>Số điện thoại liên hệ: {ticket.phone||'Theo tài khoản khách hàng'}</p></>:<p>{ticket.price===0?`Chỉ hủy khi còn ít nhất ${CHANGE_LOCK_HOURS} tiếng trước giờ khởi hành. Xác nhận hủy sẽ trả ghế ngay, không phát sinh hoàn tiền.`:`Miễn phí hủy khi còn ít nhất ${CHANGE_LOCK_HOURS} tiếng trước giờ khởi hành, hoàn toàn bộ số tiền đã thực trả sau giảm giá. Còn dưới ${CHANGE_LOCK_HOURS} tiếng không hủy trực tuyến. Xác nhận hủy sẽ trả ghế ngay và gửi yêu cầu hoàn tiền đến quản trị viên.`}</p>}
    {refundable&&<p>Nhập tài khoản nhận tiền để quản trị viên chuyển hoàn:</p>}
    <form onSubmit={submit}>
      <fieldset disabled={busy||blocked}>
        {refundable&&<><label>Ngân hàng nhận<select name="bankBin" required defaultValue=""><option value="">Chọn ngân hàng</option>{refundBanks.map(bank=><option key={bank.bin} value={bank.bin}>{bank.name}</option>)}</select></label>
        <label>Số tài khoản nhận<input name="accountNumber" autoComplete="off" maxLength={19} pattern="[A-Za-z0-9]{1,19}" required/></label>
        <label>Tên chủ tài khoản nhận<input name="accountName" maxLength={80} required autoComplete="off"/></label></>}
        <label>{lateRefund?'Lý do hoàn tiền':'Lý do hủy vé'}<textarea name="reason" maxLength={1000} required rows={2} readOnly={lateRefund} defaultValue={lateRefund?'Chuyển tiền sau khi hủy thanh toán':''}/></label>
      </fieldset>
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button><button type="submit" disabled={busy||blocked}>{busy?'Đang gửi…':lateRefund?'Gửi yêu cầu':'Xác nhận hủy vé'}</button></div>
    </form>
  </dialog>;
}
