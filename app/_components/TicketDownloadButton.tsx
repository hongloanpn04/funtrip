'use client';
import {useRef,useState} from 'react';
import styles from './TicketDownloadButton.module.css';
import {useTicketDownload} from './TicketDownloads';

export default function TicketDownloadButton({ticketId}:{ticketId:string}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),pending=useRef(false);
  const downloadTicket=useTicketDownload();
  async function download() {
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');
    try {
      await downloadTicket(ticketId);
    } catch(error) {setError(error instanceof Error?error.message:'Không thể tải vé. Vui lòng thử lại.');}
    finally {pending.current=false;setBusy(false);}
  }
  return <div className={styles.wrapper}><button type="button" className={styles.button} disabled={busy} onClick={()=>void download()}>{busy?'Đang tải…':'Tải vé'}</button>{error&&<span className={styles.error} role="alert">{error}</span>}</div>;
}
