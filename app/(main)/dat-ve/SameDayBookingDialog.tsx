'use client';
import { useEffect, useRef } from 'react';
import type { SameDayBooking } from '@/lib/booking-warning';
import styles from './datVe.module.css';

const day = (value: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value));
const time = (value: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));

export default function SameDayBookingDialog({ conflicts, busy, onBack, onContinue }: {
  conflicts: SameDayBooking[];
  busy: boolean;
  onBack: () => void;
  onContinue: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current, previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = 'hidden';
    return () => { element?.close(); document.body.style.overflow = previousOverflow; };
  }, []);
  return <dialog ref={dialog} className={styles.sameDayDialog} aria-labelledby="same-day-title" aria-describedby="same-day-description" aria-busy={busy} onCancel={event => { event.preventDefault(); if (!busy) onBack(); }}>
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
