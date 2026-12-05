export type BookingVoucher = { code: string; kind: string; value: number; minimum: number; terms: string | null; discount: number };

export function voucherDiscount(subtotal: number, kind: string, value: number) {
  return Math.min(subtotal, kind === 'Phần trăm' ? Math.round(subtotal * value / 100) : value);
}
