import type { Data } from './operations';

// ===== Trạng thái vé =====

// Danh sách trạng thái vé, theo thứ tự hiển thị.
export const statuses = ['Chờ thanh toán', 'Đã thanh toán', 'Đã lên xe', 'Đã hủy', 'Đã đổi'] as const;

// Trạng thái của một vé: 'Chờ thanh toán' | 'Đã thanh toán' | 'Đã lên xe' | 'Đã hủy' | 'Đã đổi'.
export type TicketStatus = (typeof statuses)[number];

// ===== Vé =====

// Một vé (đơn đặt vé) hiển thị trong trang quản trị.
export interface Ticket {
  id: string;       // mã vé
  name: string;     // tên hành khách
  phone: string;    // số điện thoại
  trip: string;     // mã chuyến
  seat: string;     // mã ghế
  price: number;    // tổng tiền (VND)
  status: TicketStatus;
  booked: string;   // thời điểm đặt vé
  bookedAt?: string | null; // giờ đặt thực tế từ nhật ký tạo vé hoặc thời điểm tạo thanh toán

  // Thông tin thêm (có thể không có)
  checked?: string;                 // thời điểm lên xe
  refunded?: boolean;
  guest?: boolean;                  // vé do quản trị viên xuất, không thuộc tài khoản khách nào
  note?: string;
  refundStatus?: string | null;
  latePaymentReceived?: boolean;    // đã nhận tiền thanh toán trễ

  // Đổi vé
  exchangeOrigin?: string | null;
  exchangedTo?: string | null;
  exchangePending?: boolean;
  pendingExchangeId?: string | null;
}

// ===== Hàm định dạng hiển thị =====

// Định dạng số tiền theo kiểu Việt Nam, ví dụ 150000 -> '150.000 ₫'.
export function money(amount: number): string {
  return amount.toLocaleString('vi-VN', { style: 'currency', currency: 'VND' });
}

// Định dạng ngày giờ theo giờ Việt Nam (ngày và giờ dạng ngắn).
// Chuỗi dạng 'YYYY-MM-DDTHH:mm' (16 ký tự) được hiểu là giờ Việt Nam (+07:00).
export function dateTime(value: string): string {
  const formatter = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

  let input = value;
  if (value.length === 16) {
    input = value + ':00+07:00';
  }

  return formatter.format(new Date(input));
}

// ===== Hàm tra cứu =====

// Tên tuyến theo mã tuyến; không tìm thấy thì trả về chính mã tuyến.
export function routeName(data: Data, id: string): string {
  const route = data.routes.find((item) => item.id === id);
  return route?.name ?? id;
}

// Vé được tính doanh thu: đã thanh toán hoặc đã lên xe.
export function sold(ticket: Ticket): boolean {
  return ticket.status === 'Đã thanh toán' || ticket.status === 'Đã lên xe';
}
