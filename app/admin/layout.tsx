import { Suspense } from 'react';
import SessionGate from '../_components/SessionGate';
import type { Metadata } from 'next';
import AdminShell from './_components/AdminShell';
import './admin.css';

export const metadata: Metadata = {
  title: 'Quản trị | FunTrip',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p>Đang kiểm tra đăng nhập...</p>}><SessionGate admin><AdminShell>{children}</AdminShell></SessionGate></Suspense>;
}
