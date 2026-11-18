import { Suspense } from 'react';
import SessionGate from '../_components/SessionGate';
import PasswordForm from './PasswordForm';
export default function Page(){return <Suspense fallback={<p>Đang tải...</p>}><SessionGate><PasswordForm/></SessionGate></Suspense>;}
