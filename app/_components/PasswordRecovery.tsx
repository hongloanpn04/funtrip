'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import BrandLogo from './BrandLogo';
import { PASSWORD_CODE_MINUTES } from '@/lib/password-recovery';

export default function PasswordRecovery() {
  const [configured, setConfigured] = useState<boolean>(), [email, setEmail] = useState(''), [sent, setSent] = useState(false), [done, setDone] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [retry, setRetry] = useState(0);
  const pending = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/recovery', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Không thể tải chức năng khôi phục mật khẩu.');
      setConfigured((await response.json()).configured);
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.'); });
    return () => controller.abort();
  }, []);
  useEffect(() => { if (!retry) return; const timer = setTimeout(() => setRetry(value => value - 1), 1000); return () => clearTimeout(timer); }, [retry]);
  async function submit(event?: FormEvent<HTMLFormElement>, manual = false) {
    event?.preventDefault(); if (pending.current) return;
    const fields = event ? Object.fromEntries(new FormData(event.currentTarget)) : {};
    const action = !manual && sent && event ? 'confirm' : 'send';
    pending.current = true; setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(manual || configured === false ? '/api/auth/reset' : '/api/auth/recovery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, email, action }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.message || 'Không thể xử lý yêu cầu.');
      setMessage(result.message);
      if (!manual && configured) { if (action === 'confirm') setDone(true); else { setSent(true); setRetry(60); } }
    } catch (e) { setError(e instanceof Error ? e.message : 'Không thể kết nối máy chủ.'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <main className="account-screen"><section className="account-card"><Link className="account-brand" href="/" aria-label="Funtrip — Trang chủ"><BrandLogo/></Link><h1>{done ? 'Đã đặt lại mật khẩu' : 'Quên mật khẩu'}</h1>
    {!done && <><p>{configured === false ? 'Gửi yêu cầu để quản trị viên hỗ trợ đặt lại mật khẩu.' : sent ? `Nhập mã trong email và chọn mật khẩu mới. Mã có hiệu lực ${PASSWORD_CODE_MINUTES} phút.` : `Nhập email đã đăng ký để nhận mã đặt lại mật khẩu. Mã có hiệu lực ${PASSWORD_CODE_MINUTES} phút.`}</p>
      <form onSubmit={event => void submit(event)}>
        <label>Email<input type="email" autoComplete="email" maxLength={200} required value={email} readOnly={sent} onChange={event => { setEmail(event.target.value); setError(''); setMessage(''); }}/></label>
        {sent && configured && <><label>Mã xác nhận<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" minLength={8} maxLength={8} required placeholder="8 chữ số trong email"/></label><label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label><label>Nhập lại mật khẩu mới<input name="confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required/></label></>}
        <button className="account-button" disabled={busy || configured === undefined}>{busy ? 'Đang xử lý…' : configured === undefined ? 'Đang tải…' : configured === false ? 'Gửi yêu cầu hỗ trợ' : sent ? 'Lưu mật khẩu mới' : 'Gửi mã xác nhận'}</button>
      </form>
      {sent && configured && <div className="recovery-actions"><button type="button" disabled={busy || retry > 0} onClick={() => void submit()}>{retry ? `Gửi lại mã sau ${retry}s` : 'Gửi lại mã'}</button><button type="button" disabled={busy} onClick={() => { setSent(false); setMessage(''); setError(''); }}>Dùng email khác</button></div>}
    </>}
    {message && <p role="status" className="recovery-success">{message}</p>}{error && <p role="alert" className="recovery-error">{error}</p>}
    {!done && configured && <button type="button" className="recovery-support" disabled={busy || !/^\S+@\S+\.\S+$/.test(email)} onClick={() => void submit(undefined, true)}>Yêu cầu quản trị viên hỗ trợ</button>}
    <nav aria-label="Tài khoản"><Link href="/login">Quay lại đăng nhập</Link></nav>
  </section></main>;
}
