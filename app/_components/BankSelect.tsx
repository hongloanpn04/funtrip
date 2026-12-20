'use client';

import { useId, useState } from 'react';
import { refundBanks } from '@/lib/refund-banks';
import SearchSuggestions from './SearchSuggestions';

// Keep the submitted bank BIN unchanged; the extra input only filters the bank list.
export default function BankSelect({ disabled = false, className }: { disabled?: boolean; className?: string }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [bin, setBin] = useState('');
  return <div className={className} style={{ display: 'grid', gap: 7, minWidth: 0 }}>
    <label htmlFor={id}><span>Ngân hàng nhận</span></label>
    <SearchSuggestions id={id} aria-label="Tìm ngân hàng nhận" placeholder="Nhập tên hoặc mã ngân hàng" value={query} disabled={disabled} required showOnFocus selectionValid={!!bin} options={refundBanks.map(bank=>({value:bank.bin,label:bank.name,description:bank.code+' · '+bank.bin}))} onChange={value => {
      setQuery(value);
      setBin('');
    }} onSelect={option=>{setQuery(option.label);setBin(option.value);}}/>
    <input type="hidden" name="bankBin" value={bin} disabled={disabled}/>
  </div>;
}
