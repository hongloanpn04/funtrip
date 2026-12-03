'use client';
import Link from 'next/link';
import {useState} from 'react';
import {useCustomerTickets,remainingSeconds,countdown,type CustomerTicket} from './useCustomerTickets';
import styles from './CustomerTickets.module.css';
const money=(value:number)=>value.toLocaleString('vi-VN',{style:'currency',currency:'VND'});
const dateTime=(value:string)=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
function TicketCard({ticket,serverNow}:{ticket:CustomerTicket;serverNow:number}){
 const seconds=remainingSeconds(ticket,serverNow),waiting=ticket.status==='Chờ thanh toán',payable=waiting&&!!ticket.expiresAt&&seconds>0;
 const expired=ticket.expiredByTimeout,paid=['Đã thanh toán','Đã lên xe'].includes(ticket.status);
 return <article className={styles.card} aria-label={'Vé '+ticket.id}>
  <div className={styles.cardTop}><strong className={styles.code}>{ticket.id}</strong><span className={expired||ticket.status==='Đã hủy'?styles.canceled:paid?styles.paid:styles.pending}>{ticket.status}</span></div>
  <h3 className={styles.route}>{ticket.from} <span aria-hidden="true">→</span> {ticket.to}</h3>
  <p className={styles.meta}>{dateTime(ticket.departure)} · {ticket.trip} · Ghế {ticket.seat}</p><p className={styles.booked}>Ngày đặt: {ticket.booked}</p>
  <div className={styles.bottom}><div><span className={styles.passenger}>{ticket.name}</span><strong className={styles.price}>{money(ticket.price)}</strong></div>
   {payable?<div className={styles.payment}><div className={seconds<=60?styles.urgent:styles.timer}><span>Thanh toán trong</span><strong role="timer" aria-label={'Thời gian thanh toán còn lại vé '+ticket.id}>{countdown(seconds)}</strong></div><Link className={styles.primary} href={'/thanh-toan?tickets='+encodeURIComponent(ticket.id)}>Thanh toán tiếp</Link></div>:waiting?<p className={styles.expired}>{ticket.expiresAt?'Đã hết thời gian thanh toán. Đang cập nhật trạng thái hủy…':'Chưa có yêu cầu thanh toán.'}</p>:expired?<p className={styles.expired}>Đã hủy do hết thời gian thanh toán.</p>:paid&&ticket.expiresAt?<Link className={styles.secondary} href={'/thanh-toan?tickets='+encodeURIComponent(ticket.id)}>Xem vé</Link>:null}
  </div>
 </article>;
}
export default function CustomerTickets({compact=false}:{compact?:boolean}){
 const {tickets,serverNow,error,loading}=useCustomerTickets(!compact),[page,setPage]=useState(1);
 const waiting=tickets.filter(t=>t.status==='Chờ thanh toán');
 const recentExpired=tickets.filter(t=>t.expiredByTimeout&&t.expiresAt&&Date.parse(t.expiresAt)>serverNow-86400000);
 const selected=compact?[...waiting,...recentExpired].slice(0,3):tickets;
 const pages=Math.max(1,Math.ceil(selected.length/6)),current=Math.min(page,pages);
 const visible=compact?selected:selected.slice((current-1)*6,current*6);
 if(compact&&!visible.length&&!error)return null;
 return <section className={compact?styles.compact:styles.section} aria-label={compact?'Vé chờ thanh toán':'Vé của tôi'}>
  <div className={styles.heading}><div><h2>{compact?(waiting.length?'Vé đang chờ thanh toán':'Vé vừa hết hạn thanh toán'):'Lịch sử đặt vé'}</h2>{compact&&waiting.length>0&&<p>Ghế được giữ đến hết thời gian thanh toán.</p>}</div>{compact&&<Link className={styles.all} href="/ve-cua-toi">Xem tất cả vé →</Link>}</div>
  {error&&<p role="alert" className={styles.expired}>{error}</p>}
  {loading&&!visible.length?<p role="status">Đang tải vé…</p>:!visible.length?<div className={styles.empty}><p>Bạn chưa có vé nào.</p><Link className={styles.primary} href="/">Tìm chuyến xe</Link></div>:<div className={styles.list}>{visible.map(ticket=><TicketCard key={ticket.id} ticket={ticket} serverNow={serverNow}/>)}</div>}
  {!compact&&pages>1&&<nav className={styles.pagination} aria-label="Phân trang vé"><button type="button" aria-label="Trang trước" disabled={current===1} onClick={()=>setPage(current-1)}>‹</button><span>{current} / {pages}</span><button type="button" aria-label="Trang sau" disabled={current===pages} onClick={()=>setPage(current+1)}>›</button></nav>}
 </section>;
}
