"use client";
import { REFUND_NOTICE_HOURS } from '@/lib/refund-policy';
import {CustomerTopbar} from "../../_components/CustomerHeader";


import React, { useState, useMemo, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useCatalogue, today } from '../useCatalogue';
import { seatCodesByFloor } from '../../admin/_lib/operations';
import styles from "./datVe.module.css";
import type { User } from '@/server/auth';
import type { SameDayBooking } from '@/lib/booking-warning';
import type { BookingVoucher } from '@/lib/booking-vouchers';
import SameDayBookingDialog from './SameDayBookingDialog';
import {sameRoundTripVehicle} from '@/lib/round-trip';


interface SeatItem {
  code: string;
  deck: "lower" | "upper";
  row: number;
  col: 1 | 2 | 3; // 1: dãy trái, 2: dãy giữa, 3: dãy phải
  status: "sold" | "available";
}

type BookingRequest = { action: 'book'; trip: string; seats: string[]; returnTrip?:string;returnSeats?:string[];voucher: string; expectedTotal: number };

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
  const bookingPath='/dat-ve?'+new URLSearchParams({tripId:outboundId,...(returnTripId?{returnTripId}:{})}).toString();
  const [activeLeg,setActiveLeg]=useState<'outbound'|'return'>('outbound');
  const tripId = activeLeg==='return'&&returnTripId?returnTripId:outboundId;
  const trip = data.trips.find(t=>t.id===tripId);
  const route = data.routes.find(r=>r.id===trip?.route);
  const vehicle = data.vehicles.find(v=>v.id===trip?.vehicle);
  const outboundTrip=data.trips.find(t=>t.id===outboundId),returnTrip=data.trips.find(t=>t.id===returnTripId);
  const outboundVehicle=data.vehicles.find(v=>v.id===outboundTrip?.vehicle),returnVehicle=data.vehicles.find(v=>v.id===returnTrip?.vehicle);
  const matchingVehicles=!returnTripId||sameRoundTripVehicle(outboundVehicle?{type:outboundVehicle.type,capacity:outboundVehicle.capacity,floors:outboundVehicle.floors}:undefined,returnVehicle?{type:returnVehicle.type,capacity:returnVehicle.capacity,floors:returnVehicle.floors}:undefined);
  const from = route?.from ?? '', to = route?.to ?? '';
  const fromStation = from, toStation = to;
  const departTime = trip?.depart.slice(11,16) ?? '', arriveTime = trip?.arrive.slice(11,16) ?? '';
  const date = trip?.depart.slice(0,10) ?? today();
  const busLabel = vehicle?.type ?? '';
  const unitPrice = Number(trip?.base ?? 0) + Number(trip?.fee ?? 0);
  const [pricing, setPricing] = useState<{key:string;selectionKey:string;value:{total:number;base:number;fee:number;feeLabel:string|null;discount:number;vouchers:BookingVoucher[]}}>();
  const [appliedVoucher, setAppliedVoucher] = useState('');

  const [saving,setSaving] = useState(false);
  const pending = useRef(false);
  const [outboundSeats,setOutboundSeats]=useState<string[]>([]),[returnSeats,setReturnSeats]=useState<string[]>([]);
  const selectedSeats=activeLeg==='return'?returnSeats:outboundSeats;
  const setSelectedSeats=activeLeg==='return'?setReturnSeats:setOutboundSeats;
  const bookingSelection={trip:outboundId,seats:outboundSeats,...(returnTripId?{returnTrip:returnTripId,returnSeats}:{})};
  const [seatWarning, setSeatWarning] = useState("");
  const [seatRefreshing,setSeatRefreshing]=useState(false),[seatLoadFailed,setSeatLoadFailed]=useState(false);
  const seatRefreshPending=useRef(false);

  // Thông tin hành khách
  const [account, setAccount] = useState<User | null>(null);
  const [accountError, setAccountError] = useState('');
  const fullName = account?.name ?? '', phone = account?.phone ?? '', email = account?.email ?? '';
  const hasEmail = /^\S+@\S+\.\S+$/.test(email);
  useEffect(() => {
    const controller = new AbortController();
    async function loadAccount() {
      try {
        const response = await fetch('/api/auth/me', { cache: 'no-store', signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw Error(result.message ?? 'Không thể tải thông tin tài khoản.');
        if (!result.user) { router.replace('/login?next=' + encodeURIComponent(bookingPath)); return; }
        setAccount(result.user); setAccountError('');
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

  const availableSet = useMemo(() => new Set((vehicle ? seatCodesByFloor(Number(vehicle.capacity),Number(vehicle.floors)).flat() : []).filter(code=>!data.occupied.some(o=>o.trip===tripId&&o.seat===code))), [vehicle,data.occupied,tripId]);
  const decks = vehicle ? seatCodesByFloor(Number(vehicle.capacity),Number(vehicle.floors)) : [];
  const makeSeats = (codes:string[],deck:'lower'|'upper'):SeatItem[] => codes.map((code,i)=>({code,deck,row:Math.floor(i/3)+1,col:(i%3+1) as 1|2|3,status:availableSet.has(code)?'available':'sold'}));
  const lowerDeckSeats = makeSeats(decks[0]??[],'lower');
  const upperDeckSeats = makeSeats(decks[1]??[],'upper');
  const selectionKey = JSON.stringify([outboundSeats,returnSeats,outboundId,returnTripId]);
  const seatKey = JSON.stringify([selectionKey,appliedVoucher]);
  const selectionUnavailable=outboundSeats.some(seat=>data.occupied.some(item=>item.trip===outboundId&&item.seat===seat))||returnSeats.some(seat=>data.occupied.some(item=>item.trip===returnTripId&&item.seat===seat));
  const price = pricing?.key===seatKey&&!seatRefreshing&&!seatLoadFailed&&!selectionUnavailable&&matchingVehicles ? pricing.value : undefined;
  const eligibleVouchers = pricing?.selectionKey===selectionKey ? pricing.value.vouchers ?? [] : [];
  useEffect(()=>{if(!outboundSeats.length||(returnTripId&&returnSeats.length!==outboundSeats.length))return;const controller=new AbortController();
    fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'quote',trip:outboundId,seats:outboundSeats,...(returnTripId?{returnTrip:returnTripId,returnSeats}:{}),voucher:appliedVoucher}),signal:controller.signal})
      .then(async r=>{const value=await r.json();if(r.status===401){router.replace('/login?next='+encodeURIComponent(bookingPath));return;}if(!r.ok)throw Error(value.message);if(!controller.signal.aborted){setPricing({key:seatKey,selectionKey,value});setPricingError('');}})
      .catch(e=>{if(!controller.signal.aborted)setPricingError(e.message)});return()=>controller.abort();
  },[seatKey,selectionKey,outboundSeats,returnSeats,outboundId,returnTripId,bookingPath,appliedVoucher,data.occupied,router]);
  async function reloadSeats(){
    if(seatRefreshPending.current)return;
    seatRefreshPending.current=true;setSeatRefreshing(true);setSeatLoadFailed(false);
    try{setSeatLoadFailed(!await refresh());}finally{seatRefreshPending.current=false;setSeatRefreshing(false);}
  }
  function changeLeg(leg:'outbound'|'return'){
    if(saving||seatRefreshPending.current||(leg==='return'&&!outboundSeats.length))return;
    setActiveLeg(leg);setSeatWarning('');void reloadSeats();
  }
  const handleToggleSeat = (seat: SeatItem) => {
    if (saving||seatRefreshPending.current||seatLoadFailed||(seat.status === "sold"&&!selectedSeats.includes(seat.code))) return;
    setSeatWarning("");
    setFormError("");
    setPricingError("");
    if (selectedSeats.includes(seat.code) || selectedSeats.length < 5) setAppliedVoucher('');

    if(selectedSeats.includes(seat.code)){
      const index=selectedSeats.indexOf(seat.code);
      setSelectedSeats(prev=>prev.filter(code=>code!==seat.code));
      if(activeLeg==='outbound'&&returnTripId)setReturnSeats(prev=>prev.filter((_,position)=>position!==index));
      return;
    }
    const limit=activeLeg==='return'&&returnTripId?outboundSeats.length:5;
    if(selectedSeats.length>=limit){setSeatWarning(activeLeg==='return'?`Lượt về cần chọn đúng ${outboundSeats.length} ghế như lượt đi.`:'Mỗi lượt được chọn tối đa 5 ghế.');return;}
    if(activeLeg==='outbound'&&returnTripId&&returnVehicle){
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

    if (outboundSeats.length === 0 || (returnTripId&&returnSeats.length!==outboundSeats.length)) {
      setFormError(returnTripId?'Chọn cùng số ghế cho lượt đi và lượt về.':'Vui lòng chọn ít nhất 1 vị trí ghế trên sơ đồ xe.');
      return;
    }
    if (!fullName.trim()) {
      setFormError("Vui lòng cập nhật họ và tên trong Thông tin cá nhân.");
      return;
    }
    if (!/^0\d{9}$/.test(phone.trim())) {
      setFormError("Vui lòng cập nhật số điện thoại hợp lệ trong Thông tin cá nhân.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setFormError("Vui lòng cập nhật email trong Thông tin cá nhân.");
      return;
    }
    if (!agreedTerms) {
      setFormError("Bạn cần đồng ý với điều khoản đặt vé của Funtrip.");
      return;
    }

    if(!price){setFormError('Vui lòng đợi tính giá vé.');return;}
    await submitBooking({ action: 'book', ...bookingSelection, voucher: appliedVoucher, expectedTotal: price.total });
  };

  const submitBooking = async (booking: BookingRequest, acknowledgedTickets?: string[]) => {
    if (pending.current) return;
    pending.current=true;setSaving(true);setFormError('');
    try {
      const response=await fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ ...booking, acknowledgedTickets })});
      const result=await response.json();
      if(response.status===401){router.push('/login?next='+encodeURIComponent(bookingPath));return;}
      if(response.status===409 && result.code==='SAME_DAY_BOOKING' && result.conflicts?.length){setSameDayWarning({conflicts:result.conflicts,booking});return;}
      if(!response.ok)throw Error(result.message);
      setSameDayWarning(null);
      router.push('/thanh-toan?tickets='+result.tickets.map((t:{id:string})=>encodeURIComponent(t.id)).join(','));
    }catch(e){setSameDayWarning(null);setFormError(e instanceof Error?e.message:'Không thể đặt vé.');await refresh();}
    finally{pending.current=false;setSaving(false);}
  };

  const renderSeatButton = (seat: SeatItem) => {
    const isSelected = selectedSeats.includes(seat.code);
    const isSold = seat.status === "sold";

    let stateClass = styles.seatAvailable;
    if (isSold) stateClass = styles.seatSold;
    else if (isSelected) stateClass = styles.seatSelected;

    return (
      <button
        key={seat.code}
        type="button"
        disabled={saving||seatRefreshing||seatLoadFailed||(isSold&&!isSelected)}
        onClick={() => handleToggleSeat(seat)}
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

  if(loading)return <main className="ft-public-alert" role="status">Đang tải chuyến xe...</main>;
  if(!trip)return <main className="ft-public-alert"><p>{catalogueError || 'Chuyến không tồn tại hoặc đã ngừng đặt vé.'}</p><Link href="/">Chọn chuyến khác</Link></main>;
  if(returnTripId&&!matchingVehicles)return <main className="ft-public-alert"><p>Chuyến về phải cùng loại xe, số ghế và số tầng với chuyến đi. Vui lòng chọn lại chuyến về.</p><Link href="/">Chọn chuyến khác</Link></main>;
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
        {returnTripId&&<div className={styles.journeySelector} role="group" aria-label="Chọn ghế khứ hồi">
          {[{id:outboundId,label:'Lượt đi',leg:'outbound' as const,seats:outboundSeats},{id:returnTripId,label:'Lượt về',leg:'return' as const,seats:returnSeats}].map(item=>{
           const journey=data.trips.find(t=>t.id===item.id),journeyRoute=data.routes.find(r=>r.id===journey?.route);
           return <button type="button" key={item.leg} aria-pressed={activeLeg===item.leg} disabled={saving||seatRefreshing||(item.leg==='return'&&!outboundSeats.length)} onClick={()=>changeLeg(item.leg)}>
             <strong>{item.label}: {journeyRoute?.from} → {journeyRoute?.to}</strong>
             <span>{journey?.depart.slice(11,16)} {formatVietnameseDate(journey?.depart.slice(0,10)??'')} · Ghế: {item.seats.join(', ')||'Chưa chọn'}</span>
             <span>{item.leg==='return'?`Đã chọn ${returnSeats.length}/${outboundSeats.length} ghế theo lượt đi`:`Đã chọn ${outboundSeats.length} ghế`}</span>
           </button>;
          })}
          <p>Lượt về tự theo số ghế lượt đi. Chọn vị trí còn trống trên sơ đồ của từng chuyến; vị trí hai chiều có thể khác nhau. Mỗi vé khứ hồi dùng chung một QR cho cả hai lượt.</p>
        </div>}
        <div className={styles.bookingGrid}>
          {/* CỘT TRÁI: CHỌN GHẾ & THÔNG TIN KHÁCH HÀNG */}
          <div className={styles.leftColumn}>
            {/* KHỐI 1: SƠ ĐỒ CHỌN GHẾ */}
            <section className={styles.cardBox}>
              <div className={styles.seatCardHeader}>
                <h2 className={styles.cardTitle}>Chọn ghế{returnTripId?(activeLeg==='return'?' lượt về':' lượt đi'):''}</h2>
                <button
                  type="button"
                  onClick={() => setActiveModal("busInfo")}
                  className={styles.textLinkBlue}
                >
                  Thông tin xe
                </button>
              </div>

              {(seatWarning||selectionUnavailable) && (
                <div className={styles.warningBanner}>{seatWarning||'Một số ghế vừa được đặt. Vui lòng bỏ chọn ghế đó và chọn ghế còn trống.'}</div>
              )}
              {seatRefreshing&&<p role="status">Đang tải sơ đồ ghế của chuyến {tripId}...</p>}
              {seatLoadFailed&&<div className={styles.warningBanner} role="alert">Không tải được sơ đồ ghế mới. <button type="button" onClick={()=>void reloadSeats()}>Thử lại</button></div>}

              <div className={`${styles.decksAndLegendGrid} ${upperDeckSeats.length?'':styles.singleDeck}`}>
                {/* Tầng dưới */}
                <div className={styles.deckColumn}>
                  <div className={styles.deckTitle}>Tầng dưới</div>
                  <div className={styles.seatMatrix}>
                    {lowerDeckSeats.map(renderSeatButton)}
                  </div>
                </div>

                {/* Tầng trên */}
                {upperDeckSeats.length>0&&<div className={styles.deckColumn}>
                  <div className={styles.deckTitle}>Tầng trên</div>
                  <div className={styles.seatMatrix}>
                    {upperDeckSeats.map(renderSeatButton)}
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
            </section>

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

              <p className={styles.accountNote}>Thông tin lấy từ tài khoản. <Link href="/thong-tin-ca-nhan" prefetch={false}>Chỉnh sửa thông tin cá nhân</Link></p>
              {account && !hasEmail && <p className={styles.errorAlert} role="alert">Email là bắt buộc để đặt vé. <Link href="/thong-tin-ca-nhan" prefetch={false}>Bổ sung email trong Thông tin cá nhân</Link></p>}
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
                      readOnly
                      placeholder={account ? "Chưa cập nhật" : "Đang tải thông tin…"}
                      value={fullName}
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
                      readOnly
                      placeholder={account ? "Chưa cập nhật" : "Đang tải thông tin…"}
                      value={phone}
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
                      readOnly
                      placeholder={account ? "Chưa cập nhật" : "Đang tải thông tin…"}
                      value={email}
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
                  {!selectedSeats.length ? <p>Chọn ghế để xem các mã giảm giá phù hợp.</p>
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

                  <button type="submit" disabled={saving || !account || !hasEmail || !!accountError || !price || !selectedSeats.length} className={styles.paySubmitBtn}>
                    {saving ? 'Đang đặt vé...' : 'Thanh toán'}
                  </button>
                </div>
              </form>
            </section>
          </div>

          {/* CỘT PHẢI: THÔNG TIN CHUYẾN ĐI & CHI TIẾT GIÁ */}
          <aside className={styles.rightColumn}>
            {/* Card 1: Thông tin chuyến đi */}
            <div className={styles.summaryCard}>
              <div className={styles.summaryHeader}>
                <h3 className={styles.summaryTitle}>Thông tin chuyến đi</h3>
                <button
                  type="button"
                  onClick={() => setActiveModal("busInfo")}
                  className={styles.detailOrangeLink}
                >
                  Chi tiết
                </button>
              </div>

              <div className={styles.summaryList}>
                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Tuyến xe</span>
                  <span className={styles.summaryValue}>
                    {from} - {toStation}
                  </span>
                </div>

                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Thời gian xuất bến</span>
                  <span className={styles.summaryValueGreen}>
                    {departTime} {formatVietnameseDate(date)}
                  </span>
                </div>

                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Số lượng ghế</span>
                  <span className={styles.summaryValue}>
                    {selectedSeats.length} Ghế
                  </span>
                </div>

                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>Số ghế</span>
                  <span className={styles.summaryValueSeats}>
                    {selectedSeats.length > 0
                      ? selectedSeats.join(", ")
                      : "Chưa chọn"}
                  </span>
                </div>

                <div className={styles.summaryRow}>
                  <span className={styles.summaryLabel}>{returnTripId?'Giá cơ sở cả hai chiều':'Giá cơ sở lượt đi'}</span>
                  <span className={styles.summaryValueGreen}>
                    {totalPrice.toLocaleString("vi-VN")}đ
                  </span>
                </div>
              </div>
            </div>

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
                    <strong>Dòng xe:</strong> {busLabel} · {vehicle?.capacity} chỗ · {vehicle?.floors} tầng
                  </li>
                  <li>
                    <strong>Tiện ích trên xe:</strong> Wi-Fi tốc độ cao, cổng sạc
                    USB từng khoang, chăn đắp, nước suối &amp; khăn lạnh miễn phí.
                  </li>
                  <li>
                    <strong>Giờ xuất bến:</strong> {departTime} tại{" "}
                    {fromStation}
                  </li>
                  <li>
                    <strong>Giờ đến dự kiến:</strong> {arriveTime} tại{" "}
                    {toStation}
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
                    Hỗ trợ đổi/hủy vé trực tuyến trước giờ khởi hành{" "}
                    <strong>{REFUND_NOTICE_HOURS} tiếng</strong>.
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
  return <SeatBookingContent key={JSON.stringify([params.get('tripId'),params.get('returnTripId')])}/>;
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
