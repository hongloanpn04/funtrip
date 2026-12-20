import PasswordRecovery from "../_components/PasswordRecovery";
import { Suspense } from 'react';

async function RecoveryContent({searchParams}:{searchParams:Promise<{tab?:string}>}) {
  const query=await searchParams;
  return <PasswordRecovery admin={query.tab==='admin'}/>;
}
export default function ForgotPasswordPage({searchParams}:{searchParams:Promise<{tab?:string}>}) {
  return <Suspense fallback={<p>Đang tải…</p>}><RecoveryContent searchParams={searchParams}/></Suspense>;
}
