'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {cityOptions,cityAliases,normalizeCity} from '../_lib/cities';

export default function CityCombobox({value,onChange,label,existing=[]}:{value:string;onChange:(value:string)=>void;label:string;existing?:string[]}) {
 const id=useId(),root=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0);
 const options=Array.from(new Set([...cityOptions,...existing.filter(Boolean)]));
 const search=normalizeCity(query);
 const filtered=options.filter(city=>[city,...(cityAliases[city]??[])].some(name=>normalizeCity(name).includes(search)));
 const index=Math.min(active,Math.max(0,filtered.length-1));
 function choose(city:string){onChange(city);setOpen(false);setQuery('');input.current?.focus();}
 useEffect(()=>{const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[]);
 useEffect(()=>{if(open)document.getElementById(id+'-'+index)?.scrollIntoView({block:'nearest'});},[open,index,id,query]);
 return <div className="ft-city-picker" ref={root}>
  <div className="ft-city-input">
   <input ref={input} role="combobox" aria-label={label} aria-autocomplete="list" aria-expanded={open} aria-controls={id} aria-activedescendant={open&&filtered.length?id+'-'+index:undefined} autoComplete="off" placeholder="Chọn hoặc tìm thành phố..." value={value}
    onFocus={()=>{setQuery('');setActive(0);setOpen(true);}}
    onBlur={event=>{if(!root.current?.contains(event.relatedTarget as Node))setOpen(false);}}
    onChange={event=>{onChange(event.target.value);setQuery(event.target.value);setActive(0);setOpen(true);}}
    onKeyDown={event=>{
     if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!open){setQuery('');setOpen(true);setActive(0);}else setActive(n=>Math.max(0,Math.min(filtered.length-1,n+(event.key==='ArrowDown'?1:-1))));}
     else if(event.key==='Enter'&&open&&filtered.length){event.preventDefault();choose(filtered[index]);}
     else if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false);}
     else if(event.key==='Tab')setOpen(false);
    }}/>
   <button type="button" tabIndex={-1} aria-label={'Mở danh sách '+label.toLowerCase()} onMouseDown={event=>event.preventDefault()} onClick={()=>{if(open){setOpen(false);}else{input.current?.focus();setQuery('');setActive(0);setOpen(true);}}}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
   </button>
  </div>
  {open&&<div className="ft-city-dropdown">
   <div className="ft-city-caption">{filtered.length ? 'Chọn thành phố / đô thị' : 'Không tìm thấy trong danh sách. Bạn có thể nhập địa điểm khác.'}</div>
   <ul id={id} role="listbox" aria-label={'Danh sách '+label.toLowerCase()}>
    {filtered.map((city,i)=><li key={city} id={id+'-'+i} role="option" aria-selected={city===value} data-active={i===index} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(city)}>{city}{city===value&&<span aria-hidden="true">✓</span>}</li>)}
   </ul>
  </div>}
 </div>;
}
