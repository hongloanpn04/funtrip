'use client';

import { useEffect,useState } from 'react';
import Image from 'next/image';
import { Heading, InlineForm, Modal, Status, Table } from '../_components/ui';
import { dateTime, money, routeName, statuses, type Ticket } from '../_lib/data';
import { seatsForTrip } from '../_lib/operations';
import { useAdmin } from '../_lib/store';
import AdminBookingForm from './AdminBookingForm';
import PaymentDialog from './PaymentDialog';
import RefundDialog from './RefundDialog';
import CustomerContactFields from './CustomerContactFields';
import PaidCancellationDialog from '@/app/_components/PaidCancellationDialog';
import {cancellationEligibility,exchangeEligibility,type ChangeTicket} from '@/lib/ticket-change-policy';
import CustomerExchangeDialog from '@/app/_components/CustomerExchangeDialog';
import {ExchangePaymentDialog} from '@/app/_components/ExchangePayment';
import {journeyTime} from '@/lib/round-trip';
import {sameExchangeJourney} from '@/lib/exchange-policy';
import {ticketStatusLabel} from '@/lib/ticket-status';

const bookingCalendar = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function bookingDate(value?: string) {
  return value ? value.split('-').reverse().join('/') : '—';
}

export default function OrdersPage() {
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const { accounts, operations, tickets, logs, saveTicket, busy, refresh } = useAdmin();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [day, setDay] = useState('');
  const [route, setRoute] = useState('');
  const [modal, setModal] = useState<{ action: string; ticket?: Ticket }>();
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [formTrip, setFormTrip] = useState('');
  const [bookingOpen, setBookingOpen] = useState(false);
  const [paymentTicket, setPaymentTicket] = useState<Ticket>();
  const [refundTicket, setRefundTicket] = useState<Ticket>();
  const [cancelPaidTicket,setCancelPaidTicket]=useState<Ticket>();
  const [exchangeTicket,setExchangeTicket]=useState<Ticket>(),[exchangePaymentId,setExchangePaymentId]=useState('');
  const [onlyCancellationRequests,setOnlyCancellationRequests]=useState(false);
  const cancellationRequests=tickets.filter(ticket=>ticket.status==='Đã hủy'&&ticket.refundStatus==='Chờ chuyển tiền');
  const tripOf = (ticket: Ticket) => operations.trips.find((trip) => trip.id === ticket.trip);
  const rows = tickets.filter((ticket) =>
    [ticket.id, ticket.phone, ticket.trip].some((value) => value.includes(query.trim().toUpperCase())) &&
    (!status || ticket.status === status) && (!day || tripOf(ticket)?.depart.startsWith(day)) &&
    (!route || tripOf(ticket)?.route === route)&&(!onlyCancellationRequests||cancellationRequests.some(item=>item.id===ticket.id)));
  const selected = tickets.find(ticket => ticket.id === modal?.ticket?.id) ?? modal?.ticket;
  const issue = modal?.action === 'Xuất vé thủ công';
  const exchange = modal?.action === 'Đổi chuyến / ghế';
  const [openedAt, setOpenedAt] = useState(0);
  const openTrips = operations.trips.filter((trip) => trip.status === 'Đã lên lịch' && new Date(trip.depart + ':00+07:00').getTime() > openedAt);
  const journeyOf = (tripId: string) => {
    const trip = operations.trips.find((item) => item.id === tripId);
    const route = operations.routes.find((item) => item.id === trip?.route), vehicle = operations.vehicles.find((item) => item.id === trip?.vehicle);
    return route && vehicle ? { from: route.from, to: route.to, type: vehicle.type } : undefined;
  };
  // An exchange keeps the agreed price, so only trips with the same endpoints and vehicle type are offered.
  const tripChoices = exchange && selected ? openTrips.filter((trip) => {
    const current = journeyOf(selected.trip), target = journeyOf(trip.id);
    return !!current && !!target && sameExchangeJourney(current, target);
  }) : openTrips;
  const seatTaken = (seat: string, trip: string) => tickets.some((ticket) =>
    ticket.id !== selected?.id && ticket.trip === trip && ticket.seat === seat && !['Đã hủy', 'Đã đổi'].includes(ticket.status),
  );

  function openModal(action: string, ticket?: Ticket) {
    setBookingOpen(false);
    setOpenedAt(Date.now());
    setFormError('');
    setFormTrip(ticket?.trip ?? '');
    setModal({ action, ticket });
  }

  const Editor = issue ? InlineForm : Modal;

  return <>
    <Heading title="Đơn đặt vé" description="Tra cứu vé, xử lý đơn và xem lịch sử thao tác.">
      <div className="ft-heading-actions">
        <button className="ft-primary-button" aria-expanded={bookingOpen} disabled={busy} onClick={() => { setModal(undefined); setBookingOpen(true); }}>+ Đặt vé</button>
        <button className="ft-outline-button" aria-expanded={issue} disabled={busy} onClick={() => { if (!issue) openModal('Xuất vé thủ công'); }}>Xuất vé thủ công</button>
      </div>
    </Heading>
    {tickets.some(ticket=>ticket.latePaymentReceived&&!ticket.refundStatus&&!ticket.refunded)&&<div className="ft-notice" role="status">Có giao dịch nhận tiền sau khi hủy thanh toán. Chờ khách gửi thông tin nhận hoàn tiền.</div>}
    {cancellationRequests.length>0&&<div className="ft-notice" role="status">Có {cancellationRequests.length} yêu cầu hoàn tiền cho vé đã hủy đang chờ xử lý. <button type="button" className="ft-outline-button" onClick={()=>{setQuery('');setStatus('');setDay('');setRoute('');setOnlyCancellationRequests(true);}}>Xem yêu cầu hoàn tiền</button></div>}
    {bookingOpen && <AdminBookingForm onClose={() => setBookingOpen(false)} onSaved={ticket => {
      setBookingOpen(false); setQuery(ticket.id); setStatus(''); setDay(''); setRoute(''); setMessage('');
      setPaymentTicket(ticket);
    }} />}
    {paymentTicket && <PaymentDialog ticket={tickets.find(ticket => ticket.id === paymentTicket.id) ?? paymentTicket} onClose={() => setPaymentTicket(undefined)} />}
    {refundTicket && <RefundDialog ticket={tickets.find(ticket => ticket.id === refundTicket.id) ?? refundTicket} onClose={() => setRefundTicket(undefined)} />}
    {exchangeTicket&&<CustomerExchangeDialog ticketId={exchangeTicket.id} onClose={()=>setExchangeTicket(undefined)} onSaved={message=>{setMessage(message);void refresh();}}/>}
    {exchangePaymentId&&<ExchangePaymentDialog exchangeId={exchangePaymentId} onClose={()=>setExchangePaymentId('')} onSaved={message=>{setMessage(message);void refresh();}}/>}
    {cancelPaidTicket&&<PaidCancellationDialog ticket={cancelPaidTicket} onClose={()=>setCancelPaidTicket(undefined)} onSaved={message=>{setMessage(message);void refresh();setRefundTicket(cancelPaidTicket);}}/>}
    {modal && <Editor title={modal.action} onClose={() => setModal(undefined)}>
      <form onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (field: string) => String(data.get(field) ?? '').trim();
        try {
        if (issue || (exchange && selected)) {
          const seat = value('seat');
          const trip = value('trip');
          if (!tripChoices.some(({ id }) => id === trip) || !seatsForTrip(operations, trip).includes(seat) || seatTaken(seat, trip)) {
            setFormError('Vui lòng chọn một ghế còn trống trên chuyến đang mở.');
            return;
          }
          if (exchange && selected) {
            if (selected.trip === trip && selected.seat === seat) {
              setFormError('Chọn chuyến hoặc ghế khác để đổi vé.');
              return;
            }
            await saveTicket({ ...selected, trip, seat }, 'exchange');
          } else {
            const id = value('id').toUpperCase();
            if (!id || !value('name') || tickets.some((ticket) => ticket.id === id)) {
              setFormError('Vui lòng nhập họ tên và mã vé chưa được sử dụng.');
              return;
            }
            await saveTicket({ id, name: value('name'), phone: value('phone'), trip, seat, price: Number(value('price')), booked: bookingCalendar.format(new Date()), status: 'Đã thanh toán' }, 'create');
            setQuery('');
            setStatus('');
            setDay('');
            setRoute('');
          }
        } else if (selected && modal.action === 'Xác nhận thanh toán') {
          await saveTicket({ ...selected, status: 'Đã thanh toán' }, 'pay');
        } else if (selected) {
          await saveTicket(modal.action === 'Chi tiết vé' ? { ...selected, note: value('note') } :
            { ...selected, note: value('note'), status: 'Đã hủy' },
          modal.action === 'Hủy vé' ? 'cancel' : 'note');
        }
        setModal(undefined);
        setMessage('Đã cập nhật vé.');
        } catch(e) { setFormError((e as Error).message); }
      }}>
        {issue || exchange ? <div className="ft-form-grid">
          {issue && <>
            <label className="ft-form-field"><span>Mã vé</span><input required name="id" /></label>
            <CustomerContactFields nameLabel="Họ tên" />
            <label className="ft-form-field"><span>Tổng tiền (đồng)</span><input required name="price" type="number" min={0} /></label>
          </>}
          <label className="ft-form-field"><span>Chuyến xe</span><select name="trip" required value={formTrip} onChange={(event) => setFormTrip(event.target.value)}><option value="">{exchange && !tripChoices.length ? 'Không có chuyến cùng tuyến và loại xe' : 'Chọn chuyến'}</option>{tripChoices.map((trip) => <option key={trip.id} value={trip.id}>{trip.id} · {routeName(operations, trip.route)}</option>)}</select></label>
          <label className="ft-form-field"><span>Vị trí ghế</span><select key={formTrip} name="seat" required defaultValue="" disabled={!formTrip}>
            <option value="">{formTrip ? 'Chọn ghế còn trống' : 'Chọn chuyến trước'}</option>
            {seatsForTrip(operations, formTrip).map((seat) => <option key={seat} disabled={seatTaken(seat, formTrip)} value={seat}>{seat}{seatTaken(seat, formTrip) ? ' · Đã đặt' : ''}</option>)}
          </select></label>
        </div> : selected && <>
          {modal.action !== 'Chi tiết vé' && <p>{selected.id} · {selected.name} · {selected.trip} · Ghế {selected.seat} · {money(selected.price)}</p>}
          {modal.action === 'Chi tiết vé' && <div className="ft-ticket-detail">
            <div className="ft-ticket-identity"><strong>{selected.id}</strong><span>{selected.name}</span><Status value={selected.status} /></div>
            <div className="ft-ticket-qr"><Image unoptimized src={'/api/tickets/'+encodeURIComponent(selected.id)+'/qr'} alt={'Mã QR vé '+selected.id} width={180} height={180} /></div>
            <dl className="ft-details ft-ticket-facts">
            <dt>Chuyến xe</dt><dd>{selected.trip}</dd>
            <dt>Ghế</dt><dd>{selected.seat}</dd>
            <dt>Tổng tiền</dt><dd>{money(selected.price)}</dd>
            <dt>Ngày đặt</dt><dd>{bookingDate(selected.booked)}</dd>
            <dt>Thời điểm soát</dt><dd>{selected.checked ? dateTime(selected.checked) : '—'}</dd>
          </dl></div>}
          {modal.action === 'Xác nhận thanh toán' ? <p>Xác nhận đã thanh toán cho vé này.</p>
            : <label className="ft-form-field"><span>{modal.action === 'Chi tiết vé' ? 'Ghi chú' : 'Lý do'}</span><textarea name="note" defaultValue={selected.note} required={modal.action !== 'Chi tiết vé'} /></label>}
        </>}
        {formError && <p className="ft-notice is-error" role="alert">{formError}</p>}
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={() => setModal(undefined)}>Đóng</button><button disabled={busy} className="ft-primary-button">{modal.action === 'Chi tiết vé' ? 'Lưu ghi chú' : 'Xác nhận'}</button></div>
      </form>
    </Editor>}
    <section className="ft-data-panel">
      <div className="ft-controls">
        <label><input type="checkbox" checked={onlyCancellationRequests} onChange={event=>setOnlyCancellationRequests(event.target.checked)}/> Chỉ hiện yêu cầu hoàn tiền từ vé đã hủy</label>
        <label className="ft-form-field"><span>Mã vé, SĐT hoặc mã chuyến</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="ft-form-field"><span>Tuyến xe</span><select value={route} onChange={(event) => setRoute(event.target.value)}><option value="">Tất cả tuyến</option>{operations.routes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="ft-form-field"><span>Ngày đi</span><input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
        <label className="ft-form-field"><span>Trạng thái</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tất cả trạng thái</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {message && <p role="status" className="ft-notice">{message}</p>}
      <Table paginate headers={['Mã vé', 'Hành khách', 'Tuyến / Chuyến', 'Ngày đặt', 'Ngày đi', 'Ghế', 'Tổng tiền', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
        {rows.map((ticket) => {
          const trip = tripOf(ticket);
          const notDeparted=trip?.status==='Đã lên lịch'&&journeyTime(trip.depart)>now;
          // Same rules as the API (which re-validates): paid tickets settle fees and price difference.
          const policyTicket:ChangeTicket|undefined=trip?{status:ticket.status,refunded:!!ticket.refunded,refundPending:!!ticket.refundStatus,exchangeOrigin:ticket.exchangeOrigin,exchangePending:!!ticket.exchangePending,tripStatus:trip.status,departure:new Date(journeyTime(trip.depart))}:undefined;
          const exchangePolicy=policyTicket?exchangeEligibility(policyTicket,now):undefined,cancelPolicy=policyTicket?cancellationEligibility(policyTicket,now):undefined;
          const pendingMoveAllowed=ticket.status==='Chờ thanh toán'&&!ticket.pendingExchangeId;
          const changeAllowed=ticket.status==='Chờ thanh toán'?pendingMoveAllowed:!!exchangePolicy?.allowed;
          return <tr key={ticket.id}>
            <td className="ft-id">{ticket.id}</td><td>{ticket.name}<small className="ft-secondary">{ticket.phone}</small></td>
            <td>{routeName(operations, trip?.route ?? '—')}<small className="ft-secondary">{ticket.trip}</small></td>
            <td>{bookingDate(ticket.booked)}</td><td>{trip ? dateTime(trip.depart) : '—'}</td>
            <td>{ticket.seat}</td><td>{money(ticket.price)}</td><td><Status value={ticketStatusLabel(ticket)} />{ticket.latePaymentReceived&&<small className="ft-secondary">Chuyển tiền sau khi hủy thanh toán{!ticket.refundStatus&&!ticket.refunded?' · Chờ khách gửi thông tin nhận hoàn tiền':''}</small>}{ticket.refundStatus && <small className="ft-secondary">{ticket.refundStatus === 'Chờ chuyển tiền' ? 'Đang chờ hoàn tiền' : ticket.refundStatus}</small>}{ticket.refunded && !ticket.refundStatus && <small className="ft-secondary">Hoàn tiền đã ghi nhận trước đây</small>}</td>
            <td><div className="ft-row-actions">
              <button onClick={() => openModal('Chi tiết vé', ticket)}>Chi tiết</button>
              {ticket.status === 'Chờ thanh toán' && (ticket.pendingExchangeId ? <button onClick={() => setExchangePaymentId(ticket.pendingExchangeId!)}>Thanh toán chênh lệch</button> : <button onClick={() => setPaymentTicket(ticket)}>Thanh toán QR</button>)}
              {ticket.status === 'Chờ thanh toán' && <button onClick={() => openModal('Xác nhận thanh toán', ticket)}>Xác nhận thanh toán</button>}
              {notDeparted&&!ticket.refundStatus && ['Đã thanh toán', 'Chờ thanh toán'].includes(ticket.status) && <button disabled={busy||!changeAllowed} style={!changeAllowed?{opacity:.45,cursor:'default'}:undefined} onClick={() => ticket.status === 'Đã thanh toán' ? setExchangeTicket(ticket) : openModal('Đổi chuyến / ghế', ticket)}>Đổi chuyến / ghế</button>}
              {notDeparted&&ticket.status === 'Chờ thanh toán' && <button className="danger" onClick={() => openModal('Hủy vé', ticket)}>Hủy vé</button>}
              {notDeparted&&ticket.status==='Đã thanh toán'&&!ticket.refundStatus&&<button className="danger" disabled={busy||!cancelPolicy?.allowed} title={cancelPolicy?.reason??undefined} style={!cancelPolicy?.allowed?{opacity:.45,cursor:'default'}:undefined} onClick={()=>setCancelPaidTicket(ticket)}>Hủy vé</button>}
              {notDeparted&&ticket.status==='Đã thanh toán'&&!ticket.refundStatus&&[...new Set([exchangePolicy?.reason,cancelPolicy?.reason].filter(Boolean))].map(reason=><small key={reason} className="ft-secondary">{reason}</small>)}
              {(ticket.status === 'Đã thanh toán' || ticket.refundStatus) && <button className="danger" onClick={() => setRefundTicket(ticket)}>{ticket.refundStatus ? 'Xem hoàn tiền' : 'Hoàn tiền'}</button>}
            </div></td>
          </tr>;
        })}
      </Table>
    </section>
    <section className="ft-data-panel">
      <h2>Lịch sử giao dịch</h2>
      <Table paginate pageSize={4} headers={['Thời điểm', 'Người thao tác', 'Mã vé', 'Nội dung']} empty={!logs.length}>
        {logs.map((log, index) => <tr key={`${log.time}-${index}`}>
          <td>{dateTime(log.time)}</td>
          <td>{log.action.startsWith('Tự động hủy vé') ? 'Hệ thống' : log.action.startsWith('SePay ·') ? 'Hệ thống SePay' : accounts.find((account) => account.id === log.actorId)?.name ?? 'Chưa ghi nhận'}</td>
          <td>{log.ticket}</td><td>{log.action}</td>
        </tr>)}
      </Table>
    </section>
  </>;
}
