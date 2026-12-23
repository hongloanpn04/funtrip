"use client";
import TicketDownloadButton from '../../_components/TicketDownloadButton';
import {CustomerTopbar} from "../../_components/CustomerHeader";


import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import type {Ticket} from "../../admin/_lib/data";
import type {Data} from "../../admin/_lib/operations";
import { useSearchParams, useRouter } from "next/navigation";
import styles from "./thanhToan.module.css";


// Thông tin thanh toán của một đơn (từ /api/payments).
interface Payment {
  ticketId: string;
  ticketIds: string[];      // các vé trong đơn
  passes?: string[][];      // vé khứ hồi: mỗi phần tử là [lượt đi, lượt về]
  emailStatus?: 'sent' | 'pending' | 'unavailable' | null;
  reference: string;        // nội dung chuyển khoản
  amount: number;           // tổng tiền cần trả
  bank: string;
  accountNumber: string;
  accountName: string;
  ticketStatus: string;
  status: string;
  expiresAt: string;        // hạn thanh toán
  serverTime: string;
}

// Vé kèm giờ khởi hành (nếu server gửi).
interface PaymentTicket extends Ticket {
  departure?: string;
}

// Dữ liệu chuyến/tuyến/xe và các vé của khách (từ /api/customer).
interface Details {
  operations: Data;
  tickets: PaymentTicket[];
}

// Mã vé hợp lệ: 'VE' + số, hoặc 'VE-' + chữ/số.
const TICKET_ID_PATTERN = /^VE(?:[0-9]+|-[a-zA-Z0-9]+)$/;

const STOP_TRANSFER_MESSAGE = 'Không tiếp tục chuyển tiền. Nếu đã chuyển tiền, vui lòng liên hệ nhà xe để đối soát.';
const EXPIRED_MESSAGE = 'Đơn đã bị hủy do hết 10 phút giữ ghế. ' + STOP_TRANSFER_MESSAGE;
const CANCELED_MESSAGE = 'Đơn đã bị hủy. ' + STOP_TRANSFER_MESSAGE;
// Ghi chú server ghi vào vé khi tự hủy vì quá hạn (server/payment-expiry.ts).
const TIMEOUT_NOTE = 'Tự động hủy: quá 10 phút';

