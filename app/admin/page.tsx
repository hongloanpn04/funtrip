'use client';

import Link from 'next/link';
import { adminPages } from './_components/AdminShell';
import { Heading, Status, Table } from './_components/ui';
import { useAdmin } from './_lib/store';
import { money, routeName, sold } from './_lib/data';

// Trang tổng quan quản trị: số liệu nhanh, lối tắt tới các trang và đơn đặt vé gần đây.
export default function AdminHome() {
  const { tickets, operations } = useAdmin();

  // Đếm vé theo trạng thái và cộng doanh thu của vé đã bán.
  let waitingCount = 0;
  let boardedCount = 0;
  let revenue = 0;
  for (const ticket of tickets) {
    if (ticket.status === 'Chờ thanh toán') {
      waitingCount += 1;
    }
    if (ticket.status === 'Đã lên xe') {
      boardedCount += 1;
    }
    if (sold(ticket)) {
      revenue += ticket.price;
    }
  }

  const stats = [
    ['Chuyến xe', operations.trips.length],
    ['Vé chờ thanh toán', waitingCount],
    ['Vé đã lên xe', boardedCount],
    ['Doanh thu ghi nhận', money(revenue)],
  ];

  // Tên tuyến của một vé (không tìm thấy chuyến thì dùng mã chuyến).
  function ticketRouteName(tripId: string) {
    const trip = operations.trips.find((item) => item.id === tripId);
    return routeName(operations, trip?.route ?? tripId);
  }

  return <>
    <Heading title="Tổng quan quản trị" description="Theo dõi lịch trình, vé và doanh thu của nhà xe." />
    <div className="ft-summary-grid ft-overview-stats">{stats.map(([label, value]) => (
      <article className="ft-summary-card" key={label}><div><span>{label}</span><strong>{value}</strong></div></article>
    ))}</div>
    <div className="ft-dashboard-grid">{adminPages.slice(1).map(({ href, icon, title, detail }) => (
      <Link href={href} className="ft-data-panel ft-dashboard-link" key={href}><span className="ft-summary-icon mint" aria-hidden="true">{icon}</span><div><strong>{title}</strong><p>{detail}</p></div><span aria-hidden="true">→</span></Link>
    ))}</div>
    <section className="ft-data-panel">
      <div className="ft-panel-head"><h2>Đơn đặt vé gần đây</h2><Link className="ft-outline-button" href="/admin/orders">Xem danh sách</Link></div>
      <Table headers={['Mã vé', 'Hành khách', 'Tuyến', 'Tổng tiền', 'Trạng thái']}>
        {tickets.slice(0,6).map((ticket) => <tr key={ticket.id}><td className="ft-id">{ticket.id}</td><td>{ticket.name}</td><td>{ticketRouteName(ticket.trip)}</td><td>{money(ticket.price)}</td><td><Status value={ticket.status} /></td></tr>)}
      </Table>
    </section>
  </>;
}
