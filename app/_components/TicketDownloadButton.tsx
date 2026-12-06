'use client';
import {useRef,useState} from 'react';
import styles from './TicketDownloadButton.module.css';

export default function TicketDownloadButton({ticketId}:{ticketId:string}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),pending=useRef(false);
  async function download() {
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');
    try {
      const response=await fetch('/api/tickets/'+encodeURIComponent(ticketId)+'/download',{cache:'no-store'});
      if(!response.ok){const value=await response.json();throw Error(value.message||'Không thể tải vé.');}
      const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');
      link.href=url;link.download=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||'Funtrip-'+ticketId+'.pdf';
      document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),10000);
    } catch(error) {setError(error instanceof Error?error.message:'Không thể tải vé. Vui lòng thử lại.');}
    finally {pending.current=false;setBusy(false);}
  }
  return <div className={styles.wrapper}><button type="button" className={styles.button} disabled={busy} onClick={()=>void download()}>{busy?'Đang tải…':'Tải vé'}</button>{error&&<span className={styles.error} role="alert">{error}</span>}</div>;
}
