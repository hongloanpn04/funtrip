'use client';
import Image from 'next/image';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal } from '../_components/ui';
import { money, dateTime, type Ticket } from '../_lib/data';
import { useAdmin } from '../_lib/store';
import { refundBanks } from '@/lib/refund-banks';
import { CHANGE_LOCK_HOURS } from '@/lib/ticket-change-policy';
import type { Refund, RefundEligibility } from '@/lib/refunds';

interface RefundDialogProps {
  ticket: Ticket;
  onClose: () => void;
}

// Hộp thoại hoàn tiền một vé: tạo yêu cầu hoàn (QR chuyển khoản) và theo dõi trạng thái hoàn tiền.
export default function RefundDialog({ ticket, onClose }: RefundDialogProps) {
  const { refresh } = useAdmin();
  const pending = useRef(false); // đang gửi yêu cầu tạo hoàn tiền
  const version = useRef(0);     // tăng mỗi lần gửi, để bỏ qua kết quả tải cũ về muộn
  // undefined = đang tải; null = chưa có yêu cầu hoàn; có giá trị = yêu cầu hoàn hiện tại.
  const [refund, setRefund] = useState<Refund | null>();
  const [error, setError] = useState('');         // lỗi khi tạo yêu cầu
  const [loadError, setLoadError] = useState(''); // lỗi khi tải thông tin
  const [busy, setBusy] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [imageVersion, setImageVersion] = useState(0); // tăng để tải lại ảnh QR
  const [eligibility, setEligibility] = useState<RefundEligibility>();

  // Tải thông tin hoàn tiền và tự tải lại mỗi 5 giây cho đến khi hoàn tiền xong (không còn "Chờ chuyển tiền").
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let finished = false;

    async function read() {
      const requestedVersion = version.current;
      try {
        const response = await fetch('/api/admin/refunds/' + encodeURIComponent(ticket.id), { cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) {
          throw Error(data.message ?? 'Không thể tải yêu cầu hoàn tiền.');
        }
        // Bỏ qua kết quả nếu đã đóng hộp thoại, hoặc vừa gửi yêu cầu mới trong lúc đang tải.
        if (controller.signal.aborted || requestedVersion !== version.current || pending.current) {
          return;
        }
        setRefund(data.refund);
        setEligibility(data.eligibility);
        setLoadError('');
        // Hoàn tiền đã có kết quả: dừng tải lại và cập nhật danh sách vé.
        if (data.refund && data.refund.status !== 'Chờ chuyển tiền') {
          finished = true;
          await refresh();
        }
      } catch (e) {
        if (!controller.signal.aborted && requestedVersion === version.current) {
          setLoadError(e instanceof Error ? e.message : 'Không thể kết nối.');
        }
      } finally {
        if (!controller.signal.aborted && !finished) {
          timer = setTimeout(() => void read(), 5000);
        }
      }
    }

    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [ticket.id, refresh]);

  // Gửi thông tin tài khoản nhận hoàn để tạo QR hoàn tiền.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) {
      return;
    }
    const values = Object.fromEntries(new FormData(event.currentTarget));
    pending.current = true;
    version.current++;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/refunds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...values, ticketId: ticket.id }) });
      const data = await response.json();
      if (!response.ok) {
        throw Error(data.message ?? 'Không thể tạo yêu cầu hoàn tiền.');
      }
      setRefund(data.refund);
      setEligibility(data.eligibility);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể kết nối. Hãy mở lại yêu cầu để kiểm tra trước khi thử lại.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  // Không cho đóng hộp thoại khi đang gửi.
  function closeIfIdle() {
    if (!busy) {
      onClose();
    }
  }

  function reloadQr() {
    setImageError(false);
    setImageVersion(value => value + 1);
  }

  // Câu thông báo theo trạng thái hoàn tiền.
  let statusMessage = 'Chờ chuyển tiền — chưa ghi nhận hoàn tiền.';
  if (refund?.status === 'Đã hoàn tiền') {
    statusMessage = 'Ngân hàng đã ghi nhận giao dịch hoàn tiền. Vé đã hủy và ghế đã được trả.';
  } else if (refund?.status === 'Cần đối soát') {
    statusMessage = 'Giao dịch hoàn tiền cần đối soát. Kiểm tra giao dịch ngân hàng trước khi chuyển thêm.';
  }

  return <Modal title={`Hoàn tiền · ${ticket.id}`} onClose={closeIfIdle}>
    <div className="ft-refund-card">
      <p className="ft-refund-amount">Số tiền hoàn <strong>{money(refund?.amount ?? ticket.price)}</strong></p>
      {error && <p className="ft-notice is-error" role="alert">{error}</p>}
      {loadError && <p className="ft-notice is-error" role="alert">{loadError}</p>}
      {refund === undefined && !loadError && <p role="status">Đang tải thông tin hoàn tiền…</p>}
      {refund === null && eligibility && !eligibility.allowed && <><p role="alert" className="ft-notice is-error">{eligibility.reason}</p><p>Hạn tạo yêu cầu hoàn: {dateTime(eligibility.deadline)}.</p><div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={onClose}>Đóng</button></div></>}
      {refund === null && eligibility?.allowed && <form onSubmit={submit} onChange={() => setError('')}>
        <p>Chỉ tạo yêu cầu hoàn tiền vé khi còn ít nhất {CHANGE_LOCK_HOURS} tiếng trước giờ khởi hành. Hoàn toàn bộ số tiền thực trả, không thu phí.</p>
        <p>Nhập tài khoản nhận hoàn do khách cung cấp. Tạo QR chưa chuyển tiền và chưa hủy vé.</p>
        <div className="ft-form-grid">
          <label className="ft-form-field"><span>Ngân hàng nhận</span><select name="bankBin" defaultValue="" required disabled={busy}><option value="">Chọn ngân hàng của khách</option>{refundBanks.map(bank => <option key={bank.bin} value={bank.bin}>{bank.name}</option>)}</select></label>
          <label className="ft-form-field"><span>Số tài khoản nhận</span><input name="accountNumber" autoComplete="off" maxLength={19} pattern="[A-Za-z0-9]{1,19}" required disabled={busy}/></label>
          <label className="ft-form-field"><span>Tên chủ tài khoản nhận</span><input name="accountName" autoComplete="off" maxLength={80} required disabled={busy}/></label>
          <label className="ft-form-field"><span>Lý do hoàn tiền</span><input name="reason" maxLength={1000} required disabled={busy}/></label>
        </div>
        <p className="ft-secondary">Kiểm tra đúng ngân hàng, số tài khoản và tên người nhận trước khi tạo QR.</p>
        <p className="ft-secondary">Hạn tạo yêu cầu hoàn: {dateTime(eligibility.deadline)}.</p>
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" disabled={busy} onClick={onClose}>Đóng</button><button className="ft-primary-button" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo QR hoàn tiền'}</button></div>
      </form>}
      {refund && <>
        <p className="ft-notice">Lý do hoàn tiền: {refund.reason}</p>
        {ticket.status==='Đã hủy'&&!refund.ticketRefunded&&<p className="ft-notice">Vé đã hủy và ghế đã được trả. Cần chuyển hoàn tiền cho khách theo yêu cầu dưới đây.</p>}
        <p className={'ft-notice' + (refund.status === 'Cần đối soát' ? ' is-error' : '')} role="status">{statusMessage}</p>
        {refund.status === 'Chờ chuyển tiền' && !refund.ticketRefunded && <>
          <div className="ft-refund-qr"><Image unoptimized src={'/api/admin/refunds/' + encodeURIComponent(ticket.id) + '/qr?v=' + imageVersion} alt={'QR hoàn tiền vé ' + ticket.id} width={220} height={220} onError={() => setImageError(true)}/></div>
          {imageError && <p role="alert">Chưa tải được QR. <button type="button" className="ft-outline-button" onClick={reloadQr}>Tải lại QR</button></p>}
        </>}
        <dl className="ft-refund-facts"><dt>Ngân hàng nhận</dt><dd>{refund.bankName}</dd><dt>Số tài khoản</dt><dd>{refund.accountNumber}</dd><dt>Chủ tài khoản</dt><dd>{refund.accountName}</dd><dt>Nội dung chuyển</dt><dd><strong>{refund.reference}</strong></dd>{refund.bankReference && <><dt>Mã giao dịch ngân hàng</dt><dd>{refund.bankReference}</dd></>}</dl>
        {refund.status === 'Chờ chuyển tiền' && <p className="ft-refund-help">Quét QR bằng app ngân hàng, kiểm tra tên người nhận và chuyển từ tài khoản {refund.sourceBank} · {refund.sourceAccount}. Giữ nguyên số tiền và nội dung. Web tự cập nhật khi SePay báo giao dịch tiền ra.</p>}
        {refund.issue && <p role="alert" className="ft-notice is-error">{refund.issue}</p>}
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={onClose}>Đóng</button></div>
      </>}
    </div>
  </Modal>;
}
