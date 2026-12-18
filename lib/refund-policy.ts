import { CHANGE_LOCK_HOURS, cancellationEligibility, type ChangeTicket } from './ticket-change-policy';

// New ordinary full-refund requests follow the same rules as paid cancellations.
// Completing an existing request or refunding a late receipt / exchange difference is separate.
export function adminRefundEligibility(status: string, refunded: boolean, departure: string | Date, now: string | Date,
  context: Pick<ChangeTicket, 'tripStatus' | 'exchangePending'> = {}) {
  const deadline = new Date(new Date(departure).getTime() - CHANGE_LOCK_HOURS * 3600000).toISOString();
  const { allowed, reason } = cancellationEligibility({ status, refunded, departure, ...context }, now);
  return { allowed, reason, deadline };
}
