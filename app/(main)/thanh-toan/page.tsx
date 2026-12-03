"use client";
import {CustomerTopbar} from "../../_components/CustomerHeader";


import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import type {Ticket} from "../../admin/_lib/data";
import type {Data} from "../../admin/_lib/operations";
import { useSearchParams, useRouter } from "next/navigation";
import styles from "./thanhToan.module.css";


type Payment = {ticketId:string;reference:string;amount:number;bank:string;accountNumber:string;accountName:string;ticketStatus:string;status:string;expiresAt:string;serverTime:string};
type Details = {operations:Data;tickets:(Ticket&{departure?:string})[]};

function formatVietnameseDate(dateStr: string): string {
  if (!dateStr) return "—";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function PaymentContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const ids=(searchParams.get('tickets')??searchParams.get('ticket')??'').split(',').filter(id=>/^VE(?:[0-9]+|-[a-zA-Z0-9]+)$/.test(id)).slice(0,5);
  const bookingCode=ids[0]??'';
  const [payment,setPayment]=useState<Payment>();
  const [details,setDetails]=useState<Details>();
  const [error,setError]=useState('');
  const [canceling,setCanceling]=useState(false);
  const cancelPending=useRef(false);
  const [secondsLeft,setSecondsLeft]=useState(600);
  const [clockOffset,setClockOffset]=useState(0);
  const ticket=details?.tickets.find(t=>t.id===bookingCode);
  const trip=details?.operations.trips.find(t=>t.id===ticket?.trip);
  const route=details?.operations.routes.find(r=>r.id===trip?.route);
  const vehicle=details?.operations.vehicles.find(v=>v.id===trip?.vehicle);
  const from=route?.from??'—',to=route?.to??'—',fromStation=from,toStation=to;
  const departTime=trip?.depart.slice(11,16)??'',arriveTime=trip?.arrive.slice(11,16)??'';
  const date=trip?.depart.slice(0,10)??ticket?.departure?.slice(0,10)??'';
  const busLabel=vehicle?.type??'',seatList=ticket?[ticket.seat]:[];
  const totalPrice=payment?.amount??0,grandTotal=totalPrice;
  const fullName=ticket?.name??'',phone=ticket?.phone??'';
  const email=ticket?.note?.match(/Email liên hệ: (.+)/)?.[1]??'—';
  const pickupPoint=from,dropoffPoint=to;
  const isPaid=payment&&['Đã thanh toán','Đã lên xe'].includes(payment.ticketStatus);
  const expired=secondsLeft===0||payment?.ticketStatus==='Đã hủy';
  const paymentError=error||(expired?'Vé đã hết thời gian thanh toán hoặc bị hủy. Không tiếp tục chuyển tiền. Nếu đã chuyển tiền, vui lòng liên hệ để đối soát.':payment?.status==='Cần đối soát'?'Giao dịch cần đối soát. Vui lòng liên hệ nhà xe.':'');
  useEffect(()=>{if(!bookingCode)return;const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
   async function load(){try{let response=await fetch('/api/payments/'+encodeURIComponent(bookingCode),{cache:'no-store',signal:controller.signal});if(response.status===404)response=await fetch('/api/payments/'+encodeURIComponent(bookingCode),{method:'POST',signal:controller.signal});const value=await response.json();if(response.status===401){router.replace('/login?next='+encodeURIComponent('/thanh-toan?tickets='+bookingCode));return;}if(!response.ok)throw Error(value.message);const r=await fetch('/api/customer',{cache:'no-store',signal:controller.signal});const d=await r.json();if(!r.ok)throw Error(d.message);if(!controller.signal.aborted&&!cancelPending.current){setPayment(value);setDetails(d);setClockOffset(Date.parse(value.serverTime)-Date.now());setError('');}}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể tải thanh toán.');}finally{if(!controller.signal.aborted)timer=setTimeout(()=>void load(),3000)}}
   void load();return()=>{controller.abort();clearTimeout(timer)};
  },[bookingCode,router]);
  useEffect(()=>{if(!payment)return;const tick=()=>setSecondsLeft(Math.max(0,Math.ceil((Date.parse(payment.expiresAt)-Date.now()-clockOffset)/1000)));tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer)},[payment,clockOffset]);
  async function cancelPayment(){
   if(cancelPending.current||!bookingCode)return;
   cancelPending.current=true;setCanceling(true);setError('');
   try{
    const response=await fetch('/api/customer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'cancel',ticket:{id:bookingCode,note:'Khách hàng hủy thanh toán'}})});
    const result=await response.json();
    if(response.status===401){router.replace('/login?next='+encodeURIComponent('/thanh-toan?tickets='+bookingCode));return;}
    if(!response.ok){
     if(response.status===409){
      const latest=await fetch('/api/payments/'+encodeURIComponent(bookingCode),{cache:'no-store'});
      if(latest.ok){const current=await latest.json();setPayment(current);if(current.ticketStatus==='Đã hủy'){router.replace('/ve-cua-toi');router.refresh();return;}if(['Đã thanh toán','Đã lên xe'].includes(current.ticketStatus))throw Error('Vé đã được thanh toán, không thể hủy thanh toán.');}
     }
     throw Error(result.message||'Không thể hủy thanh toán. Vui lòng thử lại.');
    }
    router.replace('/ve-cua-toi');router.refresh();
   }catch(e){setError(e instanceof Error?e.message:'Không thể hủy thanh toán. Vui lòng thử lại.');}
   finally{cancelPending.current=false;setCanceling(false);}
  }
  const minutesStr=String(Math.floor(secondsLeft/60)).padStart(2,'0'),secondsStr=String(secondsLeft%60).padStart(2,'0');
  const nextUrl=ids.length>1?'/thanh-toan?tickets='+ids.slice(1).map(encodeURIComponent).join(','):'/';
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
              onClick={() => router.back()}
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
            <div className={styles.successHeaderBox}>
              <div className={styles.successIcon}>✓</div>
              <h2>Thanh toán thành công! Vé của bạn đã được xuất</h2>
              <p>
                Vui lòng lưu vé điện tử và xuất trình mã QR khi lên xe.
              </p>
            </div>

            <div className={styles.eTicketCard}>
              <div className={styles.eTicketTop}>
                <div>
                  <span className={styles.eTicketBrand}>FUNTRIP BUS LINES</span>
                  <h3 className={styles.eTicketRoute}>
                    {from} → {to}
                  </h3>
                </div>
                <div className={styles.eTicketCodeBox}>
                  <span>MÃ ĐẶT VÉ</span>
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
                    Đưa mã này cho nhân viên khi lên xe
                  </span>
                  <span className={styles.paidStatusBadge}>ĐÃ THANH TOÁN</span>
                </div>
              </div>

              <div className={styles.eTicketFooter}>
                <div>
                  <span>Tổng tiền đã thanh toán:</span>
                  <strong className={styles.eTicketPrice}>
                    {grandTotal.toLocaleString("vi-VN")}đ
                  </strong>
                </div>

                <div className={styles.eTicketActions}>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className={styles.printBtn}
                  >
                    In vé / Lưu PDF
                  </button>
                  <Link href={nextUrl} className={styles.homeBackBtn}>
                    {ids.length>1?'Thanh toán vé tiếp theo':'Về trang chủ'}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* =============================================================
             GIAO DIỆN THANH TOÁN 2 CỘT (MÃ QR NGÂN HÀNG + THÔNG TIN VÉ PHẢI)
             ============================================================= */
          <div className={styles.paymentGrid}>
            {/* CỘT TRÁI: THANH TOÁN QUA MÃ QR NGÂN HÀNG */}
            <div className={styles.leftColumn}>
              <section className={`${styles.cardBox} ${styles.qrPaymentCard}`}>
                <div className={styles.qrPaymentHeader}><h2 className={styles.cardTitle}>Thanh toán QR · {bookingCode}</h2><button type="button" onClick={()=>router.back()} aria-label="Đóng thanh toán" className={styles.qrCloseIcon}>×</button></div>
                {!expired&&<>
                  <div className={styles.qrPaymentFrame}>
                    <div className={styles.qrPaymentBrands}><span>{payment.bank.toUpperCase()==='SACOMBANK'?'Sacombank':payment.bank}</span><strong><span>Viet</span>QR</strong></div>
                    <Image unoptimized className={styles.qrPaymentImage} src={'/api/payments/'+encodeURIComponent(bookingCode)+'/qr'} alt={'QR chuyển khoản '+bookingCode} width={260} height={260} onError={()=>setError('Không tải được QR. Vui lòng thử lại.')}/>
                  </div>
                  <div className={styles.qrPaymentCountdown}><span>Thời gian còn lại</span><strong>{minutesStr}:{secondsStr}</strong></div>
                </>}
                {paymentError&&<div role="alert" className={styles.errorAlert}>{paymentError}</div>}
                <dl className={styles.qrPaymentFacts}>
                  <dt>Số tài khoản</dt><dd>{payment.accountNumber}</dd>
                  <dt>Chủ tài khoản</dt><dd>{payment.accountName}</dd>
                  <dt>Nội dung chuyển khoản</dt><dd><strong>{payment.reference}</strong></dd>
                </dl>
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
              <div className={styles.summaryCard}>
                <div className={styles.summaryHeader}>
                  <h3 className={styles.summaryTitle}>Thông tin chuyến đi</h3>
                  <span className={styles.codeTag}>{bookingCode}</span>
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
                      Tổng tiền lượt đi
                    </span>
                    <span className={styles.summaryValueGreen}>
                      {totalPrice.toLocaleString("vi-VN")}đ
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 3: Chi tiết giá */}
              <div className={styles.summaryCard}>
                <h3 className={styles.summaryTitle}>Chi tiết giá</h3>
                <div className={styles.summaryList} style={{ marginTop: 14 }}>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryLabel}>Giá vé lượt đi</span>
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