"use client";
import { bookingQuantity } from '@/lib/booking-quantity';
import { CHANGE_LOCK_HOURS } from '@/lib/ticket-change-policy';
import {CustomerTopbar} from "../../_components/CustomerHeader";


import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useCatalogue, today } from '../useCatalogue';
import { seatCodesByFloor } from '../../admin/_lib/operations';
import styles from "./datVe.module.css";
import type { User } from '@/server/auth';
import type { SameDayBooking } from '@/lib/booking-warning';
import type { BookingVoucher } from '@/lib/booking-vouchers';
import SameDayBookingDialog from './SameDayBookingDialog';
import {sameRoundTripSeatType} from '@/lib/round-trip';
import { readJson } from '@/lib/read-json';


interface SeatItem {
  code: string;
  deck: "lower" | "upper";
  row: number;
  col: 1 | 2 | 3; // 1: dãy trái, 2: dãy giữa, 3: dãy phải
  status: "sold" | "available";
}

type BookingContact = { name: string; phone: string; email: string };
type BookingRequest = { action: 'book'; quantity:number; trip: string; seats: string[]; returnTrip?:string;returnSeats?:string[];voucher: string; expectedTotal: number; contact: BookingContact };

function formatVietnameseDate(dateStr: string): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function SeatBookingContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const { data, error: catalogueError, loading, refresh } = useCatalogue();
  const outboundId=searchParams.get('tripId')??'',returnTripId=searchParams.get('returnTripId')??'';
  const quantity=bookingQuantity(searchParams.get('count'));
  const bookingPath='/dat-ve?'+new URLSearchParams({tripId:outboundId,count:String(quantity),...(returnTripId?{returnTripId}:{})}).toString();
  const [activeLeg,setActiveLeg]=useState<'outbound'|'return'>('outbound');
  const tripId = outboundId;
  const trip = data.trips.find(t=>t.id===tripId);
  const route = data.routes.find(r=>r.id===trip?.route);
  const outboundTrip=data.trips.find(t=>t.id===outboundId),returnTrip=data.trips.find(t=>t.id===returnTripId);
  const outboundVehicle=data.vehicles.find(v=>v.id===outboundTrip?.vehicle),returnVehicle=data.vehicles.find(v=>v.id===returnTrip?.vehicle);
  const freeSeats=(id:string,vehicle:typeof outboundVehicle)=>vehicle?seatCodesByFloor(Number(vehicle.capacity),Number(vehicle.floors)).flat().filter(seat=>!data.occupied.some(item=>item.trip===id&&item.seat===seat)).length:0;
  const availableQuantity=returnTripId?Math.min(freeSeats(outboundId,outboundVehicle),freeSeats(returnTripId,returnVehicle)):freeSeats(outboundId,outboundVehicle);
  const matchingSeatTypes=!returnTripId||sameRoundTripSeatType(outboundVehicle?{type:outboundVehicle.type}:undefined,returnVehicle?{type:returnVehicle.type}:undefined);
  const from = route?.from ?? '', to = route?.to ?? '';
  const fromStation = from, toStation = to;
  const departTime = trip?.depart.slice(11,16) ?? '';
  const date = trip?.depart.slice(0,10) ?? today();
  const [pricing, setPricing] = useState<{key:string;selectionKey:string;value:{total:number;base:number;fee:number;feeLabel:string|null;discount:number;vouchers:BookingVoucher[]}}>();
  const [appliedVoucher, setAppliedVoucher] = useState('');

  const [saving,setSaving] = useState(false);
  const pending = useRef(false);
  const [outboundSeats,setOutboundSeats]=useState<string[]>([]),[returnSeats,setReturnSeats]=useState<string[]>([]);
  const bookingSelection={quantity,trip:outboundId,seats:outboundSeats,...(returnTripId?{returnTrip:returnTripId,returnSeats}:{})};
  const [seatWarning, setSeatWarning] = useState("");
  const [seatRefreshing,setSeatRefreshing]=useState(false);
  const seatLoadFailed=!!catalogueError;
  const seatRefreshPending=useRef(false);

  // Thông tin hành khách
  const [account, setAccount] = useState<User | null>(null);
  const [accountError, setAccountError] = useState('');
  // Editable passenger contact, pre-filled once from the signed-in account; later account reloads keep user edits.
  const [contact, setContact] = useState<BookingContact | null>(null);
  const fullName = contact?.name ?? '', phone = contact?.phone ?? '', email = contact?.email ?? '';
  const updateContact = (field: keyof BookingContact, value: string) => setContact(previous => ({ ...(previous ?? { name: '', phone: '', email: '' }), [field]: value }));
  useEffect(() => {
    const controller = new AbortController();
    async function loadAccount() {
      try {
        const response = await fetch('/api/auth/me', { cache: 'no-store', signal: controller.signal });
        const result = await readJson<{ user?: User | null; message?: string }>(response, 'Không thể tải thông tin tài khoản.');
        if (!response.ok) throw Error(result.message ?? 'Không thể tải thông tin tài khoản.');
        if (!result.user) { router.replace('/login?next=' + encodeURIComponent(bookingPath)); return; }
        const user = result.user;
        setAccount(user); setAccountError('');
        setContact(previous => previous ?? { name: user.name ?? '', phone: user.phone ?? '', email: user.email ?? '' });
      } catch (e) { if (!controller.signal.aborted) setAccountError(e instanceof Error ? e.message : 'Không thể tải thông tin tài khoản.'); }
    }
    void loadAccount();
    window.addEventListener('focus', loadAccount);
    return () => { controller.abort(); window.removeEventListener('focus', loadAccount); };
  }, [router, bookingPath]);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [formError, setFormError] = useState("");
  const [pricingError, setPricingError] = useState("");
  const [sameDayWarning, setSameDayWarning] = useState<{ conflicts: SameDayBooking[]; booking: BookingRequest } | null>(null);

  // Modal xem thông tin xe / điều khoản
  const [activeModal, setActiveModal] = useState<"busInfo" | "terms" | null>(
    null
  );

  const seatLegs = [{id:outboundId,leg:'outbound' as const,label:'Lượt đi',seats:outboundSeats},...(returnTripId?[{id:returnTripId,leg:'return' as const,label:'Lượt về',seats:returnSeats}]:[])].map(item=>{
    const journey=data.trips.find(t=>t.id===item.id);
    const journeyRoute=data.routes.find(r=>r.id===journey?.route);
    const bus=data.vehicles.find(v=>v.id===journey?.vehicle);
    const decks=bus?seatCodesByFloor(Number(bus.capacity),Number(bus.floors)):[];
    const makeSeats=(codes:string[],deck:'lower'|'upper'):SeatItem[]=>codes.map((code,i)=>({code,deck,row:Math.floor(i/3)+1,col:(i%3+1) as 1|2|3,status:data.occupied.some(o=>o.trip===item.id&&o.seat===code)?'sold':'available'}));
    return {...item,journey,journeyRoute,bus,lower:makeSeats(decks[0]??[],'lower'),upper:makeSeats(decks[1]??[],'upper')};
  });
  const modalLeg=seatLegs.find(item=>item.leg===activeLeg)??seatLegs[0];
  const modalVehicle=modalLeg.bus;
  const selectionKey = JSON.stringify([quantity,outboundSeats,returnSeats,outboundId,returnTripId]);
  const seatKey = JSON.stringify([selectionKey,appliedVoucher]);
  const selectionUnavailable=outboundSeats.some(seat=>data.occupied.some(item=>item.trip===outboundId&&item.seat===seat))||returnSeats.some(seat=>data.occupied.some(item=>item.trip===returnTripId&&item.seat===seat));
  const price = pricing?.key===seatKey&&!seatRefreshing&&!seatLoadFailed&&!selectionUnavailable&&matchingSeatTypes ? pricing.value : undefined;
  const eligibleVouchers = pricing?.selectionKey===selectionKey ? pricing.value.vouchers ?? [] : [];
  useEffect(()=>{if(outboundSeats.length!==quantity||(returnTripId&&returnSeats.length!==quantity))return;const controller=new AbortController();
    fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'quote',quantity,trip:outboundId,seats:outboundSeats,...(returnTripId?{returnTrip:returnTripId,returnSeats}:{}),voucher:appliedVoucher}),signal:controller.signal})
      .then(async r=>{if(r.status===401){router.replace('/login?next='+encodeURIComponent(bookingPath));return;}const value=await readJson<NonNullable<typeof pricing>['value']&{message?:string}>(r,'Không thể tính giá vé.');if(!r.ok)throw Error(value.message??'Không thể tính giá vé.');if(!controller.signal.aborted){setPricing({key:seatKey,selectionKey,value});setPricingError('');}})
      .catch(e=>{if(!controller.signal.aborted)setPricingError(e.message)});return()=>controller.abort();
  },[quantity,seatKey,selectionKey,outboundSeats,returnSeats,outboundId,returnTripId,bookingPath,appliedVoucher,data.occupied,router]);
  async function reloadSeats(){
    if(seatRefreshPending.current)return;
    seatRefreshPending.current=true;setSeatRefreshing(true);
    try{await refresh();}finally{seatRefreshPending.current=false;setSeatRefreshing(false);}
  }
  const handleToggleSeat = (seat: SeatItem,leg:'outbound'|'return') => {
    const selectedSeats=leg==='return'?returnSeats:outboundSeats;
    const setSelectedSeats=leg==='return'?setReturnSeats:setOutboundSeats;
    if (saving||seatRefreshPending.current||seatLoadFailed||(leg==='return'&&outboundSeats.length!==quantity)||(seat.status === "sold"&&!selectedSeats.includes(seat.code))) return;
    setSeatWarning("");
    setFormError("");
    setPricingError("");
    if (selectedSeats.includes(seat.code) || selectedSeats.length < 5) setAppliedVoucher('');

    if(selectedSeats.includes(seat.code)){
      const index=selectedSeats.indexOf(seat.code);
      setSelectedSeats(prev=>prev.filter(code=>code!==seat.code));
      if(leg==='outbound'&&returnTripId)setReturnSeats(prev=>prev.filter((_,position)=>position!==index));
      return;
    }
    const limit=quantity;
    if(selectedSeats.length>=limit){setSeatWarning(`Bạn đã chọn ${quantity} vé. Vui lòng chọn đúng ${quantity} ghế${returnTripId?' cho mỗi chiều':''}.`);return;}
    if(leg==='outbound'&&returnTripId&&returnVehicle){
      const free=seatCodesByFloor(Number(returnVehicle.capacity),Number(returnVehicle.floors)).flat().filter(code=>!data.occupied.some(item=>item.trip===returnTripId&&item.seat===code)).length;
      if(outboundSeats.length>=free){setSeatWarning(`Chuyến về chỉ còn ${free} ghế. Vui lòng chọn chuyến về khác hoặc giảm số ghế lượt đi.`);return;}
    }
    setSelectedSeats(prev=>[...prev,seat.code]);
  };

  const totalPrice = price?.base ?? 0;
  const paymentFee = price?.fee ?? 0;
  const grandTotal = price?.total ?? 0;

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if(pending.current)return;
    setFormError("");

    if (outboundSeats.length !== quantity || (returnTripId&&returnSeats.length!==quantity)) {
      setFormError(`Vui lòng chọn đủ ${quantity} ghế${returnTripId?' cho mỗi chiều':''} theo số vé đã chọn.`);
      return;
    }
    const bookingContact = { name: fullName.trim().replace(/\s+/g, ' '), phone: phone.trim(), email: email.trim().toLowerCase() };
    if (!bookingContact.name) {
      setFormError("Vui lòng nhập họ và tên người đi.");
      return;
    }
    if (bookingContact.name.length > 200) {
      setFormError("Họ và tên tối đa 200 ký tự.");
      return;
    }
    if (!/^0\d{9}$/.test(bookingContact.phone)) {
      setFormError("Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(bookingContact.email) || bookingContact.email.length > 200) {
      setFormError("Vui lòng nhập email liên hệ hợp lệ để nhận vé điện tử.");
      return;
    }
    if (!agreedTerms) {
      setFormError("Bạn cần đồng ý với điều khoản đặt vé của Funtrip.");
      return;
    }

    if(!price){setFormError('Vui lòng đợi tính giá vé.');return;}
    await submitBooking({ action: 'book', ...bookingSelection, voucher: appliedVoucher, expectedTotal: price.total, contact: bookingContact });
  };

  const submitBooking = async (booking: BookingRequest, acknowledgedTickets?: string[]) => {
    if (pending.current) return;
    pending.current=true;setSaving(true);setFormError('');
    try {
      const response=await fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ ...booking, acknowledgedTickets })});
      if(response.status===401){router.push('/login?next='+encodeURIComponent(bookingPath));return;}
      const result=await readJson<{message?:string;code?:string;conflicts?:SameDayBooking[];tickets:{id:string}[]}>(response,'Không thể đặt vé.');
      if(response.status===409 && result.code==='SAME_DAY_BOOKING' && result.conflicts?.length){setSameDayWarning({conflicts:result.conflicts,booking});return;}
      if(!response.ok)throw Error(result.message??'Không thể đặt vé.');
      setSameDayWarning(null);
      router.push('/thanh-toan?tickets='+result.tickets.map(t=>encodeURIComponent(t.id)).join(','));
    }catch(e){setSameDayWarning(null);setFormError(e instanceof Error?e.message:'Không thể đặt vé.');await refresh();}
    finally{pending.current=false;setSaving(false);}
  };

  const renderSeatButton = (seat: SeatItem,item:typeof seatLegs[number]) => {
    const selectedSeats=item.seats;
    const unitPrice=Number(item.journey?.base??0)+Number(item.journey?.fee??0);
    const isSelected = selectedSeats.includes(seat.code);
    const isSold = seat.status === "sold";

    let stateClass = styles.seatAvailable;
    if (isSold) stateClass = styles.seatSold;
    else if (isSelected) stateClass = styles.seatSelected;

    return (
      <button
        key={seat.code}
        type="button"
        disabled={saving||seatRefreshing||seatLoadFailed||(item.leg==='return'&&outboundSeats.length!==quantity)||(isSold&&!isSelected)}
        onClick={() => handleToggleSeat(seat,item.leg)}
        style={{ gridRow: seat.row, gridColumn: seat.col }}
        className={`${styles.seatItem} ${stateClass}`}
        title={
          isSold
            ? `Ghế ${seat.code} - Đã đặt${isSelected?' - Bấm để bỏ chọn':''}`
            : isSelected
            ? `Ghế ${seat.code} - Đang chọn`
            : `Ghế ${seat.code} - Còn trống (${unitPrice.toLocaleString("vi-VN")}đ)`
        }
      >
        <span className={styles.seatArmLeft} />
        <span className={styles.seatBody}>
          <span className={styles.seatCodeText}>{seat.code}</span>
          <span className={styles.seatFootrest} />
        </span>
        <span className={styles.seatArmRight} />
      </button>
    );
  };

  const seatMapPanel=(
    <div className={returnTripId?styles.roundTripSeatMaps:styles.seatMaps}>
            {seatLegs.map(item=><section key={item.leg} className={styles.cardBox} aria-label={`Sơ đồ ghế ${item.label.toLowerCase()}`}>
              <div className={styles.seatCardHeader}>
                <h2 className={styles.cardTitle}>Chọn ghế{returnTripId?` ${item.label.toLowerCase()}`:''}</h2>
                <button
                  type="button"
                  onClick={() => {setActiveLeg(item.leg);setActiveModal("busInfo");}}
                  className={styles.textLinkBlue}
                >
                  Thông tin xe
                </button>
              </div>

              {returnTripId&&<p className={styles.accountNote}>{item.journeyRoute?.from} → {item.journeyRoute?.to}<br />{item.journey?.depart.slice(11,16)} {formatVietnameseDate(item.journey?.depart.slice(0,10)??'')} · {item.id} · {item.bus?.type}</p>}
              <p>Đã chọn {item.seats.length}/{quantity} ghế{returnTripId?` ${item.label.toLowerCase()}`:''}</p>
              {item.leg==='return'&&outboundSeats.length!==quantity&&<p>Chọn đủ ghế lượt đi trước khi chọn ghế lượt về.</p>}
              <div className={`${styles.decksAndLegendGrid} ${item.upper.length?'':styles.singleDeck}`}>
                {/* Tầng dưới */}
                <div className={styles.deckColumn}>
                  <div className={styles.deckTitle}>Tầng dưới</div>
                  <div className={styles.seatMatrix}>
                    {item.lower.map(seat=>renderSeatButton(seat,item))}
                  </div>
                </div>

                {/* Tầng trên */}
                {item.upper.length>0&&<div className={styles.deckColumn}>
                  <div className={styles.deckTitle}>Tầng trên</div>
                  <div className={styles.seatMatrix}>
                    {item.upper.map(seat=>renderSeatButton(seat,item))}
                  </div>
                </div>}

                {/* Chú thích trạng thái ghế */}
                <div className={styles.legendColumn}>
                  <div className={styles.legendItem}>
                    <span
                      className={`${styles.legendBox} ${styles.legendSold}`}
                    />
                    <span>Đã đặt</span>
                  </div>
                  <div className={styles.legendItem}>
                    <span
                      className={`${styles.legendBox} ${styles.legendAvailable}`}
                    />
                    <span>Còn trống</span>
                  </div>
                  <div className={styles.legendItem}>
                    <span
                      className={`${styles.legendBox} ${styles.legendSelected}`}
                    />
                    <span>Đang chọn</span>
                  </div>
                </div>
              </div>
            </section>)}
        </div>
  );

  if(loading)return <main className="ft-public-alert" role="status">Đang tải chuyến xe...</main>;
  if(!trip)return <main className="ft-public-alert"><p>{catalogueError || 'Chuyến không tồn tại hoặc đã ngừng đặt vé.'}</p><Link href="/">Chọn chuyến khác</Link></main>;
  if(returnTripId&&!matchingSeatTypes)return <main className="ft-public-alert"><p>Chuyến về phải cùng loại ghế với chuyến đi. Vui lòng chọn lại chuyến về.</p><Link href="/">Chọn chuyến khác</Link></main>;
  return (
    <div className={styles.pageWrapper}>
      {/* HEADER XANH NAVY ĐỒNG BỘ HỆ THỐNG */}
      <header className={styles.heroHeader}>
        <CustomerTopbar />

        {/* Thanh điều hướng hiển thị tuyến đang đặt */}
        <div className={styles.routeBannerBar}>
          <button
            type="button"
            onClick={() => router.back()}
            className={styles.backBtn}
          >
            ← Quay lại
          </button>

          <div className={styles.routeBannerCenter}>
            <h1 className={styles.routeBannerTitle}>
              {from} - {to}
            </h1>
            <span className={styles.routeBannerSub}>
              {formatVietnameseDate(date)} • {departTime} ({fromStation} →{" "}
              {toStation})
            </span>
          </div>

          <div className={styles.routeBannerSpacer} />
        </div>
      </header>

      {/* NỘI DUNG CHÍNH 2 CỘT */}
      <main className={styles.mainContainer}>
        <div className={styles.quantityControl}>
          <label htmlFor="booking-ticket-count">Số vé</label>
          <select id="booking-ticket-count" value={quantity<=availableQuantity?quantity:0} disabled={saving||seatRefreshing||availableQuantity===0} onChange={event=>{const params=new URLSearchParams(searchParams.toString());params.set('count',event.target.value);router.replace('/dat-ve?'+params.toString(),{scroll:false});}}>
            {quantity>availableQuantity&&<option value={0}>{availableQuantity?'Chọn lại số vé':'Hết ghế trống'}</option>}
            {Array.from({length:availableQuantity},(_,index)=>index+1).map(count=><option key={count} value={count}>{count}</option>)}
          </select>
          <span>Còn {availableQuantity} ghế trống{returnTripId?' cho mỗi chiều':''}</span>
        </div>
              {(seatWarning||selectionUnavailable) && (
                <div className={styles.warningBanner}>{seatWarning||'Một số ghế vừa được đặt. Vui lòng bỏ chọn ghế đó và chọn ghế còn trống.'}</div>
              )}
              {seatRefreshing&&<p role="status">Đang tải sơ đồ ghế...</p>}
              {seatLoadFailed&&<div className={styles.warningBanner} role="alert">Không tải được sơ đồ ghế mới. <button type="button" onClick={()=>void reloadSeats()}>Thử lại</button></div>}

        {returnTripId&&seatMapPanel}
        <div className={styles.bookingGrid}>
          <div className={styles.leftColumn}>
            {!returnTripId&&seatMapPanel}
            {/* KHỐI 2: THÔNG TIN KHÁCH HÀNG */}
            <section className={styles.cardBox}>
              <div className={styles.customerCardHeader}>
                <h2 className={styles.cardTitle}>Thông tin khách hàng</h2>
                <button
                  type="button"
                  onClick={() => setActiveModal("terms")}
                  className={styles.termsHighlightLink}
                >
                  ĐIỀU KHOẢN &amp; LƯU Ý
                </button>
              </div>

              <p className={styles.accountNote}>Thông tin được điền sẵn từ tài khoản. Bạn có thể sửa để đặt vé cho người đi khác; vé điện tử sẽ gửi đến email liên hệ.</p>
              {(formError || pricingError || accountError) && (
                <div className={styles.errorAlert} role="alert">{formError || pricingError || accountError}</div>
              )}

              <form onSubmit={handleConfirmBooking} className={styles.customerForm}>
                <div className={styles.formRowTwoCols}>
                  <div className={styles.fieldGroup}>
                    <label htmlFor="booking-name" className={styles.fieldLabel}>
                      Họ và tên <span className={styles.requiredStar}>*</span>
                    </label>
                    <input
                      id="booking-name"
                      type="text"
                      required
                      maxLength={200}
                      autoComplete="name"
                      placeholder={account ? "Nhập họ và tên người đi" : "Đang tải thông tin…"}
                      value={fullName}
                      onChange={event => updateContact('name', event.target.value)}
                      className={styles.textInput}
                    />
                  </div>

                  <div className={styles.fieldGroup}>
                    <label htmlFor="booking-phone" className={styles.fieldLabel}>
                      Số điện thoại <span className={styles.requiredStar}>*</span>
                    </label>
                    <input
                      id="booking-phone"
                      type="tel"
                      required
                      inputMode="numeric"
                      maxLength={10}
                      pattern="0[0-9]{9}"
                      title="10 chữ số, bắt đầu bằng 0"
                      autoComplete="tel"
                      placeholder={account ? "VD: 0901234567" : "Đang tải thông tin…"}
                      value={phone}
                      onChange={event => updateContact('phone', event.target.value.replace(/\D/g, '').slice(0, 10))}
                      className={styles.textInput}
                    />
                  </div>
                </div>

                <div className={styles.formRowTwoCols}>
                  <div className={styles.fieldGroup}>
                    <label htmlFor="booking-email" className={styles.fieldLabel}>
                      Email liên hệ <span className={styles.requiredStar}>*</span>
                    </label>
                    <input
                      id="booking-email"
                      type="email"
                      required
                      maxLength={200}
                      autoComplete="email"
                      placeholder={account ? "Nhập email nhận vé" : "Đang tải thông tin…"}
                      value={email}
                      onChange={event => updateContact('email', event.target.value)}
                      className={styles.textInput}
                    />
                  </div>

                  <div className={styles.fieldGroup}>
                    <label className={styles.fieldLabel}>Điểm đi</label>
                    <input className={styles.textInput} value={from} readOnly />
                  </div>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel}>Điểm đến</label>
                  <input className={styles.textInput} value={to} readOnly />
                </div>

                <fieldset className={styles.vouchers} disabled={saving}>
                  <legend>Mã giảm giá</legend>
                  {!outboundSeats.length ? <p>Chọn ghế để xem các mã giảm giá phù hợp.</p>
                    : eligibleVouchers.length ? <>
                      <p>Chọn một mã để áp dụng cho các vé đã chọn.</p>
                      <div className={styles.voucherList}>{eligibleVouchers.map(voucher => <label key={voucher.code} className={styles.voucherOption} data-selected={appliedVoucher===voucher.code}>
                        <input type="checkbox" checked={appliedVoucher===voucher.code} onChange={() => { setAppliedVoucher(appliedVoucher===voucher.code ? '' : voucher.code); setPricingError(''); setFormError(''); }} />
                        <span><strong>{voucher.code}</strong><b>Tiết kiệm {voucher.discount.toLocaleString('vi-VN')}đ</b>
                          <small>{voucher.kind==='Phần trăm' ? `Giảm ${voucher.value}%` : `Giảm ${voucher.value.toLocaleString('vi-VN')}đ mỗi vé`}{voucher.minimum>0 && ` · Vé từ ${voucher.minimum.toLocaleString('vi-VN')}đ`}</small>
                          {voucher.terms && <small>{voucher.terms}</small>}
                        </span>
                      </label>)}</div>
                    </> : <p role="status">{price || pricingError ? 'Chưa có mã giảm giá phù hợp với các ghế đã chọn.' : 'Đang tìm mã giảm giá phù hợp…'}</p>}
                </fieldset>

                <label className={styles.termsCheckboxRow}>
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => { setAgreedTerms(e.target.checked); setFormError(""); }}
                    className={styles.checkboxInput}
                  />
                  <span>
                    Chấp nhận{" "}
                    <button
                      type="button"
                      onClick={() => setActiveModal("terms")}
                      className={styles.inlineTermsBtn}
                    >
                      điều khoản đặt vé
                    </button>{" "}
                    &amp; chính sách bảo mật thông tin của Funtrip.
                  </span>
                </label>

                <div className={styles.submitBar}>
                  <div className={styles.submitTotalPreview}>
                    <span>Tổng thanh toán:</span>
                    <strong>{grandTotal.toLocaleString("vi-VN")}đ</strong>
                  </div>

                  <button type="submit" disabled={saving || !account || !!accountError || !price || quantity>availableQuantity || outboundSeats.length!==quantity || (!!returnTripId&&returnSeats.length!==quantity)} className={styles.paySubmitBtn}>
                    {saving ? 'Đang đặt vé...' : 'Thanh toán'}
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* CỘT PHẢI: THÔNG TIN CHUYẾN ĐI & CHI TIẾT GIÁ */}
          <aside className={styles.rightColumn}>
            {seatLegs.map(item=><div className={styles.summaryCard} key={item.leg}>
              <h3 className={styles.summaryTitle}>{returnTripId?item.label:'Thông tin chuyến đi'}</h3>
              <div className={styles.summaryList}>
                <div className={styles.summaryRow}><span className={styles.summaryLabel}>Tuyến xe</span><span className={styles.summaryValue}>{item.journeyRoute?.from} → {item.journeyRoute?.to}</span></div>
                <div className={styles.summaryRow}><span className={styles.summaryLabel}>Thời gian xuất bến</span><span className={styles.summaryValueGreen}>{item.journey?.depart.slice(11,16)} {formatVietnameseDate(item.journey?.depart.slice(0,10)??'')}</span></div>
                <div className={styles.summaryRow}><span className={styles.summaryLabel}>Số lượng ghế</span><span className={styles.summaryValue}>{item.seats.length} Ghế</span></div>
                <div className={styles.summaryRow}><span className={styles.summaryLabel}>Số ghế</span><span className={styles.summaryValueSeats}>{item.seats.join(', ')||'Chưa chọn'}</span></div>
              </div>
            </div>)}

            {/* Card 2: Chi tiết giá */}
            <div className={styles.summaryCard}>
              <div className={styles.priceHeader}>
                <h3 className={styles.summaryTitle}>Chi tiết giá</h3>
                <span
                  className={styles.infoCircleIcon}
                  title="Giá vé đã bao gồm bảo hiểm hành khách và thuế GTGT"
                >
                  i
                </span>
              </div>

              <div className={styles.summaryList}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Giá cơ sở</span>
                  <span className={styles.summaryValueHighlight}>
                    {totalPrice.toLocaleString("vi-VN")}đ
                  </span>
                </div>

                {paymentFee>0 && <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Phụ thu{price?.feeLabel && ` (${price.feeLabel})`}</span>
                  <span className={styles.summaryValue}>
                    {paymentFee.toLocaleString("vi-VN")}đ
                  </span>
                </div>}

                <div className={styles.priceDivider} />

                {!!price?.discount && <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Giảm giá{appliedVoucher && ` (${appliedVoucher})`}</span>
                  <span className={styles.summaryValueGreen}>-{price.discount.toLocaleString('vi-VN')}đ</span>
                </div>}

                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabelBold}>Tổng tiền</span>
                  <span className={styles.grandTotalValue}>
                    {grandTotal.toLocaleString("vi-VN")}đ
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {sameDayWarning && <SameDayBookingDialog conflicts={sameDayWarning.conflicts} busy={saving}
        onBack={() => setSameDayWarning(null)}
        onContinue={() => void submitBooking(sameDayWarning.booking, sameDayWarning.conflicts.flatMap(conflict => conflict.tickets))} />}

      {/* MODAL THÔNG TIN XE / ĐIỀU KHOẢN */}
      {activeModal && (
        <div
          className={styles.modalBackdrop}
          onClick={() => setActiveModal(null)}
        >
          <div
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
          >
            {activeModal === "busInfo" && (
              <>
                <h3 className={styles.modalTitle}>
                  Thông tin phương tiện &amp; Lộ trình
                </h3>
                <ul className={styles.modalList}>
                  <li>
                    <strong>Dòng xe:</strong> {modalVehicle?.type} · {modalVehicle?.capacity} chỗ · {modalVehicle?.floors} tầng
                  </li>
                  <li>
                    <strong>Tiện ích trên xe:</strong> Wi-Fi tốc độ cao, cổng sạc
                    USB từng khoang, chăn đắp, nước suối &amp; khăn lạnh miễn phí.
                  </li>
                  <li>
                    <strong>Giờ xuất bến:</strong> {modalLeg.journey?.depart.slice(11,16)} tại{" "}
                    {modalLeg.journeyRoute?.from}
                  </li>
                  <li>
                    <strong>Giờ đến dự kiến:</strong> {modalLeg.journey?.arrive.slice(11,16)} tại{" "}
                    {modalLeg.journeyRoute?.to}
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className={styles.modalCloseBtn}
                >
                  Đóng
                </button>
              </>
            )}

            {activeModal === "terms" && (
              <>
                <h3 className={styles.modalTitle}>
                  Điều khoản &amp; Lưu ý khi đi xe Funtrip
                </h3>
                <ul className={styles.modalList}>
                  <li>
                    Quý khách vui lòng có mặt tại bến xuất phát trước giờ xe chạy ít
                    nhất <strong>15 phút</strong>.
                  </li>
                  <li>
                    Hành lý xách tay miễn cước tối đa <strong>20kg</strong>; không
                    mang theo hàng cấm hoặc chất dễ cháy nổ.
                  </li>
                  <li>
                    Đổi/hủy vé trực tuyến trước giờ khởi hành ít nhất{" "}
                    <strong>{CHANGE_LOCK_HOURS} tiếng</strong>. Hủy: phí 10% (còn ≥ 24 tiếng) hoặc 30% (còn {CHANGE_LOCK_HOURS} – dưới 24 tiếng) trên số tiền đã trả.
                    Đổi (tối đa 1 lần): miễn phí (còn ≥ 24 tiếng) hoặc phí 10% (còn {CHANGE_LOCK_HOURS} – dưới 24 tiếng), cộng chênh lệch giá vé.
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className={styles.modalCloseBtn}
                >
                  Đã hiểu
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SeatBookingRoute(){
  const params=useSearchParams();
  return <SeatBookingContent key={JSON.stringify([params.get('tripId'),params.get('returnTripId'),params.get('count')])}/>;
}

export default function SeatBookingPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: "80px 16px", textAlign: "center" }}>
          Đang tải sơ đồ ghế chuyến xe...
        </div>
      }
    >
      <SeatBookingRoute />
    </Suspense>
  );
}
