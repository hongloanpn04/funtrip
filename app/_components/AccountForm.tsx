"use client";
import BrandLogo from './BrandLogo';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useState,useRef,type FormEvent} from 'react';
const titles={login:'Đăng nhập',register:'Đăng ký',reset:'Quên mật khẩu'};
export default function AccountForm({mode}:{mode:keyof typeof titles}) {
 const [showPassword,setShowPassword]=useState(false);
 const router=useRouter(),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),pending=useRef(false);
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(pending.current)return;const form=new FormData(event.currentTarget),body=Object.fromEntries(form);
 if(mode==='register'&&body.password!==body.confirmation){setMessage('Mật khẩu nhập lại chưa khớp.');return;}
 pending.current=true;setBusy(true);setMessage('');try{const response=await fetch('/api/auth/'+(mode==='reset'?'reset':mode),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.message);if(mode==='reset')setMessage(result.message);else {const next=new URLSearchParams(window.location.search).get('next');router.replace(next&&next.startsWith('/')&&!next.startsWith('//')&&!next.includes('\\')?next:result.role==='Quản trị viên'?'/admin':'/');router.refresh();}}catch(e){setMessage(e instanceof Error?e.message:'Không thể kết nối máy chủ.');}finally{pending.current=false;setBusy(false);}}
 return <main className="account-screen"><section className="account-card"><Link className="account-brand" href="/" aria-label="Funtrip — Trang chủ"><BrandLogo/></Link><h1>{titles[mode]}</h1>
 {mode==='reset'&&<p>Gửi yêu cầu để quản trị viên hỗ trợ đặt lại mật khẩu.</p>}
 <form method="post" onSubmit={submit}>
 {mode!=='reset'&&<label>{mode==='login'?'Tên đăng nhập, email hoặc số điện thoại':'Tên đăng nhập'}<input name="username" autoComplete="username" maxLength={50} required/></label>}
 {mode==='register'&&<><label>Họ và tên<input name="name" autoComplete="name" required/></label><label>Số điện thoại<input name="phone" type="tel" pattern="0[0-9]{9}" autoComplete="tel" required/></label></>}
 {mode!=='login'&&<label>Email<input name="email" type="email" autoComplete="email" required/></label>}
 {mode==='login' ? <div style={{display:'grid',gap:8}}>
   <label htmlFor="login-password">Mật khẩu</label>
   <div style={{position:'relative',width:'100%'}}>
     <input style={{paddingRight:52}} id="login-password" name="password" type={showPassword?'text':'password'} autoComplete="current-password" maxLength={128} required/>
     <button type="button" style={{position:'absolute',right:3,top:2,bottom:2,width:42,minHeight:0,padding:0,border:0,borderRadius:6,display:'grid',placeItems:'center',background:'transparent',color:'#637695',cursor:'pointer'}} aria-controls="login-password" aria-label={showPassword?'Ẩn mật khẩu':'Hiện mật khẩu'} aria-pressed={showPassword} onClick={()=>setShowPassword(value=>!value)}>
       <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
         <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/>
         <circle cx="12" cy="12" r="3"/>
         {showPassword&&<path d="m3 3 18 18"/>}
       </svg>
     </button>
   </div>
 </div> : mode==='register'&&<label>Mật khẩu<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label>}
 {mode==='register'&&<label>Nhập lại mật khẩu<input name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label>}
 <button className="account-button" disabled={busy}>{busy?'Đang xử lý...':mode==='reset'?'Gửi yêu cầu':titles[mode]}</button>{message&&<p role={mode==='login'?'alert':'status'} style={mode==='login'?{color:'#dc2626'}:undefined}>{message}</p>}
 </form><nav aria-label="Tài khoản">{mode==='login'?<><Link href="/forgot-password">Quên mật khẩu?</Link><Link href="/register">Đăng ký</Link></>:<Link href="/login">Quay lại đăng nhập</Link>}</nav></section></main>;
}
