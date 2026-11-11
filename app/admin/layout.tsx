import type { Metadata } from 'next';
import localFont from 'next/font/local';
import AdminShell from './_components/AdminShell';
import './trips/trips.css';

export const metadata: Metadata = {
  title: 'Quản trị | FunTrip',
};

const nunito = localFont({
  src: './_fonts/Nunito.ttf',
  weight: '200 1000',
  variable: '--ft-body-font',
  display: 'swap',
  adjustFontFallback: false,
});

const fredoka = localFont({
  src: './_fonts/Fredoka.ttf',
  weight: '300 700',
  variable: '--ft-heading-font',
  display: 'swap',
  adjustFontFallback: false,
});

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell fontClassName={`${nunito.variable} ${fredoka.variable}`}>{children}</AdminShell>;
}
