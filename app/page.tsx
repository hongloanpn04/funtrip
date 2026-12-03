import {Suspense} from 'react';
import HomeClient from './(main)/HomeClient';
import Footer from './_components/Footer';
import SessionGate from './_components/SessionGate';
import './(main)/public.css';

export default function HomePage() {
  return <Suspense fallback={<p role="status">Đang kiểm tra đăng nhập…</p>}>
    <SessionGate>
      <div className="ft-public">
        <Suspense fallback={<p>Đang tải FunTrip…</p>}><HomeClient /></Suspense>
        <Footer />
      </div>
    </SessionGate>
  </Suspense>;
}
