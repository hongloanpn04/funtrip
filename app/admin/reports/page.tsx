'use client';

import { useState } from 'react';
import { Heading, Table } from '../_components/ui';
import { money, routeName, sold } from '../_lib/data';
import { type Row } from '../_lib/operations';
import { useAdmin } from '../_lib/store';
import { revenueWorkbook, type RevenueRow } from '@/lib/revenue-workbook';

// Các kỳ gộp doanh thu trên biểu đồ.
const periods = ['Ngày', 'Tuần', 'Tháng', 'Quý', 'Năm'];

// Nhãn kỳ báo cáo của một ngày 'YYYY-MM-DD', ví dụ: '2026', 'Quý 4/2026', '12/2026', 'Tuần từ 14/12/2026', '18/12/2026'.
function periodLabel(day: string, period: string) {
  const [year, month] = day.split('-');
  if (period === 'Năm') {
    return year;
  }
  if (period === 'Quý') {
    return `Quý ${Math.ceil(Number(month) / 3)}/${year}`;
  }
  if (period === 'Tháng') {
    return `${month}/${year}`;
  }
  if (period === 'Tuần') {
    // Lùi về thứ Hai của tuần chứa ngày đó.
    const monday = new Date(day + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return 'Tuần từ ' + monday.toISOString().slice(0, 10).split('-').reverse().join('/');
  }
  return day.split('-').reverse().join('/');
}

// Tỷ lệ lấp đầy dạng phần trăm (không có ghế thì hiện '—').
function occupancy(seats: number, count: number) {
  if (!seats) {
    return '—';
  }
  return (count / seats).toLocaleString('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
}

// Trang báo cáo doanh thu: lọc theo ngày/tuyến/chuyến, biểu đồ theo kỳ, bảng chi tiết và xuất Excel.
export default function ReportsPage() {
  const { operations, tickets } = useAdmin();
  const [period, setPeriod] = useState('Ngày');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [route, setRoute] = useState('');
  const [tripId, setTripId] = useState('');
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const invalidRange = Boolean(from && to && from > to);

  // Chuyến thuộc tuyến đang chọn (dùng cho ô chọn chuyến).
  const trips: Row[] = [];
  for (const trip of operations.trips) {
    if (!route || trip.route === route) {
      trips.push(trip);
    }
  }

  // Chuyến được tính vào báo cáo: khớp bộ lọc chuyến/ngày và chưa bị hủy.
  const reportTrips: Row[] = [];
  if (!invalidRange) {
    for (const trip of trips) {
      const day = trip.depart.slice(0, 10);
      if (tripId && trip.id !== tripId) continue;
      if (from && day < from) continue;
      if (to && day > to) continue;
      if (trip.status === 'Đã hủy') continue;
      reportTrips.push(trip);
    }
  }
  reportTrips.sort((a, b) => a.depart.localeCompare(b.depart));

  // Mỗi chuyến: số vé đã bán, tổng số ghế và doanh thu.
  const rows: RevenueRow[] = [];
  for (const trip of reportTrips) {
    let soldCount = 0;
    let revenue = 0;
    for (const ticket of tickets) {
      if (ticket.trip === trip.id && sold(ticket)) {
        soldCount += 1;
        revenue += ticket.price;
      }
    }
    const vehicle = operations.vehicles.find((item) => item.id === trip.vehicle);
    rows.push({
      id: trip.id,
      route: routeName(operations, trip.route),
      day: trip.depart.slice(0, 10),
      sold: soldCount,
      seats: Number(vehicle?.capacity ?? 0),
      revenue,
    });
  }

  // Cộng tổng tất cả các chuyến.
  const total = { sold: 0, seats: 0, revenue: 0 };
  for (const row of rows) {
    total.sold += row.sold;
    total.seats += row.seats;
    total.revenue += row.revenue;
  }

  // Doanh thu gộp theo kỳ (giữ thứ tự xuất hiện) để vẽ biểu đồ thanh ngang.
  const chart = new Map<string, number>();
  for (const row of rows) {
    const label = periodLabel(row.day, period);
    chart.set(label, (chart.get(label) ?? 0) + row.revenue);
  }
  const max = Math.max(1, ...chart.values()); // kỳ có doanh thu cao nhất = 100% chiều dài

  // Xuất báo cáo ra file Excel (thư viện chỉ được tải khi bấm nút).
  async function exportExcel() {
    if (exporting) {
      return;
    }
    setExporting(true);
    setExportError('');
    try {
      const {default:writeExcelFile}=await import('write-excel-file/browser');
      await writeExcelFile(revenueWorkbook(rows),{sheet:'Báo cáo doanh thu',columns:[{width:48},{width:16},{width:16},{width:14},{width:16},{width:18},{width:24}],stickyRowsCount:1},{fontFamily:'Calibri',fontSize:11}).toFile('funtrip-bao-cao-doanh-thu.xlsx');
    } catch {
      setExportError('Không thể tải báo cáo Excel. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  }

  // Đổi tuyến thì bỏ chọn chuyến.
  function changeRoute(value: string) {
    setRoute(value);
    setTripId('');
  }

  const summaryCards = [['Doanh thu', money(total.revenue)], ['Vé đã bán', total.sold], ['Tỷ lệ lấp đầy', occupancy(total.seats, total.sold)]];

  return <>
    <Heading title="Báo cáo doanh thu" description="Xem số vé bán, doanh thu và tỷ lệ lấp đầy theo ngày đi.">
      <button className="ft-primary-button" disabled={!rows.length||exporting} onClick={exportExcel}>{exporting?'Đang tạo Excel…':'Tải Excel'}</button>
    </Heading>
    {exportError&&<p className="ft-notice is-error" role="alert">{exportError}</p>}
    <section className="ft-data-panel">
      <div className="ft-controls">
        <label className="ft-form-field"><span>Kỳ báo cáo</span><select value={period} onChange={(event) => setPeriod(event.target.value)}>{periods.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="ft-form-field"><span>Từ ngày</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="ft-form-field"><span>Đến ngày</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        <label className="ft-form-field"><span>Tuyến xe</span><select value={route} onChange={(event) => changeRoute(event.target.value)}><option value="">Tất cả tuyến</option>{operations.routes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="ft-form-field"><span>Chuyến xe</span><select value={tripId} onChange={(event) => setTripId(event.target.value)}><option value="">Tất cả chuyến</option>{trips.map((item) => <option key={item.id}>{item.id}</option>)}</select></label>
      </div>
      {invalidRange && <p className="ft-notice is-error" role="alert">Ngày kết thúc phải từ ngày bắt đầu trở đi.</p>}
    </section>
    <div className="ft-summary-grid">{summaryCards.map(([label, value]) =>
      <article className="ft-summary-card" key={label}><div><span>{label}</span><strong>{value}</strong></div></article>)}</div>
    <section className="ft-data-panel">
      <h2>Doanh thu theo {period.toLowerCase()}</h2>
      {!chart.size && <p className="ft-secondary">Không có dữ liệu cho kỳ đã chọn.</p>}
      {Array.from(chart, ([label, revenue]) => <div key={label} className="ft-chart-row">
        <span>{label}</span><div className="ft-chart-track" aria-hidden="true"><div style={{ width: `${revenue / max * 100}%` }} /></div><strong>{money(revenue)}</strong>
      </div>)}
    </section>
    <section className="ft-data-panel">
      <h2>Chi tiết theo chuyến</h2>
      <Table paginate headers={['Tuyến / Chuyến', 'Ngày đi', 'Vé bán', 'Tổng số ghế', 'Tỷ lệ lấp đầy', 'Doanh thu']} empty={!rows.length}>
        {rows.map((row) => <tr key={row.id}><td>{row.route}<small className="ft-secondary">{row.id}</small></td><td>{row.day.split('-').reverse().join('/')}</td><td>{row.sold}</td><td>{row.seats}</td><td>{occupancy(row.seats, row.sold)}</td><td>{money(row.revenue)}</td></tr>)}
        <tr className="ft-total"><td colSpan={2}>Tổng cộng</td><td>{total.sold}</td><td>{total.seats}</td><td>{occupancy(total.seats, total.sold)}</td><td>{money(total.revenue)}</td></tr>
      </Table>
    </section>
  </>;
}
