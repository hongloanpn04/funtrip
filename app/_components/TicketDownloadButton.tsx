import styles from './TicketDownloadButton.module.css';

export default function TicketDownloadButton({ticketId}:{ticketId:string}) {
  return <div className={styles.wrapper}><a className={styles.button}
    href={'/api/tickets/'+encodeURIComponent(ticketId)+'/download'}>Tải vé</a></div>;
}
