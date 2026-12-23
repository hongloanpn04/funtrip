'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import BrandLogo from './BrandLogo';
import OtpCountdown from './OtpCountdown';
import styles from './PasswordRecovery.module.css';

// Các bước: nhập thông tin tài khoản -> OTP -> mật khẩu mới.
type Step = 'email' | 'code' | 'password';

// Việc gửi lên server: send = gửi mã, verify = kiểm tra mã, confirm = lưu mật khẩu mới,
// manual = chưa cấu hình gửi email, gửi yêu cầu để quản trị viên hỗ trợ.
type Action = 'send' | 'verify' | 'confirm' | 'manual';

interface Titles {
  email: string;
  code: string;
  password: string;
}

const titles: Titles = { email: 'Quên mật khẩu', code: 'Xác nhận email', password: 'Đặt mật khẩu mới' };

// Chọn việc cần làm theo bước hiện tại. Không có event (bấm "Gửi mã mới") thì luôn gửi lại mã.
function actionFor(configured: boolean | undefined, hasEvent: boolean, step: Step): Action {
  if (configured === false) {
    return 'manual';
  }
  if (!hasEvent || step === 'email') {
    return 'send';
  }
  if (step === 'code') {
    return 'verify';
  }
  return 'confirm';
}

// Trang khôi phục mật khẩu qua mã gửi email.
export default function PasswordRecovery({ admin = false }: { admin?: boolean }) {
  const audience = admin ? 'admin' : 'customer';
  const router = useRouter();
  const [configured, setConfigured] = useState<boolean>(); // server đã cấu hình gửi email chưa (undefined = đang tải)
  const [configurationAttempt, setConfigurationAttempt] = useState(0);
  const [email, setEmail] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [step, setStep] = useState<Step>('email');
  const [resetToken, setResetToken] = useState(''); // mã server trả về sau khi xác nhận đúng mã email
  const [codeExpiresAt, setCodeExpiresAt] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false); // đang gửi, chặn bấm 2 lần
  const formRef = useRef<HTMLFormElement>(null);

  // Hỏi server đã cấu hình gửi email chưa (bấm "Tải lại" thì hỏi lại).
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/recovery', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Không thể tải chức năng khôi phục mật khẩu.');
      const data = await response.json();
      const saved = window.sessionStorage.getItem('funtrip:recovery-login:' + audience) ?? '';
      setLoginIdentifier(admin || /^0[0-9]{9}$/.test(saved) ? saved : '');
      setConfigured(data.configured);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.');
    });
    return () => controller.abort();
  }, [configurationAttempt, audience, admin]);

  // Sang bước mới thì đưa con trỏ vào ô nhập đầu tiên.
  useEffect(() => {
    if (step === 'code' || step === 'password') formRef.current?.querySelector('input')?.focus();
  }, [step]);

  // Quay lại bước nhập email.
  function changeEmail() {
    if (pending.current) return;
    setStep('email');
    setResetToken('');
    setMessage('');
    setError('');
  }

  // Gửi form của bước hiện tại (hoặc gửi lại mã khi không có event).
  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (pending.current) return;
    // Dữ liệu các ô trong form (tên ô -> giá trị).
    let fields: { [key: string]: FormDataEntryValue } = {};
    if (event) {
      fields = Object.fromEntries(new FormData(event.currentTarget));
    }
    const action = actionFor(configured, Boolean(event), step);
    if (action === 'confirm' && fields.password !== fields.confirmation) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    let redirected = false;

    let url = '/api/auth/recovery';
    if (action === 'manual') {
      url = '/api/auth/reset';
    }
    let body: object = { ...fields, email, action, audience, ...(loginIdentifier ? { loginIdentifier } : {}) };
    if (action === 'confirm') {
      body = { ...body, resetToken };
    }
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) {
        // 410 = mã đã hết hạn: quay lại bước nhập mã.
        if (action === 'confirm' && response.status === 410) {
          setStep('code');
          setResetToken('');
        }
        throw Error(result.message || 'Không thể xử lý yêu cầu.');
      }
      if (action === 'send') {
        setResetToken('');
        setCodeExpiresAt(result.expiresAt);
        setStep('code');
      } else if (action === 'verify') {
        setResetToken(result.resetToken);
        setStep('password');
      } else if (action === 'confirm') {
        window.sessionStorage.removeItem('funtrip:recovery-login:' + audience);
        setResetToken('');
        router.replace(admin ? '/login?tab=admin' : '/login');
        redirected = true;
      } else {
        setMessage(result.message);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.');
    } finally {
      // Đã chuyển trang thì giữ trạng thái "đang xử lý" để không bấm thêm.
      if (!redirected) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  function clearError() {
    setError('');
  }

  function reloadConfiguration() {
    setError('');
    setConfigurationAttempt(value => value + 1);
  }

  let buttonText = 'Lưu mật khẩu mới';
  if (busy) {
    buttonText = 'Đang xử lý…';
  } else if (configured === undefined) {
    buttonText = 'Đang tải…';
  } else if (configured === false) {
    buttonText = 'Gửi yêu cầu hỗ trợ';
  } else if (step === 'email') {
    buttonText = 'Gửi mã xác nhận';
  } else if (step === 'code') {
    buttonText = 'Xác nhận mã';
  }

  return <main className={'account-screen ' + styles.screen}><section className={'account-card ' + styles.card}>
    <Link className={'account-brand ' + styles.brand} href="/" aria-label="Funtrip — Trang chủ"><BrandLogo/></Link>
    <h1>{titles[step]}</h1>
      {step === 'code' && <>
        <p className={styles.description}>Nhập mã gồm 8 chữ số trong email để tiếp tục.</p>
        <div className={styles.email}><span>{email}</span><button type="button" disabled={busy} onClick={changeEmail}>Đổi email</button></div>
      </>}
      <form ref={formRef} key={step} onSubmit={event => void submit(event)}>
        {step === 'email' && <>
          {admin && loginIdentifier && <p className={styles.description}>Tài khoản cần khôi phục: <strong>{loginIdentifier}</strong>. Nhập email đã đăng ký trong hệ thống.</p>}
          {!admin && <label>Số điện thoại<input name="phone" type="tel" inputMode="numeric" autoComplete="tel" pattern="0[0-9]{9}" maxLength={10} required value={loginIdentifier} disabled={busy} placeholder="Nhập số điện thoại đã đăng ký" onChange={event => { setLoginIdentifier(event.target.value); setError(''); setMessage(''); }}/></label>}
          <label>{!admin && 'Email'}<input aria-label="Email đã đăng ký trong hệ thống" type="email" autoComplete="email" maxLength={200} required value={email} disabled={busy} placeholder="Nhập email đã đăng ký trong hệ thống" onChange={event => { setEmail(event.target.value); setError(''); setMessage(''); }}/></label>
        </>}
        {step === 'code' && <label>Mã xác nhận<input className={styles.code} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" minLength={8} maxLength={8} required disabled={busy} placeholder="Nhập mã 8 chữ số" onChange={clearError}/></label>}
        {step === 'code' && codeExpiresAt && <OtpCountdown key={codeExpiresAt} expiresAt={codeExpiresAt}/>}
        {step === 'password' && <><label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required disabled={busy} onChange={clearError}/></label><label>Nhập lại mật khẩu mới<input name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required disabled={busy} onChange={clearError}/></label></>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className="account-button" disabled={busy || configured === undefined}>{buttonText}</button>
      </form>
      {configured === undefined && error && <button type="button" className={styles.textButton} onClick={reloadConfiguration}>Tải lại</button>}
      {step !== 'email' && configured && <div className={styles.actions}><button type="button" disabled={busy} onClick={() => void submit()}>Gửi mã mới</button></div>}
    {message && <p role="status" className={styles.success}>{message}</p>}
    <nav aria-label="Tài khoản"><Link href={admin ? '/login?tab=admin' : '/login'}>Quay lại đăng nhập</Link></nav>
  </section></main>;
}
