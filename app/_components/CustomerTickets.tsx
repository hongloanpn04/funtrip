'use client';
import Link from 'next/link';
import TicketDownloadButton from './TicketDownloadButton';
import PaidCancellationDialog from './PaidCancellationDialog';
import CustomerExchangeDialog from './CustomerExchangeDialog';
import {ExchangePaymentDialog} from './ExchangePayment';
import {ticketStatusLabel as statusLabel} from '@/lib/ticket-status';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useCustomerTickets,remainingSeconds,countdown,type CustomerTicket} from './useCustomerTickets';
import styles from './CustomerTickets.module.css';
const money=(value:number)=>value.toLocaleString('vi-VN',{style:'currency',currency:'VND'});
const dateTime=(value:string)=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
function TicketCard({ticket,returnTicket,serverNow,onChanged}:{ticket:CustomerTicket;returnTicket?:CustomerTicket;serverNow:number;onChanged:()=>void}){
 const router=useRouter(),pending=useRef(false);
 const [canceling,setCanceling]=useState(false),[error,setError]=useState('');
 const [cancelTicket,setCancelTicket]=useState<CustomerTicket>(),[notice,setNotice]=useState('');
 const [exchangeTicket,setExchangeTicket]=useState<CustomerTicket>();
 const [refundPair,setRefundPair]=useState<CustomerTicket>();
 const [exchangePayment,setExchangePayment]=useState('');
 const canRequestBoth=!!returnTicket&&[ticket,returnTicket].every(item=>item.latePaymentReceived&&!item.refunded&&!item.refundStatus);
 const seconds=remainingSeconds(ticket,serverNow),waiting=ticket.status==='Chờ thanh toán',payable=waiting&&!!ticket.expiresAt&&seconds>0;
 const expired=ticket.expiredByTimeout,paid=[ticket,returnTicket].some(t=>t&&['Đã thanh toán','Đã lên xe'].includes(t.status));
 const canceled=['Đã hủy','Đã đổi'].includes(ticket.status)&&(!returnTicket||['Đã hủy','Đã đổi'].includes(returnTicket.status));
 const legLabels=[ticket,...(returnTicket?[returnTicket]:[])].map(statusLabel);
 const label=returnTicket?(legLabels.includes('Hoàn tiền cần đối soát')?'Hoàn tiền cần đối soát':legLabels.includes('Chờ hoàn tiền')?'Chờ hoàn tiền':legLabels.includes('Đã thanh toán sau khi hủy')?'Đã thanh toán sau khi hủy':legLabels.includes('Đã hoàn tiền')?(canceled?'Đã hoàn tiền':'Đã hoàn tiền một phần'):ticket.status==='Đã lên xe'&&returnTicket.status==='Đã lên xe'?'Đã hoàn thành':waiting?'Chờ thanh toán':canceled?(ticket.paymentCanceled&&returnTicket.paymentCanceled?'Đã hủy thanh toán':'Đã hủy'):'Khứ hồi'):statusLabel(ticket);
 const refundWaiting=label==='Chờ hoàn tiền'||label==='Hoàn tiền cần đối soát',refundDone=label.startsWith('Đã hoàn tiền');
 async function cancelPayment(){
  if(pending.current)return;
  pending.current=true;setCanceling(true);setError('');
  try{
   const response=await fetch('/api/customer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel',ticket:{id:ticket.id,note:'Khách hàng hủy thanh toán'}})});
   const result=await response.json();
   if(response.status===401){router.replace('/login?next='+encodeURIComponent('/ve-cua-toi'));return;}
   if(!response.ok){if(response.status===409)onChanged();throw Error(result.message||'Không thể hủy thanh toán. Vui lòng thử lại.');}
   onChanged();
  }catch(e){setError(e instanceof Error?e.message:'Không thể hủy thanh toán. Vui lòng thử lại.');}
  finally{pending.current=false;setCanceling(false);}
 }
 return <article className={styles.card} aria-label={'Vé '+ticket.id}>
  <div className={styles.cardTop}><strong className={styles.code}>{ticket.id}</strong><span className={refundWaiting||label==='Đã thanh toán sau khi hủy'?styles.pending:refundDone?styles.paid:canceled?styles.canceled:paid?styles.paid:styles.pending}>{label}</span></div>
  <h3 className={styles.route}>{ticket.from} <span aria-hidden="true">→</span> {ticket.to}</h3>
  <p className={styles.meta}>{dateTime(ticket.departure)} · {ticket.trip} · Ghế {ticket.seat}</p><p className={styles.booked}>Ngày đặt: {ticket.booked}</p>
  {returnTicket&&<div><strong>Vé khứ hồi</strong><p className={styles.meta}>Lượt đi: {statusLabel(ticket)}</p><p className={styles.meta}>Lượt về: {returnTicket.from} → {returnTicket.to}<br/>{dateTime(returnTicket.departure)} · {returnTicket.trip} · Ghế {returnTicket.seat} · {statusLabel(returnTicket)}</p></div>}
  {ticket.exchangeOrigin&&<p className={styles.booked}>Vé được đổi từ vé {ticket.exchangeOrigin} (không được đổi thêm).</p>}
  {ticket.exchangedTo&&<p className={styles.booked}>Đã đổi sang vé {ticket.exchangedTo}. Ghế cũ đã được trả.</p>}
  {ticket.refundStatus&&ticket.refundAmount!=null&&<p className={styles.booked}>{ticket.refundKind==='Hoàn chênh lệch đổi vé'?'Hoàn chênh lệch đổi vé':ticket.refundKind==='Hủy vé'?'Hoàn tiền hủy vé (đã trừ phí)':'Số tiền hoàn'}: {money(ticket.refundAmount)}</p>}
  {ticket.refundStatus && <p className={styles.booked}>{ticket.refundStatus === 'Chờ chuyển tiền' ? 'Đang chờ hoàn tiền qua ngân hàng.' : ticket.refundStatus === 'Đã hoàn tiền' ? 'Đã hoàn tiền qua ngân hàng.' : 'Giao dịch hoàn tiền đang được kiểm tra, đối soát.'}</p>}
  {returnTicket?.refundStatus&&<p className={styles.booked}>Hoàn tiền lượt về: {returnTicket.refundStatus==='Chờ chuyển tiền'?'Đang chờ chuyển tiền':returnTicket.refundStatus}</p>}
  <div className={`${styles.bottom} ${paid?styles.paidBottom:""}`}><div><span className={styles.passenger}>{ticket.name}</span><strong className={styles.price}>{money(ticket.price+(returnTicket?.price??0))}</strong></div>
   {ticket.pendingExchange?<div className={styles.payment}><p className={styles.expired}>Chờ thanh toán chênh lệch đổi vé {money(Number(ticket.pendingExchange.difference))} (giữ ghế đến {dateTime(ticket.pendingExchange.expiresAt)}).</p><div className={styles.actions}><button type="button" className={styles.primary} onClick={()=>setExchangePayment(ticket.pendingExchange!.id)}>Thanh toán chênh lệch</button></div></div>:payable?<div className={styles.payment}><div className={seconds<=60?styles.urgent:styles.timer}><span>Thanh toán trong</span><strong role="timer" aria-label={'Thời gian thanh toán còn lại vé '+ticket.id}>{countdown(seconds)}</strong></div><div className={styles.actions}><Link className={styles.primary} aria-disabled={canceling} onClick={event=>{if(pending.current)event.preventDefault();}} href={'/thanh-toan?tickets='+encodeURIComponent(ticket.id)}>Thanh toán</Link><button type="button" className={styles.cancel} disabled={canceling} onClick={()=>void cancelPayment()}>{canceling?'Đang hủy…':'Hủy thanh toán'}</button></div></div>:waiting?<p className={styles.expired}>{ticket.expiresAt?'Đã hết thời gian thanh toán. Đang cập nhật trạng thái hủy…':'Chưa có yêu cầu thanh toán.'}</p>:expired&&!ticket.latePaymentReceived?<p className={styles.expired}>Đã hủy do hết thời gian thanh toán.</p>:null}
  </div>
  {error&&<p role="alert" className={styles.expired}>{error}</p>}
  <div className={styles.ticketFooter}>
  <div className={styles.changeGroup}>
  {canRequestBoth&&<button type="button" className={`${styles.exchange} ${styles.refundBothButton}`} onClick={()=>{setRefundPair(returnTicket);setCancelTicket(ticket);}}>Yêu cầu hoàn tiền</button>}
  {[ticket,...(returnTicket?[returnTicket]:[])].filter(item=>!canRequestBoth&&item.latePaymentReceived&&!item.refunded&&!item.refundStatus).map(item=><div className={styles.changeActions} key={'late-'+item.id}>
    <p className={styles.meta}>{returnTicket?(item.id===ticket.id?'Lượt đi: ':'Lượt về: '):''}Đã nhận {money(item.price)} sau khi hủy thanh toán. Vé đã hủy và ghế đã được trả.</p>
    <button type="button" className={styles.exchange} onClick={()=>{setRefundPair(undefined);setCancelTicket(item);}}>Yêu cầu hoàn tiền{returnTicket?(item.id===ticket.id?' lượt đi':' lượt về'):''}</button>
  </div>)}

  {[ticket,...(returnTicket?[returnTicket]:[])].filter(item=>item.status==='Đã thanh toán'&&!item.refundStatus&&item.changePolicy).map(item=>{
    // Eligibility, fee tier and refund are computed by the server; buttons stay visible but disabled with the reason.
    const {cancel,exchange}=item.changePolicy!;
    const reasons=[...new Set([exchange.reason,cancel.reason].filter(Boolean))];
    return <div key={item.id} className={styles.changeActions}><div className={styles.actions}>
      <button type="button" className={styles.exchange} disabled={!exchange.allowed||canceling} title={exchange.reason??undefined} onClick={()=>setExchangeTicket(item)}>{returnTicket?(item.id===ticket.id?'Đổi lượt đi':'Đổi lượt về'):'Đổi chuyến/ghế'}</button>
      <button type="button" className={styles.cancel} disabled={!cancel.allowed||canceling} title={cancel.reason??undefined} onClick={()=>setCancelTicket(item)}>{returnTicket?(item.id===ticket.id?'Hủy lượt đi':'Hủy lượt về'):'Hủy vé'}</button>
    </div>
    {exchange.allowed&&<p className={styles.booked}>Đổi vé lúc này: {exchange.feePercent?`phí ${exchange.feePercent}% số tiền đã trả`:'miễn phí'} + chênh lệch giá.</p>}
    {cancel.allowed&&cancel.settlement&&<p className={styles.booked}>Hủy lúc này: phí {cancel.settlement.feePercent}% ({money(cancel.settlement.fee)}), hoàn {money(cancel.settlement.refund)}.</p>}
    {reasons.map(reason=><p key={reason} className={styles.expired} role="note">{reason}</p>)}</div>;
  })}
  </div>
  {paid?<div className={`${styles.actions} ${styles.ticketActions}`}><TicketDownloadButton ticketId={ticket.id}/>{ticket.expiresAt&&<Link className={styles.secondary} href={'/thanh-toan?tickets='+encodeURIComponent(ticket.id)}>Xem vé</Link>}</div>:null}
  </div>
  {cancelTicket&&<PaidCancellationDialog returnTicket={refundPair} lateRefund={!!cancelTicket.latePaymentReceived} ticket={cancelTicket} onClose={()=>{setCancelTicket(undefined);setRefundPair(undefined);}} onSaved={message=>{setNotice(message);onChanged();}}/>}
  {exchangePayment&&<ExchangePaymentDialog exchangeId={exchangePayment} onClose={()=>setExchangePayment('')} onSaved={message=>{setNotice(message);onChanged();}}/>}
  {exchangeTicket&&<CustomerExchangeDialog ticketId={exchangeTicket.id} onClose={()=>setExchangeTicket(undefined)} onSaved={message=>{setNotice(message);onChanged();}}/>}
  {notice&&<p role="status" className={styles.booked}>{notice}</p>}
 </article>;
}
export default function CustomerTickets({compact=false}:{compact?:boolean}){
 const {tickets,serverNow,error,loading,refresh}=useCustomerTickets(!compact),[page,setPage]=useState(1);
 const displayTickets=tickets.filter(t=>!t.passIds||t.passIds[0]===t.id);
 const waiting=displayTickets.filter(t=>t.status==='Chờ thanh toán');
 const recentExpired=tickets.filter(t=>t.expiredByTimeout&&t.expiresAt&&Date.parse(t.expiresAt)>serverNow-86400000);
 const selected=compact?[...waiting,...recentExpired].slice(0,3):displayTickets;
 const pages=Math.max(1,Math.ceil(selected.length/6)),current=Math.min(page,pages);
 const visible=compact?selected:selected.slice((current-1)*6,current*6);
 if(compact&&!visible.length&&!error)return null;
 return <section className={compact?styles.compact:styles.section} aria-label={compact?'Vé chờ thanh toán':'Vé của tôi'}>
  <div className={styles.heading}><div><h2>{compact?(waiting.length?'Vé đang chờ thanh toán':'Vé vừa hết hạn thanh toán'):'Lịch sử đặt vé'}</h2>{compact&&waiting.length>0&&<p>Ghế được giữ đến hết thời gian thanh toán.</p>}</div>{compact&&<Link className={styles.all} href="/ve-cua-toi">Xem tất cả vé →</Link>}</div>
  {error&&<p role="alert" className={styles.expired}>{error}</p>}
  {loading&&!visible.length?<p role="status">Đang tải vé…</p>:!visible.length?<div className={styles.empty}><p>Bạn chưa có vé nào.</p><Link className={styles.primary} href="/">Tìm chuyến xe</Link></div>:<div className={styles.list}>{visible.map(ticket=><TicketCard key={ticket.id} ticket={ticket} returnTicket={tickets.find(t=>t.id===ticket.passIds?.[1])} serverNow={serverNow} onChanged={refresh}/>)}</div>}
  {!compact&&pages>1&&<nav className={styles.pagination} aria-label="Phân trang vé"><button type="button" aria-label="Trang trước" disabled={current===1} onClick={()=>setPage(current-1)}>‹</button><span>{current} / {pages}</span><button type="button" aria-label="Trang sau" disabled={current===pages} onClick={()=>setPage(current+1)}>›</button></nav>}
 </section>;
}
