'use client';
import {useEffect,useId,useRef,useState,type ChangeEvent,type FocusEvent,type KeyboardEvent,type MouseEvent} from 'react';
import {cityOptions,cityAliases,normalizeCity} from '../_lib/cities';

interface CityComboboxProps {
  value: string;                     // tên bến xe đang nhập/chọn
  onChange: (value: string) => void;
  label: string;
  existing?: string[];               // các địa điểm đã dùng trong tuyến, thêm vào danh sách gợi ý
}

// Ô nhập điểm đi/điểm đến: vừa gõ tự do được, vừa chọn được từ danh sách bến xe.
export default function CityCombobox({value,onChange,label,existing=[]}:CityComboboxProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);     // danh sách đang mở
  const [query, setQuery] = useState('');      // chữ đang gõ để lọc ('' = hiện tất cả)
  const [active, setActive] = useState(0);     // vị trí dòng đang được chọn bằng bàn phím

  // ===== Lọc danh sách =====

  // Gộp bến xe có sẵn với địa điểm đã dùng: bỏ giá trị rỗng, bỏ trùng, giữ nguyên thứ tự.
  const options: string[] = [];
  for (const city of [...cityOptions, ...existing]) {
    if (city && !options.includes(city)) {
      options.push(city);
    }
  }

  // Giữ lại bến xe có tên (hoặc tên gọi khác) chứa chữ đang gõ, so sánh không dấu.
  const search = normalizeCity(query);
  const filtered: string[] = [];
  for (const city of options) {
    const names = [city, ...(cityAliases[city] ?? [])];
    for (const name of names) {
      if (normalizeCity(name).includes(search)) {
        filtered.push(city);
        break;
      }
    }
  }

  // Vị trí dòng đang chọn, giới hạn trong danh sách đã lọc (danh sách rỗng thì là 0).
  const lastIndex = Math.max(0, filtered.length - 1);
  const index = Math.min(active, lastIndex);

  // ===== Chọn / mở / đóng =====

  // Chọn một bến xe: gửi giá trị ra ngoài, đóng danh sách, giữ con trỏ trong ô nhập.
  function choose(city: string) {
    onChange(city);
    setOpen(false);
    setQuery('');
    input.current?.focus();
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
      document.getElementById(id + '-' + index)?.scrollIntoView({block: 'nearest'});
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
        setQuery('');
        setOpen(true);
        setActive(0);
      } else {
        let step = -1;
        if (event.key === 'ArrowDown') {
          step = 1;
        }
        // Không vượt quá dòng đầu và dòng cuối.
        setActive(n => Math.max(0, Math.min(filtered.length - 1, n + step)));
      }
    } else if (event.key === 'Enter' && open && filtered.length) {
      event.preventDefault();
      choose(filtered[index]);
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
    activeDescendant = id + '-' + index;
  }

  let caption = 'Không tìm thấy trong danh sách. Bạn có thể nhập địa điểm khác.';
  if (filtered.length) {
    caption = 'Chọn bến xe';
  }

  return <div className="ft-city-picker" ref={root}>
   <div className="ft-city-input">
    <input ref={input} role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={open} aria-controls={id} aria-activedescendant={activeDescendant} autoComplete="off" placeholder="Chọn hoặc tìm bến xe..." value={value}
     onFocus={handleFocus}
     onBlur={handleBlur}
     onChange={handleChange}
     onKeyDown={handleKeyDown}/>
    <button type="button" tabIndex={-1} aria-label={'Mở danh sách '+label.toLowerCase()} onMouseDown={keepInputFocus} onClick={handleToggleClick}>
     <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
   </div>
   {open&&<div className="ft-city-dropdown">
    <div className="ft-city-caption">{caption}</div>
    <ul id={id} role="listbox" aria-label={'Danh sách '+label.toLowerCase()}>
     {filtered.map((city,i)=><li key={city} id={id+'-'+i} role="option" aria-selected={city===value} data-active={i===index} onMouseDown={keepInputFocus} onClick={()=>choose(city)}>{city}{city===value&&<span aria-hidden="true">✓</span>}</li>)}
    </ul>
   </div>}
  </div>;
}
