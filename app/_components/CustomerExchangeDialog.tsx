'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {journeyTime,vietnamDateAt} from '@/lib/round-trip';
import {todayInVietnam} from '@/lib/dates';
import AvailableDatePicker from './AvailableDatePicker';
import styles from './CustomerExchangeDialog.module.css';

type TripOption={id:string;departure:string;arrival:string;from:string;to:string;type:string;plate:string;seats:string[]};
type Options={ticket:{id:string;trip:string;seat:string;price:number;from:string;to:string};trips:TripOption[]};
const dateTime=(value:string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
const routeKey=(trip:Pick<TripOption,'from'|'to'>)=>JSON.stringify([trip.from,trip.to]);

export default function CustomerExchangeDialog({ticketId,onClose,onSaved}:{ticketId:string;onClose:()=>void;onSaved:(message:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null),pending=useRef(false),[options,setOptions]=useState<Options>(),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [day,setDay]=useState(''),[tripId,setTripId]=useState(''),[seat,setSeat]=useState(''),[route,setRoute]=useState('');
  const load=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);
    try{const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{cache:'no-store',signal});const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể tải chuyến và ghế trống.');if(signal?.aborted)return;
      setOptions(data);setDay('');setRoute('');setTripId('');setSeat('');
    }catch(e){if(!signal?.aborted){setOptions(undefined);setError(e instanceof Error?e.message:'Không thể tải chuyến.');}}
    finally{if(!signal?.aborted)setLoading(false);}
  },[ticketId]);
  useEffect(()=>{const element=dialog.current;element?.showModal();const controller=new AbortController(),initial=setTimeout(()=>void load(controller.signal),0);return()=>{clearTimeout(initial);controller.abort();element?.close();};},[load]);
  const dayTrips=options?.trips.filter(trip=>vietnamDateAt(journeyTime(trip.departure))===day)??[];
  const routes=[...new Map(dayTrips.map(trip=>[routeKey(trip),trip])).entries()];
  const trips=dayTrips.filter(trip=>routeKey(trip)===route),selected=trips.find(trip=>trip.id===tripId),unchanged=options?.ticket.trip===tripId&&options.ticket.seat===seat;
  const days=[...new Set(options?.trips.map(trip=>vietnamDateAt(journeyTime(trip.departure)))??[])].sort();
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(pending.current||!selected||!seat||unchanged)return;pending.current=true;setBusy(true);setError('');
    try{const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({trip:tripId,seat})});const data=await response.json();if(!response.ok){if(response.status===409)await load();throw Error(data.message||'Không thể đổi vé.');}onSaved(data.message);onClose();}
    catch(e){setError(e instanceof Error?e.message:'Không thể kết nối. Vui lòng tải lại vé để kiểm tra.');}
    finally{pending.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="customer-exchange-title" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
    <h2 id="customer-exchange-title">Đổi chuyến/ghế · {ticketId}</h2>
    <p>Đổi trước giờ khởi hành ít nhất 12 tiếng, sang chuyến đang mở và còn ghế trống. Giá vé và mã QR được giữ nguyên.</p>
    {loading&&<p role="status">Đang tải chuyến và ghế trống…</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {!options&&!loading&&<button type="button" onClick={()=>void load()}>Tải lại</button>}
    {options&&<form onSubmit={submit}>
      <p className={styles.summary}>{options.ticket.from} → {options.ticket.to}<br/>Chuyến hiện tại: {options.ticket.trip} · Ghế {options.ticket.seat}<br/>Giá đã thanh toán: <strong>{options.ticket.price.toLocaleString('vi-VN')}đ</strong></p>
      <fieldset disabled={busy||loading}>
        <div><span className={styles.dateLabel}>Ngày đi mới</span><AvailableDatePicker label="Ngày đi mới" value={day} availableDates={days} minDate={todayInVietnam()} disabled={busy||loading} inline onChange={value=>{setDay(value);setRoute('');setTripId('');setSeat('');}}/></div>
        {day&&<label>Tuyến mới<select name="route" required value={route} onChange={event=>{setRoute(event.target.value);setTripId('');setSeat('');}}><option value="">Chọn tuyến có chuyến trong ngày</option>{routes.map(([key,trip])=><option key={key} value={key}>{trip.from} → {trip.to}</option>)}</select></label>}
        {route&&<label>Chuyến xe<select name="trip" required value={tripId} onChange={event=>{setTripId(event.target.value);setSeat('');}}><option value="">Chọn chuyến xe</option>{trips.map(trip=><option key={trip.id} value={trip.id}>{trip.id} · {dateTime(trip.departure)} · {trip.type} · {trip.seats.length} ghế còn trống</option>)}</select></label>}
        {!days.length&&<p role="status">Không có chuyến còn ghế trống phù hợp để đổi vé.</p>}
        {selected&&<label>Ghế mới<select name="seat" required disabled={busy||loading} value={seat} onChange={event=>setSeat(event.target.value)}><option value="">Chọn ghế còn trống</option>{selected.seats.map(code=><option key={code} value={code} disabled={options.ticket.trip===tripId&&options.ticket.seat===code}>{code}{options.ticket.trip===tripId&&options.ticket.seat===code?' · Ghế hiện tại':''}</option>)}</select></label>}
      </fieldset>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button><button type="submit" disabled={busy||loading||!selected||!seat||unchanged}>{busy?'Đang đổi…':'Xác nhận đổi vé'}</button></div>
    </form>}
    {!options&&<div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button></div>}
  </dialog>;
}
