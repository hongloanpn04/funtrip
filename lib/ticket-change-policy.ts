// Ticket change rules (exchange / cancellation). Pure functions shared by the API and the UI;
// the API always recomputes with its own clock and database values, the UI only previews them.
// All money is computed from what the customer actually paid (ve.gia_ve: base + surcharge - voucher),
// never from the listed fare, so a voucher discount can never be turned into a cash refund.

export const CHANGE_LOCK_HOURS = 4;
export const CHANGE_FREE_HOURS = 24;
// Cancellation fee by hours left before departure (first matching tier wins; below the last tier: locked).
export const CANCEL_FEE_TIERS = [{ minHours: 24, percent: 10 }, { minHours: CHANGE_LOCK_HOURS, percent: 30 }] as const;
// Exchange fee, a percentage of the amount paid for the old ticket.
export const EXCHANGE_FEE_TIERS = [{ minHours: 24, percent: 0 }, { minHours: CHANGE_LOCK_HOURS, percent: 10 }] as const;
export const MAX_EXCHANGES_PER_TICKET = 1;

export type ChangeTicket = {
  status: string;
  refunded?: boolean;
  // A refund request already exists for the ticket.
  refundPending?: boolean;
  // The ticket was itself issued by an exchange, or already has an exchange (pending or completed).
  exchangeOrigin?: string | null;
  exchangePending?: boolean;
  tripStatus?: string | null;
  departure: string | Date;
};
export type ChangeEligibility = { allowed: boolean; reason: string | null; hoursLeft: number; feePercent: number };

const HOUR = 3600000;
export const hoursBefore = (departure: string | Date, now: string | Date | number) =>
  (new Date(departure).getTime() - new Date(now).getTime()) / HOUR;
export const feeAmount = (paid: number, percent: number) => Math.round(paid * percent / 100);
const tierPercent = (tiers: readonly { minHours: number; percent: number }[], hours: number) =>
  tiers.find(tier => hours >= tier.minHours)?.percent ?? null;

function blocked(ticket: ChangeTicket, hours: number, action: 'đổi' | 'hủy'): string | null {
  if (ticket.refunded) return `Vé đã hoàn tiền nên không thể ${action}.`;
  if (ticket.status === 'Đã đổi') return `Vé đã được đổi sang vé khác nên không thể ${action}.`;
  if (ticket.status === 'Đã hủy') return `Vé đã hủy nên không thể ${action}.`;
  if (ticket.status === 'Đã lên xe') return `Vé đã sử dụng (đã lên xe) nên không thể ${action}.`;
  if (ticket.status !== 'Đã thanh toán') return `Chỉ ${action} vé đã thanh toán.`;
  if (ticket.refundPending) return `Vé đang có yêu cầu hoàn tiền nên không thể ${action}.`;
  if (ticket.exchangePending) return `Vé đang có yêu cầu đổi chờ thanh toán chênh lệch nên không thể ${action}.`;
  if (ticket.tripStatus && ticket.tripStatus !== 'Đã lên lịch') return `Chuyến đã khởi hành, hoàn thành hoặc bị hủy nên không thể ${action} vé.`;
  if (!Number.isFinite(hours) || hours <= 0) return `Chuyến đã khởi hành nên không thể ${action} vé.`;
  if (hours < CHANGE_LOCK_HOURS) return `Còn dưới ${CHANGE_LOCK_HOURS} tiếng trước giờ khởi hành nên không thể tự ${action} vé trực tuyến. Vui lòng liên hệ nhà xe.`;
  return null;
}

export function cancellationEligibility(ticket: ChangeTicket, now: string | Date | number): ChangeEligibility {
  const hours = hoursBefore(ticket.departure, now), reason = blocked(ticket, hours, 'hủy');
  return { allowed: !reason, reason, hoursLeft: hours, feePercent: reason ? 0 : tierPercent(CANCEL_FEE_TIERS, hours)! };
}

export function exchangeEligibility(ticket: ChangeTicket, now: string | Date | number): ChangeEligibility {
  const hours = hoursBefore(ticket.departure, now);
  const reason = blocked(ticket, hours, 'đổi')
    ?? (ticket.exchangeOrigin ? `Mỗi vé chỉ được đổi tối đa ${MAX_EXCHANGES_PER_TICKET} lần. Vé này được tạo từ lần đổi vé ${ticket.exchangeOrigin}.` : null);
  return { allowed: !reason, reason, hoursLeft: hours, feePercent: reason ? 0 : tierPercent(EXCHANGE_FEE_TIERS, hours)! };
}

export type CancellationSettlement = { paid: number; feePercent: number; fee: number; refund: number };
export function cancellationSettlement(paid: number, feePercent: number): CancellationSettlement {
  const fee = feeAmount(paid, feePercent);
  return { paid, feePercent, fee, refund: paid - fee };
}

export type ExchangeSettlement = {
  paid: number; newPrice: number; feePercent: number; fee: number; newTotal: number;
  // newTotal - paid: > 0 the customer pays the difference, < 0 the difference is refunded.
  difference: number; kind: 'pay' | 'refund' | 'even';
};
export function exchangeSettlement(paid: number, newPrice: number, feePercent: number): ExchangeSettlement {
  const fee = feeAmount(paid, feePercent), newTotal = newPrice + fee, difference = newTotal - paid;
  return { paid, newPrice, feePercent, fee, newTotal, difference, kind: difference > 0 ? 'pay' : difference < 0 ? 'refund' : 'even' };
}

// The new trip must depart at least CHANGE_LOCK_HOURS from now.
export function exchangeTargetReason(departure: string | Date, now: string | Date | number) {
  return hoursBefore(departure, now) < CHANGE_LOCK_HOURS ? `Chuyến mới phải khởi hành sau thời điểm hiện tại ít nhất ${CHANGE_LOCK_HOURS} tiếng.` : null;
}

export const changePolicySummary = `Đổi/hủy trực tuyến trước giờ khởi hành ít nhất ${CHANGE_LOCK_HOURS} tiếng. Hủy: trước ≥ 24 tiếng phí 10%, từ ${CHANGE_LOCK_HOURS} đến dưới 24 tiếng phí 30% số tiền đã trả. Đổi (tối đa ${MAX_EXCHANGES_PER_TICKET} lần): trước ≥ 24 tiếng miễn phí, từ ${CHANGE_LOCK_HOURS} đến dưới 24 tiếng phí 10% số tiền đã trả, cộng chênh lệch giá vé.`;
