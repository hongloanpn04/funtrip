'use client';
import Image from 'next/image';
import {useEffect,useRef,useState} from 'react';
import {vnd} from './TicketChangeBreakdown';
import dialogStyles from './CustomerExchangeDialog.module.css';
import styles from './TicketChange.module.css';

type ExchangeStatus={id:string;reference:string;oldTicketId:string;newTicketId:string;status:string;paid:number;newPrice:number;feePercent:number;fee:number;difference:number;bank:string;accountNumber:string;accountName:string;expiresAt:string;serverTime:string;expired:boolean};

// Pays the price difference of an exchange by bank QR. The exchange completes only when the bank transfer
// arrives (SePay webhook); until then the new seat is held for 10 minutes and the old ticket stays valid.
export function ExchangePaymentPanel({exchangeId,onFinished}:{exchangeId:string;onFinished:(message:string)=>void}){
  const [status,setStatus]=useState<ExchangeStatus>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[now,setNow]=useState(0),[offset,setOffset]=useState(0);
  // offset = server clock - local clock, measured when the status is received; `now` is refreshed every second.
  const finished=useRef(false),finish=useRef(onFinished);
  useEffect(()=>{finish.current=onFinished;},[onFinished]);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try{
        const response=await fetch('/api/exchanges/'+encodeURIComponent(exchangeId),{cache:'no-store',signal:controller.signal});
        const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể tải trạng thái đổi vé.');
        const local=Date.now();setStatus(data);setOffset(Date.parse(data.serverTime)-local);setNow(local);setError('');
        if(!finished.current&&data.status!=='Chờ thanh toán'){
          finished.current=true;
          finish.current(data.status==='Hoàn tất'?`Đã nhận thanh toán chênh lệch. Vé mới ${data.newTicketId} đã được xuất, vé ${data.oldTicketId} chuyển sang "Đã đổi".`
            :data.status==='Hết hạn'?'Đã hết thời gian thanh toán chênh lệch. Ghế giữ chỗ đã được trả, vé hiện tại giữ nguyên.'
            :'Yêu cầu đổi vé đã hủy. Vé hiện tại giữ nguyên.');
        }
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể tải trạng thái đổi vé.');}
    }
    void load();
    const poll=setInterval(()=>void load(),3000),tick=setInterval(()=>setNow(Date.now()),1000);
    return()=>{controller.abort();clearInterval(poll);clearInterval(tick);};
  },[exchangeId]);
  async function cancel(){
    setBusy(true);setError('');
    try{const response=await fetch('/api/exchanges/'+encodeURIComponent(exchangeId),{method:'DELETE'});const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể hủy yêu cầu đổi vé.');
      finished.current=true;finish.current(data.message);}
    catch(e){setError(e instanceof Error?e.message:'Không thể hủy yêu cầu đổi vé.');}
    finally{setBusy(false);}
  }
  if(!status)return <p role="status">{error||'Đang tải thông tin thanh toán chênh lệch…'}</p>;
  const seconds=Math.max(0,Math.ceil((Date.parse(status.expiresAt)-now-offset)/1000));
  return <div>
    <p>Chuyển khoản <strong>{vnd(status.difference)}</strong> để hoàn tất đổi sang vé <strong>{status.newTicketId}</strong>. Ghế mới được giữ trong <span className={styles.timer} role="timer">{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</span>; vé {status.oldTicketId} vẫn giữ nguyên cho đến khi nhận được tiền.</p>
    {status.status==='Chờ thanh toán'&&seconds>0&&<div className={styles.qr}>
      <Image unoptimized src={'/api/exchanges/'+encodeURIComponent(exchangeId)+'/qr'} alt={'QR thanh toán chênh lệch '+status.reference} width={220} height={220}/>
      <p className={styles.note}>{status.bank} · {status.accountNumber} · {status.accountName}<br/>Nội dung chuyển khoản: <strong>{status.reference}</strong></p>
    </div>}
    {error&&<p role="alert" className={dialogStyles.error}>{error}</p>}
    <div className={dialogStyles.actions}><button type="button" disabled={busy} onClick={()=>void cancel()}>{busy?'Đang hủy…':'Hủy yêu cầu đổi vé'}</button></div>
  </div>;
}

export function ExchangePaymentDialog({exchangeId,onClose,onSaved}:{exchangeId:string;onClose:()=>void;onSaved:(message:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const element=dialog.current;element?.showModal();return()=>element?.close();},[]);
  return <dialog ref={dialog} className={dialogStyles.dialog} aria-labelledby="exchange-payment-title" onCancel={event=>{event.preventDefault();onClose();}}>
    <h2 id="exchange-payment-title">Thanh toán chênh lệch đổi vé</h2>
    <ExchangePaymentPanel exchangeId={exchangeId} onFinished={message=>{onSaved(message);onClose();}}/>
    <div className={dialogStyles.actions}><button type="button" onClick={onClose}>Đóng</button></div>
  </dialog>;
}
