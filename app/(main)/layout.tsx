import {Suspense,type ReactNode} from 'react';
import Footer from '../_components/Footer';
import SessionGate from '../_components/SessionGate';
import './public.css';

export default function MainLayout({children}:{children:ReactNode}) {
  return <Suspense fallback={<p role="status">Đang kiểm tra đăng nhập…</p>}>
    <SessionGate>
      <div className="ft-public">
        {children}
        <Footer />
      </div>
    </SessionGate>
  </Suspense>;
}
