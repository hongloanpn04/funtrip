'use client';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { User } from '@/server/auth';
import styles from './profile.module.css';

// Form sửa thông tin của chính tài khoản đang đăng nhập.
export default function ProfileForm({ user, admin = false }: { user: User; admin?: boolean }) {
  const router = useRouter();
  const pending = useRef(false); // đang lưu, chặn bấm 2 lần
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [email, setEmail] = useState(user.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Xóa thông báo lỗi/thành công cũ.
  function clearMessage() {
    setError('');
    setMessage('');
  }

  // Lưu thông tin lên server, rồi báo cho nút tài khoản trên đầu trang cập nhật tên mới.
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    clearMessage();
    try {
      const response = await fetch(admin ? '/api/admin/profile' : '/api/customer/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, phone, email }),
      });
      const data = await response.json();
      // Hết phiên đăng nhập: về trang đăng nhập rồi quay lại đây.
      if (response.status === 401) {
        router.replace(admin ? '/login?tab=admin&next=/admin/profile' : '/login?next=/thong-tin-ca-nhan');
        return;
      }
      if (!response.ok) throw Error(data.message ?? 'Không thể lưu thông tin.');
      setName(data.user.name);
      setPhone(data.user.phone);
      setEmail(data.user.email);
      setMessage(data.message);
      window.dispatchEvent(new Event('funtrip:profile-updated'));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể kết nối. Vui lòng thử lại.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const Container = admin ? 'div' : 'main';
  return <Container className={styles.main}>
    <section className={styles.card} aria-labelledby="profile-title">
      <h1 id="profile-title">Thông tin cá nhân</h1>
      {admin && <p>Tên đăng nhập được cấp: <strong>{user.username || 'Chưa có tên đăng nhập'}</strong></p>}
      <p className={styles.description}>{admin ? 'Cập nhật họ tên, số điện thoại và email của bạn.' : 'Vui lòng điền đầy đủ họ tên, số điện thoại và email để đặt vé.'}</p>
      <form onSubmit={submit} className={styles.form}>
        <fieldset disabled={busy} className={styles.fields}>
          <label>Họ và tên<input name="name" autoComplete="name" value={name} maxLength={200} required onChange={e => { setName(e.target.value); clearMessage(); }} /></label>
          <label>Số điện thoại<input name="phone" type="tel" inputMode="tel" autoComplete="tel" pattern="0[0-9]{9}" maxLength={10} title="10 chữ số, bắt đầu bằng 0" value={phone} required onChange={e => { setPhone(e.target.value); clearMessage(); }} /></label>
          <label>Email<input name="email" type="email" autoComplete="email" value={email} maxLength={200} required onChange={e => { setEmail(e.target.value); clearMessage(); }} /></label>
        </fieldset>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {message && <p role="status" className={styles.success}>{message}</p>}
        <div className={styles.actions}><Link href={admin ? '/admin' : '/'} prefetch={false}>{admin ? 'Về trang quản trị' : 'Về trang chủ'}</Link><button type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thông tin'}</button></div>
      </form>
    </section>
  </Container>;
}
