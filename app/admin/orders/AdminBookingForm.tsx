'use client';

import { useEffect, useRef, useState } from 'react';
import { InlineForm } from '../_components/ui';
import { useAdmin } from '../_lib/store';
import { seatsForTrip } from '../_lib/operations';
import { dateTime, money, routeName, type Ticket } from '../_lib/data';

type Price = { base: number; fee: number; discount: number; total: number };

export default function AdminBookingForm({ onClose, onSaved }: {
  onClose: () => void; onSaved: (ticket: Ticket) => void;
}) {
  const { operations, tickets, refresh } = useAdmin();
  const [openedAt] = useState(() => Date.now());
  const [tripId, setTripId] = useState('');
  const [seat, setSeat] = useState('');
  const [voucher, setVoucher] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState('');
  const [revision, setRevision] = useState(0);
  const [pricing, setPricing] = useState<{ key: string; price?: Price; error?: string }>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const key = JSON.stringify([tripId, seat, appliedVoucher, revision]);
  const price = pricing?.key === key ? pricing.price : undefined;
  const priceError = pricing?.key === key ? pricing.error : undefined;
  const waitingForPrice = Boolean(tripId && seat && pricing?.key !== key);
  const taken = (code: string) => tickets.some(ticket => ticket.trip === tripId && ticket.seat === code && ticket.status !== 'Đã hủy');
  const trips = operations.trips.filter(trip => trip.status === 'Đã lên lịch'
    && new Date(`${trip.depart}:00+07:00`).getTime() > openedAt
    && operations.routes.some(route => route.id === trip.route && route.status === 'Đang hoạt động')
    && operations.vehicles.some(vehicle => vehicle.id === trip.vehicle && vehicle.status === 'Sẵn sàng'));

  useEffect(() => {
    if (!tripId || !seat) return;
    const controller = new AbortController();
    async function calculate() {
      try {
        const response = await fetch('/api/admin/quote', {
          method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trip: tripId, seat, voucher: appliedVoucher }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? 'Không thể tính giá vé.');
        if (!controller.signal.aborted) setPricing({ key, price: result });
      } catch (e) {
        if (!controller.signal.aborted) setPricing({ key, error: e instanceof Error ? e.message : 'Không thể tính giá vé.' });
      }
    }
    void calculate();
    return () => controller.abort();
  }, [tripId, seat, appliedVoucher, key]);

  return <InlineForm title="Đặt vé" onClose={() => { if (!pending.current) onClose(); }}>
    <form onSubmit={async event => {
      event.preventDefault();
      if (pending.current || !price) return;
      if (taken(seat)) { setError('Ghế đã được đặt. Vui lòng chọn ghế khác.'); return; }
      const form = new FormData(event.currentTarget);
      pending.current = true; setSaving(true); setError('');
      try {
        const response = await fetch('/api/admin/tickets', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'book', expectedTotal: price.total, voucher: appliedVoucher,
            ticket: { name: String(form.get('name') ?? '').trim(), phone: String(form.get('phone') ?? '').trim(), trip: tripId, seat } }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? 'Không thể đặt vé.');
        await refresh(); onSaved(result);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không nhận được phản hồi. Hãy kiểm tra danh sách trước khi đặt lại.');
        setRevision(value => value + 1);
        await refresh().catch(() => {});
      } finally { pending.current = false; setSaving(false); }
    }}>
      <fieldset disabled={saving} className="ft-booking-fields">
        <div className="ft-form-grid">
          <label className="ft-form-field"><span>Họ tên hành khách</span><input name="name" required maxLength={200} autoComplete="name" /></label>
          <label className="ft-form-field"><span>Số điện thoại</span><input name="phone" type="tel" required pattern="0[0-9]{9}" maxLength={10} autoComplete="tel" /></label>
          <label className="ft-form-field"><span>Chuyến xe</span>
            <select value={tripId} required onChange={event => { setTripId(event.target.value); setSeat(''); setError(''); }}>
              <option value="">Chọn chuyến</option>
              {trips.map(trip => <option key={trip.id} value={trip.id}>{trip.id} · {routeName(operations, trip.route)} · {dateTime(trip.depart)}</option>)}
            </select>
          </label>
          <label className="ft-form-field"><span>Ghế còn trống</span>
            <select value={seat} required disabled={!tripId || saving} onChange={event => { setSeat(event.target.value); setError(''); }}>
              <option value="">{tripId ? 'Chọn ghế' : 'Chọn chuyến trước'}</option>
              {seatsForTrip(operations, tripId).map(code => <option key={code} value={code} disabled={taken(code)}>{code}{taken(code) ? ' · Đã đặt' : ''}</option>)}
            </select>
          </label>
        </div>
        <div className="ft-booking-voucher">
          <label className="ft-form-field"><span>Mã giảm giá (nếu có)</span><input value={voucher} onChange={event => setVoucher(event.target.value.toUpperCase())} placeholder="Nhập mã giảm giá" /></label>
          <button type="button" className="ft-outline-button" disabled={!tripId || !seat} onClick={() => { setAppliedVoucher(voucher.trim()); setRevision(value => value + 1); }}>Áp dụng</button>
        </div>
      </fieldset>
      <section className="ft-booking-price" aria-label="Chi tiết giá vé" aria-live="polite">
        {waitingForPrice ? <p>Đang tính giá vé...</p> : priceError ? <p className="ft-notice is-error" role="alert">{priceError}</p> : price ? <dl className="ft-details">
          <dt>Giá cơ sở</dt><dd>{money(price.base)}</dd>
          <dt>Phụ thu</dt><dd>{money(price.fee)}</dd>
          <dt>Giảm giá{appliedVoucher ? ` · ${appliedVoucher}` : ''}</dt><dd>−{money(price.discount)}</dd>
          <dt className="ft-booking-total">Tổng tiền</dt><dd className="ft-booking-total">{money(price.total)}</dd>
        </dl> : <p className="ft-secondary">Chọn chuyến và ghế để xem tổng tiền.</p>}
      </section>
      {error && <p className="ft-notice is-error" role="alert">{error}</p>}
      <div className="ft-modal-actions">
        <button type="button" className="ft-outline-button" disabled={saving} onClick={onClose}>Hủy</button>
        <button className="ft-primary-button" disabled={saving || !price || taken(seat)}>{saving ? 'Đang đặt vé...' : 'Xác nhận đặt vé'}</button>
      </div>
    </form>
  </InlineForm>;
}
