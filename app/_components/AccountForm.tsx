"use client";
import BrandLogo from './BrandLogo';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useState,useRef,useEffect,type FormEvent,type ReactNode} from 'react';

// Ba kiểu form tài khoản.
type AccountMode = 'login' | 'register' | 'reset';

const titles={login:'Đăng nhập',register:'Đăng ký',reset:'Quên mật khẩu'};

// Trang cần quay lại sau khi đăng nhập (?next=...). Chỉ nhận đường dẫn trong trang web này
// (bắt đầu bằng '/', không phải '//' và không có '\') để tránh bị chuyển sang trang lạ.
function safeNextPath(next: string | null) {
  if (next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) {
    return next;
  }
  return null;
}

// Form đăng nhập / đăng ký / gửi yêu cầu quên mật khẩu.
export default function AccountForm({mode}:{mode:AccountMode}) {
  const [showPassword,setShowPassword]=useState(false);
  const router=useRouter();
  const [message,setMessage]=useState('');
  const [phoneRegistered,setPhoneRegistered]=useState(false);
  const [busy,setBusy]=useState(false);
  const pending=useRef(false); // đang gửi, chặn bấm 2 lần
  const [registration,setRegistration]=useState<{challengeId:string;email:string;expiresAt:string}|null>(null);
  const [resendAt,setResendAt]=useState(0);
  const [resendSeconds,setResendSeconds]=useState(0);
  useEffect(()=>{
    if(!registration)return;
    const update=()=>setResendSeconds(Math.max(0,Math.ceil((resendAt-Date.now())/1000)));
    update();const timer=setInterval(update,1000);
    return ()=>clearInterval(timer);
  },[registration,resendAt]);

  async function resend(){
    if(!registration||pending.current)return;
    pending.current=true;setBusy(true);setMessage('');setPhoneRegistered(false);
    try{
      const response=await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'resend',challengeId:registration.challengeId})});
      const result=await response.json();if(!response.ok){setPhoneRegistered(result.code==='PHONE_REGISTERED');throw new Error(result.message);}
      setRegistration(result);setResendAt(Date.now()+result.resendAfterSeconds*1000);setMessage(result.message);
    }catch(error){setMessage(error instanceof Error?error.message:'Không thể kết nối máy chủ.');}
    finally{pending.current=false;setBusy(false);}
  }

  // Gửi form lên /api/auth/<mode>. Thành công: quên mật khẩu thì hiện thông báo; đăng nhập/đăng ký thì chuyển trang.
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current)return;
    const form=new FormData(event.currentTarget);
    const body=Object.fromEntries(form);
    if(mode==='register'&&!registration&&body.password!==body.confirmation){
      setMessage('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    pending.current=true;
    setBusy(true);
    setMessage('');
    setPhoneRegistered(false);
    try{
      const payload=mode==='register'&&registration?{action:'confirm',challengeId:registration.challengeId,code:body.code}:body;
      const response=await fetch('/api/auth/'+(mode==='reset'?'reset':mode),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const result=await response.json();
      if(!response.ok){setPhoneRegistered(result.code==='PHONE_REGISTERED');throw new Error(result.message);}
      if(mode==='register'&&response.status===202){
        setRegistration(result);setResendAt(Date.now()+result.resendAfterSeconds*1000);setMessage(result.message);
      }else if(mode==='reset'){
        setMessage(result.message);
      }else{
        // Về trang được yêu cầu (?next=), không có thì quản trị viên vào /admin, khách hàng về trang chủ.
        let target=safeNextPath(new URLSearchParams(window.location.search).get('next'));
        if(!target){
          target=result.role==='Quản trị viên'?'/admin':'/';
        }
        router.replace(target);
        router.refresh();
      }
    }catch(e){
      setMessage(e instanceof Error?e.message:'Không thể kết nối máy chủ.');
    }finally{
      pending.current=false;
      setBusy(false);
    }
  }

  // Ô mật khẩu: đăng nhập có nút hiện/ẩn mật khẩu; đăng ký là ô thường; quên mật khẩu không có.
  let passwordField: ReactNode = false;
  if(mode==='login'){
    passwordField=<div style={{display:'grid',gap:8}}>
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
 </div>;
  }else if(mode==='register'){
    passwordField=<label>Mật khẩu<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label>;
  }

  let buttonText=titles[mode];
  if(busy){
    buttonText='Đang xử lý...';
  }else if(mode==='reset'){
    buttonText='Gửi yêu cầu';
  }else if(mode==='register'){
    buttonText=registration?'Xác nhận và tạo tài khoản':'Gửi mã OTP';
  }

  return <main className="account-screen"><section className="account-card"><Link className="account-brand" href="/" aria-label="Funtrip — Trang chủ"><BrandLogo/></Link><h1>{titles[mode]}</h1>
 {mode==='reset'&&<p>Gửi yêu cầu để quản trị viên hỗ trợ đặt lại mật khẩu.</p>}
 <form method="post" onSubmit={submit}>
 <fieldset disabled={busy||!!registration} hidden={!!registration} style={{border:0,padding:0,margin:0,minWidth:0,display:registration?'none':'grid',gap:16}}>
 {mode==='login'&&<label>Tên đăng nhập, email hoặc số điện thoại<input name="username" autoComplete="username" maxLength={50} required/></label>}
 {mode==='register'&&<><label>Họ và tên<input name="name" autoComplete="name" required/></label><label>Số điện thoại<input name="phone" type="tel" pattern="0[0-9]{9}" autoComplete="tel" required/></label></>}
 {mode!=='login'&&<label>Email<input name="email" type="email" autoComplete="email" required/></label>}
 {passwordField}
 {mode==='register'&&<label>Nhập lại mật khẩu<input name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label>}
 </fieldset>
 {registration&&<>
 <p>Nhập OTP đã gửi đến <strong>{registration.email}</strong> để xác nhận đăng ký. Mã có hiệu lực 5 phút.</p>
 <label>Mã OTP<input key={registration.challengeId} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} placeholder="Nhập 6 chữ số" required autoFocus disabled={busy}/></label>
 </>}
 <button className="account-button" disabled={busy}>{buttonText}</button>{message&&<p role={mode==='login'?'alert':'status'} style={mode==='login'?{color:'#dc2626'}:undefined}>{message}</p>}
 {phoneRegistered&&<Link className="account-button" href="/login">Quay lại đăng nhập</Link>}
 {registration&&<>
 <button type="button" disabled={busy||resendSeconds>0} onClick={resend}>{resendSeconds>0?`Gửi lại OTP sau ${resendSeconds}s`:'Gửi lại OTP'}</button>
 <button type="button" disabled={busy} onClick={()=>{setRegistration(null);setMessage('');setPhoneRegistered(false);}}>Chỉnh sửa thông tin đăng ký</button>
 </>}
 </form><nav aria-label="Tài khoản">{mode==='login'?<><Link href="/forgot-password">Quên mật khẩu?</Link><Link href="/register">Đăng ký</Link></>:<Link href="/login">Quay lại đăng nhập</Link>}</nav></section></main>;
}
