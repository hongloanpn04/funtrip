import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth';
import ProfileForm from '@/app/(main)/thong-tin-ca-nhan/ProfileForm';

async function ProfileContent() {
  const user = await currentUser();
  if (!user) redirect('/login?tab=admin');
  if (user.role !== 'Quản trị viên') redirect('/thong-tin-ca-nhan');
  return <ProfileForm user={user} admin />;
}

export default function AdminProfilePage() {
  return <Suspense fallback={<p role="status">Đang tải thông tin cá nhân…</p>}><ProfileContent /></Suspense>;
}
