'use client';

import { useState } from 'react';
import { contactForPhone } from '@/lib/customer-contact';
import { useAdmin } from '../_lib/store';

export default function CustomerContactFields({ nameLabel = 'Họ tên hành khách' }: { nameLabel?: string }) {
  const { accounts, tickets } = useAdmin();
  const [phone, setPhone] = useState(''), [name, setName] = useState('');
  const contact: { name?: string; error?: string } = /^0\d{9}$/.test(phone) ? contactForPhone(phone, accounts, tickets) : {};
  return <>
    <label className="ft-form-field"><span>{nameLabel}</span><input name="name" required maxLength={200} autoComplete="name" value={contact.name ?? name} readOnly={Boolean(contact.name)} onChange={event => setName(event.target.value)} /></label>
    <label className="ft-form-field"><span>Số điện thoại</span><input name="phone" type="tel" required pattern="0[0-9]{9}" maxLength={10} autoComplete="tel" value={phone} onChange={event => {
      const value = event.target.value; setPhone(value);
      event.target.setCustomValidity(contactForPhone(value, accounts, tickets).error ?? '');
    }} /></label>
    {contact.error && <p className="ft-notice is-error" role="alert">{contact.error}</p>}
  </>;
}
