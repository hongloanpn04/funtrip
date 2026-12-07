export function ticketStatusLabel(ticket:{status:string;refunded?:boolean;refundStatus?:string|null;paymentCanceled?:boolean;latePaymentReceived?:boolean}){
  if(ticket.refunded||ticket.refundStatus==='Đã hoàn tiền')return 'Đã hoàn tiền';
  if(ticket.refundStatus==='Chờ chuyển tiền')return 'Chờ hoàn tiền';
  if(ticket.refundStatus==='Cần đối soát')return 'Hoàn tiền cần đối soát';
  if(ticket.status==='Đã hủy'&&ticket.latePaymentReceived)return 'Đã thanh toán sau khi hủy';
  if(ticket.status==='Đã hủy'&&ticket.paymentCanceled)return 'Đã hủy thanh toán';
  return ticket.status;
}
