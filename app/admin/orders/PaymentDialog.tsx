'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Modal } from '../_components/ui';
import { type Ticket } from '../_lib/data';
import { useAdmin } from '../_lib/store';

type Payment = {
  reference: string; amount: number; bank: string; accountNumber: string;
  accountName: string; status: string; ticketStatus: string; expiresAt: string; serverTime: string;
};

export default function PaymentDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const { refresh } = useAdmin();
  const [payment, setPayment] = useState<Payment>();
  const [error, setError] = useState('');
  const [imageError, setImageError] = useState(false);
  const [remaining, setRemaining] = useState(600);
  const [clockOffset, setClockOffset] = useState(0);
  useEffect(() => {
    if (!payment) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((Date.parse(payment.expiresAt) - Date.now() - clockOffset) / 1000)));
    tick(); const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [payment, clockOffset]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let finished = false;
    async function read() {
      try {
        const response = await fetch(`/api/admin/payments/${encodeURIComponent(ticket.id)}`, {
          method: 'GET', signal: controller.signal, cache: 'no-store',
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? 'Không thể tải thông tin thanh toán.');
        if (controller.signal.aborted) return;
        setClockOffset(Date.parse(result.serverTime) - Date.now()); setPayment(result); setError('');
        if (result.ticketStatus !== 'Chờ thanh toán') {
          finished = true;
          await refresh();
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Mất kết nối, đang thử lại...');
      } finally {
        if (!controller.signal.aborted && !finished) timer = setTimeout(() => void read(), 5000);
      }
    }
    async function start() {
      try {
        const response = await fetch(`/api/admin/payments/${encodeURIComponent(ticket.id)}`, { method: 'POST', signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? 'Không thể tạo QR thanh toán.');
        if (controller.signal.aborted) return;
        setClockOffset(Date.parse(result.serverTime) - Date.now()); setPayment(result);
        timer = setTimeout(() => void read(), 5000);
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không thể tạo QR thanh toán.');
      }
    }
    void start();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [ticket.id, refresh]);

  const paid = payment && ['Đã thanh toán', 'Đã lên xe'].includes(payment.ticketStatus);
  const canceled = payment?.ticketStatus === 'Đã hủy';
  const expired = remaining === 0;
  const countdown = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  return <Modal title={`Thanh toán QR · ${ticket.id}`} onClose={onClose}>
    {error && <p className="ft-notice is-error" role="alert">{error}</p>}
    {!payment && !error && <p role="status">Đang tạo mã QR thanh toán...</p>}
    {payment && <div className="ft-payment-card">
      {paid ? <p className="ft-notice" role="status">Đã xác nhận thanh toán vé {ticket.id}.</p>
        : canceled ? <p className="ft-notice is-error">Vé đã hủy. Không tiếp tục chuyển tiền.</p> : expired ? <p className="ft-notice is-error" role="status">Đã hết 10 phút thanh toán. Vé sẽ tự động hủy và trả lại ghế trống. Nếu đã chuyển tiền, vui lòng liên hệ để đối soát.</p> : <>
          <div className="ft-payment-qr">
            <div className="ft-payment-brands"><span className="ft-payment-bank">{payment.bank.toUpperCase() === 'SACOMBANK' ? 'Sacombank' : payment.bank}</span><div className="ft-payment-brand" aria-label="VietQR"><span>Viet</span><strong>QR</strong></div></div>
            <Image unoptimized src={`/api/admin/payments/${encodeURIComponent(ticket.id)}/qr`} alt={`QR chuyển khoản cho vé ${ticket.id}`} width={240} height={240} style={{ width: 'clamp(140px, calc(100dvh - 370px), 220px)', maxWidth: '100%', height: 'auto', display: 'block' }} onError={() => setImageError(true)} />
          </div>
          <div className="ft-payment-countdown"><div className={`ft-payment-timer${remaining <= 60 ? " is-urgent" : ""}`}><span>Thời gian còn lại</span><strong aria-label="Thời gian thanh toán còn lại">{countdown}</strong></div></div>
          {imageError && <p className="ft-notice is-error">Chưa tải được QR. Bạn có thể chuyển khoản theo thông tin bên dưới.</p>}
          {payment.status === 'Cần đối soát' && <p className="ft-notice is-error">Đã nhận giao dịch cần đối soát. Kiểm tra số tiền và nhật ký trước khi xác nhận.</p>
            }
        </>}
      <dl className="ft-details ft-payment-details">
        <dt>Số tài khoản</dt><dd>{payment.accountNumber}</dd>
        <dt>Chủ tài khoản</dt><dd>{payment.accountName}</dd>
        <dt>Nội dung chuyển khoản</dt><dd><strong>{payment.reference}</strong></dd>
      </dl>
    </div>}
    <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={onClose}>Đóng</button></div>
  </Modal>;
}
