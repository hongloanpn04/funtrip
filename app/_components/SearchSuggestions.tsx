'use client';

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { matchesSearch } from '@/lib/search-suggestions';
import styles from './SearchSuggestions.module.css';

export type SearchOption = { value: string; label: string; description?: string; keywords?: string };
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onSelect' | 'list'> & {
  value: string;
  onChange: (value: string) => void;
  onSelect?: (option: SearchOption) => void;
  options: SearchOption[];
  selectionValid?: boolean;
  showOnFocus?: boolean;
};

export default function SearchSuggestions({ value, onChange, onSelect, options, selectionValid, showOnFocus = false, id: providedId, disabled, ...props }: Props) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = options.filter(option => matchesSearch([option.label,option.description,option.keywords,option.value].filter(Boolean).join(' '),value)).slice(0,30);
  const activeIndex = Math.min(active,Math.max(0,matches.length-1));
  const expanded = open && !disabled && (showOnFocus || !!value.trim());

  useEffect(() => {
    input.current?.setCustomValidity(selectionValid === false ? 'Vui lòng chọn ngân hàng từ danh sách gợi ý.' : '');
  }, [selectionValid,value]);
  useEffect(() => {
    if (expanded) list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex,expanded]);

  function choose(option: SearchOption) {
    if (onSelect) onSelect(option);
    else onChange(option.value);
    input.current?.focus();
    setOpen(false);
  }

  return <div className={styles.control} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <input {...props} id={id} ref={input} disabled={disabled} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={id+'-suggestions'} aria-activedescendant={expanded && matches[activeIndex] ? id+'-option-'+activeIndex : undefined} autoComplete="off" value={value}
      onFocus={() => { setActive(0); setOpen(true); }} onClick={() => setOpen(true)}
      onChange={event => { onChange(event.target.value); setActive(0); setOpen(true); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); setOpen(true);
          if (matches.length) setActive(index => expanded ? (Math.min(index,matches.length-1) + (event.key === 'ArrowDown' ? 1 : matches.length-1)) % matches.length : 0);
        } else if (event.key === 'Enter' && expanded) {
          event.preventDefault();
          if (matches[activeIndex]) choose(matches[activeIndex]);
        }
      }}/>
    {expanded && <ul ref={list} id={id+'-suggestions'} role="listbox" aria-label="Kết quả gợi ý" className={styles.suggestions}>
      {matches.length ? matches.map((option,index) => <li role="presentation" key={option.value}>
        <button type="button" tabIndex={-1} id={id+'-option-'+index} role="option" aria-selected={activeIndex===index} className={styles.option+(activeIndex===index?' '+styles.active:'')} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>choose(option)}>
          <strong>{option.label}</strong>{option.description&&<small>{option.description}</small>}
        </button>
      </li>) : <li role="option" aria-selected={false} aria-disabled="true" className={styles.empty}>Không tìm thấy kết quả phù hợp.</li>}
    </ul>}
  </div>;
}
