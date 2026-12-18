'use client';
import {useEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from 'react';
import styles from './AvailableDatePicker.module.css';

// Đổi 'YYYY-MM-DD' thành 'DD/MM/YYYY'.
function dateText(value:string){
  return value.split('-').reverse().join('/');
}

// Cộng/trừ tháng: monthShift('2026-12', 1) -> '2027-01'.
function monthShift(month:string,offset:number){
  const [year,number]=month.split('-').map(Number);
  return new Date(Date.UTC(year,number-1+offset,1)).toISOString().slice(0,7);
}

interface AvailableDatePickerProps {
  label: string;
  value: string;                   // ngày đang chọn 'YYYY-MM-DD'
  onChange: (value: string) => void;
  availableDates: string[];        // các ngày có chuyến đang mở
  minDate: string;                 // ngày nhỏ nhất được chọn
  disabled?: boolean;
  inline?: boolean;                // true = lịch hiện ngay trong trang thay vì nổi lên
}

const weekdays=['T2','T3','T4','T5','T6','T7','CN'];

// Ô chọn ngày dạng lịch tháng: chỉ chọn được các ngày có chuyến đang mở.
export default function AvailableDatePicker({label,value,onChange,availableDates,minDate,disabled=false,inline=false}:AvailableDatePickerProps){
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const calendar=useRef<HTMLDivElement>(null);

  // Ngày được chọn: có chuyến, không trước minDate, bỏ trùng, sắp xếp tăng dần.
  const allowed:string[]=[];
  for(const day of availableDates){
    if(day>=minDate&&!allowed.includes(day)){
      allowed.push(day);
    }
  }
  allowed.sort();
  let selected='';
  if(allowed.includes(value)){
    selected=value;
  }

  // Tháng mở lịch mặc định: tháng của ngày đang chọn, hoặc ngày được chọn đầu tiên, hoặc minDate.
  function startMonth(){
    return (selected||allowed[0]||minDate).slice(0,7);
  }

  const [open,setOpen]=useState(false);
  const [month,setMonth]=useState(startMonth); // tháng đang xem 'YYYY-MM'

  // Thông tin lưới lịch của tháng đang xem (tuần bắt đầu từ thứ Hai).
  const [year,number]=month.split('-').map(Number);
  const offset=(new Date(Date.UTC(year,number-1,1)).getUTCDay()+6)%7; // số ô trống trước ngày 1
  const days=new Date(Date.UTC(year,number,0)).getUTCDate();          // số ngày trong tháng
  const cells=Math.ceil((offset+days)/7)*7;                           // tổng số ô (đủ các tuần)
  const maxMonth=(allowed.at(-1)||minDate).slice(0,7);
  const minMonth=minDate.slice(0,7);

  // Khi lịch mở: bấm ra ngoài thì đóng; focus vào ngày chọn được đầu tiên.
  useEffect(()=>{
    if(!open)return;
    function outside(event:PointerEvent){
      if(!root.current?.contains(event.target as Node))setOpen(false);
    }
    document.addEventListener('pointerdown',outside);
    const focus=setTimeout(()=>calendar.current?.querySelector<HTMLButtonElement>('[data-day]:not(:disabled)')?.focus(),0);
    return()=>{
      clearTimeout(focus);
      document.removeEventListener('pointerdown',outside);
    };
  },[open]);

  function closeCalendar(){
    setOpen(false);
    trigger.current?.focus();
  }

  // Escape đóng lịch và trả focus về nút chọn ngày.
  function handleKeyDown(event:KeyboardEvent<HTMLDivElement>){
    if(open&&event.key==='Escape'){
      event.preventDefault();
      event.stopPropagation();
      closeCalendar();
    }
  }

  // Bấm nút chọn ngày: mở lịch ở tháng mặc định, hoặc đóng lịch.
  function toggleCalendar(){
    if(!open)setMonth(startMonth());
    setOpen(!open);
  }

  function chooseDate(date:string){
    onChange(date);
    closeCalendar();
  }

  // Các ô trong lưới lịch: ô trống trước/sau tháng, và nút cho từng ngày.
  const dayCells:ReactNode[]=[];
  for(let index=0;index<cells;index++){
    const day=index-offset+1;
    if(day<1||day>days){
      dayCells.push(<span key={index}/>);
      continue;
    }
    const date=month+'-'+String(day).padStart(2,'0');
    const enabled=date>=minDate&&allowed.includes(date);
    let title:string|undefined=undefined;
    if(date<minDate){
      title='Ngày đã qua';
    }else if(!enabled){
      title='Không có chuyến đang mở phù hợp';
    }
    dayCells.push(<button key={date} type="button" data-day={date} aria-label={dateText(date)} aria-pressed={selected===date} disabled={!enabled} title={title} onClick={()=>chooseDate(date)}>{day}</button>);
  }

  return <div ref={root} className={styles.root} onKeyDown={handleKeyDown}>
    <button ref={trigger} type="button" className={styles.trigger} aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={toggleCalendar}><span>{selected?dateText(selected):'Chọn ngày'}</span><svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 5h14v15H5zM8 3v4m8-4v4M5 10h14"/></svg></button>
    {open&&<div id={id} ref={calendar} role="dialog" aria-label={'Lịch '+label.toLowerCase()} className={inline?styles.inline:styles.popup}>
      <div className={styles.header}><button type="button" aria-label="Tháng trước" disabled={month<=minMonth} onClick={()=>setMonth(monthShift(month,-1))}>‹</button><strong>Tháng {number}/{year}</strong><button type="button" aria-label="Tháng sau" disabled={month>=maxMonth} onClick={()=>setMonth(monthShift(month,1))}>›</button></div>
      <div className={styles.weekdays}>{weekdays.map(day=><span key={day}>{day}</span>)}</div>
      <div className={styles.days}>{dayCells}</div>
      <p>Ngày có chuyến đang mở mới chọn được.</p>
      {!allowed.length&&<p role="status">Không có ngày phù hợp. Vui lòng đổi tuyến hoặc số vé.</p>}
      <button type="button" className={styles.close} onClick={closeCalendar}>Đóng lịch</button>
    </div>}
  </div>;
}
