'use client';

import { useCallback, useState } from 'react';
import { Heading, Table } from '../_components/ui';
import { dateTime, routeName } from '../_lib/data';
import { useAdmin } from '../_lib/store';
import QrScanner from './QrScanner';
import { boardingCodeIds } from '@/lib/boarding-pass';

export default function CheckInPage() {
  const { operations, tickets, saveTicket, busy } = useAdmin();
  const [tripId, setTripId] = useState('CX001');
  const [method, setMethod] = useState('manual');
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [checkedCode, setCheckedCode] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const checkScannedCode = useCallback((value: string) => {
    setScanning(false);
    setConfirmation('');
    setCheckedCode(value.toUpperCase());
  }, []);
  const trip = operations.trips.find((item) => item.id === tripId);
  const scannedIds=boardingCodeIds(checkedCode);
  const ticket = tickets.find((item) => scannedIds.includes(item.id)&&item.trip===tripId)??tickets.find(item=>scannedIds.includes(item.id));
  const boarded = tickets.filter((item) => item.trip === tripId && item.status === 'Đã lên xe');
  const error = !ticket ? 'Không tìm thấy vé. Vui lòng kiểm tra lại mã vé.'
    : ticket.trip !== tripId ? 'Vé thuộc chuyến khác. Kiểm tra tuyến và giờ xuất bến.'
    : ticket.status === 'Đã lên xe' ? 'Vé đã được soát trước đó.'
    : ticket.status !== 'Đã thanh toán' ? `Vé không hợp lệ · ${ticket.status}.`
    : trip?.status === 'Đã hủy' ? 'Chuyến xe đã bị hủy.' : '';

  return <>
    <Heading title="Check-in / Soát vé" description="Chọn chuyến, kiểm tra mã vé và xác nhận hành khách lên xe." />
    <div className="ft-split">
      <section className="ft-data-panel">
        <h2>Thông tin chuyến</h2>
        <label className="ft-form-field"><span>Chuyến xe</span><select value={trip?.id ?? ''} onChange={(event) => { setTripId(event.target.value); setScanning(false); setCheckedCode(''); setConfirmation(''); }}>
          <option value="">Chọn chuyến</option>
          {operations.trips.map((item) => <option key={item.id} value={item.id}>{item.id} · {routeName(operations, item.route)}</option>)}
        </select></label>
        {trip && <dl className="ft-details">
          <dt>Tuyến</dt><dd>{routeName(operations, trip.route)}</dd>
          <dt>Xuất bến</dt><dd>{dateTime(trip.depart)}</dd>
          <dt>Biển số</dt><dd>{operations.vehicles.find((vehicle) => vehicle.id === trip.vehicle)?.plate ?? '—'}</dd>
        </dl>}
      </section>
      <section className="ft-data-panel">
        <h2>Kiểm tra vé</h2>
        <div className="ft-tabs ft-operation-tabs" role="group" aria-label="Cách nhập mã">
          {[['manual', 'Nhập mã vé'], ['qr', 'Quét mã QR']].map(([value, label]) => (
            <button type="button" key={value} aria-controls="ticket-check" aria-pressed={method === value} onClick={() => {
              setMethod(value);
              setScanning(false);
              setCheckedCode('');
              setCode('');
              setConfirmation('');
            }}>{label}</button>
          ))}
        </div>
        {method === 'qr' ? <div id="ticket-check">
          <button type="button" className="ft-primary-button" disabled={!trip} onClick={() => {
            setCheckedCode('');
            setConfirmation('');
            setScanning(!scanning);
          }}>{scanning ? 'Tắt camera' : 'Bật camera'}</button>
          {scanning && <QrScanner onScan={checkScannedCode} />}
        </div> : <form id="ticket-check" className="ft-controls" onSubmit={(event) => { event.preventDefault(); setConfirmation(''); setCheckedCode(code.trim().toUpperCase()); }}>
          <label className="ft-form-field"><span>Mã vé</span><input required value={code} placeholder="VD: VE001" onChange={(event) => { setCode(event.target.value); setCheckedCode(''); }} /></label>
          <button className="ft-primary-button" disabled={!trip || !code.trim()}>Kiểm tra</button>
        </form>}
        {confirmation && <p className="ft-notice" role="status">{confirmation}</p>}
        {checkedCode && <div className={`ft-notice ${error ? 'is-error' : 'ft-check-in-result'}`} role="status">{error || `Vé hợp lệ · ${ticket?.name} · Ghế ${ticket?.seat}`}</div>}
        {checkedCode && ticket && !error && <button disabled={busy} className="ft-primary-button" onClick={async () => {
          try { await saveTicket({ ...ticket, status: 'Đã lên xe', checked: new Date().toISOString() }, 'Xác nhận lên xe');
          setConfirmation(`Đã xác nhận vé ${ticket.id} · ${ticket.name} · ghế ${ticket.seat}.`);
          setCheckedCode('');
          setCode('');
          } catch(e) { setConfirmation((e as Error).message); }
        }}>Xác nhận lên xe</button>}
      </section>
    </div>
    <section className="ft-data-panel">
      <h2>Hành khách đã soát · {boarded.length}</h2>
      <Table paginate headers={['Mã vé', 'Họ tên', 'Ghế', 'Thời điểm soát', 'Kết quả']} empty={!boarded.length}>
        {boarded.map((item) => <tr key={item.id}><td className="ft-id">{item.id}</td><td>{item.name}</td><td>{item.seat}</td><td>{item.checked ? dateTime(item.checked) : '—'}</td><td>Đã lên xe</td></tr>)}
      </Table>
    </section>
  </>;
}