// Đổi 'YYYY-MM-DD' thành 'DD/MM/YYYY' (trống thì '—').
function formatVietnameseDate(dateStr: string): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// Nội dung trang thanh toán: QR chuyển khoản khi chưa trả, vé điện tử khi đã trả.
function PaymentContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  // Các mã vé trên URL (?tickets=VE1,VE2 hoặc ?ticket=VE1), chỉ giữ mã hợp lệ.
  const ids: string[] = [];
  for (const id of (searchParams.get('tickets') ?? searchParams.get('ticket') ?? '').split(',')) {
    if (TICKET_ID_PATTERN.test(id)) {
      ids.push(id);
    }
  }
  const bookingCode=ids[0]??''; // vé đầu tiên đại diện cho đơn
  const requestKey=ids.join(',');
  const [payment,setPayment]=useState<Payment>();
  const [details,setDetails]=useState<Details>();
  const [error,setError]=useState('');
  const [canceling,setCanceling]=useState(false);
  const [qrVersion,setQrVersion]=useState(0); // tăng mỗi lần bấm "Tải lại QR" để trình duyệt tải ảnh mới
  const [qrFailed,setQrFailed]=useState(false);
  const cancelPending=useRef(false); // đang hủy thanh toán, chặn bấm 2 lần và bỏ qua dữ liệu tải về
  const [secondsLeft,setSecondsLeft]=useState(600);
  const [clockOffset,setClockOffset]=useState(0); // giờ server - giờ máy

  // Tìm vé theo mã trong dữ liệu đã tải.
  function findTicket(id: string | undefined) {
    return details?.tickets.find(t=>t.id===id);
  }

  // Vé chính (lượt đi của vé khứ hồi đầu tiên, hoặc vé đầu tiên).
  const ticket=findTicket(payment?.passes?.[0]?.[0]??bookingCode);
  // Các vé trong đơn (bỏ qua mã không tìm thấy).
  const selectedTickets: PaymentTicket[] = [];
  for (const id of payment?.ticketIds ?? ids) {
    const found = findTicket(id);
    if (found) {
      selectedTickets.push(found);
    }
  }
  // Các "vé" để hiển thị: vé khứ hồi gồm 2 mã, vé một chiều gồm 1 mã.
  let passes: string[][];
  if (payment?.passes) {
    passes = payment.passes;
  } else {
    passes = [];
    for (const t of selectedTickets) {
      passes.push([t.id]);
    }
  }
  const roundTrip=passes.some(pass=>pass.length===2);

  // Gom vé theo chuyến (mỗi chuyến là một "lượt"), chuyến của vé chính đứng đầu.
  const legTrips: string[] = [];
  for (const legTrip of [ticket?.trip, ...selectedTickets.map(t=>t.trip)]) {
    if (legTrip && !legTrips.includes(legTrip)) {
      legTrips.push(legTrip);
    }
  }
  const checkoutLegs: PaymentTicket[][] = [];
  for (const legTrip of legTrips) {
    checkoutLegs.push(selectedTickets.filter(t=>t.trip===legTrip));
  }

  // Thông tin chuyến của vé chính (cho dải tiêu đề).
  const trip=details?.operations.trips.find(t=>t.id===ticket?.trip);
  const route=details?.operations.routes.find(r=>r.id===trip?.route);
  const from=route?.from??'—';
  const to=route?.to??'—';
  const fromStation=from;
  const toStation=to;
  const departTime=trip?.depart.slice(11,16)??'';
  const date=trip?.depart.slice(0,10)??ticket?.departure?.slice(0,10)??'';
  const seatList=selectedTickets.map(t=>t.seat);
  const totalPrice=payment?.amount??0;
  const grandTotal=totalPrice;
  const fullName=ticket?.name??'';
  const phone=ticket?.phone??'';
  // Email lấy từ ghi chú vé ('Email liên hệ: ...').
  const email=ticket?.note?.match(/Email liên hệ: (.+)/)?.[1]??'—';
  const isPaid=payment&&['Đã thanh toán','Đã lên xe'].includes(payment.ticketStatus);
  const canceled=payment?.ticketStatus==='Đã hủy';
  const expired=secondsLeft===0||canceled;
  // Đơn bị hủy trước hạn (khách hoặc nhà xe hủy) thì không báo là hết giờ.
  const timedOut=!canceled||!!ticket?.note?.includes(TIMEOUT_NOTE);

  // Thông báo lỗi trong khung thanh toán.
  let paymentError=error;
  if (!paymentError) {
    if (expired) {
      paymentError=timedOut?EXPIRED_MESSAGE:CANCELED_MESSAGE;
    } else if (payment?.status==='Cần đối soát') {
      paymentError='Giao dịch cần đối soát. Vui lòng liên hệ nhà xe.';
    }
  }

  // Tải thông tin thanh toán và vé, rồi cứ 3 giây tải lại (để biết khi nào đã nhận tiền).
  useEffect(()=>{
    if(!bookingCode)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    let initialized=false; // đã tạo/lấy được yêu cầu thanh toán lần đầu
    const isGroup=requestKey.includes(','); // đơn nhiều vé

    async function load(){
      try{
        let response:Response;
        if(!initialized&&isGroup){
          // Lần đầu với đơn nhiều vé: tạo yêu cầu thanh toán chung.
          response=await fetch('/api/payments/group',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tickets:requestKey.split(',')}),signal:controller.signal});
        }else{
          response=await fetch('/api/payments/'+encodeURIComponent(bookingCode),{cache:'no-store',signal:controller.signal});
        }
        // Vé lẻ chưa có yêu cầu thanh toán (404): tạo mới.
        if(response.status===404&&!isGroup){
          response=await fetch('/api/payments/'+encodeURIComponent(bookingCode),{method:'POST',signal:controller.signal});
        }
        const value=await response.json();
        if(response.status===401){
          router.replace('/login?next='+encodeURIComponent('/thanh-toan?tickets='+requestKey));
          return;
        }
        if(!response.ok)throw Error(value.message);
        initialized=true;
        const r=await fetch('/api/customer',{cache:'no-store',signal:controller.signal});
        const d=await r.json();
        if(!r.ok)throw Error(d.message);
        if(!controller.signal.aborted&&!cancelPending.current){
          setPayment(value);
          setDetails(d);
          setClockOffset(Date.parse(value.serverTime)-Date.now());
          setError('');
        }
      }catch(e){
        if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể tải thanh toán.');
      }finally{
        // Tải xong (kể cả lỗi) thì hẹn 3 giây sau tải lại.
        if(!controller.signal.aborted)timer=setTimeout(()=>void load(),3000);
      }
    }

    void load();
    return()=>{
      controller.abort();
      clearTimeout(timer);
    };
  },[bookingCode,requestKey,router]);

  // Đồng hồ đếm ngược thời gian thanh toán (theo giờ server), cập nhật mỗi giây.
  useEffect(()=>{
    if(!payment)return;
    const expiresAt=payment.expiresAt;
    function tick(){
      setSecondsLeft(Math.max(0,Math.ceil((Date.parse(expiresAt)-Date.now()-clockOffset)/1000)));
    }
    tick();
    const timer=setInterval(tick,1000);
    return()=>clearInterval(timer);
  },[payment,clockOffset]);

  // Hủy thanh toán (trả ghế) rồi về trang "Vé của tôi".
  async function cancelPayment(){
    if(cancelPending.current||!bookingCode)return;
    cancelPending.current=true;
    setCanceling(true);
    setError('');
    try{
      const response=await fetch('/api/customer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel',ticket:{id:bookingCode,note:'Khách hàng hủy thanh toán'}})});
      const result=await response.json();
      if(response.status===401){
        router.replace('/login?next='+encodeURIComponent('/thanh-toan?tickets='+bookingCode));
        return;
      }
      if(!response.ok){
        // 409 = trạng thái vé vừa thay đổi: xem lại trạng thái mới nhất.
        if(response.status===409){
          const latest=await fetch('/api/payments/'+encodeURIComponent(bookingCode),{cache:'no-store'});
          if(latest.ok){
            const current=await latest.json();
            setPayment(current);
            // Vé đã bị hủy rồi: coi như hủy xong.
            if(current.ticketStatus==='Đã hủy'){
              router.replace('/ve-cua-toi');
              router.refresh();
              return;
            }
            if(['Đã thanh toán','Đã lên xe'].includes(current.ticketStatus))throw Error('Vé đã được thanh toán, không thể hủy thanh toán.');
          }
        }
        throw Error(result.message||'Không thể hủy thanh toán. Vui lòng thử lại.');
      }
      router.replace('/ve-cua-toi');
      router.refresh();
    }catch(e){
      setError(e instanceof Error?e.message:'Không thể hủy thanh toán. Vui lòng thử lại.');
    }finally{
      cancelPending.current=false;
      setCanceling(false);
    }
  }

  function reloadQr(){
    setQrFailed(false);
    setQrVersion(qrVersion+1);
  }

  function goBack(){
    router.back();
  }

  const minutesStr=String(Math.floor(secondsLeft/60)).padStart(2,'0');
  const secondsStr=String(secondsLeft%60).padStart(2,'0');
  if(!payment||!ticket)return <main className={styles.mainContainer}><p role={error?'alert':'status'}>{error||(!bookingCode?'Chưa chọn vé thanh toán.':'Đang tải thông tin thanh toán...')}</p><Link href="/">Trang chủ</Link></main>;

  return (
    <div className={styles.pageWrapper}>
      {/* HEADER XANH NAVY ĐỒNG BỘ */}
      <header className={styles.heroHeader}>
        <CustomerTopbar />

        <div className={styles.routeBannerBar}>
          {!isPaid ? (
            <button
              type="button"
              onClick={goBack}
              className={styles.backBtn}
            >
              ← Quay lại
            </button>
          ) : (
            <div className={styles.routeBannerSpacer} />
          )}

          <div className={styles.routeBannerCenter}>
            <h1 className={styles.routeBannerTitle}>
              {isPaid ? "VÉ ĐIỆN TỬ FUNTRIP" : `${from} - ${to}`}
            </h1>
            <span className={styles.routeBannerSub}>
              {formatVietnameseDate(date)} • {departTime} ({fromStation} →{" "}
              {toStation})
            </span>
          </div>

          <div className={styles.routeBannerSpacer} />
        </div>
      </header>

      {/* NỘI DUNG CHÍNH */}
      <main className={styles.mainContainer}>
        {isPaid ? (
          /* =============================================================
             GIAO DIỆN VÉ ĐIỆN TỬ SAU KHI THANH TOÁN THÀNH CÔNG
             ============================================================= */
          <div className={styles.ticketSuccessWrapper}>
            {passes.map(pass=>{
             // Dấu ! giữ nguyên như bản gốc: mã vé trong passes luôn thuộc đơn đang thanh toán.
             const issued=selectedTickets.find(t=>t.id===pass[0])!;
             // Vé lượt về (nếu là vé khứ hồi).
             let returnTicket:PaymentTicket|undefined=undefined;
             if(pass[1]){
               returnTicket=selectedTickets.find(t=>t.id===pass[1]);
             }
             const bookingCode=issued.id;
             const seatList=[issued.seat];
             const grandTotal=Number(issued.price)+Number(returnTicket?.price??0);
             const fullName=issued.name;
             const phone=issued.phone;
             const trip=details?.operations.trips.find(t=>t.id===issued.trip);
             const route=details?.operations.routes.find(r=>r.id===trip?.route);
             const vehicle=details?.operations.vehicles.find(v=>v.id===trip?.vehicle);
             const from=route?.from??'—';
             const to=route?.to??'—';
             const pickupPoint=from;
             const dropoffPoint=to;
             const busLabel=vehicle?.type??'';
             const date=trip?.depart.slice(0,10)??issued.departure?.slice(0,10)??'';
             const departTime=trip?.depart.slice(11,16)??'';
             const arriveTime=trip?.arrive.slice(11,16)??'';
             // Chuyến và tuyến của lượt về.
             const back=details?.operations.trips.find(t=>t.id===returnTicket?.trip);
             const backRoute=details?.operations.routes.find(r=>r.id===back?.route);
             // Chú thích dưới mã QR.
             let qrCaption='Đưa mã này cho nhân viên khi lên xe';
             if(returnTicket){
               if(issued.status==='Đã hủy'||returnTicket.status==='Đã hủy'){
                 qrCaption='QR chỉ áp dụng cho lượt chưa hủy';
               }else{
                 qrCaption='Dùng mã này để soát lượt đi và lượt về';
               }
             }
             return <div className={styles.eTicketCard} key={issued.id}>
              <div className={styles.eTicketTop}>
                <div>
                  <span className={styles.eTicketBrand}>FUNTRIP BUS LINES</span>
                  <h3 className={styles.eTicketRoute}>
                    {from} → {to}
                  </h3>
                </div>
                <div className={styles.eTicketCodeBox}>
                  <span>{returnTicket?'VÉ KHỨ HỒI':'MÃ ĐẶT VÉ'}</span>
                  <strong>{bookingCode}</strong>
                </div>
              </div>

              <div className={styles.eTicketBody}>
                <div className={styles.eTicketDetailsGrid}>
                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Hành khách</span>
                    <strong className={styles.ticketVal}>{fullName}</strong>
                  </div>

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Số điện thoại</span>
                    <strong className={styles.ticketVal}>{phone}</strong>
                  </div>

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Ngày khởi hành</span>
                    <strong className={styles.ticketVal}>
                      {formatVietnameseDate(date)}
                    </strong>
                  </div>

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Giờ xuất bến</span>
                    <strong className={styles.ticketValBlue}>
                      {departTime} (Dự kiến đến {arriveTime})
                    </strong>
                  </div>

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Loại xe</span>
                    <strong className={styles.ticketVal}>{busLabel}</strong>
                  </div>

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Vị trí ghế</span>
                    <strong className={styles.ticketValOrange}>
                      {seatList.join(", ")} ({seatList.length} ghế)
                    </strong>
                  </div>
                  {returnTicket&&<div className={styles.ticketField}><span className={styles.ticketLabel}>Lượt đi</span><strong className={styles.ticketVal}>{issued.status}</strong></div>}

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Điểm đón</span>
                    <strong className={styles.ticketVal}>{pickupPoint}</strong>
                  </div>

                  <div className={styles.ticketField}>
                    <span className={styles.ticketLabel}>Điểm trả</span>
                    <strong className={styles.ticketVal}>{dropoffPoint}</strong>
                  </div>
                </div>

                {/* Cột mã QR lên xe */}
                <div className={styles.eTicketQrSide}>
                  <div className={styles.ticketQrBox}>
                    <Image unoptimized src={'/api/tickets/'+encodeURIComponent(bookingCode)+'/qr'} alt={'QR vé '+bookingCode} width={112} height={112}/>
                  </div>
                  <span className={styles.qrCaption}>
                    {qrCaption}
                  </span>
                  <span className={styles.paidStatusBadge}>{returnTicket?'Lượt đi: '+issued.status:issued.status}</span>
                </div>
              </div>
              {returnTicket&&<div className={styles.returnPassDetails}>
               <strong>Lượt về · {returnTicket.id}</strong><span>{backRoute?.from} → {backRoute?.to}</span>
               <span>{back?.depart.slice(11,16)} {formatVietnameseDate(back?.depart.slice(0,10)??'')} · Ghế {returnTicket.seat} · {returnTicket.status}</span>
              </div>}

              <div className={styles.eTicketFooter}>
                <div>
                  <span>Tổng tiền đã thanh toán:</span>
                  <strong className={styles.eTicketPrice}>
                    {grandTotal.toLocaleString("vi-VN")}đ
                  </strong>
                </div>

                <div className={styles.eTicketActions}>
                  <TicketDownloadButton ticketId={bookingCode}/>
                  <Link href="/ve-cua-toi" className={styles.homeBackBtn}>
                    Vé của tôi
                  </Link>
                </div>
              </div>
            </div>;
            })}
          </div>
        ) : (
          /* =============================================================
             GIAO DIỆN THANH TOÁN 2 CỘT (MÃ QR NGÂN HÀNG + THÔNG TIN VÉ PHẢI)
             ============================================================= */
          <div className={styles.paymentGrid}>
            {/* CỘT TRÁI: THANH TOÁN QUA MÃ QR NGÂN HÀNG */}
            <div className={styles.leftColumn}>
              <section className={`${styles.cardBox} ${styles.qrPaymentCard}`}>
                <div className={styles.qrPaymentHeader}><h2 className={styles.cardTitle}>Thanh toán QR · {roundTrip?`${passes.length} vé khứ hồi`:`${seatList.length} ghế`}</h2><button type="button" onClick={goBack} aria-label="Đóng thanh toán" className={styles.qrCloseIcon}>×</button></div>
                <p className={styles.checkoutTotal} aria-label="Tổng tiền thanh toán"><strong>{grandTotal.toLocaleString('vi-VN')}đ</strong></p>
                {!expired&&<>
                  <div className={styles.qrPaymentFrame}>
                    <div className={styles.qrPaymentBrands}><span>{payment.bank.toUpperCase()==='SACOMBANK'?'Sacombank':payment.bank}</span><strong><span>Viet</span>QR</strong></div>
                    <Image key={qrVersion} unoptimized className={styles.qrPaymentImage} src={'/api/payments/'+encodeURIComponent(bookingCode)+'/qr?v='+qrVersion} alt={'QR chuyển khoản '+bookingCode} width={260} height={260} onError={()=>setQrFailed(true)}/>
                  </div>
                  {qrFailed&&<div role="alert" className={styles.errorAlert}>Không tải được QR. Vui lòng bấm &quot;Tải lại QR&quot;.</div>}
                  <button type="button" className={styles.qrReloadButton} onClick={reloadQr}>Tải lại QR</button>
                  <div className={styles.qrPaymentCountdown}><span>Thời gian còn lại</span><strong>{minutesStr}:{secondsStr}</strong></div>
                  <p className={styles.qrPaymentNote}>Nếu chuyển sai số tiền, vui lòng liên hệ nhà xe để đối soát hoặc chuyển lại đúng toàn bộ số tiền (không chuyển bù phần thiếu).</p>
                </>}
                {paymentError&&<div role="alert" className={styles.errorAlert}>{paymentError}</div>}
                <div className={styles.qrPaymentActions}>{expired?<Link className={styles.qrCloseButton} href="/ve-cua-toi">Về lịch sử đặt vé</Link>:<button type="button" className={styles.qrCancelButton} disabled={canceling} onClick={()=>void cancelPayment()}>{canceling?'Đang hủy thanh toán...':'Hủy thanh toán'}</button>}</div>
              </section>
            </div>

            {/* CỘT PHẢI: THÔNG TIN HÀNH KHÁCH, THÔNG TIN VÉ & CHI TIẾT GIÁ */}
            <aside className={styles.rightColumn}>
              {/* Card 1: Thông tin hành khách */}
              <div className={styles.summaryCard}>
                <h3 className={styles.summaryTitle}>Thông tin hành khách</h3>
                <div className={styles.summaryList}>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Họ và tên</span>
                    <span className={styles.summaryValue}>{fullName}</span>
                  </div>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Số điện thoại</span>
                    <span className={styles.summaryValue}>{phone}</span>
                  </div>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Email</span>
                    <span className={styles.summaryValue}>{email}</span>
                  </div>
                </div>
              </div>

              {/* Card 2: Thông tin chuyến đi / Thông tin vé */}
              {checkoutLegs.map((legTickets,index)=>{
               const current=legTickets[0];
               const trip=details?.operations.trips.find(t=>t.id===current.trip);
               const route=details?.operations.routes.find(r=>r.id===trip?.route);
               const vehicle=details?.operations.vehicles.find(v=>v.id===trip?.vehicle);
               const from=route?.from??'—';
               const toStation=route?.to??'—';
               const pickupPoint=from;
               const dropoffPoint=toStation;
               const busLabel=vehicle?.type??'';
               const departTime=trip?.depart.slice(11,16)??'';
               const date=trip?.depart.slice(0,10)??'';
               const seatList=legTickets.map(t=>t.seat);
               // Tổng tiền các vé của lượt này.
               let totalPrice=0;
               for(const t of legTickets){
                 totalPrice+=Number(t.price);
               }
               return <div className={styles.summaryCard} key={current.trip}>
                <div className={styles.summaryHeader}>
                  <h3 className={styles.summaryTitle}>{roundTrip?(index===0?'Lượt đi':'Lượt về'):'Thông tin chuyến đi'}</h3>
                  <span className={styles.codeTag}>{legTickets.map(t=>t.id).join(', ')}</span>
                </div>

                <div className={styles.summaryList}>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Tuyến xe</span>
                    <span className={styles.summaryValue}>
                      {from} - {toStation}
                    </span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>
                      Thời gian xuất bến
                    </span>
                    <span className={styles.summaryValueGreen}>
                      {departTime} {formatVietnameseDate(date)}
                    </span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Loại xe</span>
                    <span className={styles.summaryValue}>{busLabel}</span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Số lượng ghế</span>
                    <span className={styles.summaryValue}>
                      {seatList.length} Ghế
                    </span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Số ghế</span>
                    <span className={styles.summaryValueSeats}>
                      {seatList.join(", ")}
                    </span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Điểm đón</span>
                    <span className={styles.summaryValue}>{pickupPoint}</span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Điểm trả</span>
                    <span className={styles.summaryValue}>{dropoffPoint}</span>
                  </div>

                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>
                      {roundTrip?(index===0?'Tổng tiền lượt đi':'Tổng tiền lượt về'):'Tổng tiền'}
                    </span>
                    <span className={styles.summaryValueGreen}>
                      {totalPrice.toLocaleString("vi-VN")}đ
                    </span>
                  </div>
                </div>
              </div>;
              })}

              {/* Card 3: Chi tiết giá */}
              <div className={styles.summaryCard}>
                <h3 className={styles.summaryTitle}>Chi tiết giá</h3>
                <div className={styles.summaryList} style={{ marginTop: 14 }}>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>{roundTrip?'Tổng tiền hai chiều':'Tổng tiền vé'}</span>
                    <span className={styles.summaryValueHighlight}>
                      {totalPrice.toLocaleString("vi-VN")}đ
                    </span>
                  </div>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Phí thanh toán</span>
                    <span className={styles.summaryValue}>0đ</span>
                  </div>
                  <div className={styles.priceDivider} />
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
        )}
      </main>
    </div>
  );
}

// Bọc Suspense vì trang đọc tham số URL (useSearchParams).
export default function PaymentPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: "80px 16px", textAlign: "center" }}>
          Đang tải thông tin thanh toán...
        </div>
      }
    >
      <PaymentContent />
    </Suspense>
  );
}
