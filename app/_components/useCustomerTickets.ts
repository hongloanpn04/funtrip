'use client';
import {useCallback,useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';

// ===== Kiểu dữ liệu =====

// Giao dịch đổi vé đang chờ thanh toán chênh lệch.
interface PendingExchange {
  id: string;
  difference: number; // số tiền chênh lệch cần trả thêm
  expiresAt: string;  // hạn giữ ghế
}

// Số tiền khi hủy vé: đã trả, phí hủy, được hoàn.
interface CancelSettlement {
  paid: number;
  fee: number;
  refund: number;
  feePercent: number;
}

// Quy tắc hủy vé do server tính.
interface CancelPolicy {
  allowed: boolean;
  reason: string | null;
  feePercent: number;
  settlement: CancelSettlement | null;
}

// Quy tắc đổi vé do server tính.
interface ExchangePolicy {
  allowed: boolean;
  reason: string | null;
  feePercent: number;
}

interface ChangePolicy {
  cancel: CancelPolicy;
  exchange: ExchangePolicy;
}

// Một vé của khách hàng (dữ liệu từ /api/customer/tickets).
export interface CustomerTicket {
  id: string;
  passIds?: string[];
  name: string;
  trip: string;
  seat: string;
  price: number;
  status: string;
  paymentCanceled?: boolean;
  latePaymentReceived?: boolean;
  phone?: string;
  booked: string;
  departure: string;
  tripStatus?: string;
  from: string;
  to: string;
  createdAt: string | null;
  expiresAt: string | null;   // hạn thanh toán
  expiredByTimeout: boolean;  // bị hủy do hết hạn thanh toán
  refunded?: boolean;
  refundStatus?: string | null;
  refundAmount?: number | null;
  refundKind?: string | null;
  exchangeOrigin?: string | null;
  exchangedTo?: string | null;
  exchangePending?: boolean;
  pendingExchange?: PendingExchange | null;
  changePolicy?: ChangePolicy;
}

// Dữ liệu lần tải gần nhất, kèm thời điểm nhận (để tính giờ server hiện tại).
interface Snapshot {
  tickets: CustomerTicket[];
  serverTime: string;  // giờ server lúc trả dữ liệu
  receivedAt: number;  // performance.now() lúc nhận
}

// ===== Hook tải vé =====

// Tải danh sách vé của khách: tải ngay, rồi cứ 3 giây, khi quay lại cửa sổ hoặc tab hiện lại.
// required = true: chưa đăng nhập thì chuyển về trang đăng nhập.
export function useCustomerTickets(required=false){
  const router=useRouter();
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [clock,setClock]=useState(0); // performance.now(), cập nhật mỗi giây cho đồng hồ đếm ngược
  const [revision,setRevision]=useState(0);

  // Buộc tải lại ngay.
  // Giữ useCallback: refresh được trả ra ngoài, giữ nguyên hàm giữa các lần render để nơi dùng không bị chạy lại không cần thiết.
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);

  useEffect(()=>{
    const controller=new AbortController();
    let running=false; // đang tải thì bỏ qua lần gọi mới

    async function load(){
      if(running||controller.signal.aborted)return;
      running=true;
      try{
        const response=await fetch('/api/customer/tickets',{cache:'no-store',signal:controller.signal});
        // Chưa đăng nhập: xóa dữ liệu; nếu trang bắt buộc đăng nhập thì chuyển sang /login.
        if(response.status===401){
          setSnapshot(undefined);
          setError('');
          if(required)router.replace('/login?next='+encodeURIComponent('/ve-cua-toi'));
          return;
        }
        const data=await response.json();
        if(!response.ok)throw Error(data.message||'Không thể tải vé.');
        if(!controller.signal.aborted){
          setSnapshot({...data,receivedAt:performance.now()});
          setError('');
        }
      }catch(e){
        if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể tải vé.');
      }finally{
        running=false;
        if(!controller.signal.aborted)setLoading(false);
      }
    }

    function onFocus(){
      void load();
    }
    function onVisibilityChange(){
      if(document.visibilityState==='visible')void load();
    }

    const initial=setTimeout(()=>void load(),0);
    const poll=setInterval(()=>void load(),3000);
    const tick=setInterval(()=>setClock(performance.now()),1000);
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onVisibilityChange);
    return()=>{
      controller.abort();
      clearTimeout(initial);
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener('focus',onFocus);
      document.removeEventListener('visibilitychange',onVisibilityChange);
    };
  },[required,router,revision]);

  // Giờ server hiện tại = giờ server lúc nhận + thời gian đã trôi qua trên máy.
  let serverNow=0;
  if(snapshot){
    serverNow=Date.parse(snapshot.serverTime)+Math.max(0,clock-snapshot.receivedAt);
  }
  return {tickets:snapshot?.tickets??[],serverNow,error,loading,refresh};
}

// ===== Tiện ích đếm ngược =====

// Số giây còn lại để thanh toán vé (hết hạn hoặc không có hạn thì 0).
export function remainingSeconds(ticket:CustomerTicket,serverNow:number){
  if(!ticket.expiresAt){
    return 0;
  }
  return Math.max(0,Math.ceil((Date.parse(ticket.expiresAt)-serverNow)/1000));
}

// Định dạng số giây thành 'mm:ss'.
export function countdown(seconds:number){
  const minutes=String(Math.floor(seconds/60)).padStart(2,'0');
  const rest=String(seconds%60).padStart(2,'0');
  return minutes+':'+rest;
}
