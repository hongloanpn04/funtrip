'use client';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { Row } from '../admin/_lib/operations';
import { todayInVietnam } from '@/lib/dates';
import { readJson } from '@/lib/read-json';
export type Catalogue = { vouchers: {code:string;kind:string;value:number;minimum:number;terms:string}[]; routes: Row[]; vehicles: Row[]; trips: (Row & { base: number; fee: number })[]; occupied: { trip: string; seat: string }[] };
export const today = todayInVietnam;

// One catalogue shared by every page in the tab: moving between pages shows the
// last copy at once and refreshes it in the background instead of waiting again.
const FRESH_MS = 10000;
type Snapshot = { data: Catalogue | null; error: string; loadedAt: number };
let snapshot: Snapshot = { data: null, error: '', loadedAt: 0 };
let inflight: Promise<boolean> | null = null;
const serverSnapshot: Snapshot = { data: null, error: '', loadedAt: 0 };
const listeners = new Set<() => void>();
function publish(next: Snapshot) { snapshot = next; listeners.forEach(listener => listener()); }
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

function fetchCatalogue(): Promise<boolean> {
  // Callers that ask while a request is running share its answer.
  inflight ??= (async () => {
    try {
      const response = await fetch('/api/catalogue', { cache: 'no-store' });
      const result = await readJson<Catalogue & { message?: string }>(response, 'Không thể tải lịch trình.');
      if (!response.ok) throw new Error(result.message ?? 'Không thể tải lịch trình.');
      publish({ data: result, error: '', loadedAt: Date.now() });
      return true;
    } catch (e) {
      publish({ ...snapshot, error: e instanceof Error ? e.message : 'Không thể tải lịch trình.' });
      return false;
    } finally { inflight = null; }
  })();
  return inflight;
}

function preloadCatalogue() { if (!snapshot.data || Date.now() - snapshot.loadedAt > FRESH_MS) void fetchCatalogue(); }

const empty: Catalogue = { vouchers: [], routes: [], vehicles: [], trips: [], occupied: [] };
export function useCatalogue() {
  const state = useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
  useEffect(() => {
    preloadCatalogue();
    const timer = setInterval(() => void fetchCatalogue(), 30000);
    return () => clearInterval(timer);
  }, []);
  // An explicit refresh (after booking, seat check) always asks the server again.
  const refresh = useCallback(async () => { if (inflight) await inflight; return fetchCatalogue(); }, []);
  return { data: state.data ?? empty, error: state.error, loading: !state.data && !state.error, refresh };
}
