'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent,type SyntheticEvent} from 'react';
import {journeyTime,vietnamDateAt} from '@/lib/round-trip';
import {todayInVietnam} from '@/lib/dates';
import {filterExchangeTrips,exchangeRouteKey} from '@/lib/exchange-search';
import BankSelect from './BankSelect';
import SearchSuggestions from './SearchSuggestions';
import {CHANGE_LOCK_HOURS,type ExchangeSettlement} from '@/lib/ticket-change-policy';
import AvailableDatePicker from './AvailableDatePicker';
import {ExchangeBreakdown,vnd} from './TicketChangeBreakdown';
import {ExchangePaymentPanel} from './ExchangePayment';
import styles from './CustomerExchangeDialog.module.css';
import changeStyles from './TicketChange.module.css';

// Một chuyến có thể đổi sang (còn ghế trống, có thể khác tuyến).
interface TripOption {
  id: string;
  departure: string;
  arrival: string;
  from: string;
  to: string;
  type: string;
  plate: string;
  seats: string[]; // các ghế còn trống
}

// Vé hiện tại cần đổi.
interface CurrentTicket {
  id: string;
  trip: string;
  seat: string;
  price: number;
  from: string;
  to: string;
  type: string;
  departure: string;
}

// Dữ liệu server trả về khi mở hộp thoại: vé hiện tại, mức phí đổi và các chuyến có thể đổi.
interface Options {
  ticket: CurrentTicket;
  eligibility: { feePercent: number; hoursLeft: number };
  roundTrip: boolean; // vé thuộc cặp khứ hồi
  trips: TripOption[];
}

// Bảng giá server tính cho một lựa chọn chuyến + ghế.
interface Quote {
  trip: string;
  seat: string;
  hoursLeft: number;
  settlement: ExchangeSettlement;
}

