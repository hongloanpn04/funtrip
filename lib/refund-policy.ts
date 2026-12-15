// A full refund issued by an administrator (e.g. the operator cancels the service): the whole amount
// the customer paid, allowed until departure. Customer cancellations use the fee tiers in ticket-change-policy.
export function adminRefundEligibility(status: string, refunded: boolean, departure: string | Date, now: string | Date) {
  const deadline = new Date(departure).toISOString();
  const reason = refunded ? 'Vé đã được hoàn tiền trước đó.'
    : status !== 'Đã thanh toán' ? 'Chỉ hoàn tiền cho vé đã thanh toán và chưa lên xe.'
      : new Date(now).getTime() >= Date.parse(deadline) ? 'Chuyến đã khởi hành nên không thể hoàn tiền toàn bộ.' : null;
  return { allowed: !reason, reason, deadline };
}
