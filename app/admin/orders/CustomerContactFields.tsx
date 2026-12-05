'use client';

import { useEffect, useRef, useState } from 'react';
import { contactForPhone } from '@/lib/customer-contact';
import { useAdmin } from '../_lib/store';

export default function CustomerContactFields({ nameLabel = 'Họ tên hành khách' }: { nameLabel?: string }) {
  const { accounts, tickets } = useAdmin();
  const [inputPhone, setInputPhone] = useState(''), [name, setName] = useState('');
  const [linked, setLinked] = useState<{ account?: string; ticket?: string }>();
  const phoneInput = useRef<HTMLInputElement>(null);
  const phone = (linked?.account ? accounts.find(item => item.id === linked.account)?.phone : linked?.ticket ? tickets.find(item => item.id === linked.ticket)?.phone : undefined) ?? inputPhone;
  const contact: { name?: string; error?: string } = /^0\d{9}$/.test(phone) ? contactForPhone(phone, accounts, tickets) : {};
  useEffect(() => { phoneInput.current?.setCustomValidity(contact.error ?? ''); }, [contact.error]);
  return <>
    <label className="ft-form-field"><span>{nameLabel}</span><input name="name" required maxLength={200} autoComplete="name" value={contact.name ?? name} readOnly={Boolean(contact.name)} onChange={event => setName(event.target.value)} /></label>
    <label className="ft-form-field"><span>Số điện thoại</span><input ref={phoneInput} name="phone" type="tel" required pattern="0[0-9]{9}" maxLength={10} autoComplete="tel" value={phone} onChange={event => {
      const value = event.target.value; setInputPhone(value);
      const account = accounts.find(item => item.phone === value), ticket = tickets.find(item => item.phone === value);
      setLinked(account ? { account: account.id } : ticket ? { ticket: ticket.id } : undefined);
    }} /></label>
    {contact.error && <p className="ft-notice is-error" role="alert">{contact.error}</p>}
  </>;
}
