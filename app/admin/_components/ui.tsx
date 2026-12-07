'use client';

import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Heading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <header className="ft-page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</header>;
}

export function usePagination<T>(items: T[], resetKey: string, pageSize = 6) {
  const size = Math.max(1, Math.floor(pageSize));
  const [position, setPosition] = useState({ key: resetKey, page: 1 });
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = position.key === resetKey ? Math.min(position.page, pages) : 1;
  const setPage = (next: number) => setPosition({ key: resetKey, page: Math.max(1, Math.min(next, pages)) });
  return {
    page, pages, size, total: items.length,
    start: items.length ? (page - 1) * size + 1 : 0,
    end: Math.min(page * size, items.length),
    visible: items.slice((page - 1) * size, page * size),
    setPage,
  };
}

export function Pagination({ state }: { state: Omit<ReturnType<typeof usePagination>, 'visible'> }) {
  const numbers = Array.from(new Set([1, state.pages, ...Array.from({ length: 5 }, (_, i) => state.page - 2 + i)]))
    .filter(page => page >= 1 && page <= state.pages).sort((a, b) => a - b);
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

export function Table({ headers, children, empty, paginate = false, pageSize = 6 }: { headers: string[]; children: ReactNode; empty?: boolean; paginate?: boolean; pageSize?: number }) {
  const allRows = Children.toArray(children);
  const isTotal = (row: ReactNode) => isValidElement<{ className?: string }>(row) && row.props.className?.split(' ').includes('ft-total');
  const dataRows = allRows.filter(row => !isTotal(row));
  const totals = allRows.filter(isTotal);
  const pagination = usePagination(dataRows, dataRows.map(row => isValidElement(row) ? row.key : '').join('|'), pageSize);
  const labeledRows = Children.map(paginate ? [...pagination.visible, ...totals] : allRows, (row) => {
    if (!isValidElement<{ children?: ReactNode }>(row) || row.type !== 'tr') return row;
    let column = 0;
    const cells = Children.map(row.props.children, (cell) => {
      if (!isValidElement<{ colSpan?: number; 'data-label'?: string }>(cell) || cell.type !== 'td') return cell;
      const label = cell.props.colSpan ? '' : headers[column];
      column += cell.props.colSpan ?? 1;
      return cloneElement(cell, { 'data-label': label });
    });
    return cloneElement(row, {}, cells);
  });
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

export function Status({ value }: { value: string }) {
  const tone = ['Đã hủy', 'Đã khóa', 'Chờ thanh toán', 'Chờ hoàn tiền', 'Hoàn tiền cần đối soát', 'Đã thanh toán sau khi hủy'].includes(value) ? 'warn' : 'active';
  return <span className={`ft-status ${tone}`}><span />{value}</span>;
}

type FormPanelProps = { title: string; onClose: () => void; children: ReactNode };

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

export function Modal({ title, onClose, children }: FormPanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('input:enabled, select:enabled, textarea:enabled')?.focus();
  }, []);
  return <dialog ref={ref} className="ft-modal ft-dialog" aria-label={title} onCancel={onClose}>
    <div className="ft-modal-header"><h2>{title}</h2><button type="button" className="ft-modal-close" onClick={onClose} aria-label="Đóng">×</button></div>
    {children}
  </dialog>;
}
