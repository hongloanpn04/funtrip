"use client";
import { bookingQuantity, MAX_SEATS_PER_BOOKING } from '@/lib/booking-quantity';
import { CHANGE_LOCK_HOURS } from '@/lib/ticket-change-policy';
import {CustomerTopbar} from "../../_components/CustomerHeader";


import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useCatalogue, today } from '../useCatalogue';
import { seatCodesByFloor, type Row } from '../../admin/_lib/operations';
import styles from "./datVe.module.css";
import type { User } from '@/server/auth';
import type { SameDayBooking } from '@/lib/booking-warning';
import type { BookingVoucher } from '@/lib/booking-vouchers';
import SameDayBookingDialog from './SameDayBookingDialog';
import {sameRoundTripSeatType} from '@/lib/round-trip';
import { readJson } from '@/lib/read-json';


// Một ghế trên sơ đồ.
interface SeatItem {
  code: string;
  deck: "lower" | "upper";
  gridRow: number;
  gridColumn: string; // vị trí trong lưới 5 cột (xem seatPosition)
  status: "sold" | "available";
}

type Leg = 'outbound' | 'return'; // lượt đi / lượt về

// Dữ liệu gửi lên khi đặt vé.
interface BookingRequest {
  action: 'book';
  quantity: number;
  trip: string;
  seats: string[];
  returnTrip?: string;
  returnSeats?: string[];
  voucher: string;
  expectedTotal: number; // tổng tiền đang hiển thị, để server kiểm tra lại
}

// Giá vé server tính cho các ghế đã chọn.
interface PriceQuote {
  total: number;
  base: number;              // giá cơ sở
  fee: number;               // phụ thu
  feeLabel: string | null;
  discount: number;
  vouchers: BookingVoucher[]; // các mã giảm giá dùng được
}

interface PriceQuoteResponse extends PriceQuote {
  message?: string;
}

// Giá đã tính, kèm "khóa" cho biết nó ứng với lựa chọn ghế + mã giảm giá nào.
interface PricingState {
  key: string;          // ghế + mã giảm giá
  selectionKey: string; // chỉ ghế
  value: PriceQuote;
}

// Kết quả đặt vé từ server.
interface BookingResponse {
  message?: string;
  code?: string;
  conflicts?: SameDayBooking[];
  tickets: { id: string }[];
}

// Cảnh báo đã có vé cùng ngày, kèm yêu cầu đặt vé đang chờ khách xác nhận.
interface SameDayWarning {
  conflicts: SameDayBooking[];
  booking: BookingRequest;
}

// Một lượt cần chọn ghế.
interface LegInput {
  id: string;
  leg: Leg;
  label: string;
  seats: string[];
}

// Một lượt (đi hoặc về) cùng sơ đồ ghế để hiển thị.
interface SeatLeg {
  id: string;              // mã chuyến
  leg: Leg;
  label: string;           // 'Lượt đi' / 'Lượt về'
  seats: string[];         // ghế đã chọn
  journey?: Row & { base: number; fee: number }; // chuyến xe
  journeyRoute?: Row;      // tuyến
  bus?: Row;               // xe
  lower: SeatItem[];       // ghế tầng dưới
  upper: SeatItem[];       // ghế tầng trên
}

interface OccupiedSeat {
  trip: string;
  seat: string;
}

// Đổi 'YYYY-MM-DD' thành 'DD/MM/YYYY' (trống thì '—').
function formatVietnameseDate(dateStr: string): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// Ghế đã có người đặt trên chuyến này chưa.
function isSeatTaken(occupied: OccupiedSeat[], tripId: string, seat: string) {
  return occupied.some(item => item.trip === tripId && item.seat === seat);
}

// Số ghế còn trống của một chuyến (không có xe thì 0).
function countFreeSeats(occupied: OccupiedSeat[], tripId: string, vehicle: Row | undefined) {
  if (!vehicle) return 0;
  let free = 0;
  for (const seat of seatCodesByFloor(Number(vehicle.capacity), Number(vehicle.floors)).flat()) {
    if (!isSeatTaken(occupied, tripId, seat)) {
      free += 1;
    }
  }
  return free;
}

