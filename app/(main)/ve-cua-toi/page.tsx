import {Suspense} from 'react';
import {CustomerTopbar, CustomerNav} from '../../_components/CustomerHeader';
import CustomerTickets from '../../_components/CustomerTickets';
import styles from '../page.module.css';

export default function MyTicketsPage() {
  return <div className={styles.pageWrapper}>
    <header className={styles.heroHeader} style={{paddingBottom: 0}}>
      <CustomerTopbar />
      <CustomerNav active="tickets" />
    </header>
    <main>
      <Suspense fallback={<p>Đang tải vé…</p>}>
        <CustomerTickets />
      </Suspense>
    </main>
  </div>;
}
