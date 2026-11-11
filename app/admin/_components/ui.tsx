'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

export function Heading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <header className="ft-page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</header>;
}

export function Table({ headers, children, empty }: { headers: string[]; children: ReactNode; empty?: boolean }) {
  return <div className="ft-table-wrap" tabIndex={0} role="region" aria-label="Bảng dữ liệu">
    <table className="ft-table">
      <thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
      <tbody>{empty ? <tr><td colSpan={headers.length} className="ft-empty">Không tìm thấy dữ liệu.</td></tr> : children}</tbody>
    </table>
  </div>;
}

export function Status({ value }: { value: string }) {
  const tone = ['Đã hủy', 'Đã khóa', 'Chờ thanh toán'].includes(value) ? 'warn' : 'active';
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
