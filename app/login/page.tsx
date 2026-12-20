import AccountForm from "../_components/AccountForm";
import { Suspense } from 'react';

async function LoginContent({searchParams}:{searchParams:Promise<{tab?:string}>}) {
  const query=await searchParams;
  return <AccountForm mode="login" initialAudience={query.tab==='admin'?'admin':'customer'}/>;
}
export default function LoginPage({searchParams}:{searchParams:Promise<{tab?:string}>}) {
  return <Suspense fallback={<p>Đang tải đăng nhập…</p>}><LoginContent searchParams={searchParams}/></Suspense>;
}
