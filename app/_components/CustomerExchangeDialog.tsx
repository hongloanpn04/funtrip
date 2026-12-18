'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {journeyTime,vietnamDateAt} from '@/lib/round-trip';
import {todayInVietnam} from '@/lib/dates';
import {filterExchangeTrips,exchangeRouteKey} from '@/lib/exchange-search';
import {refundBanks} from '@/lib/refund-banks';
import {CHANGE_LOCK_HOURS,type ExchangeSettlement} from '@/lib/ticket-change-policy';
import AvailableDatePicker from './AvailableDatePicker';
import {ExchangeBreakdown,vnd} from './TicketChangeBreakdown';
import {ExchangePaymentPanel} from './ExchangePayment';
import styles from './CustomerExchangeDialog.module.css';
import changeStyles from './TicketChange.module.css';

type TripOption={id:string;departure:string;arrival:string;from:string;to:string;type:string;plate:string;seats:string[]};
type Options={ticket:{id:string;trip:string;seat:string;price:number;from:string;to:string;type:string;departure:string};eligibility:{feePercent:number;hoursLeft:number};roundTrip:boolean;trips:TripOption[]};
type Quote={trip:string;seat:string;hoursLeft:number;settlement:ExchangeSettlement};
const dateTime=(value:string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(value));

