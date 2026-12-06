'use client';
import {useEffect,useId,useRef,useState} from 'react';
import styles from './AvailableDatePicker.module.css';

const dateText=(value:string)=>value.split('-').reverse().join('/');
const monthShift=(month:string,offset:number)=>{const [year,number]=month.split('-').map(Number);return new Date(Date.UTC(year,number-1+offset,1)).toISOString().slice(0,7);};

export default function AvailableDatePicker({label,value,onChange,availableDates,minDate,disabled=false,inline=false}:{label:string;value:string;onChange:(value:string)=>void;availableDates:string[];minDate:string;disabled?:boolean;inline?:boolean}){
  const id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),calendar=useRef<HTMLDivElement>(null);
  const allowed=[...new Set(availableDates.filter(day=>day>=minDate))].sort(),selected=allowed.includes(value)?value:'';
  const [open,setOpen]=useState(false),[month,setMonth]=useState(()=>(selected||allowed[0]||minDate).slice(0,7));
  const [year,number]=month.split('-').map(Number),offset=(new Date(Date.UTC(year,number-1,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(year,number,0)).getUTCDate(),cells=Math.ceil((offset+days)/7)*7;
  const maxMonth=(allowed.at(-1)||minDate).slice(0,7),minMonth=minDate.slice(0,7);
  useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);const focus=setTimeout(()=>calendar.current?.querySelector<HTMLButtonElement>('[data-day]:not(:disabled)')?.focus(),0);return()=>{clearTimeout(focus);document.removeEventListener('pointerdown',outside);};},[open]);
  return <div ref={root} className={styles.root} onKeyDown={event=>{if(open&&event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();}}}>
    <button ref={trigger} type="button" className={styles.trigger} aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={()=>{if(!open)setMonth((selected||allowed[0]||minDate).slice(0,7));setOpen(!open);}}><span>{selected?dateText(selected):'Chọn ngày'}</span><svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 5h14v15H5zM8 3v4m8-4v4M5 10h14"/></svg></button>
    {open&&<div id={id} ref={calendar} role="dialog" aria-label={'Lịch '+label.toLowerCase()} className={inline?styles.inline:styles.popup}>
      <div className={styles.header}><button type="button" aria-label="Tháng trước" disabled={month<=minMonth} onClick={()=>setMonth(monthShift(month,-1))}>‹</button><strong>Tháng {number}/{year}</strong><button type="button" aria-label="Tháng sau" disabled={month>=maxMonth} onClick={()=>setMonth(monthShift(month,1))}>›</button></div>
      <div className={styles.weekdays}>{['T2','T3','T4','T5','T6','T7','CN'].map(day=><span key={day}>{day}</span>)}</div>
      <div className={styles.days}>{Array.from({length:cells},(_,index)=>{
        const day=index-offset+1;if(day<1||day>days)return <span key={index}/>;
        const date=month+'-'+String(day).padStart(2,'0'),enabled=date>=minDate&&allowed.includes(date);
        return <button key={date} type="button" data-day={date} aria-label={dateText(date)} aria-pressed={selected===date} disabled={!enabled} title={date<minDate?'Ngày đã qua':!enabled?'Không có chuyến đang mở phù hợp':undefined} onClick={()=>{onChange(date);setOpen(false);trigger.current?.focus();}}>{day}</button>;
      })}</div>
      <p>Ngày có chuyến đang mở mới chọn được.</p>
      {!allowed.length&&<p role="status">Không có ngày phù hợp. Vui lòng đổi tuyến hoặc số vé.</p>}
      <button type="button" className={styles.close} onClick={()=>{setOpen(false);trigger.current?.focus();}}>Đóng lịch</button>
    </div>}
  </div>;
}
