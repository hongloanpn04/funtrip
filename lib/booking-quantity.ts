export function bookingQuantity(value: string | null) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 1 ? count : 1;
}
