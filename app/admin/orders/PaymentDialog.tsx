'use client';

import Image from 'next/image';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from '../_components/ui';
import { type Ticket } from '../_lib/data';
import { useAdmin } from '../_lib/store';

// Thông tin thanh toán QR do server trả về.
interface Payment {
  ticketIds?: string[];  // các vé được thanh toán chung một lần
  reference: string;     // nội dung chuyển khoản
  amount: number;
  bank: string;
  accountNumber: string;
  accountName: string;
  status: string;        // trạng thái giao dịch
  ticketStatus: string;  // trạng thái vé
  expiresAt: string;     // hạn thanh toán
  serverTime: string;    // giờ trên server, để tính đồng hồ đếm ngược cho chính xác
}

interface PaymentDialogProps {
  ticket: Ticket;
  onClose: () => void;
}

// Hộp thoại thanh toán QR cho một vé: tạo QR, đếm ngược 10 phút và tự kiểm tra đã thanh toán chưa.
export default function PaymentDialog({ ticket, onClose }: PaymentDialogProps) {
  const { refresh } = useAdmin();
  const [payment, setPayment] = useState<Payment>();
  const [error, setError] = useState('');
  const [imageError, setImageError] = useState(false);
  const [remaining, setRemaining] = useState(600);    // số giây còn lại
  const [clockOffset, setClockOffset] = useState(0);  // chênh lệch giờ server so với máy (ms)

  // Đồng hồ đếm ngược: cập nhật số giây còn lại mỗi giây (theo giờ server).
  useEffect(() => {
    if (!payment) {
      return;
    }
    const expiresAt = payment.expiresAt;
    function tick() {
      const millisecondsLeft = Date.parse(expiresAt) - Date.now() - clockOffset;
      setRemaining(Math.max(0, Math.ceil(millisecondsLeft / 1000)));
    }
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [payment, clockOffset]);

  // Tạo QR thanh toán, rồi cứ 5 giây kiểm tra lại cho đến khi vé không còn "Chờ thanh toán".
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let finished = false;

    // Kiểm tra trạng thái thanh toán.
    async function read() {
      try {
        const response = await fetch(`/api/admin/payments/${encodeURIComponent(ticket.id)}`, {
          method: 'GET', signal: controller.signal, cache: 'no-store',
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message ?? 'Không thể tải thông tin thanh toán.');
        }
        if (controller.signal.aborted) {
          return;
        }
        setClockOffset(Date.parse(result.serverTime) - Date.now());
        setPayment(result);
        setError('');
        // Vé đã thanh toán/hủy: dừng kiểm tra và cập nhật danh sách vé.
        if (result.ticketStatus !== 'Chờ thanh toán') {
          finished = true;
          await refresh();
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Mất kết nối, đang thử lại...');
        }
      } finally {
        if (!controller.signal.aborted && !finished) {
          timer = setTimeout(() => void read(), 5000);
        }
      }
    }

    // Tạo QR thanh toán lần đầu.
    async function start() {
      try {
        const response = await fetch(`/api/admin/payments/${encodeURIComponent(ticket.id)}`, { method: 'POST', signal: controller.signal });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message ?? 'Không thể tạo QR thanh toán.');
        }
        if (controller.signal.aborted) {
          return;
        }
        setClockOffset(Date.parse(result.serverTime) - Date.now());
        setPayment(result);
        timer = setTimeout(() => void read(), 5000);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Không thể tạo QR thanh toán.');
        }
      }
    }

    void start();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [ticket.id, refresh]);

  const paid = payment && ['Đã thanh toán', 'Đã lên xe'].includes(payment.ticketStatus);
  const canceled = payment?.ticketStatus === 'Đã hủy';
  const expired = remaining === 0;

  // Đổi số giây còn lại thành dạng mm:ss.
  const minutesText = String(Math.floor(remaining / 60)).padStart(2, '0');
  const secondsText = String(remaining % 60).padStart(2, '0');
  const countdown = `${minutesText}:${secondsText}`;

  // Nội dung chính theo trạng thái: đã thanh toán / đã hủy / hết hạn / đang chờ quét QR.
  let paymentBody: ReactNode = null;
  if (payment) {
    let bankName = payment.bank;
    if (payment.bank.toUpperCase() === 'SACOMBANK') {
      bankName = 'Sacombank';
    }

    if (paid) {
      paymentBody = <p className="ft-notice" role="status">Đã xác nhận thanh toán vé {ticket.id}.</p>;
    } else if (canceled) {
      paymentBody = <p className="ft-notice is-error">Vé đã hủy. Không tiếp tục chuyển tiền.</p>;
    } else if (expired) {
      paymentBody = <p className="ft-notice is-error" role="status">Đã hết 10 phút thanh toán. Vé sẽ tự động hủy và trả lại ghế trống. Nếu đã chuyển tiền, vui lòng liên hệ để đối soát.</p>;
    } else {
      paymentBody = <>
          <div className="ft-payment-qr">
            <div className="ft-payment-brands"><span className="ft-payment-bank">{bankName}</span><div className="ft-payment-brand" aria-label="VietQR"><span>Viet</span><strong>QR</strong></div></div>
            <Image unoptimized src={`/api/admin/payments/${encodeURIComponent(ticket.id)}/qr`} alt={`QR chuyển khoản cho vé ${ticket.id}`} width={240} height={240} style={{ width: 'clamp(140px, calc(100dvh - 370px), 220px)', maxWidth: '100%', height: 'auto', display: 'block' }} onError={() => setImageError(true)} />
          </div>
          <div className="ft-payment-countdown"><div className={`ft-payment-timer${remaining <= 60 ? " is-urgent" : ""}`}><span>Thời gian còn lại</span><strong aria-label="Thời gian thanh toán còn lại">{countdown}</strong></div></div>
          {imageError && <p className="ft-notice is-error">Chưa tải được QR. Vui lòng thử lại.</p>}
          {payment.status === 'Cần đối soát' && <p className="ft-notice is-error">Đã nhận giao dịch cần đối soát. Kiểm tra số tiền và nhật ký trước khi xác nhận.</p>
            }
        </>;
    }
  }

  return <Modal title={`Thanh toán QR · ${ticket.id}`} onClose={onClose}>
    {error && <p className="ft-notice is-error" role="alert">{error}</p>}
    {!payment && !error && <p role="status">Đang tạo mã QR thanh toán...</p>}
    {payment && <div className="ft-payment-card">
      <p className="ft-notice">Thanh toán một lần · {payment.ticketIds?.join(', ')||ticket.id} · {payment.amount.toLocaleString('vi-VN')}đ</p>
      {paymentBody}
    </div>}
    <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={onClose}>Đóng</button></div>
  </Modal>;
}
