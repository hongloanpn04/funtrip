'use client';

import { useEffect,useState,type FormEvent,type ReactNode } from 'react';
import Image from 'next/image';
import { Heading, InlineForm, Modal, Status, Table } from '../_components/ui';
import { dateTime, money, routeName, statuses, type Ticket } from '../_lib/data';
import { seatsForTrip, type Row } from '../_lib/operations';
import { useAdmin } from '../_lib/store';
import AdminBookingForm from './AdminBookingForm';
import PaymentDialog from './PaymentDialog';
import RefundDialog from './RefundDialog';
import CustomerContactFields from './CustomerContactFields';
import PaidCancellationDialog from '@/app/_components/PaidCancellationDialog';
import {cancellationEligibility,exchangeEligibility,type ChangeEligibility,type ChangeTicket} from '@/lib/ticket-change-policy';
import CustomerExchangeDialog from '@/app/_components/CustomerExchangeDialog';
import {ExchangePaymentDialog} from '@/app/_components/ExchangePayment';
import {journeyTime} from '@/lib/round-trip';
import {sameExchangeJourney} from '@/lib/exchange-policy';
import {ticketStatusLabel} from '@/lib/ticket-status';
import SearchSuggestions from '@/app/_components/SearchSuggestions';
import {matchesSearch} from '@/lib/search-suggestions';

// Định dạng ngày đặt vé dạng 'YYYY-MM-DD' theo giờ Việt Nam (dùng khi xuất vé thủ công).
const bookingCalendar = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

// Đổi 'YYYY-MM-DD' thành 'DD/MM/YYYY'; không có ngày thì hiện '—'.
function bookingDate(value?: string, bookedAt?: string | null) {
  if(bookedAt&&Number.isFinite(Date.parse(bookedAt))){
    return new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(bookedAt));
  }
  if (!value) {
    return '—';
  }
  return value.split('-').reverse().join('/');
}

// Hộp thoại đang mở: tên thao tác và vé được chọn.
interface ModalState {
  action: string;
  ticket?: Ticket;
}

// Điểm đi, điểm đến và loại xe của một chuyến (để kiểm tra đổi vé cùng hành trình).
interface Journey {
  from: string;
  to: string;
  type: string;
}

// Một dòng lịch sử giao dịch.
interface TicketLog {
  time: string;
  ticket: string;
  action: string;
  actorId?: string;
}

