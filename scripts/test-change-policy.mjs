import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file){const loadedModule={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(id=>load(path.join(path.dirname(file),id+'.ts')),loadedModule,loadedModule.exports);return loadedModule.exports;}
const policy=load('lib/ticket-change-policy.ts'),search=load('lib/exchange-search.ts'),refund=load('lib/refund-policy.ts');
const now=Date.parse('2030-01-01T00:00:00Z');
const ticket=hours=>({status:'Đã thanh toán',departure:new Date(now+hours*3600000),tripStatus:'Đã lên lịch'});
const adminRefund=(hours,at=now,context={})=>refund.adminRefundEligibility('Đã thanh toán',false,ticket(hours).departure,new Date(at),context);
assert.equal(adminRefund(12).allowed,true);
assert.equal(adminRefund(12,now+1).allowed,false);
assert.equal(adminRefund(24).allowed,true);
assert.equal(adminRefund(11).allowed,false);
assert.equal(adminRefund(48,now,{exchangePending:true}).allowed,false);
assert.equal(adminRefund(48,now,{tripStatus:'Đang chạy'}).allowed,false);
assert.equal(Date.parse(adminRefund(24).deadline),now+12*3600000);
for(const hours of [12,13,23,24,48]){
  for(const check of [policy.cancellationEligibility,policy.exchangeEligibility]){
    const result=check(ticket(hours),now);assert.equal(result.allowed,true);assert.equal(result.feePercent,0);
  }
}
for(const hours of [-1,0,4,11,12-1/3600000]){
  assert.equal(policy.cancellationEligibility(ticket(hours),now).allowed,false);
  assert.equal(policy.exchangeEligibility(ticket(hours),now).allowed,false);
  assert.ok(policy.exchangeTargetReason(ticket(hours).departure,now));
}
assert.equal(policy.exchangeEligibility({...ticket(48),exchangeOrigin:'VE001'},now).allowed,true);
for(const overrides of [{exchangePending:true},{refundPending:true},{refunded:true},{status:'Đã hủy'},{status:'Đã lên xe'},{status:'Đã đổi'},{tripStatus:'Đang chạy'}]){
  assert.equal(policy.exchangeEligibility({...ticket(48),...overrides},now).allowed,false);
}
assert.deepEqual(policy.cancellationSettlement(2070,0),{paid:2070,feePercent:0,fee:0,refund:2070});
assert.equal(policy.cancellationSettlement(0,0).refund,0);
for(const [price,kind,difference] of [[150000,'pay',50000],[50000,'refund',-50000],[100000,'even',0]]){
  const settlement=policy.exchangeSettlement(100000,price,0);assert.equal(settlement.kind,kind);assert.equal(settlement.difference,difference);assert.equal(settlement.fee,0);
}
const trips=[{id:'CX021',from:'Bến xe Miền Tây',to:'Bến xe Cần Thơ',type:'Limousine',plate:'51B-123.45'},{id:'CX024',from:'Bến xe Cần Thơ',to:'Bến xe Miền Đông',type:'Giường nằm',plate:'51B-456.78'}];
assert.deepEqual(search.filterExchangeTrips(trips,'cx021 mien tay'),[trips[0]]);
assert.deepEqual(search.filterExchangeTrips(trips,'MIỀN ĐÔNG'),[trips[1]]);
assert.deepEqual(search.filterExchangeTrips(trips,'giuong 456'),[trips[1]]);
assert.deepEqual(search.filterExchangeTrips(trips,'   '),trips);
assert.deepEqual(search.filterExchangeTrips(trips,'khong co'),[]);
assert.notEqual(search.exchangeRouteKey(trips[0]),search.exchangeRouteKey(trips[1]));
console.log('PASS: 12-hour boundary, free fees, repeated exchanges, blocked states, price differences and accent-insensitive search.');
