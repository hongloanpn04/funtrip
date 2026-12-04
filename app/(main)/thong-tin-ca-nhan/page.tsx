import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth';
import { CustomerTopbar, CustomerNav } from '../../_components/CustomerHeader';
import ProfileForm from './ProfileForm';
import layout from '../page.module.css';

async function ProfileContent() {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role !== 'Khách hàng') redirect('/admin');
  return <div className={layout.pageWrapper}>
    <header className={layout.heroHeader} style={{ paddingBottom: 0 }}>
      <CustomerTopbar />
      <CustomerNav active="profile" />
    </header>
    <ProfileForm user={user} />
  </div>;
}

export default function ProfilePage() {
  return <Suspense fallback={<p role="status">Đang tải thông tin cá nhân…</p>}><ProfileContent /></Suspense>;
}
