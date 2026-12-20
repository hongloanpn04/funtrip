'use client';

import { useEffect, useId, useState } from 'react';
import { refundBanks } from '@/lib/refund-banks';
import SearchSuggestions from './SearchSuggestions';

// Keep the submitted bank BIN unchanged; the extra input only filters the bank list.
export default function BankSelect({ disabled = false, className, onChange, onAvailabilityChange }: { disabled?: boolean; className?: string; onChange?: (bin: string) => void; onAvailabilityChange?: (available: boolean) => void }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [bin, setBin] = useState('');
  const [banks, setBanks] = useState<ReadonlyArray<{bin:string;code:string;name:string}>>(refundBanks);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/banks', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw Error('Bank directory unavailable');
      const data = await response.json();
      if (Array.isArray(data.banks) && data.banks.length) setBanks(data.banks);
      onAvailabilityChange?.(data.lookupAvailable === true);
    }).catch(() => { if (!controller.signal.aborted) onAvailabilityChange?.(false); });
    return () => controller.abort();
  }, [onAvailabilityChange]);
  return <div className={className} style={{ display: 'grid', gap: 7, minWidth: 0 }}>
    <label htmlFor={id}><span>Ngân hàng nhận</span></label>
    <SearchSuggestions id={id} aria-label="Tìm ngân hàng nhận" placeholder="Nhập tên hoặc mã ngân hàng" value={query} disabled={disabled} required showOnFocus selectionValid={!!bin} options={banks.map(bank=>({value:bank.bin,label:bank.name,description:bank.code+' · '+bank.bin}))} onChange={value => {
      setQuery(value);
      setBin('');
      onChange?.('');
    }} onSelect={option=>{setQuery(option.label);setBin(option.value);onChange?.(option.value);}}/>
    <input type="hidden" name="bankBin" value={bin} disabled={disabled}/>
  </div>;
}
