import type { Data } from './operations';

export const statuses = ['Chờ thanh toán', 'Đã thanh toán', 'Đã lên xe', 'Đã hủy'] as const;
export type Ticket = {
  id: string; name: string; phone: string; trip: string; seat: string;
  price: number; status: (typeof statuses)[number]; booked: string;
  checked?: string; refunded?: boolean; note?: string;
};
export const demoTickets: Ticket[] = [
  { id: 'VE001', name: 'Nguyễn Minh Anh', phone: '0901234560', trip: 'CX001', seat: '01', price: 280000, status: 'Đã thanh toán', booked: '2026-10-29' },
  { id: 'VE002', name: 'Trần Gia Huy', phone: '0912345670', trip: 'CX001', seat: '02', price: 280000, status: 'Đã lên xe', booked: '2026-10-30', checked: '2026-11-01T07:45:00+07:00' },
  { id: 'VE003', name: 'Lê Thu Hà', phone: '0987654320', trip: 'CX001', seat: '03', price: 280000, status: 'Chờ thanh toán', booked: '2026-10-31' },
  { id: 'VE004', name: 'Phạm Hoàng Nam', phone: '0933445560', trip: 'CX003', seat: 'A01', price: 320000, status: 'Đã thanh toán', booked: '2026-10-31' },
  { id: 'VE005', name: 'Võ Ngọc Mai', phone: '0905551212', trip: 'CX003', seat: 'B01', price: 320000, status: 'Đã hủy', booked: '2026-10-31' },
];

export const money = (amount: number) => amount.toLocaleString('vi-VN', { style: 'currency', currency: 'VND' });
export const dateTime = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date(value.length === 16 ? value + ':00+07:00' : value));
export const routeName = (data: Data, id: string) => data.routes.find((route) => route.id === id)?.name ?? id;
export const sold = (ticket: Ticket) => ticket.status === 'Đã thanh toán' || ticket.status === 'Đã lên xe';
