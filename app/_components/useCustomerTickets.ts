'use client';
import {useCallback,useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
export type CustomerTicket={id:string;passIds?:string[];name:string;trip:string;seat:string;price:number;status:string;paymentCanceled?:boolean;latePaymentReceived?:boolean;phone?:string;booked:string;departure:string;tripStatus?:string;from:string;to:string;createdAt:string|null;expiresAt:string|null;expiredByTimeout:boolean;refunded?:boolean;refundStatus?:string|null;
 refundAmount?:number|null;refundKind?:string|null;exchangeOrigin?:string|null;exchangedTo?:string|null;exchangePending?:boolean;
 pendingExchange?:{id:string;difference:number;expiresAt:string}|null;
 changePolicy?:{cancel:{allowed:boolean;reason:string|null;feePercent:number;settlement:{paid:number;fee:number;refund:number;feePercent:number}|null};exchange:{allowed:boolean;reason:string|null;feePercent:number}}};
type Snapshot={tickets:CustomerTicket[];serverTime:string;receivedAt:number};
export function useCustomerTickets(required=false){
 const router=useRouter();
 const [snapshot,setSnapshot]=useState<Snapshot>(),[error,setError]=useState(''),[loading,setLoading]=useState(true),[clock,setClock]=useState(0);
 const [revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(value=>value+1),[]);
 useEffect(()=>{
  const controller=new AbortController();let running=false;
  async function load(){
   if(running||controller.signal.aborted)return;running=true;
   try{
    const response=await fetch('/api/customer/tickets',{cache:'no-store',signal:controller.signal});
    if(response.status===401){setSnapshot(undefined);setError('');if(required)router.replace('/login?next='+encodeURIComponent('/ve-cua-toi'));return;}
    const data=await response.json();if(!response.ok)throw Error(data.message||'Không thể tải vé.');
    if(!controller.signal.aborted){setSnapshot({...data,receivedAt:performance.now()});setError('');}
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể tải vé.');}
   finally{running=false;if(!controller.signal.aborted)setLoading(false);}
  }
  const initial=setTimeout(()=>void load(),0),poll=setInterval(()=>void load(),3000),tick=setInterval(()=>setClock(performance.now()),1000);
  const focus=()=>void load(),visible=()=>{if(document.visibilityState==='visible')void load();};
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',visible);
  return()=>{controller.abort();clearTimeout(initial);clearInterval(poll);clearInterval(tick);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',visible);};
 },[required,router,revision]);
 const serverNow=snapshot?Date.parse(snapshot.serverTime)+Math.max(0,clock-snapshot.receivedAt):0;
 return {tickets:snapshot?.tickets??[],serverNow,error,loading,refresh};
}
export function remainingSeconds(ticket:CustomerTicket,serverNow:number){return ticket.expiresAt?Math.max(0,Math.ceil((Date.parse(ticket.expiresAt)-serverNow)/1000)):0;}
export function countdown(seconds:number){return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
