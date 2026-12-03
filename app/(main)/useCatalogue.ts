'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Row } from '../admin/_lib/operations';
export type Catalogue = { vouchers: {code:string;kind:string;value:number;minimum:number;terms:string}[]; routes: Row[]; vehicles: Row[]; trips: (Row & { base: number; fee: number })[]; occupied: { trip: string; seat: string }[] };
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export function useCatalogue() {
  const [data, setData] = useState<Catalogue>({ vouchers: [], routes: [], vehicles: [], trips: [], occupied: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/catalogue', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'Không thể tải lịch trình.');
      setData(result); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể tải lịch trình.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const initial = setTimeout(() => void refresh(), 0); const timer = setInterval(() => void refresh(), 30000); return () => { clearTimeout(initial); clearInterval(timer); }; }, [refresh]);
  return { data, error, loading, refresh };
}
