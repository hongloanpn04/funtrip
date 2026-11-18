'use client';
import { createContext,useContext,useEffect,useState,useCallback,useRef,type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { Ticket } from './data';
import type { Data } from './operations';
import type { Account,FareEntry,FareSection } from './settings';
type State={operations:Data;fares:Record<FareSection,FareEntry[]>;accounts:Account[];tickets:Ticket[];logs:{time:string;ticket:string;action:string;actorId?:string}[];actorId:string|null;resetRequests:{id:number;name:string;phone:string;time:string;accountId:string}[]};
type AdminState=State & {busy:boolean;refresh:()=>Promise<void>;saveFare:(section:FareSection,entry:FareEntry)=>Promise<void>;deleteFare:(section:FareSection,id:string)=>Promise<void>;saveAccount:(account:Partial<Account>&{password?:string})=>Promise<void>;saveTicket:(ticket:Ticket,action:string)=>Promise<void>;activeActorId:string|null};
const empty:State={operations:{routes:[],drivers:[],vehicles:[],trips:[]},fares:{base:[],surcharge:[],voucher:[]},accounts:[],tickets:[],logs:[],actorId:null,resetRequests:[]};
const AdminContext=createContext<AdminState|null>(null);
export function AdminProvider({children}:{children:ReactNode}) {
 const router=useRouter(),[state,setState]=useState<State>(empty),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);const pending=useRef(false);
 const refresh=useCallback(async()=>{const response=await fetch('/api/admin/state',{cache:'no-store'});if(response.status===401){router.replace('/login');throw new Error('Vui lòng đăng nhập.');}const result=await response.json();if(!response.ok)throw new Error(result.message??'Không thể tải dữ liệu.');setState(result);setReady(true);setError('');},[router]);
 useEffect(()=>{let stopped=false;const load=()=>{if(!pending.current)void refresh().catch(e=>{if(!stopped)setError(e.message);});};load();const timer=window.setInterval(load,30000);window.addEventListener('focus',load);return()=>{stopped=true;clearInterval(timer);window.removeEventListener('focus',load);};},[refresh]);
 async function mutate(url:string,method:string,body?:unknown) {
  if(pending.current)throw new Error('Một thao tác đang được xử lý.');pending.current=true;setBusy(true);
  try {const response=await fetch(url,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();if(!response.ok)throw new Error(result.message??'Không thể lưu dữ liệu.');await refresh();}
  catch(e){const message=e instanceof Error?e.message:'Mất kết nối. Hãy tải lại danh sách trước khi thử lại.';setError(message);throw new Error(message);}
  finally{pending.current=false;setBusy(false);}
 }
 async function saveTicket(ticket:Ticket,description:string) {
 const exists=state.tickets.some(t=>t.id===ticket.id);
 const action=!exists?'create':description.startsWith('Đổi từ')?'exchange':description==='Xác nhận thanh toán'?'pay':description==='Xác nhận lên xe'?'check-in':description==='Hủy vé'?'cancel':description==='Hoàn tiền'?'refund':'note';
 await mutate('/api/admin/tickets','POST',{ticket,action});
 }
 return <AdminContext.Provider value={{...state,busy,refresh,activeActorId:state.actorId,
 saveFare:(section,entry)=>mutate('/api/admin/fares',entry.id?'PUT':'POST',{section,entry}),
 deleteFare:(section,id)=>mutate('/api/admin/fares?section='+section+'&id='+encodeURIComponent(id),'DELETE'),
 saveAccount:(account)=>mutate('/api/admin/accounts',account.id?'PUT':'POST',account),saveTicket}}>
 {error&&<div className="ft-notice is-error" role="alert">{error}<button type="button" onClick={()=>void refresh().catch(e=>setError(e.message))}>Tải lại</button></div>}
 {ready?children:!error&&<p className="ft-notice" role="status">Đang tải dữ liệu...</p>}
 </AdminContext.Provider>;
}
export function useAdmin(){const state=useContext(AdminContext);if(!state)throw new Error('AdminProvider is required');return state;}
