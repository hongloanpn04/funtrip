'use client';
import Image from 'next/image';
import {useEffect,useRef,useState,type SyntheticEvent} from 'react';
import {vnd} from './TicketChangeBreakdown';
import dialogStyles from './CustomerExchangeDialog.module.css';
import styles from './TicketChange.module.css';

// Trạng thái một yêu cầu đổi vé đang chờ thanh toán chênh lệch (từ /api/exchanges/<id>).
interface ExchangeStatus {
  id: string;
  reference: string;     // nội dung chuyển khoản
  oldTicketId: string;
  newTicketId: string;
  status: string;        // 'Chờ thanh toán' | 'Hoàn tất' | 'Hết hạn' | ...
  paid: number;
  newPrice: number;
  feePercent: number;
  fee: number;
  difference: number;    // số tiền cần chuyển thêm
  bank: string;
  accountNumber: string;
  accountName: string;
  expiresAt: string;     // hạn giữ ghế mới
  serverTime: string;
  expired: boolean;
}

interface ExchangePaymentPanelProps {
  exchangeId: string;
  onFinished: (message: string) => void; // gọi một lần khi yêu cầu đổi vé kết thúc
}

interface ExchangePaymentDialogProps {
  exchangeId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

// Thông báo khi yêu cầu đổi vé kết thúc, theo trạng thái cuối.
function finishedMessage(data: ExchangeStatus) {
  if (data.status === 'Hoàn tất') {
    return `Đã nhận thanh toán chênh lệch. Vé mới ${data.newTicketId} đã được xuất, vé ${data.oldTicketId} chuyển sang "Đã đổi".`;
  }
  if (data.status === 'Hết hạn') {
    return 'Đã hết thời gian thanh toán chênh lệch. Ghế giữ chỗ đã được trả, vé hiện tại giữ nguyên.';
  }
  return 'Yêu cầu đổi vé đã hủy. Vé hiện tại giữ nguyên.';
}

// Pays the price difference of an exchange by bank QR. The exchange completes only when the bank transfer
// arrives (SePay webhook); until then the new seat is held for 10 minutes and the old ticket stays valid.
export function ExchangePaymentPanel({exchangeId,onFinished}:ExchangePaymentPanelProps){
  const [status,setStatus]=useState<ExchangeStatus>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState(0);
  const [offset,setOffset]=useState(0);
  // offset = server clock - local clock, measured when the status is received; `now` is refreshed every second.
  const finished=useRef(false);   // đã báo kết thúc, không báo lại
  const finish=useRef(onFinished); // luôn giữ hàm onFinished mới nhất để dùng trong vòng tải lại
  useEffect(()=>{
    finish.current=onFinished;
  },[onFinished]);

  // Tải trạng thái ngay, rồi cứ 3 giây; đồng hồ đếm ngược cập nhật mỗi giây.
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      try{
        const response=await fetch('/api/exchanges/'+encodeURIComponent(exchangeId),{cache:'no-store',signal:controller.signal});
        const data=await response.json();
        if(!response.ok)throw Error(data.message||'Không thể tải trạng thái đổi vé.');
        const local=Date.now();
        setStatus(data);
        setOffset(Date.parse(data.serverTime)-local);
        setNow(local);
        setError('');
        if(!finished.current&&data.status!=='Chờ thanh toán'){
          finished.current=true;
          finish.current(finishedMessage(data));
        }
      }catch(e){
        if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể tải trạng thái đổi vé.');
      }
    }
    void load();
    const poll=setInterval(()=>void load(),3000);
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return()=>{
      controller.abort();
      clearInterval(poll);
      clearInterval(tick);
    };
  },[exchangeId]);

  // Hủy yêu cầu đổi vé (vé cũ giữ nguyên).
  async function cancel(){
    setBusy(true);
    setError('');
    try{
      const response=await fetch('/api/exchanges/'+encodeURIComponent(exchangeId),{method:'DELETE'});
      const data=await response.json();
      if(!response.ok)throw Error(data.message||'Không thể hủy yêu cầu đổi vé.');
      finished.current=true;
      finish.current(data.message);
    }catch(e){
      setError(e instanceof Error?e.message:'Không thể hủy yêu cầu đổi vé.');
    }finally{
      setBusy(false);
    }
  }

  if(!status)return <p role="status">{error||'Đang tải thông tin thanh toán chênh lệch…'}</p>;

  // Số giây còn giữ ghế, tính theo giờ server.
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

// Hộp thoại bọc khung thanh toán chênh lệch.
export function ExchangePaymentDialog({exchangeId,onClose,onSaved}:ExchangePaymentDialogProps){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const element=dialog.current;
    element?.showModal();
    return()=>element?.close();
  },[]);

  function handleCancel(event:SyntheticEvent<HTMLDialogElement>){
    event.preventDefault();
    onClose();
  }

  // Kết thúc (đã trả, hết hạn hoặc đã hủy): báo kết quả rồi đóng.
  function handleFinished(message:string){
    onSaved(message);
    onClose();
  }

  return <dialog ref={dialog} className={dialogStyles.dialog} aria-labelledby="exchange-payment-title" onCancel={handleCancel}>
    <h2 id="exchange-payment-title">Thanh toán chênh lệch đổi vé</h2>
    <ExchangePaymentPanel exchangeId={exchangeId} onFinished={handleFinished}/>
    <div className={dialogStyles.actions}><button type="button" onClick={onClose}>Đóng</button></div>
  </dialog>;
}
