'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { InlineForm } from '../_components/ui';
import { useAdmin } from '../_lib/store';
import { seatsForTrip, type Row } from '../_lib/operations';
import { dateTime, money, routeName, type Ticket } from '../_lib/data';
import CustomerContactFields from './CustomerContactFields';

// Giá vé do server tính.
interface Price {
  base: number;     // giá cơ sở
  fee: number;      // phụ thu
  discount: number; // giảm giá
  total: number;    // tổng tiền
}

// Kết quả tính giá gần nhất, kèm khóa (chuyến, ghế, mã giảm giá...) đã dùng để tính.
interface Pricing {
  key: string;
  price?: Price;
  error?: string;
}

interface AdminBookingFormProps {
  onClose: () => void;
  onSaved: (ticket: Ticket) => void;
}

// Form quản trị viên đặt vé hộ khách: chọn chuyến, ghế, mã giảm giá; server tính giá rồi đặt vé.
export default function AdminBookingForm({ onClose, onSaved }: AdminBookingFormProps) {
  const { operations, tickets, refresh } = useAdmin();
  const [openedAt] = useState(() => Date.now()); // thời điểm mở form, chỉ cho chọn chuyến khởi hành sau thời điểm này
  const [tripId, setTripId] = useState('');
  const [seat, setSeat] = useState('');
  const [voucher, setVoucher] = useState('');               // mã giảm giá đang gõ
  const [appliedVoucher, setAppliedVoucher] = useState(''); // mã giảm giá đã bấm "Áp dụng"
  const [revision, setRevision] = useState(0);              // tăng để buộc tính lại giá
  const [pricing, setPricing] = useState<Pricing>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false); // đang gửi đặt vé

  // Chỉ dùng kết quả tính giá nếu nó đúng với lựa chọn hiện tại.
  const key = JSON.stringify([tripId, seat, appliedVoucher, revision]);
  const isCurrentPricing = pricing?.key === key;
  let price: Price | undefined = undefined;
  let priceError: string | undefined = undefined;
  if (isCurrentPricing) {
    price = pricing.price;
    priceError = pricing.error;
  }
  const waitingForPrice = Boolean(tripId && seat && !isCurrentPricing);

  // Ghế đã có người đặt trên chuyến đang chọn (vé đã hủy/đã đổi không tính).
  function taken(code: string) {
    return tickets.some(ticket => ticket.trip === tripId && ticket.seat === code && !['Đã hủy', 'Đã đổi'].includes(ticket.status));
  }

  // Chuyến được phép đặt: đã lên lịch, chưa khởi hành, tuyến đang hoạt động và xe sẵn sàng.
  function isBookable(trip: Row) {
    if (trip.status !== 'Đã lên lịch') {
      return false;
    }
    if (!(new Date(`${trip.depart}:00+07:00`).getTime() > openedAt)) {
      return false;
    }
    const routeActive = operations.routes.some(route => route.id === trip.route && route.status === 'Đang hoạt động');
    if (!routeActive) {
      return false;
    }
    return operations.vehicles.some(vehicle => vehicle.id === trip.vehicle && vehicle.status === 'Sẵn sàng');
  }

  const trips: Row[] = [];
  for (const trip of operations.trips) {
    if (isBookable(trip)) {
      trips.push(trip);
    }
  }

  // Tính giá mỗi khi đổi chuyến, ghế hoặc mã giảm giá.
  useEffect(() => {
    if (!tripId || !seat) {
      return;
    }
    const controller = new AbortController();
    async function calculate() {
      try {
        const response = await fetch('/api/admin/quote', {
          method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trip: tripId, seat, voucher: appliedVoucher }),
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message ?? 'Không thể tính giá vé.');
        }
        if (!controller.signal.aborted) {
          setPricing({ key, price: result });
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setPricing({ key, error: e instanceof Error ? e.message : 'Không thể tính giá vé.' });
        }
      }
    }
    void calculate();
    return () => controller.abort();
  }, [tripId, seat, appliedVoucher, key]);

  // Không cho đóng form khi đang gửi.
  function closeIfIdle() {
    if (!pending.current) {
      onClose();
    }
  }

  // Gửi đặt vé. Lỗi thì tính lại giá và tải lại danh sách (có thể ghế vừa bị người khác đặt).
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !price) {
      return;
    }
    if (taken(seat)) {
      setError('Ghế đã được đặt. Vui lòng chọn ghế khác.');
      return;
    }
    const form = new FormData(event.currentTarget);
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/admin/tickets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'book', expectedTotal: price.total, voucher: appliedVoucher,
          ticket: { name: String(form.get('name') ?? '').trim(), phone: String(form.get('phone') ?? '').trim(), trip: tripId, seat } }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message ?? 'Không thể đặt vé.');
      }
      await refresh();
      onSaved(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không nhận được phản hồi. Hãy kiểm tra danh sách trước khi đặt lại.');
      setRevision(value => value + 1);
      await refresh().catch(() => {});
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  // Đổi chuyến thì bỏ ghế đã chọn.
  function changeTrip(value: string) {
    setTripId(value);
    setSeat('');
    setError('');
  }

  function changeSeat(value: string) {
    setSeat(value);
    setError('');
  }

  // Áp dụng mã giảm giá và tính lại giá.
  function applyVoucher() {
    setAppliedVoucher(voucher.trim());
    setRevision(value => value + 1);
  }

  // Khung giá vé: đang tính / lỗi / chi tiết giá / hướng dẫn chọn chuyến.
  let priceSection: ReactNode;
  if (waitingForPrice) {
    priceSection = <p>Đang tính giá vé...</p>;
  } else if (priceError) {
    priceSection = <p className="ft-notice is-error" role="alert">{priceError}</p>;
  } else if (price) {
    priceSection = <dl className="ft-details">
          <dt>Giá cơ sở</dt><dd>{money(price.base)}</dd>
          <dt>Phụ thu</dt><dd>{money(price.fee)}</dd>
          <dt>Giảm giá{appliedVoucher ? ` · ${appliedVoucher}` : ''}</dt><dd>−{money(price.discount)}</dd>
          <dt className="ft-booking-total">Tổng tiền</dt><dd className="ft-booking-total">{money(price.total)}</dd>
        </dl>;
  } else {
    priceSection = <p className="ft-secondary">Chọn chuyến và ghế để xem tổng tiền.</p>;
  }

  return <InlineForm title="Đặt vé" onClose={closeIfIdle}>
    <form onSubmit={submit}>
      <fieldset disabled={saving} className="ft-booking-fields">
        <div className="ft-form-grid">
          <CustomerContactFields />
          <label className="ft-form-field"><span>Chuyến xe</span>
            <select value={tripId} required onChange={event => changeTrip(event.target.value)}>
              <option value="">Chọn chuyến</option>
              {trips.map(trip => <option key={trip.id} value={trip.id}>{trip.id} · {routeName(operations, trip.route)} · {dateTime(trip.depart)}</option>)}
            </select>
          </label>
          <label className="ft-form-field"><span>Ghế còn trống</span>
            <select value={seat} required disabled={!tripId || saving} onChange={event => changeSeat(event.target.value)}>
              <option value="">{tripId ? 'Chọn ghế' : 'Chọn chuyến trước'}</option>
              {seatsForTrip(operations, tripId).map(code => <option key={code} value={code} disabled={taken(code)}>{code}{taken(code) ? ' · Đã đặt' : ''}</option>)}
            </select>
          </label>
        </div>
        <div className="ft-booking-voucher">
          <label className="ft-form-field"><span>Mã giảm giá (nếu có)</span><input value={voucher} onChange={event => setVoucher(event.target.value.toUpperCase())} placeholder="Nhập mã giảm giá" /></label>
          <button type="button" className="ft-outline-button" disabled={!tripId || !seat} onClick={applyVoucher}>Áp dụng</button>
        </div>
      </fieldset>
      <section className="ft-booking-price" aria-label="Chi tiết giá vé" aria-live="polite">
        {priceSection}
      </section>
      {error && <p className="ft-notice is-error" role="alert">{error}</p>}
      <div className="ft-modal-actions">
        <button type="button" className="ft-outline-button" disabled={saving} onClick={onClose}>Hủy</button>
        <button className="ft-primary-button" disabled={saving || !price || taken(seat)}>{saving ? 'Đang đặt vé...' : 'Xác nhận đặt vé'}</button>
      </div>
    </form>
  </InlineForm>;
}