export default function OrdersPage() {
  // Giờ hiện tại, cập nhật mỗi giây (để ẩn/hiện nút đổi/hủy theo giờ khởi hành).
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return()=>clearInterval(timer);
  },[]);
  const { accounts, operations, tickets, logs, saveTicket, busy, refresh } = useAdmin();

  // Bộ lọc danh sách
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [day, setDay] = useState('');
  const [route, setRoute] = useState('');

  // Hộp thoại và form
  const [modal, setModal] = useState<ModalState>();
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [formTrip, setFormTrip] = useState('');
  const [bookingOpen, setBookingOpen] = useState(false);
  const [paymentTicket, setPaymentTicket] = useState<Ticket>();
  const [refundTicket, setRefundTicket] = useState<Ticket>();
  const [cancelPaidTicket,setCancelPaidTicket]=useState<Ticket>();
  const [exchangeTicket,setExchangeTicket]=useState<Ticket>();
  const [exchangePaymentId,setExchangePaymentId]=useState('');
  const [onlyCancellationRequests,setOnlyCancellationRequests]=useState(false);

  // Vé đã hủy đang chờ chuyển hoàn tiền.
  const cancellationRequests: Ticket[] = [];
  for (const ticket of tickets) {
    if (ticket.status==='Đã hủy'&&ticket.refundStatus==='Chờ chuyển tiền') {
      cancellationRequests.push(ticket);
    }
  }

  function tripOf(ticket: Ticket) {
    return operations.trips.find((trip) => trip.id === ticket.trip);
  }

  // ===== Lọc danh sách vé =====

  // Vé khớp tất cả bộ lọc: từ khóa (mã vé/SĐT/mã chuyến), trạng thái, ngày đi, tuyến, chỉ yêu cầu hoàn tiền.
  function matchesFilters(ticket: Ticket) {
    const keywordMatch = matchesSearch([ticket.id,ticket.name,ticket.phone,ticket.trip].join(' '),query);
    if (!keywordMatch) {
      return false;
    }
    if (status && ticket.status !== status) {
      return false;
    }
    if (day && !tripOf(ticket)?.depart.startsWith(day)) {
      return false;
    }
    if (route && tripOf(ticket)?.route !== route) {
      return false;
    }
    if (onlyCancellationRequests && !cancellationRequests.some(item=>item.id===ticket.id)) {
      return false;
    }
    return true;
  }

  const rows: Ticket[] = [];
  for (const ticket of tickets) {
    if (matchesFilters(ticket)) {
      rows.push(ticket);
    }
  }

  // ===== Hộp thoại xử lý vé =====

  // Lấy bản mới nhất của vé đang mở (sau khi tải lại dữ liệu).
  const selected = tickets.find(ticket => ticket.id === modal?.ticket?.id) ?? modal?.ticket;
  const issue = modal?.action === 'Xuất vé thủ công';
  const exchange = modal?.action === 'Đổi chuyến / ghế';
  const [openedAt, setOpenedAt] = useState(0); // thời điểm mở hộp thoại

  // Chuyến còn mở bán: đã lên lịch và khởi hành sau thời điểm mở hộp thoại.
  const openTrips: Row[] = [];
  for (const trip of operations.trips) {
    if (trip.status === 'Đã lên lịch' && new Date(trip.depart + ':00+07:00').getTime() > openedAt) {
      openTrips.push(trip);
    }
  }

  function journeyOf(tripId: string): Journey | undefined {
    const trip = operations.trips.find((item) => item.id === tripId);
    const tripRoute = operations.routes.find((item) => item.id === trip?.route);
    const vehicle = operations.vehicles.find((item) => item.id === trip?.vehicle);
    if (tripRoute && vehicle) {
      return { from: tripRoute.from, to: tripRoute.to, type: vehicle.type };
    }
    return undefined;
  }

  // An exchange keeps the agreed price, so only trips with the same endpoints and vehicle type are offered.
  // (Đổi vé giữ nguyên giá, nên chỉ cho chọn chuyến cùng điểm đi/đến và cùng loại xe.)
  let tripChoices = openTrips;
  if (exchange && selected) {
    const current = journeyOf(selected.trip);
    tripChoices = [];
    for (const trip of openTrips) {
      const target = journeyOf(trip.id);
      if (!!current && !!target && sameExchangeJourney(current, target)) {
        tripChoices.push(trip);
      }
    }
  }

  // Ghế đã có người khác đặt trên chuyến (vé đã hủy/đã đổi không tính).
  function seatTaken(seat: string, trip: string) {
    return tickets.some((ticket) =>
      ticket.id !== selected?.id && ticket.trip === trip && ticket.seat === seat && !['Đã hủy', 'Đã đổi'].includes(ticket.status),
    );
  }

  function openModal(action: string, ticket?: Ticket) {
    setBookingOpen(false);
    setOpenedAt(Date.now());
    setFormError('');
    setFormTrip(ticket?.trip ?? '');
    setModal({ action, ticket });
  }

  function closeModal() {
    setModal(undefined);
  }

  // Xuất vé thủ công hiện dạng form trong trang; các thao tác khác hiện dạng hộp thoại.
  const Editor = issue ? InlineForm : Modal;

  // ===== Các thao tác =====

  function openBooking() {
    setModal(undefined);
    setBookingOpen(true);
  }

  function openManualIssue() {
    if (!issue) {
      openModal('Xuất vé thủ công');
    }
  }

  function clearFilters() {
    setQuery('');
    setStatus('');
    setDay('');
    setRoute('');
  }

  // Lọc nhanh các yêu cầu hoàn tiền của vé đã hủy.
  function showCancellationRequests() {
    clearFilters();
    setOnlyCancellationRequests(true);
  }

  // Đặt vé xong: tìm đúng vé vừa đặt và mở hộp thoại thanh toán QR.
  function handleBookingSaved(ticket: Ticket) {
    setBookingOpen(false);
    setQuery(ticket.id);
    setStatus('');
    setDay('');
    setRoute('');
    setMessage('');
    setPaymentTicket(ticket);
  }

  // Sau khi đổi vé / thanh toán chênh lệch: hiện thông báo và tải lại dữ liệu.
  function handleChangeSaved(text: string) {
    setMessage(text);
    void refresh();
  }

  // Hủy vé đã thanh toán xong thì mở tiếp hộp thoại hoàn tiền.
  function handlePaidCancellationSaved(text: string) {
    setMessage(text);
    void refresh();
    setRefundTicket(cancelPaidTicket);
  }

  // Gửi form trong hộp thoại: xuất vé thủ công, đổi chuyến/ghế, xác nhận thanh toán, hủy vé hoặc lưu ghi chú.
  async function submitModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal) {
      return;
    }
    const data = new FormData(event.currentTarget);
    function value(field: string) {
      return String(data.get(field) ?? '').trim();
    }
    try {
      if (issue || (exchange && selected)) {
        const seat = value('seat');
        const trip = value('trip');
        // Ghế phải thuộc chuyến được phép chọn và còn trống.
        const tripAllowed = tripChoices.some(({ id }) => id === trip);
        if (!tripAllowed || !seatsForTrip(operations, trip).includes(seat) || seatTaken(seat, trip)) {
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
          const account = accounts.find(account => account.phone === value('phone') && account.role === 'Khách hàng' && !account.locked);
          if (!id || !account || tickets.some((ticket) => ticket.id === id)) {
            setFormError('Vui lòng chọn tài khoản khách hàng và nhập mã vé chưa được sử dụng.');
            return;
          }
          await saveTicket({ id, name: account.name, phone: account.phone, trip, seat, price: Number(value('price')), booked: bookingCalendar.format(new Date()), status: 'Đã thanh toán' }, 'create');
          setQuery('');
          setStatus('');
          setDay('');
          setRoute('');
        }
      } else if (selected && modal.action === 'Xác nhận thanh toán') {
        await saveTicket({ ...selected, status: 'Đã thanh toán' }, 'pay');
      } else if (selected) {
        // "Chi tiết vé" chỉ lưu ghi chú; "Hủy vé" lưu lý do và đổi trạng thái thành "Đã hủy".
        let updated: Ticket;
        if (modal.action === 'Chi tiết vé') {
          updated = { ...selected, note: value('note') };
        } else {
          updated = { ...selected, note: value('note'), status: 'Đã hủy' };
        }
        let action: 'cancel' | 'note' = 'note';
        if (modal.action === 'Hủy vé') {
          action = 'cancel';
        }
        await saveTicket(updated, action);
      }
      setModal(undefined);
      setMessage('Đã cập nhật vé.');
    } catch(e) {
      setFormError((e as Error).message);
    }
  }

  // ===== Nội dung hộp thoại =====

  let modalBody: ReactNode = null;
  if (modal && (issue || exchange)) {
    // Chọn chuyến và ghế (xuất vé thủ công thì nhập thêm mã vé, khách hàng, tổng tiền).
    let tripPlaceholder = 'Chọn chuyến';
    if (exchange && !tripChoices.length) {
      tripPlaceholder = 'Không có chuyến cùng tuyến và loại xe';
    }
    modalBody = <div className="ft-form-grid">
          {issue && <>
            <label className="ft-form-field"><span>Mã vé</span><input required name="id" /></label>
            <CustomerContactFields nameLabel="Họ tên" />
            <label className="ft-form-field"><span>Tổng tiền (đồng)</span><input required name="price" type="number" min={0} /></label>
          </>}
          <label className="ft-form-field"><span>Chuyến xe</span><select name="trip" required value={formTrip} onChange={(event) => setFormTrip(event.target.value)}><option value="">{tripPlaceholder}</option>{tripChoices.map((trip) => <option key={trip.id} value={trip.id}>{trip.id} · {routeName(operations, trip.route)}</option>)}</select></label>
          <label className="ft-form-field"><span>Vị trí ghế</span><select key={formTrip} name="seat" required defaultValue="" disabled={!formTrip}>
            <option value="">{formTrip ? 'Chọn ghế còn trống' : 'Chọn chuyến trước'}</option>
            {seatsForTrip(operations, formTrip).map((seat) => <option key={seat} disabled={seatTaken(seat, formTrip)} value={seat}>{seat}{seatTaken(seat, formTrip) ? ' · Đã đặt' : ''}</option>)}
          </select></label>
        </div>;
  } else if (modal && selected) {
    // Chi tiết vé / xác nhận thanh toán / hủy vé.
    const isDetail = modal.action === 'Chi tiết vé';
    let noteField: ReactNode;
    if (modal.action === 'Xác nhận thanh toán') {
      noteField = <p>Xác nhận đã thanh toán cho vé này.</p>;
    } else {
      noteField = <label className="ft-form-field"><span>{isDetail ? 'Ghi chú' : 'Lý do'}</span><textarea name="note" defaultValue={selected.note} required={!isDetail} /></label>;
    }
    modalBody = <>
          {!isDetail && <p>{selected.id} · {selected.name} · {selected.trip} · Ghế {selected.seat} · {money(selected.price)}</p>}
          {isDetail && <div className="ft-ticket-detail">
            <div className="ft-ticket-identity"><strong>{selected.id}</strong><span>{selected.name}</span><Status value={selected.status} /></div>
            <div className="ft-ticket-qr"><Image unoptimized src={'/api/tickets/'+encodeURIComponent(selected.id)+'/qr'} alt={'Mã QR vé '+selected.id} width={180} height={180} /></div>
            <dl className="ft-details ft-ticket-facts">
            <dt>Chuyến xe</dt><dd>{selected.trip}</dd>
            <dt>Ghế</dt><dd>{selected.seat}</dd>
            <dt>Tổng tiền</dt><dd>{money(selected.price)}</dd>
            <dt>Ngày đặt</dt><dd>{bookingDate(selected.booked,selected.bookedAt)}</dd>
            <dt>Thời điểm soát</dt><dd>{selected.checked ? dateTime(selected.checked) : '—'}</dd>
            {selected.exchangedTo&&<><dt>Đã đổi sang vé</dt><dd>{selected.exchangedTo} {tickets.find(item=>item.id===selected.exchangedTo)&&<button type="button" onClick={()=>openModal('Chi tiết vé',tickets.find(item=>item.id===selected.exchangedTo))}>Xem vé mới</button>}</dd></>}
          </dl></div>}
          {noteField}
        </>;
  }

  // Vé đã thanh toán thì mở hộp thoại đổi vé có tính phí; vé chờ thanh toán thì đổi trực tiếp.
  function startChange(ticket: Ticket) {
    if (ticket.status === 'Đã thanh toán') {
      setExchangeTicket(ticket);
    } else {
      openModal('Đổi chuyến / ghế', ticket);
    }
  }


  // Người thực hiện một dòng nhật ký: hệ thống tự hủy, SePay, hoặc tên quản trị viên.
  function actorName(log: TicketLog) {
    if (log.action.startsWith('Tự động hủy vé')) {
      return 'Hệ thống';
    }
    if (log.action.startsWith('SePay ·')) {
      return 'Hệ thống SePay';
    }
    return accounts.find((account) => account.id === log.actorId)?.name ?? 'Chưa ghi nhận';
  }

  const latePaymentsWithoutRefund = tickets.filter(ticket=>ticket.latePaymentReceived&&!ticket.refundStatus&&!ticket.refunded);

  return <>
    <Heading title="Đơn đặt vé" description="Tra cứu vé, xử lý đơn và xem lịch sử thao tác.">
      <div className="ft-heading-actions">
        <button className="ft-primary-button" aria-expanded={bookingOpen} disabled={busy} onClick={openBooking}>+ Đặt vé</button>
        <button className="ft-outline-button" aria-expanded={issue} disabled={busy} onClick={openManualIssue}>Xuất vé thủ công</button>
      </div>
    </Heading>
    {latePaymentsWithoutRefund.length>0&&<section className="ft-data-panel" aria-label="Vé nhận tiền sau khi hủy thanh toán">
      <h2>Nhận tiền sau khi hủy thanh toán ({latePaymentsWithoutRefund.length} vé)</h2>
      <p className="ft-notice">Các vé dưới đây đang chờ khách gửi thông tin nhận hoàn tiền.</p>
      <Table paginate pageSize={4} headers={['Mã vé','Hành khách','Số điện thoại','Chuyến xe','Giá trị vé','Thao tác']}>
        {latePaymentsWithoutRefund.map(ticket=><tr key={ticket.id}>
          <td className="ft-id">{ticket.id}</td><td>{ticket.name}</td><td>{ticket.phone}</td>
          <td>{ticket.trip}</td><td>{money(ticket.price)}</td>
          <td><button type="button" className="ft-outline-button" onClick={()=>openModal('Chi tiết vé',ticket)}>Chi tiết</button></td>
        </tr>)}
      </Table>
    </section>}
    {cancellationRequests.length>0&&<div className="ft-notice" role="status">Có {cancellationRequests.length} yêu cầu hoàn tiền cho vé đã hủy đang chờ xử lý. <button type="button" className="ft-outline-button" onClick={showCancellationRequests}>Xem yêu cầu hoàn tiền</button></div>}
    {bookingOpen && <AdminBookingForm onClose={() => setBookingOpen(false)} onSaved={handleBookingSaved} />}
    {paymentTicket && <PaymentDialog ticket={tickets.find(ticket => ticket.id === paymentTicket.id) ?? paymentTicket} onClose={() => setPaymentTicket(undefined)} />}
    {refundTicket && <RefundDialog ticket={tickets.find(ticket => ticket.id === refundTicket.id) ?? refundTicket} onClose={() => setRefundTicket(undefined)} />}
    {exchangeTicket&&<CustomerExchangeDialog ticketId={exchangeTicket.id} onClose={()=>setExchangeTicket(undefined)} onSaved={handleChangeSaved}/>}
    {exchangePaymentId&&<ExchangePaymentDialog exchangeId={exchangePaymentId} onClose={()=>setExchangePaymentId('')} onSaved={handleChangeSaved}/>}
    {cancelPaidTicket&&<PaidCancellationDialog ticket={cancelPaidTicket} onClose={()=>setCancelPaidTicket(undefined)} onSaved={handlePaidCancellationSaved}/>}
    {modal && <Editor title={modal.action} onClose={closeModal}>
      <form key={modal.action+'-'+(modal.ticket?.id??'new')} onSubmit={submitModal}>
        {modalBody}
        {formError && <p className="ft-notice is-error" role="alert">{formError}</p>}
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={closeModal}>Đóng</button><button disabled={busy} className="ft-primary-button">{modal.action === 'Chi tiết vé' ? 'Lưu ghi chú' : 'Xác nhận'}</button></div>
      </form>
    </Editor>}
    <section className="ft-data-panel">
      <div className="ft-controls">
        <label><input type="checkbox" checked={onlyCancellationRequests} onChange={event=>setOnlyCancellationRequests(event.target.checked)}/> Chỉ hiện yêu cầu hoàn tiền từ vé đã hủy</label>
        <div className="ft-form-field"><label htmlFor="order-search"><span>Mã vé, họ tên, SĐT hoặc mã chuyến</span></label><SearchSuggestions id="order-search" type="search" value={query} onChange={setQuery} options={rows.slice(0,30).map(ticket=>({value:ticket.id,label:ticket.id+' · '+ticket.name,description:ticket.phone+' · '+ticket.trip}))}/></div>
        <label className="ft-form-field"><span>Tuyến xe</span><select value={route} onChange={(event) => setRoute(event.target.value)}><option value="">Tất cả tuyến</option>{operations.routes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="ft-form-field"><span>Ngày đi</span><input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
        <label className="ft-form-field"><span>Trạng thái</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tất cả trạng thái</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {message && <p role="status" className="ft-notice">{message}</p>}
      <Table paginate headers={['Mã vé', 'Hành khách', 'Tuyến / Chuyến', 'Ngày đặt', 'Ngày đi', 'Ghế', 'Tổng tiền', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
        {/* Mỗi dòng vé viết thẳng trong .map (giữ như bản gốc): React Compiler báo lỗi nếu tách thành hàm riêng, vì openModal có dùng Date.now(). */}
        {rows.map((ticket) => {
          const trip = tripOf(ticket);
          const replacement = tickets.find(item=>item.id===ticket.exchangedTo);
          const notDeparted=trip?.status==='Đã lên lịch'&&journeyTime(trip.depart)>now;

          // Same rules as the API (which re-validates): paid tickets settle fees and price difference.
          // (Cùng quy tắc với API: kiểm tra vé còn được đổi/hủy không; server vẫn kiểm tra lại.)
          let exchangePolicy: ChangeEligibility | undefined = undefined;
          let cancelPolicy: ChangeEligibility | undefined = undefined;
          if (trip) {
            const policyTicket: ChangeTicket = {status:ticket.status,refunded:!!ticket.refunded,refundPending:!!ticket.refundStatus,exchangeOrigin:ticket.exchangeOrigin,exchangePending:!!ticket.exchangePending,tripStatus:trip.status,departure:new Date(journeyTime(trip.depart))};
            exchangePolicy = exchangeEligibility(policyTicket,now);
            cancelPolicy = cancellationEligibility(policyTicket,now);
          }
          const cancelAllowed = ticket.status==='Chờ thanh toán' ? !!notDeparted : !!cancelPolicy?.allowed;
          const cancelReason = cancelAllowed ? null : ticket.status==='Chờ thanh toán'
            ? 'Chuyến đã khởi hành, hoàn thành hoặc bị hủy.'
            : cancelPolicy?.reason ?? 'Không tìm thấy thông tin chuyến xe để kiểm tra điều kiện hủy.';
          const showCancelReason = !['Đã hủy','Đã đổi'].includes(ticket.status)&&!!cancelReason&&!(trip&&journeyTime(trip.depart)<=now);

          // Vé chờ thanh toán: đổi được nếu chưa có giao dịch đổi vé đang chờ; vé đã thanh toán: theo quy tắc đổi vé.
          let changeAllowed = !!exchangePolicy?.allowed;
          if (ticket.status==='Chờ thanh toán') {
            changeAllowed = !ticket.pendingExchangeId;
          }

          // Nút thanh toán: thanh toán chênh lệch (đang đổi vé) hoặc thanh toán QR.
          let paymentButton: ReactNode = null;
          if (ticket.status === 'Chờ thanh toán') {
            const pendingExchangeId = ticket.pendingExchangeId;
            if (pendingExchangeId) {
              paymentButton = <button onClick={() => setExchangePaymentId(pendingExchangeId)}>Thanh toán chênh lệch</button>;
            } else {
              paymentButton = <button onClick={() => setPaymentTicket(ticket)}>Thanh toán QR</button>;
            }
          }

          // Lý do không đổi/hủy được (bỏ trùng, bỏ rỗng).
          const reasons: string[] = [];
          for (const reason of [exchangePolicy?.reason, cancelPolicy?.reason]) {
            if (reason && !reasons.includes(reason)) {
              reasons.push(reason);
            }
          }

          return <tr key={ticket.id}>
            <td className="ft-id">{ticket.id}</td><td>{ticket.name}<small className="ft-secondary">{ticket.phone}</small></td>
            <td>{routeName(operations, trip?.route ?? '—')}<small className="ft-secondary">{ticket.trip}</small></td>
            <td>{bookingDate(ticket.booked,ticket.bookedAt)}</td><td>{trip ? dateTime(trip.depart) : '—'}</td>
            <td>{ticket.seat}</td><td>{money(ticket.price)}</td><td><Status value={ticketStatusLabel(ticket)} />{ticket.exchangedTo&&<small className="ft-secondary">Đã đổi sang vé <strong>{ticket.exchangedTo}</strong>{replacement&&<> · {replacement.trip} · Ghế {replacement.seat}</>}</small>}{ticket.latePaymentReceived&&<small className="ft-secondary">Chuyển tiền sau khi hủy thanh toán{!ticket.refundStatus&&!ticket.refunded?' · Chờ khách gửi thông tin nhận hoàn tiền':''}</small>}{ticket.refundStatus && <small className="ft-secondary">{ticket.refundStatus === 'Chờ chuyển tiền' ? 'Đang chờ hoàn tiền' : ticket.refundStatus}</small>}{ticket.refunded && !ticket.refundStatus && <small className="ft-secondary">Hoàn tiền đã ghi nhận trước đây</small>}</td>
            <td><div className="ft-row-actions">
              <button onClick={() => openModal('Chi tiết vé', ticket)}>Chi tiết</button>
              {replacement&&<button type="button" onClick={()=>openModal('Chi tiết vé',replacement)}>Xem vé mới</button>}
              {paymentButton}
              {ticket.status === 'Chờ thanh toán' && <button onClick={() => openModal('Xác nhận thanh toán', ticket)}>Xác nhận thanh toán</button>}
              {notDeparted&&!ticket.refundStatus && ['Đã thanh toán', 'Chờ thanh toán'].includes(ticket.status) && <button disabled={busy||!changeAllowed} style={!changeAllowed?{opacity:.45,cursor:'default'}:undefined} onClick={() => startChange(ticket)}>Đổi chuyến / ghế</button>}
              {ticket.status!=='Đã hủy'&&<button type="button" className="danger" disabled={busy||!cancelAllowed} title={cancelReason??undefined} aria-describedby={showCancelReason?'cancel-reason-'+ticket.id:undefined} style={!cancelAllowed?{opacity:.45,cursor:'default'}:undefined} onClick={()=>{
                if(!cancelAllowed)return;
                if(ticket.status==='Chờ thanh toán')openModal('Hủy vé',ticket);
                else setCancelPaidTicket(ticket);
              }}>Hủy vé</button>}
              {showCancelReason&&<small id={'cancel-reason-'+ticket.id} className="ft-secondary">{cancelReason}</small>}
              {notDeparted&&ticket.status==='Đã thanh toán'&&!ticket.refundStatus&&reasons.filter(reason=>reason!==cancelReason).map(reason=><small key={reason} className="ft-secondary">{reason}</small>)}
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
          <td>{actorName(log)}</td>
          <td>{log.ticket}</td><td>{log.action}</td>
        </tr>)}
      </Table>
    </section>
  </>;
}
