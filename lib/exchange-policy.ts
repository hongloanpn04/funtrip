export type ExchangeJourney={from:string;to:string;type:string};
const key=(value:string)=>String(value??'').normalize('NFC').trim().toLocaleLowerCase('vi');
// Paid tickets may move to any trip with the same endpoints: the price difference is settled.
export function sameExchangeRoute(a:Pick<ExchangeJourney,'from'|'to'>,b:Pick<ExchangeJourney,'from'|'to'>){
  return key(a.from)===key(b.from)&&key(a.to)===key(b.to);
}
export const EXCHANGE_ROUTE_MESSAGE='Chỉ đổi sang chuyến cùng điểm đi và điểm đến với vé hiện tại.';
// An unpaid ticket keeps its quoted amount when an administrator moves it, so it may only move to the same
// endpoints and vehicle type.
export function sameExchangeJourney(a:ExchangeJourney,b:ExchangeJourney){
  return sameExchangeRoute(a,b)&&!!key(a.type)&&key(a.type)===key(b.type);
}
export const EXCHANGE_JOURNEY_MESSAGE='Vé chưa thanh toán chỉ đổi sang chuyến cùng điểm đi, điểm đến và cùng loại xe.';
