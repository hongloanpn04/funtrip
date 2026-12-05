'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import BrandLogo from './BrandLogo';
import { PASSWORD_CODE_MINUTES } from '@/lib/password-recovery';
import styles from './PasswordRecovery.module.css';

type Step = 'email' | 'code' | 'password' | 'done';
const titles: Record<Step, string> = { email: 'Quên mật khẩu', code: 'Xác nhận email', password: 'Đặt mật khẩu mới', done: 'Đã đặt lại mật khẩu' };
const stages = ['Email', 'Xác nhận', 'Mật khẩu mới'];

export default function PasswordRecovery() {
  const [configured, setConfigured] = useState<boolean>(), [configurationAttempt, setConfigurationAttempt] = useState(0);
  const [email, setEmail] = useState(''), [step, setStep] = useState<Step>('email'), [resetToken, setResetToken] = useState('');
  const [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState(false);
  const pending = useRef(false), formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/recovery', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Không thể tải chức năng khôi phục mật khẩu.');
      setConfigured((await response.json()).configured);
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.'); });
    return () => controller.abort();
  }, [configurationAttempt]);
  useEffect(() => { if (step === 'code' || step === 'password') formRef.current?.querySelector('input')?.focus(); }, [step]);
  const position = step === 'email' ? 0 : step === 'code' ? 1 : 2;
  const validEmail = /^\S+@\S+\.\S+$/.test(email);

  function changeEmail() {
    if (pending.current) return;
    setStep('email'); setResetToken(''); setMessage(''); setError(''); setNotice(false);
  }
  function enterCode() {
    if (pending.current || !validEmail) return;
    setStep('code'); setResetToken(''); setMessage(''); setError(''); setNotice(false);
  }
  async function submit(event?: FormEvent<HTMLFormElement>, manual = false) {
    event?.preventDefault(); if (pending.current) return;
    const fields = event ? Object.fromEntries(new FormData(event.currentTarget)) : {};
    const action = manual || configured === false ? 'manual' : !event || step === 'email' ? 'send' : step === 'code' ? 'verify' : 'confirm';
    if (action === 'confirm' && fields.password !== fields.confirmation) { setError('Mật khẩu nhập lại chưa khớp.'); return; }
    pending.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(action === 'manual' ? '/api/auth/reset' : '/api/auth/recovery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, email, action, ...(action === 'confirm' ? { resetToken } : {}) }) });
      const result = await response.json();
      if (!response.ok) {
        if (action === 'confirm' && response.status === 410) { setStep('code'); setResetToken(''); setNotice(false); }
        throw Error(result.message || 'Không thể xử lý yêu cầu.');
      }
      if (action === 'send') { setResetToken(''); setStep('code'); setNotice(true); }
      else if (action === 'verify') { setResetToken(result.resetToken); setStep('password'); setNotice(false); }
      else if (action === 'confirm') { setResetToken(''); setStep('done'); setNotice(false); setMessage(result.message); }
      else setMessage(result.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.'); }
    finally { pending.current = false; setBusy(false); }
  }

  return <main className={'account-screen ' + styles.screen}><section className={'account-card ' + styles.card}>
    <Link className={'account-brand ' + styles.brand} href="/" aria-label="Funtrip — Trang chủ"><BrandLogo/></Link>
    {configured && step !== 'done' && <ol className={styles.steps} aria-label="Các bước khôi phục mật khẩu">{stages.map((label, index) => <li key={label} className={index <= position ? styles.active : undefined} aria-current={index === position ? 'step' : undefined}><span>{index < position ? '✓' : index + 1}</span>{label}</li>)}</ol>}
    {step === 'done' && <span className={styles.completed} aria-hidden="true">✓</span>}
    <h1>{titles[step]}</h1>
    {step !== 'done' && <>
      <p className={styles.description}>{configured === false ? 'Gửi yêu cầu để quản trị viên hỗ trợ đặt lại mật khẩu.' : step === 'email' ? 'Nhập email đã đăng ký để nhận mã xác nhận.' : step === 'code' ? 'Nhập mã gồm 8 chữ số trong email để tiếp tục.' : 'Tạo mật khẩu mới có từ 8 đến 128 ký tự.'}</p>
      {step !== 'email' && <div className={styles.email}><span>{email}</span><button type="button" disabled={busy} onClick={changeEmail}>Đổi email</button></div>}
      {notice && step === 'code' && <div className={styles.notice} role="status"><span className={styles.noticeIcon} aria-hidden="true">✓</span><div><strong>Kiểm tra hộp thư của bạn</strong><p>Nếu thông tin khớp, mã sẽ được gửi đến email đã đăng ký. Bạn có thể kiểm tra thêm Thư rác.</p><span className={styles.expiry}>Hiệu lực {PASSWORD_CODE_MINUTES} phút</span></div></div>}
      {step === 'password' && <p className={styles.hint}>Hoàn tất trong thời hạn {PASSWORD_CODE_MINUTES} phút của mã đã nhận.</p>}
      <form ref={formRef} key={step} onSubmit={event => void submit(event)}>
        {step === 'email' && <label>Email<input type="email" autoComplete="email" maxLength={200} required value={email} disabled={busy} placeholder="Nhập email đã đăng ký" onChange={event => { setEmail(event.target.value); setError(''); setMessage(''); }}/></label>}
        {step === 'code' && <label>Mã xác nhận<input className={styles.code} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" minLength={8} maxLength={8} required disabled={busy} placeholder="Nhập mã 8 chữ số" onChange={() => setError('')}/></label>}
        {step === 'password' && <><label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required disabled={busy} onChange={() => setError('')}/></label><label>Nhập lại mật khẩu mới<input name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required disabled={busy} onChange={() => setError('')}/></label></>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className="account-button" disabled={busy || configured === undefined}>{busy ? 'Đang xử lý…' : configured === undefined ? 'Đang tải…' : configured === false ? 'Gửi yêu cầu hỗ trợ' : step === 'email' ? 'Gửi mã xác nhận' : step === 'code' ? 'Xác nhận mã' : 'Lưu mật khẩu mới'}</button>
      </form>
      {configured === undefined && error && <button type="button" className={styles.textButton} onClick={() => { setError(''); setConfigurationAttempt(value => value + 1); }}>Tải lại</button>}
      {step === 'email' && configured && <div className={styles.actions}><button type="button" disabled={busy || !validEmail} onClick={enterCode}>Đã có mã? Nhập mã xác nhận</button></div>}
      {step !== 'email' && configured && <div className={styles.actions}><button type="button" disabled={busy} onClick={() => void submit()}>Gửi mã mới</button></div>}
    </>}
    {message && <p role="status" className={styles.success}>{message}</p>}
    {step === 'email' && configured && <button type="button" className={styles.support} disabled={busy || !validEmail} onClick={() => void submit(undefined, true)}>Yêu cầu quản trị viên hỗ trợ</button>}
    <nav aria-label="Tài khoản"><Link className={step === 'done' ? 'account-button' : undefined} href="/login">{step === 'done' ? 'Đăng nhập bằng mật khẩu mới' : 'Quay lại đăng nhập'}</Link></nav>
  </section></main>;
}
