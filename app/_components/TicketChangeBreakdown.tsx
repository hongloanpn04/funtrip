import type {CancellationSettlement,ExchangeSettlement} from '@/lib/ticket-change-policy';
import styles from './TicketChange.module.css';

// Định dạng tiền, ví dụ 150000 -> '150.000đ'.
export function vnd(value:number){
  return value.toLocaleString('vi-VN')+'đ';
}

// Mức thời gian trước giờ khởi hành (để giải thích mức phí).
function tier(hoursLeft:number){
  if(hoursLeft>=24){
    return 'còn ≥ 24 tiếng';
  }
  return 'còn 4 – dưới 24 tiếng';
}

interface CancellationBreakdownProps {
  settlement: CancellationSettlement;
  hoursLeft: number; // số giờ còn lại trước giờ khởi hành
}

interface ExchangeBreakdownProps {
  settlement: ExchangeSettlement;
  hoursLeft: number;
}

// Itemised settlement shown before a cancellation is confirmed. Amounts come from the server.
// (Bảng kê số tiền khi hủy vé, hiện trước khi khách xác nhận; số tiền do server tính.)
export function CancellationBreakdown({settlement,hoursLeft}:CancellationBreakdownProps){
  return <dl className={styles.breakdown} aria-label="Bảng kê hủy vé">
    <dt>Tiền vé đã thanh toán</dt><dd>{vnd(settlement.paid)}</dd>
    <dt>Phí hủy ({settlement.feePercent}% · {tier(hoursLeft)} trước giờ khởi hành)</dt><dd>−{vnd(settlement.fee)}</dd>
    <dt className={styles.total}>Số tiền được hoàn lại</dt><dd className={`${styles.total} ${styles.refund}`}>{vnd(settlement.refund)}</dd>
  </dl>;
}

// Itemised settlement shown before an exchange is confirmed. Amounts come from the server.
// (Bảng kê số tiền khi đổi vé: phải trả thêm, được hoàn lại hoặc không chênh lệch.)
export function ExchangeBreakdown({settlement,hoursLeft}:ExchangeBreakdownProps){
  const {paid,newPrice,feePercent,fee,newTotal,difference,kind}=settlement;
  let feeText='Miễn phí';
  if(feePercent){
    feeText=vnd(fee);
  }
  return <dl className={styles.breakdown} aria-label="Bảng kê đổi vé">
    <dt>Tiền vé đã thanh toán</dt><dd>{vnd(paid)}</dd>
    <dt>Giá vé mới</dt><dd>{vnd(newPrice)}</dd>
    <dt>Phí đổi vé ({feePercent}% · {tier(hoursLeft)} trước giờ khởi hành)</dt><dd>{feeText}</dd>
    <dt>Tổng cho vé mới (giá mới + phí đổi)</dt><dd>{vnd(newTotal)}</dd>
    {kind==='pay'&&<><dt className={styles.total}>Số tiền cần thanh toán thêm</dt><dd className={`${styles.total} ${styles.pay}`}>{vnd(difference)}</dd></>}
    {kind==='refund'&&<><dt className={styles.total}>Số tiền được hoàn lại</dt><dd className={`${styles.total} ${styles.refund}`}>{vnd(-difference)}</dd></>}
    {kind==='even'&&<><dt className={styles.total}>Chênh lệch</dt><dd className={styles.total}>0đ</dd></>}
  </dl>;
}
