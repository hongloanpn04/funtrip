import {REFUND_NOTICE_HOURS} from './refund-policy';

export function exchangeEligibility(status:string,refunded:boolean,departure:string|Date,now:string|Date){
  const reason=refunded?'Vé đã hoàn tiền không được đổi.'
    :status!=='Đã thanh toán'?'Chỉ đổi vé đã thanh toán và chưa lên xe.'
    :new Date(departure).getTime()-new Date(now).getTime()<REFUND_NOTICE_HOURS*3600000?`Chỉ đổi vé trước giờ khởi hành ít nhất ${REFUND_NOTICE_HOURS} tiếng.`:null;
  return {allowed:!reason,reason};
}
