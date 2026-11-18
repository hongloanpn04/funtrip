import { Suspense } from 'react';
import SessionGate from '../_components/SessionGate';
import CustomerClient from './CustomerClient';
import '../admin/admin.css';
export default function CustomerPage(){return <Suspense fallback={<p>Đang tải...</p>}><SessionGate><CustomerClient/></SessionGate></Suspense>;}