// Vị trí của ghế thứ index (từ 0) trên lưới 5 cột của một tầng.
// Cột 1, 3, 5 là ba dãy ghế; cột 2, 4 là lối đi (chỉ có ghế ở hàng cuối xe 40 chỗ).
// count = số ghế của tầng; twoDecks = xe 2 tầng (các sơ đồ riêng chỉ áp dụng cho xe 2 tầng).
function seatPosition(index: number, count: number, twoDecks: boolean): { gridRow: number; gridColumn: string } {
  // Xe 24 chỗ (cabin đôi): 2 dãy x 6 hàng, mỗi cabin rộng 2 cột, lối đi ở cột 3.
  if (twoDecks && count === 12) {
    return { gridRow: Math.floor(index / 2) + 1, gridColumn: index % 2 === 0 ? '1 / span 2' : '4 / span 2' };
  }
  // Xe 40 chỗ: hàng thứ 6 gồm 5 ghế liền nhau.
  if (twoDecks && count === 20 && index >= 15) {
    return { gridRow: 6, gridColumn: String(index - 14) };
  }
  // Xe 34 chỗ: hàng thứ 6 gồm 2 ghế hai bên, bỏ trống giữa.
  if (twoDecks && count === 17 && index >= 15) {
    return { gridRow: 6, gridColumn: index === 15 ? '1' : '5' };
  }
  // Các hàng còn lại: 3 dãy trái - giữa - phải.
  return { gridRow: Math.floor(index / 3) + 1, gridColumn: String(index % 3 * 2 + 1) };
}

// Tạo các ô ghế của một tầng, đánh dấu ghế đã bán.
function makeSeats(codes: string[], deck: 'lower' | 'upper', twoDecks: boolean, tripId: string, occupied: OccupiedSeat[]): SeatItem[] {
  const seats: SeatItem[] = [];
  codes.forEach((code, i) => {
    seats.push({
      code,
      deck,
      ...seatPosition(i, codes.length, twoDecks),
      status: isSeatTaken(occupied, tripId, code) ? 'sold' : 'available',
    });
  });
  return seats;
}

