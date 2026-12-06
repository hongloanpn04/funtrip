export const MAX_BOOKING_QUANTITY = 5;
export function bookingQuantity(value: string | null) {
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= MAX_BOOKING_QUANTITY ? count : 1;
}