interface CustomerExchangeDialogProps {
  ticketId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

// Ngày giờ theo giờ Việt Nam, dạng ngắn (ví dụ '20/12/2026, 08:00').
function dateTime(value:string){
  return new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
}

// Ngày khởi hành (giờ Việt Nam) của một chuyến, dạng 'YYYY-MM-DD'.
function tripDay(trip:TripOption){
  return vietnamDateAt(journeyTime(trip.departure));
}

// Hộp thoại đổi chuyến/ghế: chọn ngày, chuyến, ghế -> server báo giá -> xác nhận.
// Nếu phải trả thêm tiền thì chuyển sang khung thanh toán chênh lệch.
export default function CustomerExchangeDialog({ticketId,onClose,onSaved}:CustomerExchangeDialogProps){
  const dialog=useRef<HTMLDialogElement>(null);
  const pending=useRef(false); // đang gửi, chặn bấm 2 lần
  const [options,setOptions]=useState<Options>();
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [search,setSearch]=useState(''); // ô tìm chuyến xe
  const [route,setRoute]=useState('');   // tuyến mới (khóa điểm đi + điểm đến)
  const [day,setDay]=useState('');      // ngày đi mới
  const [tripId,setTripId]=useState(''); // chuyến mới
  const [seat,setSeat]=useState('');     // ghế mới
  const [quote,setQuote]=useState<Quote>();
  const [quoting,setQuoting]=useState(false);
  const [exchangeId,setExchangeId]=useState(''); // có giá trị khi đang chờ thanh toán chênh lệch

  // Tải vé hiện tại và các chuyến có thể đổi; chọn sẵn chuyến hiện tại (hoặc chuyến đầu tiên).
  // Giữ useCallback: load nằm trong danh sách phụ thuộc của useEffect bên dưới; không có nó, effect sẽ chạy lại (tải lại) sau mỗi lần render.
  const load=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);
    try{
      const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{cache:'no-store',signal});
      const data=await response.json();
      if(!response.ok)throw Error(data.message||'Không thể tải chuyến và ghế trống.');
      if(signal?.aborted)return;
      setOptions(data);
      setSearch('');
      setError('');
      const first=data.trips.find((trip:TripOption)=>trip.id===data.ticket.trip)??data.trips[0];
      if(first){
        setRoute(exchangeRouteKey(first));
        setDay(tripDay(first));
      }else{
        setRoute('');
        setDay('');
      }
      setTripId(first?.id??'');
      setSeat('');
      setQuote(undefined);
    }catch(e){
      if(!signal?.aborted){
        setOptions(undefined);
        setError(e instanceof Error?e.message:'Không thể tải chuyến.');
      }
    }finally{
      if(!signal?.aborted)setLoading(false);
    }
  },[ticketId]);

  // Mở hộp thoại và tải dữ liệu; đóng hộp thoại khi gỡ khỏi trang.
  useEffect(()=>{
    const element=dialog.current;
    element?.showModal();
    const controller=new AbortController();
    const initial=setTimeout(()=>void load(controller.signal),0);
    return()=>{
      clearTimeout(initial);
      controller.abort();
      element?.close();
    };
  },[load]);

  // Every seat choice is priced by the server (new fare, fee tier, difference); nothing is computed here.
  useEffect(()=>{
    if(!tripId||!seat){return;}
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      setQuoting(true);
      setError('');
      try{
        const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'quote',trip:tripId,seat}),signal:controller.signal});
        const data=await response.json();
        if(!response.ok)throw Error(data.message||'Không thể tính chênh lệch.');
        setQuote(data);
      }catch(e){
        if(!controller.signal.aborted){
          setQuote(undefined);
          setError(e instanceof Error?e.message:'Không thể tính chênh lệch.');
        }
      }finally{
        if(!controller.signal.aborted)setQuoting(false);
      }
    },0);
    return()=>{
      clearTimeout(timer);
      controller.abort();
    };
  },[ticketId,tripId,seat]);

  // Các chuyến khớp ô tìm kiếm.
  const matchingTrips=filterExchangeTrips(options?.trips??[],search);

  // Danh sách tuyến (bỏ trùng), mỗi tuyến lấy một chuyến đại diện để hiện điểm đi/điểm đến.
  const routeKeys:string[]=[];
  const routeSamples:TripOption[]=[];
  for(const trip of matchingTrips){
    const key=exchangeRouteKey(trip);
    if(!routeKeys.includes(key)){
      routeKeys.push(key);
      routeSamples.push(trip);
    }
  }

  // Trong tuyến đã chọn: các chuyến của ngày đã chọn, và các ngày có chuyến (bỏ trùng, tăng dần).
  const trips:TripOption[]=[];
  const days:string[]=[];
  for(const trip of matchingTrips){
    if(exchangeRouteKey(trip)!==route){
      continue;
    }
    const tripDate=tripDay(trip);
    if(tripDate===day){
      trips.push(trip);
    }
    if(!days.includes(tripDate)){
      days.push(tripDate);
    }
  }
  days.sort();
  const selected=trips.find(trip=>trip.id===tripId);

  // Chọn tuyến mới: tự chọn ngày của chuyến đầu tiên trong tuyến, bỏ chọn chuyến và ghế.
  function selectRoute(value:string,candidates:TripOption[]=matchingTrips){
    const first=candidates.find(trip=>exchangeRouteKey(trip)===value);
    setRoute(value);
    if(first){
      setDay(tripDay(first));
    }else{
      setDay('');
    }
    setTripId('');
    setSeat('');
    setQuote(undefined);
  }

  // Gõ tìm kiếm: giữ tuyến đang chọn nếu vẫn còn khớp, nếu không thì chọn tuyến khớp đầu tiên.
  function changeSearch(value:string){
    setSearch(value);
    const matches=filterExchangeTrips(options?.trips??[],value);
    let nextRoute='';
    if(matches.some(trip=>exchangeRouteKey(trip)===route)){
      nextRoute=route;
    }else if(matches[0]){
      nextRoute=exchangeRouteKey(matches[0]);
    }
    selectRoute(nextRoute,matches);
  }

  // Chỉ dùng bảng giá nếu nó đúng với chuyến + ghế đang chọn.
  let currentQuote:Quote|undefined=undefined;
  if(quote&&quote.trip===tripId&&quote.seat===seat){
    currentQuote=quote;
  }

  // Xác nhận đổi vé. Server trả về exchange khi cần thanh toán thêm; ngược lại đổi xong ngay.
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current||!currentQuote)return;
    const form=Object.fromEntries(new FormData(event.currentTarget));
    pending.current=true;
    setBusy(true);
    setError('');
    // Được hoàn tiền thì gửi kèm tài khoản nhận.
    let payload:object={action:'confirm',trip:tripId,seat,expectedDifference:currentQuote.settlement.difference};
    if(currentQuote.settlement.kind==='refund'){
      payload={...payload,bankBin:form.bankBin,accountNumber:form.accountNumber,accountName:form.accountName};
    }
    try{
      const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/exchange',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(payload)});
      const data=await response.json();
      if(!response.ok){
        // 409 = ghế/chuyến vừa thay đổi: tải lại danh sách.
        if(response.status===409)await load();
        throw Error(data.message||'Không thể đổi vé.');
      }
      if(data.exchange){
        setExchangeId(data.exchange.id);
        onSaved(data.message);
      }else{
        onSaved(data.message);
        onClose();
      }
    }catch(e){
      setError(e instanceof Error?e.message:'Không thể kết nối. Vui lòng tải lại vé để kiểm tra.');
    }finally{
      pending.current=false;
      setBusy(false);
    }
  }

  // Nhấn Escape: không đóng khi đang gửi.
  function handleCancel(event:SyntheticEvent<HTMLDialogElement>){
    event.preventDefault();
    if(!pending.current)onClose();
  }

  function handlePaymentFinished(message:string){
    onSaved(message);
    onClose();
  }

  // Đổi ngày thì bỏ chọn chuyến và ghế; đổi chuyến thì bỏ chọn ghế.
  function changeDay(value:string){
    setDay(value);
    setTripId('');
    setSeat('');
  }

  function changeTrip(value:string){
    setTripId(value);
    setSeat('');
  }

  let submitText='Xác nhận đổi vé';
  if(busy){
    submitText='Đang xử lý…';
  }else if(currentQuote?.settlement.kind==='pay'){
    submitText=`Xác nhận và thanh toán ${vnd(currentQuote.settlement.difference)}`;
  }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="customer-exchange-title" onCancel={handleCancel}>
    <h2 id="customer-exchange-title">Đổi chuyến/ghế · {ticketId}</h2>
    {exchangeId?<><ExchangePaymentPanel exchangeId={exchangeId} onFinished={handlePaymentFinished}/><div className={styles.actions}><button type="button" onClick={onClose}>Đóng</button></div></>:<>
    <p>Miễn phí đổi vé khi còn ít nhất {CHANGE_LOCK_HOURS} tiếng trước giờ khởi hành, không giới hạn số lần và có thể đổi sang tuyến khác. Chuyến mới phải đang mở, còn ghế trống và khởi hành sau ít nhất {CHANGE_LOCK_HOURS} tiếng. Chỉ thanh toán thêm hoặc hoàn lại phần chênh lệch giá vé.</p>
    {loading&&<p role="status">Đang tải chuyến và ghế trống…</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {!options&&!loading&&<button type="button" onClick={()=>void load()}>Tải lại</button>}
    {options&&<form onSubmit={submit}>
      <p className={styles.summary}>{options.ticket.from} → {options.ticket.to}<br/>Vé hiện tại: {options.ticket.trip} · {dateTime(options.ticket.departure)} · Ghế {options.ticket.seat} · {options.ticket.type}<br/>Đã thanh toán: <strong>{vnd(options.ticket.price)}</strong> · Phí đổi hiện tại: <strong>{options.eligibility.feePercent?options.eligibility.feePercent+'%':'Miễn phí'}</strong></p>
      {options.roundTrip&&<p>Vé khứ hồi: chuyến mới phải ngược tuyến với lượt còn lại, cùng loại ghế; lượt về phải khởi hành sau khi lượt đi đến nơi.</p>}
      <fieldset disabled={busy||loading}>
        <div style={{display:'grid',gap:7}}><label htmlFor="exchange-trip-search">Tìm chuyến xe</label><SearchSuggestions id="exchange-trip-search" type="search" value={search} placeholder="Mã chuyến, điểm đi, điểm đến, loại xe, biển số…" onChange={changeSearch} options={filterExchangeTrips(options?.trips??[],search).slice(0,30).map(trip=>({value:trip.id,label:trip.id+' · '+trip.from+' → '+trip.to,description:dateTime(trip.departure)+' · '+trip.type+' · '+trip.plate}))} onSelect={option=>{
          const trip=options?.trips.find(item=>item.id===option.value);
          if(!trip)return;
          setSearch(trip.id);setRoute(exchangeRouteKey(trip));setDay(tripDay(trip));setTripId(trip.id);setSeat('');setQuote(undefined);
        }}/></div>
        <p role="status">Tìm thấy {matchingTrips.length} chuyến phù hợp.</p>
        <label>Tuyến mới<select value={route} required onChange={event=>selectRoute(event.target.value)}><option value="">Chọn tuyến xe</option>{routeSamples.map(trip=><option key={exchangeRouteKey(trip)} value={exchangeRouteKey(trip)}>{trip.from} → {trip.to}</option>)}</select></label>
        <div><span className={styles.dateLabel}>Ngày đi mới</span><AvailableDatePicker label="Ngày đi mới" value={day} availableDates={days} minDate={todayInVietnam()} disabled={busy||loading} inline onChange={changeDay}/></div>
        <label>Chuyến xe<select name="trip" required value={tripId} onChange={event=>changeTrip(event.target.value)}><option value="">Chọn chuyến xe</option>{trips.map(trip=><option key={trip.id} value={trip.id}>{trip.id} · {dateTime(trip.departure)} · {trip.type} · {trip.seats.length} ghế còn trống</option>)}</select></label>
        {!options.trips.length&&<p role="status">Không có chuyến còn ghế trống và khởi hành sau ít nhất {CHANGE_LOCK_HOURS} tiếng.</p>}
        <label>Ghế mới<select name="seat" required disabled={!selected||busy||loading} value={seat} onChange={event=>setSeat(event.target.value)}><option value="">Chọn ghế còn trống</option>{selected?.seats.map(code=><option key={code} value={code}>{code}</option>)}</select></label>
        {quoting&&<p role="status">Đang tính chênh lệch…</p>}
        {currentQuote&&<ExchangeBreakdown settlement={currentQuote.settlement} hoursLeft={currentQuote.hoursLeft}/>}
        {currentQuote?.settlement.kind==='refund'&&<>
          <p className={changeStyles.note}>Nhập tài khoản nhận hoàn {vnd(-currentQuote.settlement.difference)}:</p>
          <BankSelect/>
          <label>Số tài khoản nhận<input name="accountNumber" autoComplete="off" maxLength={19} pattern="[A-Za-z0-9]{1,19}" required/></label>
          <label>Tên chủ tài khoản nhận<input name="accountName" maxLength={80} required autoComplete="off"/></label>
        </>}
        {currentQuote?.settlement.kind==='pay'&&<p className={changeStyles.note}>Sau khi xác nhận, ghế mới được giữ 10 phút để bạn chuyển khoản phần chênh lệch. Vé hiện tại chỉ chuyển sang &quot;Đã đổi&quot; khi đã nhận đủ tiền.</p>}
      </fieldset>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button><button type="submit" disabled={busy||loading||quoting||!currentQuote}>{submitText}</button></div>
    </form>}
    {!options&&<div className={styles.actions}><button type="button" disabled={busy} onClick={onClose}>Đóng</button></div>}
    </>}
  </dialog>;
}
