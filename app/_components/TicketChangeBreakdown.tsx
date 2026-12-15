import type {CancellationSettlement,ExchangeSettlement} from '@/lib/ticket-change-policy';
import styles from './TicketChange.module.css';

export const vnd=(value:number)=>value.toLocaleString('vi-VN')+'đ';
const tier=(hoursLeft:number)=>hoursLeft>=24?'còn ≥ 24 tiếng':'còn 4 – dưới 24 tiếng';

// Itemised settlement shown before a cancellation is confirmed. Amounts come from the server.
export function CancellationBreakdown({settlement,hoursLeft}:{settlement:CancellationSettlement;hoursLeft:number}){
  return <dl className={styles.breakdown} aria-label="Bảng kê hủy vé">
    <dt>Tiền vé đã thanh toán</dt><dd>{vnd(settlement.paid)}</dd>
    <dt>Phí hủy ({settlement.feePercent}% · {tier(hoursLeft)} trước giờ khởi hành)</dt><dd>−{vnd(settlement.fee)}</dd>
    <dt className={styles.total}>Số tiền được hoàn lại</dt><dd className={`${styles.total} ${styles.refund}`}>{vnd(settlement.refund)}</dd>
  </dl>;
}

// Itemised settlement shown before an exchange is confirmed. Amounts come from the server.
export function ExchangeBreakdown({settlement,hoursLeft}:{settlement:ExchangeSettlement;hoursLeft:number}){
  const {paid,newPrice,feePercent,fee,newTotal,difference,kind}=settlement;
  return <dl className={styles.breakdown} aria-label="Bảng kê đổi vé">
    <dt>Tiền vé đã thanh toán</dt><dd>{vnd(paid)}</dd>
    <dt>Giá vé mới</dt><dd>{vnd(newPrice)}</dd>
    <dt>Phí đổi vé ({feePercent}% · {tier(hoursLeft)} trước giờ khởi hành)</dt><dd>{feePercent?vnd(fee):'Miễn phí'}</dd>
    <dt>Tổng cho vé mới (giá mới + phí đổi)</dt><dd>{vnd(newTotal)}</dd>
    {kind==='pay'&&<><dt className={styles.total}>Số tiền cần thanh toán thêm</dt><dd className={`${styles.total} ${styles.pay}`}>{vnd(difference)}</dd></>}
    {kind==='refund'&&<><dt className={styles.total}>Số tiền được hoàn lại</dt><dd className={`${styles.total} ${styles.refund}`}>{vnd(-difference)}</dd></>}
    {kind==='even'&&<><dt className={styles.total}>Chênh lệch</dt><dd className={styles.total}>0đ</dd></>}
  </dl>;
}
