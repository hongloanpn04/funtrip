'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { normalizeRouteSearch } from '@/lib/route-search';
import styles from './HeaderRouteSearch.module.css';

type FrequentRoute = { from: string; to: string; count: number };

export default function HeaderRouteSearch() {
  const router = useRouter(), root = useRef<HTMLDivElement>(null), request = useRef<AbortController | null>(null);
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [open, setOpen] = useState(false);
  const [routes, setRoutes] = useState<FrequentRoute[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState('');
  function close() { setOpen(false); setRoutes([]); request.current?.abort(); }
  async function load() {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setRoutes([]); setError(''); setLoading(true); setOpen(true);
    try {
      const response = await fetch('/api/customer/frequent-routes', { cache: 'no-store', signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw Error(response.status===401 ? 'Đăng nhập để xem tuyến thường đặt.' : 'Chưa tải được gợi ý. Bạn vẫn có thể nhập tuyến để tìm.');
      if (!controller.signal.aborted) setRoutes(result.routes);
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được gợi ý.'); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  useEffect(() => () => { request.current?.abort(); }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  function search(event?: FormEvent, route?: FrequentRoute) {
    event?.preventDefault(); const origin = (route?.from ?? from).trim(), destination = (route?.to ?? to).trim();
    if (!origin && !destination) return;
    if (route) { setFrom(origin); setTo(destination); }
    close(); router.push('/lich-trinh?' + new URLSearchParams({ from: origin, to: destination }));
  }
  const matches = routes.filter(route => normalizeRouteSearch(route.from).includes(normalizeRouteSearch(from)) && normalizeRouteSearch(route.to).includes(normalizeRouteSearch(to)));
  return <div ref={root} className={styles.search} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) close(); }}
    onKeyDown={event => { if (event.key==='Escape') { event.stopPropagation(); close(); } }}>
    <form role="search" aria-label="Tìm tuyến xe" className={styles.form} onSubmit={event => search(event)}>
      <input aria-label="Điểm đi tìm tuyến" placeholder="Điểm đi" maxLength={150} value={from} onChange={event => setFrom(event.target.value)} onFocus={() => void load()} onClick={() => { if (!open) void load(); }} />
      <button type="button" className={styles.swap} aria-label="Đảo điểm đi và điểm đến" onClick={() => { setFrom(to); setTo(from); }}>⇄</button>
      <input aria-label="Điểm đến tìm tuyến" placeholder="Điểm đến" maxLength={150} value={to} onChange={event => setTo(event.target.value)} onFocus={() => void load()} onClick={() => { if (!open) void load(); }} />
      <button type="submit" className={styles.submit} aria-label="Tìm tuyến xe" disabled={!from.trim()&&!to.trim()}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg></button>
    </form>
    {open && <section className={styles.suggestions} aria-label="Tuyến thường đặt của bạn">
      <strong>Tuyến bạn đặt nhiều nhất</strong>
      {loading ? <p role="status">Đang tải gợi ý…</p> : error ? <p role="status">{error}</p> : matches.length ? <ol>{matches.map(route => <li key={JSON.stringify([route.from,route.to])}><button type="button" onClick={() => search(undefined,route)}>
        <span>{route.from} <span aria-hidden="true">→</span> {route.to}</span><small>Đã đặt {route.count} lần</small>
      </button></li>)}</ol> : <p>{routes.length ? 'Chưa có tuyến thường đặt khớp nội dung tìm kiếm.' : 'Bạn chưa có lịch sử đặt vé phù hợp để gợi ý.'}</p>}
    </section>}
  </div>;
}
