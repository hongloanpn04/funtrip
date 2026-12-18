'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

// Form đổi mật khẩu của tài khoản đang đăng nhập.
export default function PasswordForm(){
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);

  // Kiểm tra mật khẩu nhập lại rồi gửi lên server; đổi thành công thì xóa trắng form.
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    if(values.password!==values.confirmation){
      setMessage('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setBusy(true);
    try{
      const r=await fetch('/api/auth/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});
      const data=await r.json();
      setMessage(data.message);
      if(r.ok)form.reset();
    }catch{
      setMessage('Không thể kết nối.');
    }finally{
      setBusy(false);
    }
  }

  return <main className="account-screen"><section className="account-card"><h1>Đổi mật khẩu</h1><form onSubmit={submit}><label>Mật khẩu hiện tại<input name="currentPassword" type="password" autoComplete="current-password" required/></label><label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label><label>Nhập lại mật khẩu mới<input name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label><button disabled={busy} className="account-button">Lưu mật khẩu</button></form>{message&&<p role="status">{message}</p>}<Link href="/login">Quay lại đăng nhập</Link></section></main>;
}
