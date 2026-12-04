export const REFUND_NOTICE_HOURS = 12;

export function refundEligibility(status: string, refunded: boolean, departure: string | Date, now: string | Date) {
  const deadline = new Date(new Date(departure).getTime() - REFUND_NOTICE_HOURS * 3600000).toISOString();
  const reason = refunded ? 'Vé đã được hoàn tiền trước đó.'
    : status !== 'Đã thanh toán' ? 'Chỉ hoàn tiền cho vé đã thanh toán và chưa lên xe.'
      : new Date(now).getTime() > Date.parse(deadline) ? `Chỉ hỗ trợ hoàn tiền trước giờ khởi hành ít nhất ${REFUND_NOTICE_HOURS} tiếng. Vé đã quá hạn hoàn tiền.` : null;
  return { allowed: !reason, reason, deadline };
}
