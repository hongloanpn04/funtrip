'use client';
import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { Ticket } from './data';
import type { Data } from './operations';
import type { Account, AccountRole, FareEntry, FareSection } from './settings';

// ===== Kiểu dữ liệu =====

// Các thao tác trên vé gửi lên server.
export type TicketAction = 'create' | 'exchange' | 'pay' | 'check-in' | 'cancel' | 'note';

// Bảng giá theo từng nhóm.
interface Fares {
  base: FareEntry[];      // giá cơ sở
  surcharge: FareEntry[]; // phụ thu
  voucher: FareEntry[];   // mã giảm giá
}

// Một dòng nhật ký thao tác trên vé.
interface TicketLog {
  time: string;
  ticket: string;   // mã vé
  action: string;   // nội dung thao tác
  actorId?: string; // người thao tác
}

// Một yêu cầu đặt lại mật khẩu từ khách hàng.
interface ResetRequest {
  id: number;
  name: string;
  phone: string;
  time: string;
  accountId: string;
}

// Dữ liệu server trả về từ /api/admin/state.
interface State {
  operations: Data;
  fares: Fares;
  accounts: Account[];
  tickets: Ticket[];
  logs: TicketLog[];
  actorId: string | null; // tài khoản quản trị đang đăng nhập
  resetRequests: ResetRequest[];
}

// Dữ liệu gửi lên khi thêm/sửa tài khoản: mọi trường của Account đều không bắt buộc,
// thêm mật khẩu và số điện thoại cũ (khi đổi số điện thoại).
interface AccountInput {
  id?: string;
  phone?: string;
  name?: string;
  role?: AccountRole;
  locked?: boolean;
  username?: string | null;
  email?: string | null;
  password?: string;
  originalPhone?: string;
}

// Giá trị mà useAdmin() trả về cho các trang Admin.
interface AdminState extends State {
  busy: boolean; // đang có thao tác lưu
  refresh: () => Promise<void>;
  saveFare: (section: FareSection, entry: FareEntry) => Promise<void>;
  deleteFare: (section: FareSection, id: string) => Promise<void>;
  saveAccount: (account: AccountInput) => Promise<void>;
  saveTicket: (ticket: Ticket, action: TicketAction) => Promise<void>;
  activeActorId: string | null;
}

// Dữ liệu rỗng dùng trước khi tải xong lần đầu.
const empty: State = {
  operations: { routes: [], drivers: [], vehicles: [], trips: [] },
  fares: { base: [], surcharge: [], voucher: [] },
  accounts: [],
  tickets: [],
  logs: [],
  actorId: null,
  resetRequests: [],
};

const AdminContext = createContext<AdminState | null>(null);

// ===== Provider =====

export function AdminProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<State>(empty);
  const [ready, setReady] = useState(false); // đã tải xong dữ liệu lần đầu
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // true khi đang lưu; dùng ref để kiểm tra ngay, không chờ render lại.
  const pending = useRef(false);

  // Tải toàn bộ dữ liệu quản trị từ server.
  // Giữ useCallback: refresh nằm trong deps của useEffect ở file này, PaymentDialog và RefundDialog — bỏ đi sẽ làm các effect đó chạy lại mỗi lần render.
  const refresh = useCallback(async () => {
    const response = await fetch('/api/admin/state', { cache: 'no-store' });
    if (response.status === 401) {
      router.replace('/login?tab=admin');
      throw new Error('Vui lòng đăng nhập.');
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message ?? 'Không thể tải dữ liệu.');
    }
    setState(result);
    setReady(true);
    setError('');
  }, [router]);

  // Tải dữ liệu khi mở trang, tự tải lại mỗi 30 giây và khi quay lại cửa sổ.
  // Bỏ qua nếu đang có thao tác lưu để không ghi đè kết quả.
  useEffect(() => {
    let stopped = false;

    function load() {
      if (pending.current) {
        return;
      }
      void refresh().catch((e: Error) => {
        if (!stopped) {
          setError(e.message);
        }
      });
    }

    load();
    const timer = window.setInterval(load, 30000);
    window.addEventListener('focus', load);
    window.addEventListener('funtrip:profile-updated', load);

    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener('funtrip:profile-updated', load);
    };
  }, [refresh]);

  // Gửi một thay đổi lên server rồi tải lại dữ liệu.
  // Chỉ cho chạy một thao tác tại một thời điểm; lỗi được hiện ở thông báo và ném lại cho trang gọi.
  async function mutate(url: string, method: string, body?: unknown) {
    if (pending.current) {
      throw new Error('Một thao tác đang được xử lý.');
    }
    pending.current = true;
    setBusy(true);

    try {
      const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };
      if (body) {
        init.body = JSON.stringify(body);
      }
      const response = await fetch(url, init);
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message ?? 'Không thể lưu dữ liệu.');
      }
      await refresh();
    } catch (e) {
      let message = 'Mất kết nối. Hãy tải lại danh sách trước khi thử lại.';
      if (e instanceof Error) {
        message = e.message;
      }
      setError(message);
      throw new Error(message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  // Thêm (chưa có id) hoặc sửa (đã có id) một dòng giá.
  async function saveFare(section: FareSection, entry: FareEntry) {
    const method = entry.id ? 'PUT' : 'POST';
    await mutate('/api/admin/fares', method, { section, entry });
  }

  // Xóa một dòng giá.
  async function deleteFare(section: FareSection, id: string) {
    const url = '/api/admin/fares?section=' + section + '&id=' + encodeURIComponent(id);
    await mutate(url, 'DELETE');
  }

  // Thêm (chưa có id) hoặc sửa (đã có id) một tài khoản.
  async function saveAccount(account: AccountInput) {
    const method = account.id ? 'PUT' : 'POST';
    await mutate('/api/admin/accounts', method, account);
  }

  // Cập nhật vé: tạo, đổi, thanh toán, lên xe, hủy hoặc ghi chú.
  async function saveTicket(ticket: Ticket, action: TicketAction) {
    await mutate('/api/admin/tickets', 'POST', { ticket, action });
  }

  // Nút "Tải lại" trên thông báo lỗi.
  function retry() {
    void refresh().catch((e: Error) => setError(e.message));
  }

  const value: AdminState = {
    ...state,
    busy,
    refresh,
    activeActorId: state.actorId,
    saveFare,
    deleteFare,
    saveAccount,
    saveTicket,
  };

  // Chưa tải xong: hiện "Đang tải" (nếu chưa có lỗi); tải xong: hiện nội dung trang.
  let content: ReactNode = false;
  if (ready) {
    content = children;
  } else if (!error) {
    content = <p className="ft-notice" role="status">Đang tải dữ liệu...</p>;
  }

  return <AdminContext.Provider value={value}>
    {error && <div className="ft-notice is-error" role="alert">{error}<button type="button" onClick={retry}>Tải lại</button></div>}
    {content}
  </AdminContext.Provider>;
}

// ===== Hook =====

// Lấy dữ liệu và các hàm quản trị; chỉ dùng bên trong AdminProvider.
export function useAdmin() {
  const state = useContext(AdminContext);
  if (!state) {
    throw new Error('AdminProvider is required');
  }
  return state;
}