// Trang chọn ghế và nhập thông tin đặt vé (một chiều hoặc khứ hồi).
function SeatBookingContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const { data, error: catalogueError, loading, refresh } = useCatalogue();
  const outboundId=searchParams.get('tripId')??'';       // chuyến đi
  const returnTripId=searchParams.get('returnTripId')??''; // chuyến về (trống = một chiều)
  const quantity=bookingQuantity(searchParams.get('count'));

  // Đường dẫn trang này (để quay lại sau khi đăng nhập).
  const pathParams=new URLSearchParams({tripId:outboundId,count:String(quantity)});
  if(returnTripId){
    pathParams.set('returnTripId',returnTripId);
  }
  const bookingPath='/dat-ve?'+pathParams.toString();

  const [activeLeg,setActiveLeg]=useState<Leg>('outbound'); // lượt đang xem trong hộp "Thông tin xe"
  const tripId = outboundId;
  const trip = data.trips.find(t=>t.id===tripId);
  const route = data.routes.find(r=>r.id===trip?.route);
  const outboundTrip=data.trips.find(t=>t.id===outboundId);
  const returnTrip=data.trips.find(t=>t.id===returnTripId);
  const outboundVehicle=data.vehicles.find(v=>v.id===outboundTrip?.vehicle);
  const returnVehicle=data.vehicles.find(v=>v.id===returnTrip?.vehicle);

  // Số vé tối đa có thể đặt: số ghế trống (khứ hồi thì lấy chiều ít ghế hơn).
  let availableQuantity=countFreeSeats(data.occupied,outboundId,outboundVehicle);
  if(returnTripId){
    availableQuantity=Math.min(availableQuantity,countFreeSeats(data.occupied,returnTripId,returnVehicle));
  }

  // Khứ hồi: hai chuyến phải cùng loại ghế.
  let matchingSeatTypes=true;
  if(returnTripId){
    const outboundType=outboundVehicle?{type:outboundVehicle.type}:undefined;
    const returnType=returnVehicle?{type:returnVehicle.type}:undefined;
    matchingSeatTypes=sameRoundTripSeatType(outboundType,returnType);
  }
  const from = route?.from ?? '';
  const to = route?.to ?? '';
  const fromStation = from;
  const toStation = to;
  const departTime = trip?.depart.slice(11,16) ?? '';
  const date = trip?.depart.slice(0,10) ?? today();
  const [pricing, setPricing] = useState<PricingState>();
  const [appliedVoucher, setAppliedVoucher] = useState('');

  const [saving,setSaving] = useState(false);
  const pending = useRef(false); // đang đặt vé, chặn bấm 2 lần
  const [outboundSeats,setOutboundSeats]=useState<string[]>([]);
  const [returnSeats,setReturnSeats]=useState<string[]>([]);
  const [seatWarning, setSeatWarning] = useState("");
  const [seatRefreshing,setSeatRefreshing]=useState(false);
  const seatLoadFailed=!!catalogueError;
  const seatRefreshPending=useRef(false);

  // Thông tin hành khách
  const [account, setAccount] = useState<User | null>(null);
  const [accountError, setAccountError] = useState('');
  const fullName = account?.name ?? '';
  const phone = account?.phone ?? '';
  const email = account?.email ?? '';

  // Tải tài khoản đang đăng nhập (chưa đăng nhập thì sang trang đăng nhập); tải lại khi quay lại cửa sổ.
  useEffect(() => {
    const controller = new AbortController();
    async function loadAccount() {
      try {
        const response = await fetch('/api/auth/me', { cache: 'no-store', signal: controller.signal });
        const result = await readJson<{ user?: User | null; message?: string }>(response, 'Không thể tải thông tin tài khoản.');
        if (!response.ok) throw Error(result.message ?? 'Không thể tải thông tin tài khoản.');
        if (!result.user) {
          router.replace('/login?next=' + encodeURIComponent(bookingPath));
          return;
        }
        const user = result.user;
        setAccount(user);
        setAccountError('');
      } catch (e) {
        if (!controller.signal.aborted) setAccountError(e instanceof Error ? e.message : 'Không thể tải thông tin tài khoản.');
      }
    }
    void loadAccount();
    window.addEventListener('focus', loadAccount);
    return () => {
      controller.abort();
      window.removeEventListener('focus', loadAccount);
    };
  }, [router, bookingPath]);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [formError, setFormError] = useState("");
  const [pricingError, setPricingError] = useState("");
  const [sameDayWarning, setSameDayWarning] = useState<SameDayWarning | null>(null);

  // Modal xem thông tin xe / điều khoản
  const [activeModal, setActiveModal] = useState<"busInfo" | "terms" | null>(
    null
  );

  // Các lượt cần chọn ghế: lượt đi, và lượt về nếu đặt khứ hồi.
  const legInputs: LegInput[] = [{ id: outboundId, leg: 'outbound', label: 'Lượt đi', seats: outboundSeats }];
  if (returnTripId) {
    legInputs.push({ id: returnTripId, leg: 'return', label: 'Lượt về', seats: returnSeats });
  }
  const seatLegs: SeatLeg[] = [];
  for (const item of legInputs) {
    const journey=data.trips.find(t=>t.id===item.id);
    const journeyRoute=data.routes.find(r=>r.id===journey?.route);
    const bus=data.vehicles.find(v=>v.id===journey?.vehicle);
    let decks: string[][] = [];
    if (bus) {
      decks = seatCodesByFloor(Number(bus.capacity),Number(bus.floors));
    }
    seatLegs.push({
      ...item,
      journey,
      journeyRoute,
      bus,
      lower: makeSeats(decks[0]??[],'lower',decks.length>1,item.id,data.occupied),
      upper: makeSeats(decks[1]??[],'upper',decks.length>1,item.id,data.occupied),
    });
  }
  const modalLeg=seatLegs.find(item=>item.leg===activeLeg)??seatLegs[0];
  const modalVehicle=modalLeg.bus;

  // "Khóa" của lựa chọn hiện tại, để biết giá đã tính có còn đúng không.
  const selectionKey = JSON.stringify([quantity,outboundSeats,returnSeats,outboundId,returnTripId]);
  const seatKey = JSON.stringify([selectionKey,appliedVoucher]);

  // Có ghế đã chọn vừa bị người khác đặt.
  let selectionUnavailable=false;
  for (const seat of outboundSeats) {
    if (isSeatTaken(data.occupied,outboundId,seat)) selectionUnavailable=true;
  }
  for (const seat of returnSeats) {
    if (isSeatTaken(data.occupied,returnTripId,seat)) selectionUnavailable=true;
  }

  // Chỉ dùng giá khi nó khớp lựa chọn hiện tại và sơ đồ ghế đang ổn.
  let price: PriceQuote | undefined = undefined;
  if (pricing?.key===seatKey&&!seatRefreshing&&!seatLoadFailed&&!selectionUnavailable&&matchingSeatTypes) {
    price = pricing.value;
  }
  let eligibleVouchers: BookingVoucher[] = [];
  if (pricing?.selectionKey===selectionKey) {
    eligibleVouchers = pricing.value.vouchers ?? [];
  }

  // Ghế đã chọn của cả hai lượt (gửi lên server).
  function selectionPayload() {
    if (returnTripId) {
      return {quantity,trip:outboundId,seats:outboundSeats,returnTrip:returnTripId,returnSeats};
    }
    return {quantity,trip:outboundId,seats:outboundSeats};
  }

  // Chọn đủ ghế thì hỏi server giá vé (kèm mã giảm giá đang áp dụng).
  useEffect(()=>{
    if(outboundSeats.length!==quantity||(returnTripId&&returnSeats.length!==quantity))return;
    const controller=new AbortController();
    let selection:object={quantity,trip:outboundId,seats:outboundSeats};
    if(returnTripId){
      selection={...selection,returnTrip:returnTripId,returnSeats};
    }
    fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'quote',...selection,voucher:appliedVoucher}),signal:controller.signal})
      .then(async r=>{
        if(r.status===401){
          router.replace('/login?next='+encodeURIComponent(bookingPath));
          return;
        }
        const value=await readJson<PriceQuoteResponse>(r,'Không thể tính giá vé.');
        if(!r.ok)throw Error(value.message??'Không thể tính giá vé.');
        if(!controller.signal.aborted){
          setPricing({key:seatKey,selectionKey,value});
          setPricingError('');
        }
      })
      .catch(e=>{
        if(!controller.signal.aborted)setPricingError(e.message);
      });
    return()=>controller.abort();
  },[quantity,seatKey,selectionKey,outboundSeats,returnSeats,outboundId,returnTripId,bookingPath,appliedVoucher,data.occupied,router]);

  // Tải lại sơ đồ ghế.
  async function reloadSeats(){
    if(seatRefreshPending.current)return;
    seatRefreshPending.current=true;
    setSeatRefreshing(true);
    try{
      await refresh();
    }finally{
      seatRefreshPending.current=false;
      setSeatRefreshing(false);
    }
  }

  // Bấm vào một ghế: chọn hoặc bỏ chọn.
  function handleToggleSeat(seat: SeatItem,leg:Leg) {
    let selectedSeats=outboundSeats;
    let setSelectedSeats=setOutboundSeats;
    if(leg==='return'){
      selectedSeats=returnSeats;
      setSelectedSeats=setReturnSeats;
    }
    const isSelected=selectedSeats.includes(seat.code);
    // Không cho bấm khi: đang đặt/tải ghế, lỗi sơ đồ, chưa chọn đủ lượt đi (khi chọn lượt về), hoặc ghế đã bán.
    if (saving||seatRefreshPending.current||seatLoadFailed||(leg==='return'&&outboundSeats.length!==quantity)||(seat.status === "sold"&&!isSelected)) return;
    setSeatWarning("");
    setFormError("");
    setPricingError("");

    // Bỏ chọn. Khứ hồi: bỏ luôn ghế lượt về ở cùng vị trí.
    if(isSelected){
      const index=selectedSeats.indexOf(seat.code);
      setAppliedVoucher('');
      setSelectedSeats(prev=>prev.filter(code=>code!==seat.code));
      if(leg==='outbound'&&returnTripId)setReturnSeats(prev=>prev.filter((_,position)=>position!==index));
      return;
    }
    const limit=quantity;
    if(selectedSeats.length>=MAX_SEATS_PER_BOOKING){
      setSeatWarning(`Mỗi lần đặt tối đa ${MAX_SEATS_PER_BOOKING} ghế${returnTripId?' cho mỗi chiều':''}.`);
      return;
    }
    if(selectedSeats.length>=limit){
      setSeatWarning(`Bạn đã chọn ${quantity} vé. Vui lòng chọn đúng ${quantity} ghế${returnTripId?' cho mỗi chiều':''}.`);
      return;
    }
    // Khứ hồi: số ghế lượt đi không được vượt số ghế trống của chuyến về.
    if(leg==='outbound'&&returnTripId&&returnVehicle){
      const free=countFreeSeats(data.occupied,returnTripId,returnVehicle);
      if(outboundSeats.length>=free){
        setSeatWarning(`Chuyến về chỉ còn ${free} ghế. Vui lòng chọn chuyến về khác hoặc giảm số ghế lượt đi.`);
        return;
      }
    }
    // Ghế thực sự thay đổi thì mới bỏ mã giảm giá đang áp dụng.
    setAppliedVoucher('');
    setSelectedSeats(prev=>[...prev,seat.code]);
  }

  const totalPrice = price?.base ?? 0;
  const paymentFee = price?.fee ?? 0;
  const grandTotal = price?.total ?? 0;

  // Kiểm tra form rồi đặt vé.
  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if(pending.current)return;
    setFormError("");

    if (outboundSeats.length !== quantity || (returnTripId&&returnSeats.length!==quantity)) {
      setFormError(`Vui lòng chọn đủ ${quantity} ghế${returnTripId?' cho mỗi chiều':''} theo số vé đã chọn.`);
      return;
    }
    // Chuẩn hóa: bỏ khoảng trắng thừa trong tên, email viết thường.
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

    if(!price){
      setFormError('Vui lòng đợi tính giá vé.');
      return;
    }
    await submitBooking({ action: 'book', ...selectionPayload(), voucher: appliedVoucher, expectedTotal: price.total });
  }

  // Gửi yêu cầu đặt vé. acknowledgedTickets = các vé cùng ngày khách đã xác nhận vẫn muốn đặt thêm.
  async function submitBooking(booking: BookingRequest, acknowledgedTickets?: string[]) {
    if (pending.current) return;
    pending.current=true;
    setSaving(true);
    setFormError('');
    try {
      const response=await fetch('/api/bookings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ ...booking, acknowledgedTickets })});
      if(response.status===401){
        router.push('/login?next='+encodeURIComponent(bookingPath));
        return;
      }
      const result=await readJson<BookingResponse>(response,'Không thể đặt vé.');
      // Đã có vé cùng ngày: hiện hộp thoại hỏi lại.
      if(response.status===409 && result.code==='SAME_DAY_BOOKING' && result.conflicts?.length){
        setSameDayWarning({conflicts:result.conflicts,booking});
        return;
      }
      if(!response.ok)throw Error(result.message??'Không thể đặt vé.');
      setSameDayWarning(null);
      // Sang trang thanh toán với các vé vừa tạo.
      router.push('/thanh-toan?tickets='+result.tickets.map(t=>encodeURIComponent(t.id)).join(','));
    }catch(e){
      setSameDayWarning(null);
      setFormError(e instanceof Error?e.message:'Không thể đặt vé.');
      await refresh();
    }finally{
      pending.current=false;
      setSaving(false);
    }
  }

  // Đổi số vé: cập nhật tham số count trên URL (trang tự tải lại theo số vé mới).
  function changeQuantity(value: string) {
    const params=new URLSearchParams(searchParams.toString());
    params.set('count',value);
    router.replace('/dat-ve?'+params.toString(),{scroll:false});
  }

  // Bấm chọn/bỏ chọn một mã giảm giá.
  function toggleVoucher(code: string) {
    setAppliedVoucher(appliedVoucher===code ? '' : code);
    setPricingError('');
    setFormError('');
  }

  function openBusInfo(leg: Leg) {
    setActiveLeg(leg);
    setActiveModal("busInfo");
  }

  function openTerms() {
    setActiveModal("terms");
  }

  function closeModal() {
    setActiveModal(null);
  }

  function goBack() {
    router.back();
  }

  function continueSameDayBooking() {
    if (!sameDayWarning) return;
    // Gom mã các vé cùng ngày mà khách đã xem.
    const acknowledged: string[] = [];
    for (const conflict of sameDayWarning.conflicts) {
      acknowledged.push(...conflict.tickets);
    }
    void submitBooking(sameDayWarning.booking, acknowledged);
  }

  // Nút của một ghế trên sơ đồ.
  function renderSeatButton(seat: SeatItem,item:SeatLeg) {
    const selectedSeats=item.seats;
    const unitPrice=Number(item.journey?.base??0)+Number(item.journey?.fee??0);
    const isSelected = selectedSeats.includes(seat.code);
    const isSold = seat.status === "sold";

    let stateClass = styles.seatAvailable;
    if (isSold) stateClass = styles.seatSold;
    else if (isSelected) stateClass = styles.seatSelected;

    let title = `Ghế ${seat.code} - Còn trống (${unitPrice.toLocaleString("vi-VN")}đ)`;
    if (isSold) {
      title = `Ghế ${seat.code} - Đã đặt${isSelected?' - Bấm để bỏ chọn':''}`;
    } else if (isSelected) {
      title = `Ghế ${seat.code} - Đang chọn`;
    }

    return (
      <button
        key={seat.code}
        type="button"
        disabled={saving||seatRefreshing||seatLoadFailed||(item.leg==='return'&&outboundSeats.length!==quantity)||(isSold&&!isSelected)}
        onClick={() => handleToggleSeat(seat,item.leg)}
        style={{ gridRow: seat.gridRow, gridColumn: seat.gridColumn }}
        className={`${styles.seatItem} ${stateClass}`}
        title={title}
      >
        <span className={styles.seatArmLeft} />
        <span className={styles.seatBody}>
          <span className={styles.seatCodeText}>{seat.code}</span>
          <span className={styles.seatFootrest} />
        </span>
        <span className={styles.seatArmRight} />
      </button>
    );
  }

  // Một tầng xe: tên tầng, đầu xe (vô-lăng bên trái, cửa bên phải) và lưới ghế.
  function renderDeck(title: string, seats: SeatItem[], item: SeatLeg) {
    return (
      <div className={styles.deckColumn} role="group" aria-label={title}>
        <div className={styles.deckTitle}>{title}</div>
        <div className={styles.deckFront}>
          <span className={styles.deckMarker}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /><path d="M3.5 10.5 9.6 11.4M20.5 10.5l-6.1.9M12 14.5V21" /></svg>
            Vô-lăng
          </span>
          <span className={styles.deckMarker}>
            Cửa
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3.5 21h17M14.5 12v1.5" /></svg>
          </span>
        </div>
        <div className={styles.seatMatrix}>
          {seats.map(seat=>renderSeatButton(seat,item))}
        </div>
      </div>
    );
  }

  // Khung mã giảm giá: chưa chọn ghế / danh sách mã / không có mã phù hợp.
  let voucherContent: React.ReactNode;
  if (!outboundSeats.length) {
    voucherContent = <p>Chọn ghế để xem các mã giảm giá phù hợp.</p>;
  } else if (eligibleVouchers.length) {
    voucherContent = <>
                      <p>Chọn một mã để áp dụng cho các vé đã chọn.</p>
                      <div className={styles.voucherList}>{eligibleVouchers.map(voucher => <label key={voucher.code} className={styles.voucherOption} data-selected={appliedVoucher===voucher.code}>
                        <input type="checkbox" checked={appliedVoucher===voucher.code} onChange={() => toggleVoucher(voucher.code)} />
                        <span><strong>{voucher.code}</strong><b>Tiết kiệm {voucher.discount.toLocaleString('vi-VN')}đ</b>
                          <small>{voucher.kind==='Phần trăm' ? `Giảm ${voucher.value}%` : `Giảm ${voucher.value.toLocaleString('vi-VN')}đ mỗi vé`}{voucher.minimum>0 && ` · Vé từ ${voucher.minimum.toLocaleString('vi-VN')}đ`}</small>
                          {voucher.terms && <small>{voucher.terms}</small>}
                        </span>
                      </label>)}</div>
                    </>;
  } else {
    voucherContent = <p role="status">{price || pricingError ? 'Chưa có mã giảm giá phù hợp với các ghế đã chọn.' : 'Đang tìm mã giảm giá phù hợp…'}</p>;
  }

  // Các lựa chọn số vé: 1..số ghế còn trống, không quá giới hạn một lần đặt.
  const quantityOptions: number[] = [];
  for (let count = 1; count <= Math.min(availableQuantity, MAX_SEATS_PER_BOOKING); count++) {
    quantityOptions.push(count);
  }

  const seatMapPanel=(
    <div className={returnTripId?styles.roundTripSeatMaps:styles.seatMaps}>
            {seatLegs.map(item=><section key={item.leg} className={styles.cardBox} aria-label={`Sơ đồ ghế ${item.label.toLowerCase()}`}>
              <div className={styles.seatCardHeader}>
                <h2 className={styles.cardTitle}>Chọn ghế{returnTripId?` ${item.label.toLowerCase()}`:''}</h2>
                <button
                  type="button"
                  onClick={() => openBusInfo(item.leg)}
                  className={styles.textLinkBlue}
                >
                  Thông tin xe
                </button>
              </div>

              {returnTripId&&<p className={styles.accountNote}>{item.journeyRoute?.from} → {item.journeyRoute?.to}<br />{item.journey?.depart.slice(11,16)} {formatVietnameseDate(item.journey?.depart.slice(0,10)??'')} · {item.id} · {item.bus?.type}</p>}
              <p>Đã chọn {item.seats.length}/{quantity} ghế{returnTripId?` ${item.label.toLowerCase()}`:''}</p>
              {item.leg==='return'&&outboundSeats.length!==quantity&&<p>Chọn đủ ghế lượt đi trước khi chọn ghế lượt về.</p>}
              <div className={`${styles.decksAndLegendGrid} ${item.upper.length?'':styles.singleDeck}`}>
                {renderDeck(item.upper.length?'Tầng dưới (A)':'Sơ đồ ghế',item.lower,item)}
                {item.upper.length>0&&renderDeck('Tầng trên (B)',item.upper,item)}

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
            onClick={goBack}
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
          <select id="booking-ticket-count" value={quantity<=availableQuantity?quantity:0} disabled={saving||seatRefreshing||availableQuantity===0} onChange={event=>changeQuantity(event.target.value)}>
            {quantity>availableQuantity&&<option value={0}>{availableQuantity?'Chọn lại số vé':'Hết ghế trống'}</option>}
            {quantityOptions.map(count=><option key={count} value={count}>{count}</option>)}
          </select>
          <span>Còn {availableQuantity} ghế trống{returnTripId?' cho mỗi chiều':''} · Tối đa {MAX_SEATS_PER_BOOKING} vé mỗi lần đặt</span>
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
                  onClick={openTerms}
                  className={styles.termsHighlightLink}
                >
                  ĐIỀU KHOẢN &amp; LƯU Ý
                </button>
              </div>

              <p className={styles.accountNote}>Thông tin lấy từ tài khoản của bạn. Cần thay đổi, vui lòng cập nhật tại Thông tin cá nhân.</p>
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
                      disabled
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
                      disabled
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
                      disabled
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
                  {voucherContent}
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
                      onClick={openTerms}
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
        onContinue={continueSameDayBooking} />}

      {/* MODAL THÔNG TIN XE / ĐIỀU KHOẢN */}
      {activeModal && (
        <div
          className={styles.modalBackdrop}
          onClick={closeModal}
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
                  onClick={closeModal}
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
                    <strong>{CHANGE_LOCK_HOURS} tiếng</strong>, miễn phí hủy và phí đổi.
                    Hủy vé được hoàn toàn bộ số tiền đã trả. Đổi vé không giới hạn số lần, có thể sang tuyến khác và chỉ thanh toán thêm hoặc hoàn lại phần chênh lệch giá.
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={closeModal}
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

// Đổi key khi chuyến/số vé trên URL đổi để trang chọn ghế bắt đầu lại từ đầu.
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
