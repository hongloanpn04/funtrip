'use client';
import Link from 'next/link';
import TicketDownloadButton from './TicketDownloadButton';
import PaidCancellationDialog from './PaidCancellationDialog';
import CustomerExchangeDialog from './CustomerExchangeDialog';
import {ExchangePaymentDialog} from './ExchangePayment';
import {ticketStatusLabel as statusLabel} from '@/lib/ticket-status';
import {useRef,useState,type MouseEvent,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {useCustomerTickets,remainingSeconds,countdown,type CustomerTicket} from './useCustomerTickets';
import styles from './CustomerTickets.module.css';

// Định dạng tiền Việt Nam, ví dụ '150.000 ₫'.
function money(value:number){
  return value.toLocaleString('vi-VN',{style:'currency',currency:'VND'});
}

// Ngày giờ theo giờ Việt Nam, dạng ngắn.
function dateTime(value:string){
  return new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
}

// Vé đã hủy hoặc đã đổi.
function isClosed(ticket:CustomerTicket){
  return ['Đã hủy','Đã đổi'].includes(ticket.status);
}

// Nhãn trạng thái chung cho vé khứ hồi (gộp trạng thái của cả hai lượt), theo thứ tự ưu tiên.
function roundTripLabel(ticket:CustomerTicket,returnTicket:CustomerTicket,waiting:boolean,canceled:boolean){
  const legLabels=[statusLabel(ticket),statusLabel(returnTicket)];
  if(legLabels.includes('Hoàn tiền cần đối soát'))return 'Hoàn tiền cần đối soát';
  if(legLabels.includes('Chờ hoàn tiền'))return 'Chờ hoàn tiền';
  if(legLabels.includes('Đã thanh toán sau khi hủy'))return 'Đã thanh toán sau khi hủy';
  if(legLabels.includes('Đã hoàn tiền')){
    return canceled?'Đã hoàn tiền':'Đã hoàn tiền một phần';
  }
  if(ticket.status==='Đã lên xe'&&returnTicket.status==='Đã lên xe')return 'Đã hoàn thành';
  if(waiting)return 'Chờ thanh toán';
  if(canceled){
    return ticket.paymentCanceled&&returnTicket.paymentCanceled?'Đã hủy thanh toán':'Đã hủy';
  }
  return 'Khứ hồi';
}

// Chữ mô tả khoản tiền hoàn theo loại hoàn.
function refundKindText(kind?:string|null){
  if(kind==='Hoàn chênh lệch đổi vé')return 'Hoàn chênh lệch đổi vé';
  if(kind==='Hủy vé')return 'Hoàn tiền hủy vé (đã trừ phí)';
  return 'Số tiền hoàn';
}

// Chữ mô tả tình trạng chuyển tiền hoàn.
function refundStatusText(status:string){
  if(status==='Chờ chuyển tiền')return 'Đang chờ hoàn tiền qua ngân hàng.';
  if(status==='Đã hoàn tiền')return 'Đã hoàn tiền qua ngân hàng.';
  return 'Giao dịch hoàn tiền đang được kiểm tra, đối soát.';
}

interface TicketCardProps {
  ticket: CustomerTicket;
  allTickets: CustomerTicket[];
  returnTicket?: CustomerTicket; // vé lượt về (nếu là vé khứ hồi)
  serverNow: number;
  onChanged: () => void;          // gọi để tải lại danh sách vé
}

// Thẻ hiển thị một vé (hoặc một cặp vé khứ hồi) cùng các nút thanh toán, đổi, hủy, hoàn tiền.
function TicketCard({ticket,allTickets,returnTicket,serverNow,onChanged}:TicketCardProps){
  const router=useRouter();
  const pending=useRef(false); // đang hủy thanh toán, chặn bấm 2 lần
  const [canceling,setCanceling]=useState(false);
  const [error,setError]=useState('');
  const [cancelTicket,setCancelTicket]=useState<CustomerTicket>(); // vé đang mở hộp thoại hủy/hoàn tiền
  const [notice,setNotice]=useState('');
  const [exchangeTicket,setExchangeTicket]=useState<CustomerTicket>(); // vé đang mở hộp thoại đổi
  const [refundPair,setRefundPair]=useState<CustomerTicket>();         // lượt về khi yêu cầu hoàn cả hai lượt
  const [exchangePayment,setExchangePayment]=useState('');             // mã yêu cầu đổi đang thanh toán chênh lệch

  // Các lượt của vé: lượt đi, và lượt về nếu có.
  const legs:CustomerTicket[]=[ticket];
  if(returnTicket){
    legs.push(returnTicket);
  }

  // Cả hai lượt đều nhận tiền muộn và chưa hoàn: cho gửi một yêu cầu hoàn cho cả hai.
  let canRequestBoth=false;
  if(returnTicket){
    canRequestBoth=legs.every(item=>item.latePaymentReceived&&!item.refunded&&!item.refundStatus);
  }

  const seconds=remainingSeconds(ticket,serverNow);
  const waiting=ticket.status==='Chờ thanh toán';
  const payable=waiting&&!!ticket.expiresAt&&seconds>0; // còn thời gian thanh toán
  const expired=ticket.expiredByTimeout;
  const paid=legs.some(t=>['Đã thanh toán','Đã lên xe'].includes(t.status));
  const canceled=isClosed(ticket)&&(!returnTicket||isClosed(returnTicket));

  let label:string;
  if(returnTicket){
    label=roundTripLabel(ticket,returnTicket,waiting,canceled);
  }else{
    label=statusLabel(ticket);
  }
  const refundWaiting=label==='Chờ hoàn tiền'||label==='Hoàn tiền cần đối soát';
  const refundDone=label.startsWith('Đã hoàn tiền');

  // Màu nhãn trạng thái.
  let labelClass=styles.pending;
  if(refundWaiting||label==='Đã thanh toán sau khi hủy'){
    labelClass=styles.pending;
  }else if(refundDone){
    labelClass=styles.paid;
  }else if(canceled){
    labelClass=styles.canceled;
  }else if(paid){
    labelClass=styles.paid;
  }

  // Hủy thanh toán vé đang chờ (trả ghế).
  async function cancelPayment(){
    if(pending.current)return;
    pending.current=true;
    setCanceling(true);
    setError('');
    try{
      const response=await fetch('/api/customer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel',ticket:{id:ticket.id,note:'Khách hàng hủy thanh toán'}})});
      const result=await response.json();
      if(response.status===401){
        router.replace('/login?next='+encodeURIComponent('/ve-cua-toi'));
        return;
      }
      if(!response.ok){
        // 409 = trạng thái vé vừa thay đổi: tải lại danh sách.
        if(response.status===409)onChanged();
        throw Error(result.message||'Không thể hủy thanh toán. Vui lòng thử lại.');
      }
      onChanged();
    }catch(e){
      setError(e instanceof Error?e.message:'Không thể hủy thanh toán. Vui lòng thử lại.');
    }finally{
      pending.current=false;
      setCanceling(false);
    }
  }

  // Đang hủy thanh toán thì không cho mở trang thanh toán.
  function blockWhilePending(event:MouseEvent<HTMLAnchorElement>){
    if(pending.current)event.preventDefault();
  }

  // Sau khi hủy/đổi/thanh toán xong: hiện thông báo và tải lại danh sách.
  function handleSaved(message:string){
    setNotice(message);
    onChanged();
  }

  function closeCancelDialog(){
    setCancelTicket(undefined);
    setRefundPair(undefined);
  }

  function openRefundBoth(){
    setRefundPair(returnTicket);
    setCancelTicket(ticket);
  }

  function openRefundOne(item:CustomerTicket){
    setRefundPair(undefined);
    setCancelTicket(item);
  }

  // Chữ phân biệt lượt đi/lượt về (vé một chiều thì để trống).
  function legPrefix(item:CustomerTicket){
    if(!returnTicket)return '';
    return item.id===ticket.id?'Lượt đi: ':'Lượt về: ';
  }

  function legSuffix(item:CustomerTicket){
    if(!returnTicket)return '';
    return item.id===ticket.id?' lượt đi':' lượt về';
  }

  // Khu vực thanh toán: chờ trả chênh lệch đổi vé / còn hạn thanh toán / đã hết hạn / đã hủy do hết hạn.
  let paymentSection:ReactNode=null;
  if(ticket.pendingExchange){
    const pendingExchange=ticket.pendingExchange;
    paymentSection=<div className={styles.payment}><p className={styles.expired}>Chờ thanh toán chênh lệch đổi vé {money(Number(pendingExchange.difference))} (giữ ghế đến {dateTime(pendingExchange.expiresAt)}).</p><div className={styles.actions}><button type="button" className={styles.primary} onClick={()=>setExchangePayment(pendingExchange.id)}>Thanh toán chênh lệch</button></div></div>;
  }else if(payable){
    paymentSection=<div className={styles.payment}><div className={seconds<=60?styles.urgent:styles.timer}><span>Thanh toán trong</span><strong role="timer" aria-label={'Thời gian thanh toán còn lại vé '+ticket.id}>{countdown(seconds)}</strong></div><div className={styles.actions}><Link className={styles.primary} aria-disabled={canceling} onClick={blockWhilePending} href={'/thanh-toan?tickets='+encodeURIComponent(ticket.id)}>Thanh toán</Link><button type="button" className={styles.cancel} disabled={canceling} onClick={()=>void cancelPayment()}>{canceling?'Đang hủy…':'Hủy thanh toán'}</button></div></div>;
  }else if(waiting){
    paymentSection=<p className={styles.expired}>{ticket.expiresAt?'Đã hết thời gian thanh toán. Đang cập nhật trạng thái hủy…':'Chưa có yêu cầu thanh toán.'}</p>;
  }else if(expired&&!ticket.latePaymentReceived){
    paymentSection=<p className={styles.expired}>Đã hủy do hết thời gian thanh toán.</p>;
  }

  // Các lượt nhận tiền muộn (sau khi đã hủy thanh toán) cần yêu cầu hoàn riêng từng lượt.
  const lateRefundLegs:CustomerTicket[]=[];
  // Các lượt đã thanh toán có thể đổi/hủy (server đã tính quy tắc).
  const changeableLegs:CustomerTicket[]=[];
  for(const item of legs){
    if(!canRequestBoth&&item.latePaymentReceived&&!item.refunded&&!item.refundStatus){
      lateRefundLegs.push(item);
    }
    if(item.status==='Đã thanh toán'&&!item.refundStatus&&item.changePolicy){
      changeableLegs.push(item);
    }
  }

  return <article className={styles.card} aria-label={'Vé '+ticket.id}>
  <div className={styles.cardTop}><strong className={styles.code}>{ticket.id}</strong><span className={labelClass}>{label}</span></div>
  <h3 className={styles.route}>{ticket.from} <span aria-hidden="true">→</span> {ticket.to}</h3>
  <p className={styles.meta}>{dateTime(ticket.departure)} · {ticket.trip} · Ghế {ticket.seat}</p><p className={styles.booked}>Ngày đặt: {ticket.booked}</p>
  {returnTicket&&<div><strong>Vé khứ hồi</strong><p className={styles.meta}>Lượt đi: {statusLabel(ticket)}</p><p className={styles.meta}>Lượt về: {returnTicket.from} → {returnTicket.to}<br/>{dateTime(returnTicket.departure)} · {returnTicket.trip} · Ghế {returnTicket.seat} · {statusLabel(returnTicket)}</p></div>}
  {ticket.exchangeOrigin&&<p className={styles.booked}>Vé được đổi từ vé {ticket.exchangeOrigin}.</p>}
  {legs.filter(item=>item.exchangedTo).map(item=>{
    const replacement=allTickets.find(candidate=>candidate.id===item.exchangedTo);
    return <div key={'replacement-'+item.id}>
      <p className={styles.booked}>{returnTicket?(item.id===ticket.id?'Lượt đi: ':'Lượt về: '):''}Đã đổi sang vé <strong>{item.exchangedTo}</strong>. Ghế cũ đã được trả.</p>
      {replacement&&<p className={styles.meta}>{replacement.from} → {replacement.to}<br/>{dateTime(replacement.departure)} · {replacement.trip} · Ghế {replacement.seat} · {statusLabel(replacement)}</p>}
      <div className={styles.actions}><Link className={styles.secondary} href={'/thanh-toan?tickets='+encodeURIComponent(item.exchangedTo!)}>Xem vé mới</Link></div>
    </div>;
  })}
  {ticket.refundStatus&&ticket.refundAmount!=null&&<p className={styles.booked}>{refundKindText(ticket.refundKind)}: {money(ticket.refundAmount)}</p>}
  {ticket.refundStatus && <p className={styles.booked}>{refundStatusText(ticket.refundStatus)}</p>}
  {returnTicket?.refundStatus&&<p className={styles.booked}>Hoàn tiền lượt về: {returnTicket.refundStatus==='Chờ chuyển tiền'?'Đang chờ chuyển tiền':returnTicket.refundStatus}</p>}
  <div className={`${styles.bottom} ${paid?styles.paidBottom:""}`}><div><span className={styles.passenger}>{ticket.name}</span><strong className={styles.price}>{money(ticket.price+(returnTicket?.price??0))}</strong></div>
   {paymentSection}
  </div>
  {error&&<p role="alert" className={styles.expired}>{error}</p>}
  <div className={styles.ticketFooter}>
  <div className={styles.changeGroup}>
  {canRequestBoth&&<button type="button" className={`${styles.exchange} ${styles.refundBothButton}`} onClick={openRefundBoth}>Yêu cầu hoàn tiền</button>}
  {lateRefundLegs.map(item=><div className={styles.changeActions} key={'late-'+item.id}>
    <p className={styles.meta}>{legPrefix(item)}Đã nhận {money(item.price)} sau khi hủy thanh toán. Vé đã hủy và ghế đã được trả.</p>
    <button type="button" className={styles.exchange} onClick={()=>openRefundOne(item)}>Yêu cầu hoàn tiền{legSuffix(item)}</button>
  </div>)}

  {changeableLegs.map(item=>{
    // Eligibility, fee tier and refund are computed by the server; buttons stay visible but disabled with the reason.
    // Dấu ! an toàn: changeableLegs chỉ chứa vé có changePolicy (đã lọc ở trên).
    const {cancel,exchange}=item.changePolicy!;
    // Lý do không được đổi/hủy (bỏ trống và bỏ trùng).
    const reasons:string[]=[];
    for(const reason of [exchange.reason,cancel.reason]){
      if(reason&&!reasons.includes(reason)){
        reasons.push(reason);
      }
    }
    const isOutbound=item.id===ticket.id;
    let exchangeText='Đổi chuyến/ghế';
    let cancelText='Hủy vé';
    if(returnTicket){
      exchangeText=isOutbound?'Đổi lượt đi':'Đổi lượt về';
      cancelText=isOutbound?'Hủy lượt đi':'Hủy lượt về';
    }
    return <div key={item.id} className={styles.changeActions}><div className={styles.actions}>
      <button type="button" className={styles.exchange} disabled={!exchange.allowed||canceling} title={exchange.reason??undefined} onClick={()=>setExchangeTicket(item)}>{exchangeText}</button>
      <button type="button" className={styles.cancel} disabled={!cancel.allowed||canceling} title={cancel.reason??undefined} onClick={()=>setCancelTicket(item)}>{cancelText}</button>
    </div>
    {exchange.allowed&&<p className={styles.booked}>Đổi vé lúc này: {exchange.feePercent?`phí ${exchange.feePercent}% số tiền đã trả`:'miễn phí'} + chênh lệch giá.</p>}
    {cancel.allowed&&cancel.settlement&&<p className={styles.booked}>Hủy lúc này: miễn phí, hoàn {money(cancel.settlement.refund)}.</p>}
    {reasons.map(reason=><p key={reason} className={styles.expired} role="note">{reason}</p>)}</div>;
  })}
  </div>
  {paid?<div className={`${styles.actions} ${styles.ticketActions}`}><TicketDownloadButton ticketId={ticket.id}/>{ticket.expiresAt&&<Link className={styles.secondary} href={'/thanh-toan?tickets='+encodeURIComponent(ticket.id)}>Xem vé</Link>}</div>:null}
  </div>
  {cancelTicket&&<PaidCancellationDialog returnTicket={refundPair} lateRefund={!!cancelTicket.latePaymentReceived} ticket={cancelTicket} onClose={closeCancelDialog} onSaved={handleSaved}/>}
  {exchangePayment&&<ExchangePaymentDialog exchangeId={exchangePayment} onClose={()=>setExchangePayment('')} onSaved={handleSaved}/>}
  {exchangeTicket&&<CustomerExchangeDialog ticketId={exchangeTicket.id} onClose={()=>setExchangeTicket(undefined)} onSaved={handleSaved}/>}
  {notice&&<p role="status" className={styles.booked}>{notice}</p>}
 </article>;
}

