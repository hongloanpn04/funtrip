'use client';

import { useState } from 'react';
import styles from './TicketDownloadButton.module.css';

export default function TicketDownloadButton({ ticketId }: { ticketId: string }) {
  const [showDownloadHelp, setShowDownloadHelp] = useState(false);

  return (
    <div className={styles.wrapper}>
      <a
        className={styles.button}
        href={'/api/tickets/' + encodeURIComponent(ticketId) + '/download'}
        onClick={() => setShowDownloadHelp(true)}
      >
        Tải vé PDF
      </a>
      <div role="status" className={styles.downloadHelp}>
        {showDownloadHelp && (
          <>
            <p><strong>iPhone</strong> · Mở mục tải về trong Safari hoặc Tệp → Bản tải về.</p>
            <p><strong>Android</strong> · Mở Chrome → ⋮ → Tệp đã tải xuống.</p>
          </>
        )}
      </div>
    </div>
  );
}
