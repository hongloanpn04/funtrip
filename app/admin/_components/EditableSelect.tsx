'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { normalizeCity } from '../_lib/cities';

export default function EditableSelect({ name, label, value, options, onChange }: {
  name: string; label: string; value: string; options: string[]; onChange: (value: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const filtered = options.filter(option => normalizeCity(option).includes(normalizeCity(query)));
  const index = Math.min(active, Math.max(0, filtered.length - 1));
  const choose = (option: string) => { onChange(option); setOpen(false); };

  useEffect(() => {
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  useEffect(() => {
    if (open) document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, index, id, query]);

  return <div className="ft-city-picker" ref={root}>
    <div className="ft-city-input">
      <input ref={input} name={name} aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id}
        aria-activedescendant={open && filtered.length ? `${id}-${index}` : undefined} required autoComplete="off"
        placeholder="Chọn hoặc nhập loại phụ thu..." value={value}
        onFocus={() => { setQuery(''); setActive(0); setOpen(true); }}
        onBlur={event => { if (!root.current?.contains(event.relatedTarget as Node)) setOpen(false); }}
        onChange={event => { onChange(event.target.value); setQuery(event.target.value); setActive(0); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) { setQuery(''); setActive(0); setOpen(true); }
            else setActive(current => Math.max(0, Math.min(filtered.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter' && open) {
            event.preventDefault();
            if (filtered.length) choose(filtered[index]); else setOpen(false);
          } else if (event.key === 'Escape' && open) {
            event.preventDefault(); event.stopPropagation(); setOpen(false);
          } else if (event.key === 'Tab') setOpen(false);
        }} />
      <button type="button" tabIndex={-1} aria-label={`Mở danh sách ${label.toLowerCase()}`} onMouseDown={event => event.preventDefault()}
        onClick={() => { if (open) setOpen(false); else { input.current?.focus(); setQuery(''); setActive(0); setOpen(true); } }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </div>
    {open && <div className="ft-city-dropdown">
      <ul id={id} role="listbox" aria-label={`Danh sách ${label.toLowerCase()}`}>
        {filtered.map((option, i) => <li key={option} id={`${id}-${i}`} role="option" aria-selected={option === value} data-active={i === index}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>{option}</li>)}
      </ul>
    </div>}
  </div>;
}
