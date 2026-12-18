'use client';
import Link from 'next/link';
import {useEffect,useRef,useState,type FocusEvent,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import styles from './CustomerAccountButton.module.css';

// Tài khoản đang đăng nhập (từ /api/auth/me).
interface Account {
  name: string;
  role?: string;
}

interface CustomerAccountButtonProps {
  className: string;   // class của liên kết "Đăng nhập/Đăng ký"
  children: ReactNode; // biểu tượng hiển thị kèm
}

// Lấy 2 chữ cái đầu của 2 từ cuối trong họ tên, ví dụ 'Nguyễn Văn An' -> 'VA'; không có tên thì 'KH'.
function initialsOf(name?: string) {
  if (!name) {
    return 'KH';
  }
  const words = name.trim().split(/\s+/).slice(-2);
  let letters = '';
  for (const word of words) {
    // Tên chỉ có khoảng trắng thì "từ" là chuỗi rỗng, không có chữ đầu.
    if (word) {
      letters += word[0];
    }
  }
  return letters.toUpperCase() || 'KH';
}

// Nút tài khoản trên thanh đầu trang: chưa đăng nhập thì hiện "Đăng nhập/Đăng ký",
// đã đăng nhập thì hiện tên và menu (thông tin cá nhân, đổi mật khẩu, đăng xuất).
export default function CustomerAccountButton({className,children}:CustomerAccountButtonProps){
  const router=useRouter();
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [user,setUser]=useState<Account|null>(null);
  const [loaded,setLoaded]=useState(false); // đã kiểm tra đăng nhập xong
  const [open,setOpen]=useState(false);     // menu đang mở
  const [busy,setBusy]=useState(false);     // đang đăng xuất
  const [error,setError]=useState('');

  // Kiểm tra đăng nhập khi mở trang, khi quay lại cửa sổ và khi thông tin cá nhân vừa được cập nhật.
  useEffect(()=>{
    const controller=new AbortController();
    async function refresh(){
      try{
        const response=await fetch('/api/auth/me',{cache:'no-store',signal:controller.signal});
        if(!response.ok)throw Error('Không thể kiểm tra đăng nhập.');
        const data=await response.json();
        setUser(data.user);
        setLoaded(true);
      }catch(e){
        if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không thể kiểm tra đăng nhập.');
      }
    }
    void refresh();
    window.addEventListener('focus',refresh);
    window.addEventListener('funtrip:profile-updated',refresh);
    return()=>{
      controller.abort();
      window.removeEventListener('focus',refresh);
      window.removeEventListener('funtrip:profile-updated',refresh);
    };
  },[]);

  // Khi menu mở: bấm ra ngoài thì đóng; nhấn Escape thì đóng và trả focus về nút.
  useEffect(()=>{
    function outside(event:PointerEvent){
      if(!root.current?.contains(event.target as Node))setOpen(false);
    }
    function escape(event:KeyboardEvent){
      if(event.key==='Escape'){
        setOpen(false);
        trigger.current?.focus();
      }
    }
    if(open){
      document.addEventListener('pointerdown',outside);
      document.addEventListener('keydown',escape);
    }
    return()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape);
    };
  },[open]);

  // Đăng xuất rồi về trang đăng nhập.
  async function logout(){
    setBusy(true);
    setError('');
    try{
      const response=await fetch('/api/auth/logout',{method:'POST'});
      if(!response.ok)throw Error('Không thể đăng xuất. Vui lòng thử lại.');
      setUser(null);
      setOpen(false);
      router.replace('/login');
      router.refresh();
    }catch(e){
      setError(e instanceof Error?e.message:'Không thể đăng xuất.');
    }finally{
      setBusy(false);
    }
  }

  // Focus rời khỏi khu vực nút + menu thì đóng menu.
  function handleBlur(event:FocusEvent<HTMLDivElement>){
    if(!event.currentTarget.contains(event.relatedTarget as Node))setOpen(false);
  }

  function closeMenu(){
    setOpen(false);
  }

  const initials=initialsOf(user?.name);

  let accountLabel='Đang kiểm tra tài khoản';
  if(user){
    accountLabel='Tài khoản '+user.name;
  }

  return <div ref={root} className={styles.account} onBlur={handleBlur}>{loaded&&!user?<Link href="/login" className={className}>{children}Đăng nhập/Đăng ký</Link>:<button ref={trigger} type="button" className={styles.profile} disabled={!loaded} aria-label={accountLabel} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><span className={styles.avatar} aria-hidden="true">{loaded?initials:children}</span>{user&&<><span className={styles.profileText}><strong>{user.role==='Quản trị viên'?'Quản trị viên':'Khách hàng'}</strong><span className={styles.name}>{user.name}</span></span><span className={styles.caret} aria-hidden="true">{open?'▴':'▾'}</span></>}</button>}{open&&user&&<div className={styles.dropdown}>{user.role!=='Quản trị viên'&&<Link prefetch={false} href="/thong-tin-ca-nhan" className={styles.action} onClick={closeMenu}>Thông tin cá nhân</Link>}<Link href="/account" className={styles.action} onClick={closeMenu}>Đổi mật khẩu</Link><button type="button" className={styles.action} disabled={busy} onClick={logout}>{busy?'Đang đăng xuất...':'Đăng xuất'}</button></div>}{error&&<span role="alert" className={styles.error}>{error}</span>}</div>;
}
