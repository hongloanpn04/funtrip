'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useAdmin } from '../_lib/store';

export default function CustomerContactFields({ nameLabel = 'Họ tên hành khách' }: { nameLabel?: string }) {
  const { accounts } = useAdmin();
  const [phone, setPhone] = useState('');
  const phoneInput = useRef<HTMLInputElement>(null);
  const listId = useId();
  const customers = accounts.filter(account => account.role === 'Khách hàng' && !account.locked);
  const account = customers.find(account => account.phone === phone);
  const error = /^0\d{9}$/.test(phone) && !account
    ? 'Khách cần có tài khoản đang hoạt động trước khi đặt vé.' : '';

  useEffect(() => { phoneInput.current?.setCustomValidity(error); }, [error]);

  return <>
    <label className="ft-form-field"><span>Số điện thoại khách hàng</span><input ref={phoneInput} name="phone" type="tel" required pattern="0[0-9]{9}" maxLength={10} autoComplete="off" list={listId} value={phone} onChange={event => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))} /></label>
    <datalist id={listId}>{customers.map(customer => <option key={customer.id} value={customer.phone}>{customer.name}</option>)}</datalist>
    <label className="ft-form-field"><span>{nameLabel}</span><input name="name" value={account?.name ?? ''} disabled /></label>
    {error && <p className="ft-notice is-error" role="alert">{error} <a href="/admin/users">Thêm tài khoản khách hàng</a></p>}
  </>;
}
