'use client';

import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';

// ===== Tiêu đề trang =====

interface HeadingProps {
  title: string;
  description: string;
  children?: ReactNode; // nút/thao tác hiển thị bên phải tiêu đề
}

export function Heading({ title, description, children }: HeadingProps) {
  return <header className="ft-page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</header>;
}

// ===== Phân trang =====

// Thông tin phân trang (dùng để vẽ thanh chuyển trang).
interface PaginationState {
  page: number;   // trang hiện tại (bắt đầu từ 1)
  pages: number;  // tổng số trang
  size: number;   // số dòng mỗi trang
  total: number;  // tổng số dòng
  start: number;  // số thứ tự dòng đầu của trang (0 nếu không có dòng nào)
  end: number;    // số thứ tự dòng cuối của trang
  setPage: (next: number) => void;
}

// Kết quả phân trang kèm các dòng của trang hiện tại.
// Giữ kiểu <T> vì hook này dùng cho nhiều loại dòng khác nhau (dòng bảng, dòng dữ liệu...).
interface PaginationResult<T> extends PaginationState {
  visible: T[];
}

// Chia danh sách thành từng trang. Khi resetKey đổi (ví dụ đổi bộ lọc) thì quay về trang 1.
export function usePagination<T>(items: T[], resetKey: string, pageSize = 6): PaginationResult<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const [position, setPosition] = useState({ key: resetKey, page: 1 });
  const pages = Math.max(1, Math.ceil(items.length / size));

  // Trang hiện tại: giữ trang cũ nếu bộ lọc không đổi (nhưng không vượt quá số trang), ngược lại về trang 1.
  let page = 1;
  if (position.key === resetKey) {
    page = Math.min(position.page, pages);
  }

  // Chuyển trang, giới hạn trong khoảng 1..pages.
  function setPage(next: number) {
    setPosition({ key: resetKey, page: Math.max(1, Math.min(next, pages)) });
  }

  let start = 0;
  if (items.length) {
    start = (page - 1) * size + 1;
  }

  return {
    page, pages, size, total: items.length,
    start,
    end: Math.min(page * size, items.length),
    visible: items.slice((page - 1) * size, page * size),
    setPage,
  };
}

export function Pagination({ state }: { state: PaginationState }) {
  // Các số trang hiển thị: trang đầu, trang cuối và 2 trang mỗi bên trang hiện tại; bỏ trùng, sắp xếp tăng dần.
  const candidates = [1, state.pages];
  for (let i = 0; i < 5; i++) {
    candidates.push(state.page - 2 + i);
  }
  const numbers: number[] = [];
  for (const page of candidates) {
    if (page >= 1 && page <= state.pages && !numbers.includes(page)) {
      numbers.push(page);
    }
  }
  numbers.sort((a, b) => a - b);

  return <nav className="ft-pagination" aria-label="Phân trang">
    <span className="ft-pagination-count">{state.start}–{state.end} / {state.total} bản ghi</span>
    <div className="ft-pagination-buttons">
      <button type="button" aria-label="Trang trước" disabled={state.page === 1} onClick={() => state.setPage(state.page - 1)}>{'<'}</button>
      {numbers.map((page, i) => <span className="ft-pagination-item" key={page}>
        {i > 0 && page - numbers[i - 1] > 1 && <span className="ft-pagination-gap" aria-hidden="true">…</span>}
        <button type="button" aria-label={`Trang ${page}`} aria-current={state.page === page ? 'page' : undefined} onClick={() => state.setPage(page)}>{page}</button>
      </span>)}
      <button type="button" aria-label="Trang sau" disabled={state.page === state.pages} onClick={() => state.setPage(state.page + 1)}>{'>'}</button>
    </div>
  </nav>;
}

// ===== Bảng dữ liệu =====

interface TableProps {
  headers: string[];
  children: ReactNode;  // các dòng <tr>
  empty?: boolean;      // true = hiện dòng "Không tìm thấy dữ liệu."
  paginate?: boolean;
  pageSize?: number;
}

// Dòng tổng cộng (class 'ft-total') luôn nằm cuối bảng và không bị phân trang.
function isTotalRow(row: ReactNode) {
  return isValidElement<{ className?: string }>(row) && row.props.className?.split(' ').includes('ft-total');
}