export default function CustomerExchangeDialog({ticketId,onClose,onSaved}:{ticketId:string;onClose:()=>void;onSaved:(message:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null),pending=useRef(false),[options,setOptions]=useState<Options>(),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [search,setSearch]=useState(''),[route,setRoute]=useState('');
  const [day,setDay]=useState(''),[tripId,setTripId]=useState(''),[seat,setSeat]=useState('');
  const [quote,setQuote]=useState<Quote>(),[quoting,setQuoting]=useState(false),[exchangeId,setExchangeId]=useState('');
  const load=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);
    try{const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{cache:'no-store',signal});const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể tải chuyến và ghế trống.');if(signal?.aborted)return;
      setOptions(data);setSearch('');setError('');const first=data.trips.find((trip:TripOption)=>trip.id===data.ticket.trip)??data.trips[0];setRoute(first?exchangeRouteKey(first):'');setDay(first?vietnamDateAt(journeyTime(first.departure)):'');setTripId(first?.id??'');setSeat('');setQuote(undefined);
    }catch(e){if(!signal?.aborted){setOptions(undefined);setError(e instanceof Error?e.message:'Không thể tải chuyến.');}}
    finally{if(!signal?.aborted)setLoading(false);}
  },[ticketId]);
  useEffect(()=>{const element=dialog.current;element?.showModal();const controller=new AbortController(),initial=setTimeout(()=>void load(controller.signal),0);return()=>{clearTimeout(initial);controller.abort();element?.close();};},[load]);
  // Every seat choice is priced by the server (new fare, fee tier, difference); nothing is computed here.
  useEffect(()=>{
    if(!tripId||!seat){return;}
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      setQuoting(true);setError('');
      try{const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'quote',trip:tripId,seat}),signal:controller.signal});
        const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể tính chênh lệch.');setQuote(data);}
      catch(e){if(!controller.signal.aborted){setQuote(undefined);setError(e instanceof Error?e.message:'Không thể tính chênh lệch.');}}
      finally{if(!controller.signal.aborted)setQuoting(false);}
    },0);
    return()=>{clearTimeout(timer);controller.abort();};
  },[ticketId,tripId,seat]);
  const matchingTrips=filterExchangeTrips(options?.trips??[],search);
  const routes=[...new Map(matchingTrips.map(trip=>[exchangeRouteKey(trip),trip])).entries()];
  const routeTrips=matchingTrips.filter(trip=>exchangeRouteKey(trip)===route);
  const trips=routeTrips.filter(trip=>vietnamDateAt(journeyTime(trip.departure))===day),selected=trips.find(trip=>trip.id===tripId);
  const days=[...new Set(routeTrips.map(trip=>vietnamDateAt(journeyTime(trip.departure))))].sort();
  function selectRoute(value:string,candidates:TripOption[]=matchingTrips){
    const first=candidates.find(trip=>exchangeRouteKey(trip)===value);
    setRoute(value);setDay(first?vietnamDateAt(journeyTime(first.departure)):'');setTripId('');setSeat('');setQuote(undefined);
  }
  const currentQuote=quote&&quote.trip===tripId&&quote.seat===seat?quote:undefined;
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(pending.current||!currentQuote)return;
    const form=Object.fromEntries(new FormData(event.currentTarget));
    pending.current=true;setBusy(true);setError('');
    try{const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'confirm',trip:tripId,seat,expectedDifference:currentQuote.settlement.difference,...(currentQuote.settlement.kind==='refund'?{bankBin:form.bankBin,accountNumber:form.accountNumber,accountName:form.accountName}:{})})});
      const data=await response.json();if(!response.ok){if(response.status===409)await load();throw Error(data.message||'Không thể đổi vé.');}
      if(data.exchange){setExchangeId(data.exchange.id);onSaved(data.message);}else{onSaved(data.message);onClose();}}
    catch(e){setError(e instanceof Error?e.message:'Không thể kết nối. Vui lòng tải lại vé để kiểm tra.');}
    finally{pending.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="customer-exchange-title" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
    <h2 id="customer-exchange-title">Đổi chuyến/ghế · {ticketId}</h2>
    {exchangeId?<><ExchangePaymentPanel exchangeId={exchangeId} onFinished={message=>{onSaved(message);onClose();}}/><div className={styles.actions}><button type="button" onClick={onClose}>Đóng</button></div></>:<>
    <p>Miễn phí đổi vé khi còn ít nhất {CHANGE_LOCK_HOURS} tiếng trước giờ khởi hành, không giới hạn số lần và có thể đổi sang tuyến khác. Chuyến mới phải đang mở, còn ghế trống và khởi hành sau ít nhất {CHANGE_LOCK_HOURS} tiếng. Chỉ thanh toán thêm hoặc hoàn lại phần chênh lệch giá vé.</p>
    {loading&&<p role="status">Đang tải chuyến và ghế trống…</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {!options&&!loading&&<button type="button" onClick={()=>void load()}>Tải lại</button>}
    {options&&<form onSubmit={submit}>
      <p className={styles.summary}>{options.ticket.from} → {options.ticket.to}<br/>Vé hiện tại: {options.ticket.trip} · {dateTime(options.ticket.departure)} · Ghế {options.ticket.seat} · {options.ticket.type}<br/>Đã thanh toán: <strong>{vnd(options.ticket.price)}</strong> · Phí đổi hiện tại: <strong>{options.eligibility.feePercent?options.eligibility.feePercent+'%':'Miễn phí'}</strong></p>
      {options.roundTrip&&<p>Vé khứ hồi: chuyến mới phải ngược tuyến với lượt còn lại, cùng loại ghế; lượt về phải khởi hành sau khi lượt đi đến nơi.</p>}
      <fieldset disabled={busy||loading}>
        <label>Tìm chuyến xe<input type="search" value={search} placeholder="Mã chuyến, điểm đi, điểm đến, loại xe, biển số…" onChange={event=>{const value=event.target.value;setSearch(value);const matches=filterExchangeTrips(options.trips,value);selectRoute(matches.some(trip=>exchangeRouteKey(trip)===route)?route:matches[0]?exchangeRouteKey(matches[0]):'',matches);}}/></label>
        <p role="status">Tìm thấy {matchingTrips.length} chuyến phù hợp.</p>
        <label>Tuyến mới<select value={route} required onChange={event=>selectRoute(event.target.value)}><option value="">Chọn tuyến xe</option>{routes.map(([key,trip])=><option key={key} value={key}>{trip.from} → {trip.to}</option>)}</select></label>
        <div><span className={styles.dateLabel}>Ngày đi mới</span><AvailableDatePicker label="Ngày đi mới" value={day} availableDates={days} minDate={todayInVietnam()} disabled={busy||loading} inline onChange={value=>{setDay(value);setTripId('');setSeat('');}}/></div>
        <label>Chuyến xe<select name="trip" required value={tripId} onChange={event=>{setTripId(event.target.value);setSeat('');}}><option value="">Chọn chuyến xe</option>{trips.map(trip=><option key={trip.id} value={trip.id}>{trip.id} · {dateTime(trip.departure)} · {trip.type} · {trip.seats.length} ghế còn trống</option>)}</select></label>
        {!options.trips.length&&<p role="status">Không có chuyến còn ghế trống và khởi hành sau ít nhất {CHANGE_LOCK_HOURS} tiếng.</p>}
        <label>Ghế mới<select name="seat" required disabled={!selected||busy||loading} value={seat} onChange={event=>setSeat(event.target.value)}><option value="">Chọn ghế còn trống</option>{selected?.seats.map(code=><option key={code} value={code}>{code}</option>)}</select></label>
        {quoting&&<p role="status">Đang tính chênh lệch…</p>}
        {currentQuote&&<ExchangeBreakdown settlement={currentQuote.settlement} hoursLeft={currentQuote.hoursLeft}/>}
        {currentQuote?.settlement.kind==='refund'&&<>
          <p className={changeStyles.note}>Nhập tài khoản nhận hoàn {vnd(-currentQuote.settlement.difference)}:</p>
          <label>Ngân hàng nhận<select name="bankBin" required defaultValue=""><option value="">Chọn ngân hàng</option>{refundBanks.map(bank=><option key={bank.bin} value={bank.bin}>{bank.name}</option>)}</select></label>
          <label>Số tài khoản nhận<input name="accountNumber" autoComplete="off" maxLength={19} pattern="[A-Za-z0-9]{1,19}" required/></label>
          <label>Tên chủ tài khoản nhận<input name="accountName" maxLength={80} required autoComplete="off"/></label>
        </>}
        {currentQuote?.settlement.kind==='pay'&&<p className={changeStyles.note}>Sau khi xác nhận, ghế mới được giữ 10 phút để bạn chuyển khoản phần chênh lệch. Vé hiện tại chỉ chuyển sang &quot;Đã đổi&quot; khi đã nhận đủ tiền.</p>}
      </fieldset>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button><button type="submit" disabled={busy||loading||quoting||!currentQuote}>{busy?'Đang xử lý…':currentQuote?.settlement.kind==='pay'?`Xác nhận và thanh toán ${vnd(currentQuote.settlement.difference)}`:'Xác nhận đổi vé'}</button></div>
    </form>}
    {!options&&<div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button></div>}
    </>}
  </dialog>;
}
