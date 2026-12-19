// Only a single, fully matched receipt for an entirely canceled checkout is
// eligible for self-service refunds. Partial, repeated or previously settled
// transfers remain subject to reconciliation; never restore canceled seats.
export const CANCELED_RECEIPT_NOTE = 'Tiền về sau khi có vé đã bị hủy.';
export const DEPARTED_RECEIPT_NOTE = 'Tiền về sau giờ xuất bến hoặc khi chuyến không còn mở.';
export function latePaymentSql(ticketId: string) {
  return `EXISTS (
    SELECT 1 FROM public.thanh_toan anchor
    CROSS JOIN LATERAL (
      SELECT array_agg(p.id) AS ids,sum(p.so_tien) AS amount,
        bool_and(v.trang_thai='Đã hủy' AND p.thanh_toan_luc IS NULL
          AND p.trang_thai='Cần đối soát' AND p.so_tien=v.gia_ve) AS canceled
      FROM public.thanh_toan p JOIN public.ve v ON v.ma_ve=p.ma_ve
      WHERE p.id=anchor.id OR (anchor.ma_nhom IS NOT NULL AND p.ma_nhom=anchor.ma_nhom)
    ) checkout
    CROSS JOIN LATERAL (
      SELECT count(*) AS count,sum(g.so_tien) AS amount,
        bool_and(g.ket_qua='Cần đối soát' AND g.ghi_chu IN ('${CANCELED_RECEIPT_NOTE}','${DEPARTED_RECEIPT_NOTE}')) AS matched
      FROM public.giao_dich_thanh_toan g WHERE g.thanh_toan_id=ANY(checkout.ids)
    ) receipt
    WHERE anchor.ma_ve=${ticketId} AND anchor.so_tien>0 AND checkout.canceled
      AND receipt.count=1 AND receipt.matched AND receipt.amount=checkout.amount
  )`;
}
