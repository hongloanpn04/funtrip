// Số ghế tối đa của một lần đặt (khứ hồi: tính cho mỗi chiều). Dùng chung cho giao diện và server.
export const MAX_SEATS_PER_BOOKING = 5;

export function bookingQuantity(value: string | null) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 1 ? Math.min(count, MAX_SEATS_PER_BOOKING) : 1;
}
