'use client';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { Row } from '../admin/_lib/operations';
import { todayInVietnam } from '@/lib/dates';
import { readJson } from '@/lib/read-json';

// Một mã giảm giá đang áp dụng.
interface Voucher {
  code: string;
  kind: string;
  value: number;
  minimum: number; // giá trị đơn tối thiểu
  terms: string;
}

// Một ghế đã có người đặt.
interface OccupiedSeat {
  trip: string;
  seat: string;
}

// Chuyến xe kèm giá: base = giá cơ sở, fee = phụ thu.
// Dùng "Row & {...}" thay vì interface kế thừa: Row cho mọi cột là chuỗi, còn base/fee là số.
type CatalogueTrip = Row & { base: number; fee: number };

// Dữ liệu dùng chung cho các trang đặt vé: mã giảm giá, tuyến, xe, chuyến và ghế đã đặt.
export interface Catalogue {
  vouchers: Voucher[];
  routes: Row[];
  vehicles: Row[];
  trips: CatalogueTrip[];
  occupied: OccupiedSeat[];
}

export const today = todayInVietnam;

// One catalogue shared by every page in the tab: moving between pages shows the
// last copy at once and refreshes it in the background instead of waiting again.
// (Một bản dữ liệu dùng chung cho cả tab: chuyển trang thì hiện ngay bản cũ và tải lại ngầm.)
const FRESH_MS = 10000; // dữ liệu tải trong 10 giây gần đây thì chưa cần tải lại

// Bản dữ liệu hiện có, lỗi gần nhất và thời điểm tải.
interface Snapshot {
  data: Catalogue | null;
  error: string;
  loadedAt: number;
}

let snapshot: Snapshot = { data: null, error: '', loadedAt: 0 };
let inflight: Promise<boolean> | null = null; // lần tải đang chạy (nếu có)
const serverSnapshot: Snapshot = { data: null, error: '', loadedAt: 0 }; // giá trị khi render trên server
const listeners = new Set<() => void>(); // các component đang theo dõi dữ liệu

// Cập nhật dữ liệu và báo cho mọi component đang theo dõi.
function publish(next: Snapshot) {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

// Đăng ký theo dõi; trả về hàm hủy đăng ký.
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return snapshot;
}

function getServerSnapshot() {
  return serverSnapshot;
}

// Tải dữ liệu từ server. Trả về true nếu tải thành công.
function fetchCatalogue(): Promise<boolean> {
  // Callers that ask while a request is running share its answer.
  if (inflight === null) {
    inflight = (async () => {
      try {
        const response = await fetch('/api/catalogue', { cache: 'no-store' });
        const result = await readJson<Catalogue & { message?: string }>(response, 'Không thể tải lịch trình.');
        if (!response.ok) throw new Error(result.message ?? 'Không thể tải lịch trình.');
        publish({ data: result, error: '', loadedAt: Date.now() });
        return true;
      } catch (e) {
        // Lỗi thì giữ dữ liệu cũ, chỉ ghi lại thông báo lỗi.
        publish({ ...snapshot, error: e instanceof Error ? e.message : 'Không thể tải lịch trình.' });
        return false;
      } finally {
        inflight = null;
      }
    })();
  }
  return inflight;
}

// Tải nếu chưa có dữ liệu hoặc dữ liệu đã cũ.
function preloadCatalogue() {
  if (!snapshot.data || Date.now() - snapshot.loadedAt > FRESH_MS) void fetchCatalogue();
}

const empty: Catalogue = { vouchers: [], routes: [], vehicles: [], trips: [], occupied: [] };

// Hook đọc dữ liệu dùng chung; tự tải lại mỗi 30 giây.
export function useCatalogue() {
  // Giữ useSyncExternalStore: dữ liệu nằm ngoài React (dùng chung giữa các trang), hook này giúp
  // component vẽ lại khi dữ liệu đổi và tránh lỗi hydration (server luôn thấy serverSnapshot).
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    preloadCatalogue();
    const timer = setInterval(() => void fetchCatalogue(), 30000);
    return () => clearInterval(timer);
  }, []);
  // An explicit refresh (after booking, seat check) always asks the server again.
  // Giữ useCallback: refresh được trả ra ngoài cho các trang dùng, giữ nguyên một hàm giữa các lần render.
  const refresh = useCallback(async () => {
    if (inflight) await inflight;
    return fetchCatalogue();
  }, []);
  return { data: state.data ?? empty, error: state.error, loading: !state.data && !state.error, refresh };
}