// Gắn data-label (tên cột) cho từng ô <td> của một dòng, để bảng hiển thị dạng thẻ trên màn hình nhỏ.
// Ô có colSpan thì không gắn nhãn và chiếm nhiều cột.
function labelRow(row: ReactNode, headers: string[]) {
  if (!isValidElement<{ children?: ReactNode }>(row) || row.type !== 'tr') {
    return row;
  }
  let column = 0;
  const cells = Children.map(row.props.children, (cell) => {
    if (!isValidElement<{ colSpan?: number; 'data-label'?: string }>(cell) || cell.type !== 'td') {
      return cell;
    }
    let label = headers[column];
    if (cell.props.colSpan) {
      label = '';
    }
    column += cell.props.colSpan ?? 1;
    return cloneElement(cell, { 'data-label': label });
  });
  return cloneElement(row, {}, cells);
}

export function Table({ headers, children, empty, paginate = false, pageSize = 6 }: TableProps) {
  const allRows = Children.toArray(children);

  // Tách dòng dữ liệu và dòng tổng cộng.
  const dataRows: ReactNode[] = [];
  const totals: ReactNode[] = [];
  for (const row of allRows) {
    if (isTotalRow(row)) {
      totals.push(row);
    } else {
      dataRows.push(row);
    }
  }

  // Khóa để biết danh sách dòng đã đổi (thì quay về trang 1).
  const rowKeys: (string | null)[] = [];
  for (const row of dataRows) {
    if (isValidElement(row)) {
      rowKeys.push(row.key);
    } else {
      rowKeys.push('');
    }
  }
  const pagination = usePagination(dataRows, rowKeys.join('|'), pageSize);

  // Có phân trang: chỉ hiện dòng của trang hiện tại + dòng tổng cộng.
  let rowsToShow: ReactNode[] = allRows;
  if (paginate) {
    rowsToShow = [...pagination.visible, ...totals];
  }
  // Giữ Children.map (thay vì vòng lặp thường) để React tự gán key cho các dòng như trước.
  const labeledRows = Children.map(rowsToShow, (row) => labelRow(row, headers));

  return <>
  <div className="ft-table-wrap" tabIndex={0} role="region" aria-label="Bảng dữ liệu">
    <table className="ft-table ft-responsive-table">
      <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{empty ? <tr><td colSpan={headers.length} className="ft-empty">Không tìm thấy dữ liệu.</td></tr> : labeledRows}</tbody>
    </table>
  </div>
  {paginate && <Pagination state={pagination} />}
  </>;
}

// ===== Nhãn trạng thái =====

// Các trạng thái hiển thị màu cảnh báo; còn lại hiển thị màu bình thường.
const warnStatuses = ['Đã hủy', 'Đã khóa', 'Chờ thanh toán', 'Chờ hoàn tiền', 'Hoàn tiền cần đối soát', 'Đã thanh toán sau khi hủy'];

export function Status({ value }: { value: string }) {
  let tone = 'active';
  if (warnStatuses.includes(value)) {
    tone = 'warn';
  }
  return <span className={`ft-status ${tone}`}><span />{value}</span>;
}

// ===== Biểu mẫu và hộp thoại =====

interface FormPanelProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

// Biểu mẫu hiển thị ngay trong trang: tự cuộn tới và focus ô nhập đầu tiên khi mở.
export function InlineForm({ title, onClose, children }: FormPanelProps) {
  const ref = useRef<HTMLElement>(null);
  const headingId = useId();
  useEffect(() => {
    const panel = ref.current;
    panel?.scrollIntoView({ block: 'start' });
    panel?.querySelector<HTMLElement>('input:enabled, select:enabled, textarea:enabled')?.focus({ preventScroll: true });
  }, []);

  return <section ref={ref} className="ft-data-panel ft-inline-form" aria-labelledby={headingId}>
    <div className="ft-modal-header">
      <h2 id={headingId}>{title}</h2>
      <button type="button" className="ft-modal-close" onClick={onClose} aria-label="Đóng biểu mẫu">×</button>
    </div>
    {children}
  </section>;
}

// Hộp thoại (thẻ <dialog>): mở dạng modal khi hiện, focus ô nhập đầu tiên; Escape gọi onClose.
export function Modal({ title, onClose, children }: FormPanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) {
      return;
    }
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:enabled, select:enabled, textarea:enabled')?.focus();
  }, []);
  return <dialog ref={ref} className="ft-modal ft-dialog" aria-label={title} onCancel={onClose}>
    <div className="ft-modal-header"><h2>{title}</h2><button type="button" className="ft-modal-close" onClick={onClose} aria-label="Đóng">×</button></div>
    {children}
  </dialog>;
}
