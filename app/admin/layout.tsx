import type { Metadata } from 'next';
import AdminShell from './_components/AdminShell';
import './trips/trips.css';

export const metadata: Metadata = {
  title: 'Quản trị | FunTrip',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
