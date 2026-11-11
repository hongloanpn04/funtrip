'use client';

import Link from 'next/link';
import { adminPages } from './_components/AdminShell';
import { Heading, Status, Table } from './_components/ui';
import { useAdmin } from './_lib/store';
import { money, routeName, sold } from './_lib/data';

export default function AdminHome() {
  const { tickets, operations } = useAdmin();
  const stats = [
    ['Chuyến xe', operations.trips.length],
    ['Vé chờ thanh toán', tickets.filter((ticket) => ticket.status === 'Chờ thanh toán').length],
    ['Vé đã lên xe', tickets.filter((ticket) => ticket.status === 'Đã lên xe').length],
    ['Doanh thu ghi nhận', money(tickets.filter(sold).reduce((total, ticket) => total + ticket.price, 0))],
  ];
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
        {tickets.slice(-5).reverse().map((ticket) => <tr key={ticket.id}><td className="ft-id">{ticket.id}</td><td>{ticket.name}</td><td>{routeName(operations, operations.trips.find((trip) => trip.id === ticket.trip)?.route ?? ticket.trip)}</td><td>{money(ticket.price)}</td><td><Status value={ticket.status} /></td></tr>)}
      </Table>
    </section>
  </>;
}
