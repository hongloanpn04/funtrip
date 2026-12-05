'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Row } from '../admin/_lib/operations';
import { todayInVietnam } from '@/lib/dates';
export type Catalogue = { vouchers: {code:string;kind:string;value:number;minimum:number;terms:string}[]; routes: Row[]; vehicles: Row[]; trips: (Row & { base: number; fee: number })[]; occupied: { trip: string; seat: string }[] };
export const today = todayInVietnam;
export function useCatalogue() {
  const [data, setData] = useState<Catalogue>({ vouchers: [], routes: [], vehicles: [], trips: [], occupied: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const requestSequence=useRef(0);
  const refresh = useCallback(async () => {
    const request=++requestSequence.current;
    try {
      const response = await fetch('/api/catalogue', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Không thể tải lịch trình.');
      if(request===requestSequence.current){setData(result);setError('');}
      return true;
    } catch (e) { if(request===requestSequence.current)setError(e instanceof Error ? e.message : 'Không thể tải lịch trình.');return false; }
    finally { if(request===requestSequence.current)setLoading(false); }
  }, []);
  useEffect(() => { const initial = setTimeout(() => void refresh(), 0); const timer = setInterval(() => void refresh(), 30000); return () => { clearTimeout(initial); clearInterval(timer); }; }, [refresh]);
  return { data, error, loading, refresh };
}
