'use client';

import { useId, useState } from 'react';
import { refundBanks } from '@/lib/refund-banks';

const searchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, '');

// Keep the submitted bank BIN unchanged; the extra input only filters the bank list.
export default function BankSelect({ disabled = false, className }: { disabled?: boolean; className?: string }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [bin, setBin] = useState('');
  const keyword = searchKey(query);
  const banks = refundBanks.filter(bank => searchKey(bank.name + ' ' + bank.code + ' ' + bank.bin).includes(keyword));
  return <div className={className} style={{ display: 'grid', gap: 7, minWidth: 0 }}>
    <label htmlFor={id}><span>Ngân hàng nhận</span></label>
    <input type="search" aria-label="Tìm ngân hàng nhận" placeholder="Nhập tên hoặc mã ngân hàng" autoComplete="off" value={query} disabled={disabled} onChange={event => {
      setQuery(event.target.value);
      setBin('');
    }} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}/>
    <select id={id} name="bankBin" required disabled={disabled} value={bin} onChange={event => setBin(event.target.value)}>
      <option value="">{banks.length ? 'Chọn ngân hàng' : 'Không tìm thấy ngân hàng'}</option>
      {banks.map(bank => <option key={bank.bin} value={bank.bin}>{bank.name}</option>)}
    </select>
    {!banks.length && <small role="status">Không tìm thấy ngân hàng. Vui lòng thử tên hoặc mã khác.</small>}
  </div>;
}
