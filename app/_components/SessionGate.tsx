import { currentUser } from '@/server/auth';
import { redirect } from 'next/navigation';
export default async function SessionGate({children,admin=false}:{children:React.ReactNode;admin?:boolean}) {
 const user=await currentUser();if(!user)redirect('/login');if(admin&&user.role!=='Quản trị viên')redirect('/customer');return <>{children}</>;
}
