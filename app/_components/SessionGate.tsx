import { currentUser } from '@/server/auth';
import { redirect } from 'next/navigation';

interface SessionGateProps {
  children: React.ReactNode;
  admin?: boolean; // true = chỉ cho quản trị viên vào
}

// Kiểm tra đăng nhập trên server trước khi hiện trang.
// Chưa đăng nhập: về /login. Trang quản trị mà không phải quản trị viên: về /customer.
export default async function SessionGate({children,admin=false}:SessionGateProps) {
  const user=await currentUser();
  if(!user){
    redirect(admin?'/login?tab=admin':'/login');
  }
  if(admin&&user.role!=='Quản trị viên'){
    redirect('/customer');
  }
  return <>{children}</>;
}