const PAGE_SIZE=6;            // số vé mỗi trang
const ONE_DAY=86400000;      // 24 giờ tính bằng mili giây

// Danh sách vé của khách.
// compact = true: chỉ hiện tối đa 3 vé đang chờ thanh toán / vừa hết hạn (dùng ở trang chủ).
export default function CustomerTickets({compact=false}:{compact?:boolean}){
  const {tickets,serverNow,error,loading,refresh}=useCustomerTickets(!compact);
  const [page,setPage]=useState(1);

  // Vé khứ hồi gồm 2 vé: chỉ hiện thẻ của lượt đi (vé đầu tiên trong passIds).
  const displayTickets:CustomerTicket[]=[];
  for(const t of tickets){
    if(!t.passIds||t.passIds[0]===t.id){
      displayTickets.push(t);
    }
  }
  const waiting:CustomerTicket[]=[];
  for(const t of displayTickets){
    if(t.status==='Chờ thanh toán'){
      waiting.push(t);
    }
  }
  // Vé bị hủy do hết hạn thanh toán trong 24 giờ qua.
  const recentExpired:CustomerTicket[]=[];
  for(const t of tickets){
    if(t.expiredByTimeout&&t.expiresAt&&Date.parse(t.expiresAt)>serverNow-ONE_DAY){
      recentExpired.push(t);
    }
  }

  let selected:CustomerTicket[];
  if(compact){
    selected=[...waiting,...recentExpired].slice(0,3);
  }else{
    selected=displayTickets;
  }
  const pages=Math.max(1,Math.ceil(selected.length/PAGE_SIZE));
  const current=Math.min(page,pages);
  let visible:CustomerTicket[];
  if(compact){
    visible=selected;
  }else{
    visible=selected.slice((current-1)*PAGE_SIZE,current*PAGE_SIZE);
  }
  if(compact&&!visible.length&&!error)return null;

  // Vé lượt về của một vé khứ hồi (vé thứ hai trong passIds).
  function returnTicketOf(ticket:CustomerTicket){
    return tickets.find(t=>t.id===ticket.passIds?.[1]);
  }

  let heading='Lịch sử đặt vé';
  if(compact){
    heading=waiting.length?'Vé đang chờ thanh toán':'Vé vừa hết hạn thanh toán';
  }

  let content:ReactNode;
  if(loading&&!visible.length){
    content=<p role="status">Đang tải vé…</p>;
  }else if(!visible.length){
    content=<div className={styles.empty}><p>Bạn chưa có vé nào.</p><Link className={styles.primary} href="/">Tìm chuyến xe</Link></div>;
  }else{
    content=<div className={styles.list}>{visible.map(ticket=><TicketCard key={ticket.id} ticket={ticket} allTickets={tickets} returnTicket={returnTicketOf(ticket)} serverNow={serverNow} onChanged={refresh}/>)}</div>;
  }

  return <section className={compact?styles.compact:styles.section} aria-label={compact?'Vé chờ thanh toán':'Vé của tôi'}>
  <div className={styles.heading}><div><h2>{heading}</h2>{compact&&waiting.length>0&&<p>Ghế được giữ đến hết thời gian thanh toán.</p>}</div>{compact&&<Link className={styles.all} href="/ve-cua-toi">Xem tất cả vé →</Link>}</div>
  {error&&<p role="alert" className={styles.expired}>{error}</p>}
  {content}
  {!compact&&pages>1&&<nav className={styles.pagination} aria-label="Phân trang vé"><button type="button" aria-label="Trang trước" disabled={current===1} onClick={()=>setPage(current-1)}>‹</button><span>{current} / {pages}</span><button type="button" aria-label="Trang sau" disabled={current===pages} onClick={()=>setPage(current+1)}>›</button></nav>}
 </section>;
}
