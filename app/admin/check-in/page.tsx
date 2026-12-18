'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { Heading, Table } from '../_components/ui';
import { dateTime, routeName, type Ticket } from '../_lib/data';
import { useAdmin } from '../_lib/store';
import QrScanner from './QrScanner';
import { boardingCodeIds } from '@/lib/boarding-pass';

// Hai cách nhập mã vé.
const inputMethods = [['manual', 'Nhập mã vé'], ['qr', 'Quét mã QR']];

// Trang soát vé: chọn chuyến, nhập hoặc quét mã vé, kiểm tra hợp lệ rồi xác nhận hành khách lên xe.
export default function CheckInPage() {
  const { operations, tickets, saveTicket, busy } = useAdmin();
  const [tripId, setTripId] = useState('CX001');
  const [method, setMethod] = useState('manual');     // 'manual' = nhập mã, 'qr' = quét QR
  const [scanning, setScanning] = useState(false);    // camera đang bật
  const [code, setCode] = useState('');               // mã đang gõ
  const [checkedCode, setCheckedCode] = useState(''); // mã đã bấm kiểm tra / đã quét
  const [confirmation, setConfirmation] = useState('');

  // Đọc được mã QR: tắt camera và kiểm tra mã.
  // Giữ useCallback: QrScanner dùng onScan trong deps của useEffect, bỏ đi sẽ làm camera tắt/bật lại mỗi lần render.
  const checkScannedCode = useCallback((value: string) => {
    setScanning(false);
    setConfirmation('');
    setCheckedCode(value.toUpperCase());
  }, []);

  const trip = operations.trips.find((item) => item.id === tripId);

  // Tìm vé theo mã: ưu tiên vé thuộc chuyến đang chọn, không có thì lấy vé bất kỳ trùng mã.
  const scannedIds=boardingCodeIds(checkedCode);
  const ticket = tickets.find((item) => scannedIds.includes(item.id)&&item.trip===tripId)??tickets.find(item=>scannedIds.includes(item.id));

  // Hành khách đã lên xe của chuyến đang chọn.
  const boarded: Ticket[] = [];
  for (const item of tickets) {
    if (item.trip === tripId && item.status === 'Đã lên xe') {
      boarded.push(item);
    }
  }

  // Kiểm tra vé: rỗng = hợp lệ, ngược lại là lý do không hợp lệ.
  let error = '';
  if (!ticket) {
    error = 'Không tìm thấy vé. Vui lòng kiểm tra lại mã vé.';
  } else if (ticket.trip !== tripId) {
    error = 'Vé thuộc chuyến khác. Kiểm tra tuyến và giờ xuất bến.';
  } else if (ticket.status === 'Đã lên xe') {
    error = 'Vé đã được soát trước đó.';
  } else if (ticket.status !== 'Đã thanh toán') {
    error = `Vé không hợp lệ · ${ticket.status}.`;
  } else if (trip?.status === 'Đã hủy') {
    error = 'Chuyến xe đã bị hủy.';
  }

  // Đổi chuyến: tắt camera và xóa kết quả kiểm tra cũ.
  function changeTrip(value: string) {
    setTripId(value);
    setScanning(false);
    setCheckedCode('');
    setConfirmation('');
  }

  // Đổi cách nhập mã: xóa mã và kết quả cũ.
  function changeMethod(value: string) {
    setMethod(value);
    setScanning(false);
    setCheckedCode('');
    setCode('');
    setConfirmation('');
  }

  function toggleCamera() {
    setCheckedCode('');
    setConfirmation('');
    setScanning(!scanning);
  }

  // Bấm "Kiểm tra" với mã đã gõ (viết hoa, bỏ khoảng trắng hai đầu).
  function checkTypedCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirmation('');
    setCheckedCode(code.trim().toUpperCase());
  }

  // Gõ lại mã thì ẩn kết quả kiểm tra cũ.
  function changeCode(value: string) {
    setCode(value);
    setCheckedCode('');
  }

  // Xác nhận hành khách lên xe: lưu trạng thái "Đã lên xe" kèm thời điểm soát.
  async function confirmBoarding() {
    if (!ticket) {
      return;
    }
    try {
      await saveTicket({ ...ticket, status: 'Đã lên xe', checked: new Date().toISOString() }, 'check-in');
      setConfirmation(`Đã xác nhận vé ${ticket.id} · ${ticket.name} · ghế ${ticket.seat}.`);
      setCheckedCode('');
      setCode('');
    } catch(e) {
      setConfirmation((e as Error).message);
    }
  }

  return <>
    <Heading title="Check-in / Soát vé" description="Chọn chuyến, kiểm tra mã vé và xác nhận hành khách lên xe." />
    <div className="ft-split">
      <section className="ft-data-panel">
        <h2>Thông tin chuyến</h2>
        <label className="ft-form-field"><span>Chuyến xe</span><select value={trip?.id ?? ''} onChange={(event) => changeTrip(event.target.value)}>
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
          {inputMethods.map(([value, label]) => (
            <button type="button" key={value} aria-controls="ticket-check" aria-pressed={method === value} onClick={() => changeMethod(value)}>{label}</button>
          ))}
        </div>
        {method === 'qr' ? <div id="ticket-check">
          <button type="button" className="ft-primary-button" disabled={!trip} onClick={toggleCamera}>{scanning ? 'Tắt camera' : 'Bật camera'}</button>
          {scanning && <QrScanner onScan={checkScannedCode} />}
        </div> : <form id="ticket-check" className="ft-controls" onSubmit={checkTypedCode}>
          <label className="ft-form-field"><span>Mã vé</span><input required value={code} placeholder="VD: VE001" onChange={(event) => changeCode(event.target.value)} /></label>
          <button className="ft-primary-button" disabled={!trip || !code.trim()}>Kiểm tra</button>
        </form>}
        {confirmation && <p className="ft-notice" role="status">{confirmation}</p>}
        {checkedCode && <div className={error ? 'ft-notice is-error' : 'ft-check-in-result'} role="status">{error || `Vé hợp lệ · ${ticket?.name} · Ghế ${ticket?.seat}`}</div>}
        {checkedCode && ticket && !error && <button disabled={busy} className="ft-primary-button" onClick={confirmBoarding}>Xác nhận lên xe</button>}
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
