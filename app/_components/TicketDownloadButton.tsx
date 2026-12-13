import styles from './TicketDownloadButton.module.css';

export default function TicketDownloadButton({ticketId}:{ticketId:string}) {
  return <div className={styles.wrapper}><a className={styles.button}
    href={'/api/tickets/'+encodeURIComponent(ticketId)+'/download'}
    target="_blank" rel="noopener noreferrer">Tải vé</a></div>;
}
