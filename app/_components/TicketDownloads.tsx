'use client';

import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import styles from './TicketDownloads.module.css';

type Download={id:number;ticketId:string;name:string;status:'loading'|'ready'|'error';url?:string;message?:string};
const DownloadContext=createContext<((ticketId:string)=>Promise<void>)|null>(null);

function saveFile(url:string,name:string){
  const link=document.createElement('a');link.href=url;link.download=name;
  document.body.appendChild(link);link.click();link.remove();
}

export function TicketDownloads({children}:{children:ReactNode}){
  const pathname=usePathname();
  return ['/login','/register','/forgot-password'].includes(pathname)?children:<TicketDownloadSession>{children}</TicketDownloadSession>;
}

function TicketDownloadSession({children}:{children:ReactNode}){
  const [items,setItems]=useState<Download[]>([]),[open,setOpen]=useState(false);
  const active=useRef(new Map<string,Promise<void>>()),controllers=useRef(new Set<AbortController>()),urls=useRef(new Set<string>()),sequence=useRef(0);
  const clear=useCallback(()=>{
    controllers.current.forEach(controller=>controller.abort());controllers.current.clear();active.current.clear();
    urls.current.forEach(url=>URL.revokeObjectURL(url));urls.current.clear();
  },[]);
  useEffect(()=>()=>clear(),[clear]);

  const download=useCallback((ticketId:string)=>{
    const existing=active.current.get(ticketId);if(existing)return existing;
    const id=++sequence.current,controller=new AbortController();controllers.current.add(controller);
    setItems(previous=>[{id,ticketId,name:'Funtrip-'+ticketId+'.pdf',status:'loading'},...previous].slice(0,5) as Download[]);setOpen(true);
    const job=(async()=>{
      try{
        const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/download',{cache:'no-store',signal:controller.signal});
        if(!response.ok){const value=await response.json();throw Error(value.message||'Không thể tải vé.');}
        const blob=await response.blob();if(controller.signal.aborted)return;
        if(!blob.type.startsWith('application/pdf'))throw Error('Máy chủ chưa trả về file vé PDF hợp lệ.');
        const url=URL.createObjectURL(blob);urls.current.add(url);
        const name=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'Funtrip-'+ticketId+'.pdf';
        saveFile(url,name);
        setItems(previous=>previous.map(item=>item.id===id?{...item,name,status:'ready',url}:item));setOpen(true);
      }catch(error){
        if(controller.signal.aborted)return;
        const message=error instanceof Error?error.message:'Không thể tải vé. Vui lòng thử lại.';
        setItems(previous=>previous.map(item=>item.id===id?{...item,status:'error',message}:item));setOpen(true);throw Error(message);
      }finally{controllers.current.delete(controller);active.current.delete(ticketId);}
    })();
    active.current.set(ticketId,job);return job;
  },[]);
  const loading=items.some(item=>item.status==='loading');
  return <DownloadContext.Provider value={download}>{children}{items.length>0&&<aside className={styles.widget} aria-label="Tải vé điện tử">
    <button type="button" className={styles.toggle} aria-label={loading?'Đang tải vé':'Danh sách vé tải xuống'} aria-expanded={open} aria-controls="ticket-download-list" onClick={()=>setOpen(value=>!value)}>
      {loading?<span className={styles.spinner} aria-hidden="true"/>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/></svg>}
    </button>
    {open&&<section id="ticket-download-list" className={styles.panel} aria-label="Vé tải xuống">
      <div className={styles.heading}><strong>Vé tải xuống</strong><button type="button" aria-label="Đóng danh sách tải vé" onClick={()=>setOpen(false)}>×</button></div>
      <ul>{items.map(item=><li key={item.id}>
        <strong className={styles.name}>{item.name}</strong>
        {item.status==='loading'?<p role="status">Đang tạo và tải file PDF…</p>:item.status==='error'?<p role="alert" className={styles.error}>{item.message}</p>:<>
          <p role="status">Đã gửi file đến trình duyệt. Bạn có thể mở PDF tại đây hoặc tìm trong mục Tải xuống.</p>
          <div className={styles.actions}><a href={item.url} target="_blank" rel="noopener noreferrer">Mở PDF</a><button type="button" onClick={()=>saveFile(item.url!,item.name)}>Tải lại</button></div>
        </>}
      </li>)}</ul>
    </section>}
  </aside>}</DownloadContext.Provider>;
}

export function useTicketDownload(){const download=useContext(DownloadContext);if(!download)throw Error('TicketDownloads provider is required.');return download;}
