import HomeClient from './(main)/HomeClient';
import Footer from './_components/Footer';
import './(main)/public.css';
import { Suspense } from 'react';
export default function HomePage(){return <div className="ft-public"><Suspense fallback={<p>Đang tải FunTrip...</p>}><HomeClient/></Suspense><Footer/></div>;}
