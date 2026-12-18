'use client';
import { useEffect, useRef, type SyntheticEvent } from 'react';
import type { SameDayBooking } from '@/lib/booking-warning';
import styles from './datVe.module.css';

// Ngày theo giờ Việt Nam, dạng 'DD/MM/YYYY'.
function day(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value));
}

// Giờ theo giờ Việt Nam, dạng 24 giờ 'HH:mm'.
function time(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
}

interface SameDayBookingDialogProps {
  conflicts: SameDayBooking[]; // các vé đã có cùng ngày khởi hành
  busy: boolean;               // đang đặt vé
  onBack: () => void;
  onContinue: () => void;
}

// Hộp thoại cảnh báo khách đã có vé cùng ngày, cho chọn quay lại hoặc vẫn đặt tiếp.
export default function SameDayBookingDialog({ conflicts, busy, onBack, onContinue }: SameDayBookingDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  // Mở hộp thoại và khóa cuộn trang phía sau; khi đóng thì trả lại như cũ.
  useEffect(() => {
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Nhấn Escape: quay lại (trừ khi đang đặt vé).
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!busy) onBack();
  }

  return <dialog ref={dialog} className={styles.sameDayDialog} aria-labelledby="same-day-title" aria-describedby="same-day-description" aria-busy={busy} onCancel={handleCancel}>
    <span className={styles.warningIcon} aria-hidden="true">!</span>
    <h2 id="same-day-title">Bạn đã có vé cùng ngày</h2>
    <p id="same-day-description">Bạn đã có vé khởi hành ngày <strong>{day(conflicts[0].departure)}</strong> vào các giờ dưới đây. Vui lòng kiểm tra để tránh đặt nhầm lịch đi.</p>
    <ul className={styles.sameDayList}>
      {conflicts.map(conflict => <li key={conflict.trip}>
        <strong>{time(conflict.departure)} · {conflict.from} → {conflict.to}</strong>
        <span>{conflict.trip} · Vé {conflict.tickets.join(', ')} · Ghế {conflict.seats.join(', ')}</span>
      </li>)}
    </ul>
    <p className={styles.sameDayHint}>Nếu đặt giúp người khác hoặc vẫn muốn đặt thêm, bạn có thể tiếp tục.</p>
    <div className={styles.sameDayActions}>
      <button type="button" disabled={busy} onClick={onBack} autoFocus>Quay lại</button>
      <button type="button" className={styles.continueBooking} disabled={busy} onClick={onContinue}>{busy ? 'Đang đặt vé…' : 'Tiếp tục đặt vé'}</button>
    </div>
  </dialog>;
}
