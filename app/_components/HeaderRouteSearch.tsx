'use client';
import { useEffect, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { matchesRouteSearch } from '@/lib/route-search';
import styles from './HeaderRouteSearch.module.css';

// Một tuyến khách hay đi (từ /api/customer/frequent-routes).
interface FrequentRoute {
  from: string;
  to: string;
  count: number; // số lần đã đi
}

// Ô tìm tuyến trên thanh đầu trang, kèm gợi ý các tuyến khách hay đi.
export default function HeaderRouteSearch() {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null); // lần tải gợi ý đang chạy
  const destinationInput = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState(false); // khung gợi ý đang mở
  const [routes, setRoutes] = useState<FrequentRoute[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Đóng khung gợi ý và hủy lần tải đang chạy.
  function close() {
    setOpen(false);
    setRoutes([]);
    request.current?.abort();
  }

  // Mở khung gợi ý và tải các tuyến hay đi (hủy lần tải cũ nếu có).
  async function load() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setRoutes([]);
    setError('');
    setLoading(true);
    setOpen(true);
    try {
      const response = await fetch('/api/customer/frequent-routes', { cache: 'no-store', signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw Error(response.status===401 ? 'Đăng nhập để xem tuyến thường đặt.' : 'Chưa tải được gợi ý. Bạn vẫn có thể nhập tuyến để tìm.');
      if (!controller.signal.aborted) setRoutes(result.routes);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Chưa tải được gợi ý.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  // Rời trang thì hủy lần tải đang chạy.
  useEffect(() => {
    return () => {
      request.current?.abort();
    };
  }, []);

  // Khi khung gợi ý mở: bấm ra ngoài thì đóng.
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  // Chuyển sang trang lịch trình với điểm đi/điểm đến (đang nhập, hoặc của tuyến gợi ý được bấm).
  // Cả hai đều trống thì đưa con trỏ về ô điểm đến.
  function search(event?: FormEvent, route?: FrequentRoute) {
    event?.preventDefault();
    const origin = (route?.from ?? from).trim();
    const destination = (route?.to ?? to).trim();
    if (!origin && !destination) {
      destinationInput.current?.focus();
      return;
    }
    if (route) {
      setFrom(origin);
      setTo(destination);
    }
    close();
    router.push('/lich-trinh?' + new URLSearchParams({ from: origin, to: destination }));
  }

  // Focus rời khỏi khu vực tìm kiếm thì đóng gợi ý.
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node)) close();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key==='Escape') {
      event.stopPropagation();
      close();
    }
  }

  // Bấm vào ô nhập: tải gợi ý nếu khung đang đóng.
  function openIfClosed() {
    if (!open) void load();
  }

  function swapPlaces() {
    setFrom(to);
    setTo(from);
  }

  // Tối đa 3 tuyến gợi ý khớp với nội dung đang nhập.
  const matches: FrequentRoute[] = [];
  for (const route of routes) {
    if (matches.length < 3 && matchesRouteSearch(route.from, from) && matchesRouteSearch(route.to, to)) {
      matches.push(route);
    }
  }

  // Nội dung khung gợi ý: đang tải / lỗi / danh sách / thông báo không có gợi ý.
  let suggestionBody;
  if (loading) {
    suggestionBody = <p role="status">Đang tải gợi ý…</p>;
  } else if (error) {
    suggestionBody = <p role="status">{error}</p>;
  } else if (matches.length) {
    suggestionBody = <ol>{matches.map(route => <li key={JSON.stringify([route.from,route.to])}><button type="button" onClick={() => search(undefined,route)}>
        <span>{route.from} <span aria-hidden="true">→</span> {route.to}</span>
      </button></li>)}</ol>;
  } else {
    suggestionBody = <p>{routes.length ? 'Chưa có tuyến đã đi khớp nội dung tìm kiếm.' : 'Bạn chưa có chuyến đã đi để gợi ý.'}</p>;
  }

  return <div ref={root} className={styles.search} onBlur={handleBlur}
    onKeyDown={handleKeyDown}>
    <form role="search" aria-label="Tìm tuyến xe" className={styles.form} onSubmit={event => search(event)}>
      <input aria-label="Điểm đi tìm tuyến" placeholder="Điểm đi" maxLength={150} value={from} onChange={event => setFrom(event.target.value)} onFocus={() => void load()} onClick={openIfClosed} />
      <button type="button" className={styles.swap} aria-label="Đảo điểm đi và điểm đến" onClick={swapPlaces}>⇄</button>
      <input ref={destinationInput} aria-label="Điểm đến tìm tuyến" placeholder="Điểm đến" maxLength={150} value={to} onChange={event => setTo(event.target.value)} onFocus={() => void load()} onClick={openIfClosed} />
      <button type="submit" className={styles.submit} aria-label="Tìm tuyến xe"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg></button>
    </form>
    {open && <section className={styles.suggestions} aria-label="Tuyến thường đặt của bạn">
      <strong>Tuyến bạn đi nhiều nhất</strong>
      {suggestionBody}
    </section>}
  </div>;
}
