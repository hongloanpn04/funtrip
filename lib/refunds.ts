export type Refund = {
  id: string; ticketId: string; reference: string; amount: number;
  bankBin: string; bankName: string; accountNumber: string; accountName: string;
  sourceBank: string; sourceAccount: string; reason: string;
  status: 'Chờ chuyển tiền' | 'Cần đối soát' | 'Đã hoàn tiền';
  createdAt: string; completedAt: string | null; bankReference: string | null;
  ticketRefunded: boolean; issue: string | null;
  kind: 'Hoàn toàn bộ' | 'Hủy vé' | 'Hoàn chênh lệch đổi vé'; paid: number | null; feePercent: number; fee: number; cancelledAt: string | null;
};

export type RefundEligibility = { allowed: boolean; reason: string | null; deadline: string };
