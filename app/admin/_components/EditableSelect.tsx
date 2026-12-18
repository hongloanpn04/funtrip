'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { normalizeCity } from '../_lib/cities';

interface EditableSelectProps {
  name: string;                      // tên trường khi gửi form
  label: string;
  value: string;                     // giá trị đang nhập/chọn
  options: string[];                 // danh sách gợi ý
  onChange: (value: string) => void;
}

// Ô nhập có danh sách gợi ý: vừa gõ tự do được, vừa chọn được từ danh sách (dùng cho loại phụ thu).
export default function EditableSelect({ name, label, value, options, onChange }: EditableSelectProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);   // danh sách đang mở
  const [query, setQuery] = useState('');    // chữ đang gõ để lọc ('' = hiện tất cả)
  const [active, setActive] = useState(0);   // vị trí dòng đang được chọn bằng bàn phím

  // ===== Lọc danh sách =====

  // Giữ lại các lựa chọn chứa chữ đang gõ, so sánh không dấu.
  const search = normalizeCity(query);
  const filtered: string[] = [];
  for (const option of options) {
    if (normalizeCity(option).includes(search)) {
      filtered.push(option);
    }
  }

  // Vị trí dòng đang chọn, giới hạn trong danh sách đã lọc (danh sách rỗng thì là 0).
  const lastIndex = Math.max(0, filtered.length - 1);
  const index = Math.min(active, lastIndex);

  // ===== Chọn / mở / đóng =====

  // Chọn một lựa chọn: gửi giá trị ra ngoài và đóng danh sách.
  function choose(option: string) {
    onChange(option);
    setOpen(false);
  }

  // Mở danh sách đầy đủ (chưa lọc), chọn sẵn dòng đầu tiên.
  function openFullList() {
    setQuery('');
    setActive(0);
    setOpen(true);
  }

  // Bấm chuột ra ngoài ô thì đóng danh sách.
  useEffect(() => {
    function close(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  // Cuộn để dòng đang chọn luôn nhìn thấy được.
  useEffect(() => {
    if (open) {
      document.getElementById(`${id}-${index}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [open, index, id, query]);

  // ===== Xử lý sự kiện của ô nhập =====

  function handleFocus() {
    openFullList();
  }

  // Rời ô nhập sang chỗ khác (không phải trong khung chọn) thì đóng danh sách.
  function handleBlur(event: FocusEvent<HTMLInputElement>) {
    if (!root.current?.contains(event.relatedTarget as Node)) {
      setOpen(false);
    }
  }

  // Gõ chữ: cập nhật giá trị và lọc danh sách theo chữ vừa gõ.
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange(event.target.value);
    setQuery(event.target.value);
    setActive(0);
    setOpen(true);
  }

  // Bàn phím: mũi tên lên/xuống để di chuyển, Enter để chọn, Escape/Tab để đóng.
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openFullList();
      } else {
        let step = -1;
        if (event.key === 'ArrowDown') {
          step = 1;
        }
        // Không vượt quá dòng đầu và dòng cuối.
        setActive(current => Math.max(0, Math.min(filtered.length - 1, current + step)));
      }
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      // Có kết quả thì chọn dòng đang sáng; không có thì chỉ đóng danh sách, giữ chữ đã gõ.
      if (filtered.length) {
        choose(filtered[index]);
      } else {
        setOpen(false);
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation(); // không để Escape đóng luôn hộp thoại bên ngoài
      setOpen(false);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  // ===== Nút mũi tên và các dòng trong danh sách =====

  // Không cho nút/dòng lấy mất focus khi nhấn chuột, để ô nhập không bị blur trước khi click.
  function keepInputFocus(event: MouseEvent) {
    event.preventDefault();
  }

  // Nút mũi tên: đang mở thì đóng, đang đóng thì focus ô nhập và mở danh sách đầy đủ.
  function handleToggleClick() {
    if (open) {
      setOpen(false);
    } else {
      input.current?.focus();
      openFullList();
    }
  }

  // Dòng đang chọn bằng bàn phím (cho trình đọc màn hình).
  let activeDescendant: string | undefined = undefined;
  if (open && filtered.length) {
    activeDescendant = `${id}-${index}`;
  }

  return <div className="ft-city-picker" ref={root}>
    <div className="ft-city-input">
      <input ref={input} name={name} aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id}
        aria-activedescendant={activeDescendant} required autoComplete="off"
        placeholder="Chọn hoặc nhập loại phụ thu..." value={value}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChange={handleChange}
        onKeyDown={handleKeyDown} />
      <button type="button" tabIndex={-1} aria-label={`Mở danh sách ${label.toLowerCase()}`} onMouseDown={keepInputFocus}
        onClick={handleToggleClick}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </div>
    {open && <div className="ft-city-dropdown">
      <ul id={id} role="listbox" aria-label={`Danh sách ${label.toLowerCase()}`}>
        {filtered.map((option, i) => <li key={option} id={`${id}-${i}`} role="option" aria-selected={option === value} data-active={i === index}
          onMouseDown={keepInputFocus} onClick={() => choose(option)}>{option}</li>)}
      </ul>
    </div>}
  </div>;
}
