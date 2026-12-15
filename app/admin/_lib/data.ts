import type { Data } from './operations';

export const statuses = ['Chờ thanh toán', 'Đã thanh toán', 'Đã lên xe', 'Đã hủy', 'Đã đổi'] as const;
export type Ticket = {
  id: string; name: string; phone: string; trip: string; seat: string;
  price: number; status: (typeof statuses)[number]; booked: string;
  checked?: string; refunded?: boolean; note?: string; refundStatus?: string | null; latePaymentReceived?: boolean;
  exchangeOrigin?: string | null; exchangedTo?: string | null; exchangePending?: boolean; pendingExchangeId?: string | null;
};
export const money = (amount: number) => amount.toLocaleString('vi-VN', { style: 'currency', currency: 'VND' });
export const dateTime = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date(value.length === 16 ? value + ':00+07:00' : value));
export const routeName = (data: Data, id: string) => data.routes.find((route) => route.id === id)?.name ?? id;
export const sold = (ticket: Ticket) => ticket.status === 'Đã thanh toán' || ticket.status === 'Đã lên xe';
