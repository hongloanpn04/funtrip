'use client';

import { useState } from 'react';
import { Heading, InlineForm, Modal, Status, Table } from '../_components/ui';
import { dateTime, money, routeName, statuses, type Ticket } from '../_lib/data';
import { seatsForTrip } from '../_lib/operations';
import { useAdmin } from '../_lib/store';

const bookingCalendar = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function bookingDate(value?: string) {
  return value ? value.split('-').reverse().join('/') : '—';
}

export default function OrdersPage() {
  const { accounts, operations, tickets, logs, saveTicket } = useAdmin();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [day, setDay] = useState('');
  const [route, setRoute] = useState('');
  const [modal, setModal] = useState<{ action: string; ticket?: Ticket }>();
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [formTrip, setFormTrip] = useState('');
  const tripOf = (ticket: Ticket) => operations.trips.find((trip) => trip.id === ticket.trip);
  const rows = tickets.filter((ticket) =>
    [ticket.id, ticket.phone, ticket.trip].some((value) => value.includes(query.trim().toUpperCase())) &&
    (!status || ticket.status === status) && (!day || tripOf(ticket)?.depart.startsWith(day)) &&
    (!route || tripOf(ticket)?.route === route));
  const selected = modal?.ticket;
  const issue = modal?.action === 'Xuất vé thủ công';
  const exchange = modal?.action === 'Đổi chuyến / ghế';
  const openTrips = operations.trips.filter((trip) => !['Đã hủy', 'Hoàn thành'].includes(trip.status));
  const seatTaken = (seat: string, trip: string) => tickets.some((ticket) =>
    ticket.id !== selected?.id && ticket.trip === trip && ticket.seat === seat && ticket.status !== 'Đã hủy',
  );

  function openModal(action: string, ticket?: Ticket) {
    setFormError('');
    setFormTrip(ticket?.trip ?? '');
    setModal({ action, ticket });
  }

  const Editor = issue ? InlineForm : Modal;

  return <>
    <Heading title="Đơn đặt vé" description="Tra cứu vé, xử lý đơn và xem lịch sử thao tác.">
      <button className="ft-primary-button" aria-expanded={issue} onClick={() => { if (!issue) openModal('Xuất vé thủ công'); }}>+ Xuất vé thủ công</button>
    </Heading>
    {modal && <Editor title={modal.action} onClose={() => setModal(undefined)}>
      <form onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (field: string) => String(data.get(field) ?? '').trim();
        if (issue || (exchange && selected)) {
          const seat = value('seat');
          const trip = value('trip');
          if (!openTrips.some(({ id }) => id === trip) || !seatsForTrip(operations, trip).includes(seat) || seatTaken(seat, trip)) {
            setFormError('Vui lòng chọn một ghế còn trống trên chuyến đang mở.');
            return;
          }
          if (exchange && selected) {
            if (selected.trip === trip && selected.seat === seat) {
              setFormError('Chọn chuyến hoặc ghế khác để đổi vé.');
              return;
            }
            saveTicket({ ...selected, trip, seat }, `Đổi từ ${selected.trip} · ghế ${selected.seat} sang ${trip} · ghế ${seat}`);
          } else {
            const id = value('id').toUpperCase();
            if (!id || !value('name') || tickets.some((ticket) => ticket.id === id)) {
              setFormError('Vui lòng nhập họ tên và mã vé chưa được sử dụng.');
              return;
            }
            saveTicket({ id, name: value('name'), phone: value('phone'), trip, seat, price: Number(value('price')), booked: bookingCalendar.format(new Date()), status: 'Đã thanh toán' }, modal.action);
            setQuery('');
            setStatus('');
            setDay('');
            setRoute('');
          }
        } else if (selected && modal.action === 'Xác nhận thanh toán') {
          saveTicket({ ...selected, status: 'Đã thanh toán' }, modal.action);
        } else if (selected) {
          saveTicket(modal.action === 'Chi tiết vé' ? { ...selected, note: value('note') } :
            { ...selected, note: value('note'), status: 'Đã hủy', refunded: modal.action === 'Hoàn tiền' },
          modal.action === 'Chi tiết vé' ? 'Cập nhật ghi chú' : modal.action);
        }
        setModal(undefined);
        setMessage('Đã cập nhật vé.');
      }}>
        {issue || exchange ? <div className="ft-form-grid">
          {issue && [['id', 'Mã vé'], ['name', 'Họ tên'], ['phone', 'Số điện thoại'], ['price', 'Tổng tiền (đồng)']].map(([key, label]) =>
            <label className="ft-form-field" key={key}><span>{label}</span><input required name={key} pattern={key === 'phone' ? '0[0-9]{9}' : undefined} type={key === 'price' ? 'number' : 'text'} min={key === 'price' ? 0 : undefined} /></label>)}
          <label className="ft-form-field"><span>Chuyến xe</span><select name="trip" required value={formTrip} onChange={(event) => setFormTrip(event.target.value)}><option value="">Chọn chuyến</option>{openTrips.map((trip) => <option key={trip.id} value={trip.id}>{trip.id} · {routeName(operations, trip.route)}</option>)}</select></label>
          <label className="ft-form-field"><span>Vị trí ghế</span><select key={formTrip} name="seat" required defaultValue="" disabled={!formTrip}>
            <option value="">{formTrip ? 'Chọn ghế còn trống' : 'Chọn chuyến trước'}</option>
            {seatsForTrip(operations, formTrip).map((seat) => <option key={seat} disabled={seatTaken(seat, formTrip)} value={seat}>{seat}{seatTaken(seat, formTrip) ? ' · Đã đặt' : ''}</option>)}
          </select></label>
        </div> : selected && <>
          <p>{selected.id} · {selected.name} · {selected.trip} · Ghế {selected.seat} · {money(selected.price)}</p>
          {modal.action === 'Chi tiết vé' && <dl className="ft-details">
            <dt>Ngày đặt</dt><dd>{bookingDate(selected.booked)}</dd>
            <dt>Thời điểm soát</dt><dd>{selected.checked ? dateTime(selected.checked) : '—'}</dd>
          </dl>}
          {modal.action === 'Xác nhận thanh toán' ? <p>Xác nhận đã thanh toán cho vé này.</p>
            : <label className="ft-form-field"><span>{modal.action === 'Chi tiết vé' ? 'Ghi chú' : 'Lý do'}</span><textarea name="note" defaultValue={selected.note} required={modal.action !== 'Chi tiết vé'} /></label>}
        </>}
        {formError && <p className="ft-notice is-error" role="alert">{formError}</p>}
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={() => setModal(undefined)}>Đóng</button><button className="ft-primary-button">{modal.action === 'Chi tiết vé' ? 'Lưu ghi chú' : 'Xác nhận'}</button></div>
      </form>
    </Editor>}
    <section className="ft-data-panel">
      <div className="ft-controls">
        <label className="ft-form-field"><span>Mã vé, SĐT hoặc mã chuyến</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="ft-form-field"><span>Tuyến xe</span><select value={route} onChange={(event) => setRoute(event.target.value)}><option value="">Tất cả tuyến</option>{operations.routes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="ft-form-field"><span>Ngày đi</span><input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
        <label className="ft-form-field"><span>Trạng thái</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tất cả trạng thái</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {message && <p role="status" className="ft-notice">{message}</p>}
      <Table headers={['Mã vé', 'Hành khách', 'Tuyến / Chuyến', 'Ngày đặt', 'Ngày đi', 'Ghế', 'Tổng tiền', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
        {rows.map((ticket) => {
          const trip = tripOf(ticket);
          return <tr key={ticket.id}>
            <td className="ft-id">{ticket.id}</td><td>{ticket.name}<small className="ft-secondary">{ticket.phone}</small></td>
            <td>{routeName(operations, trip?.route ?? '—')}<small className="ft-secondary">{ticket.trip}</small></td>
            <td>{bookingDate(ticket.booked)}</td><td>{trip ? dateTime(trip.depart) : '—'}</td>
            <td>{ticket.seat}</td><td>{money(ticket.price)}</td><td><Status value={ticket.status} />{ticket.refunded && <small className="ft-secondary">Đã hoàn tiền</small>}</td>
            <td><div className="ft-row-actions">
              <button onClick={() => openModal('Chi tiết vé', ticket)}>Chi tiết</button>
              {ticket.status === 'Chờ thanh toán' && <button onClick={() => openModal('Xác nhận thanh toán', ticket)}>Xác nhận thanh toán</button>}
              {['Đã thanh toán', 'Chờ thanh toán'].includes(ticket.status) && <button onClick={() => openModal('Đổi chuyến / ghế', ticket)}>Đổi chuyến / ghế</button>}
              {ticket.status === 'Chờ thanh toán' && <button className="danger" onClick={() => openModal('Hủy vé', ticket)}>Hủy vé</button>}
              {ticket.status === 'Đã thanh toán' && <button className="danger" onClick={() => openModal('Hoàn tiền', ticket)}>Hoàn tiền</button>}
            </div></td>
          </tr>;
        })}
      </Table>
    </section>
    <section className="ft-data-panel">
      <h2>Lịch sử giao dịch</h2>
      <Table headers={['Thời điểm', 'Người thao tác', 'Mã vé', 'Nội dung']} empty={!logs.length}>
        {logs.map((log, index) => <tr key={`${log.time}-${index}`}>
          <td>{dateTime(log.time)}</td>
          <td>{accounts.find((account) => account.id === log.actorId)?.name ?? 'Chưa ghi nhận'}</td>
          <td>{log.ticket}</td><td>{log.action}</td>
        </tr>)}
      </Table>
    </section>
  </>;
}
