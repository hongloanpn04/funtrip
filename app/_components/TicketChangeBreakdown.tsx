import type {CancellationSettlement,ExchangeSettlement} from '@/lib/ticket-change-policy';
import styles from './TicketChange.module.css';

// Định dạng tiền, ví dụ 150000 -> '150.000đ'.
export function vnd(value:number){
  return value.toLocaleString('vi-VN')+'đ';
}

interface CancellationBreakdownProps {
  settlement: CancellationSettlement;
  hoursLeft: number; // số giờ còn lại trước giờ khởi hành (giữ để tương thích, không còn hiển thị)
}

interface ExchangeBreakdownProps {
  settlement: ExchangeSettlement;
  hoursLeft: number;
}

// Itemised settlement shown before a cancellation is confirmed. Amounts come from the server.
// (Bảng kê số tiền khi hủy vé, hiện trước khi khách xác nhận; số tiền do server tính.)
export function CancellationBreakdown({settlement}:CancellationBreakdownProps){
  return <dl className={styles.breakdown} aria-label="Bảng kê hủy vé">
    <dt>Tiền vé đã thanh toán</dt><dd>{vnd(settlement.paid)}</dd>
    <dt>Phí hủy</dt><dd>{settlement.fee?vnd(settlement.fee):'Miễn phí'}</dd>
    <dt className={styles.total}>Số tiền được hoàn lại</dt><dd className={`${styles.total} ${styles.refund}`}>{vnd(settlement.refund)}</dd>
  </dl>;
}

// Itemised settlement shown before an exchange is confirmed. Amounts come from the server.
// (Bảng kê số tiền khi đổi vé: phải trả thêm, được hoàn lại hoặc không chênh lệch.)
export function ExchangeBreakdown({settlement}:ExchangeBreakdownProps){
  const {paid,newPrice,feePercent,fee,newTotal,difference,kind}=settlement;
  let feeText='Miễn phí';
  if(feePercent){
    feeText=vnd(fee);
  }
  return <dl className={styles.breakdown} aria-label="Bảng kê đổi vé">
    <dt>Tiền vé đã thanh toán</dt><dd>{vnd(paid)}</dd>
    <dt>Giá vé mới</dt><dd>{vnd(newPrice)}</dd>
    <dt>Phí đổi vé</dt><dd>{feeText}</dd>
    <dt>Tổng cho vé mới (giá mới + phí đổi)</dt><dd>{vnd(newTotal)}</dd>
    {kind==='pay'&&<><dt className={styles.total}>Số tiền cần thanh toán thêm</dt><dd className={`${styles.total} ${styles.pay}`}>{vnd(difference)}</dd></>}
    {kind==='refund'&&<><dt className={styles.total}>Số tiền được hoàn lại</dt><dd className={`${styles.total} ${styles.refund}`}>{vnd(-difference)}</dd></>}
    {kind==='even'&&<><dt className={styles.total}>Chênh lệch</dt><dd className={styles.total}>0đ</dd></>}
  </dl>;
}
