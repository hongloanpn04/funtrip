'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { contactForPhone } from '@/lib/customer-contact';
import { useAdmin } from '../_lib/store';

// Số điện thoại đang gắn với một tài khoản hoặc một vé có sẵn (để lấy đúng số đã lưu).
interface LinkedContact {
  account?: string; // mã tài khoản
  ticket?: string;  // mã vé
}

// Kết quả tra cứu số điện thoại: tên đã gắn với số này, hoặc lỗi nếu số bị trùng người khác.
interface ContactInfo {
  name?: string;
  error?: string;
}

// Hai ô "Họ tên" và "Số điện thoại" trong form đặt vé của quản trị viên.
// Nếu số điện thoại đã thuộc một khách có sẵn thì tự điền họ tên và khóa ô họ tên.
export default function CustomerContactFields({ nameLabel = 'Họ tên hành khách' }: { nameLabel?: string }) {
  const { accounts, tickets } = useAdmin();
  const [inputPhone, setInputPhone] = useState(''); // số điện thoại đang gõ
  const [name, setName] = useState('');             // họ tên đang gõ
  const [linked, setLinked] = useState<LinkedContact>();
  const phoneInput = useRef<HTMLInputElement>(null);

  // Chỉ vé do quản trị viên xuất và chưa hủy mới gắn số điện thoại với họ tên (giống quy tắc trên server).
  const guestTickets = tickets.filter(item => item.guest && item.status !== 'Đã hủy');

  // Số điện thoại hiển thị: lấy theo tài khoản/vé đã gắn (nếu có), không thì dùng số đang gõ.
  let linkedPhone: string | undefined = undefined;
  if (linked?.account) {
    linkedPhone = accounts.find(item => item.id === linked.account)?.phone;
  } else if (linked?.ticket) {
    linkedPhone = guestTickets.find(item => item.id === linked.ticket)?.phone;
  }
  const phone = linkedPhone ?? inputPhone;

  // Chỉ tra cứu khi số điện thoại đủ 10 số, bắt đầu bằng 0.
  let contact: ContactInfo = {};
  if (/^0\d{9}$/.test(phone)) {
    contact = contactForPhone(phone, accounts, guestTickets);
  }

  // Báo lỗi ngay trên ô số điện thoại để trình duyệt chặn gửi form.
  useEffect(() => { phoneInput.current?.setCustomValidity(contact.error ?? ''); }, [contact.error]);

  // Gõ số điện thoại: tìm xem số này đã thuộc tài khoản nào, hoặc đã có trên vé nào chưa.
  function handlePhoneChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setInputPhone(value);
    const account = accounts.find(item => item.phone === value);
    const ticket = guestTickets.find(item => item.phone === value);
    if (account) {
      setLinked({ account: account.id });
    } else if (ticket) {
      setLinked({ ticket: ticket.id });
    } else {
      setLinked(undefined);
    }
  }

  return <>
    <label className="ft-form-field"><span>{nameLabel}</span><input name="name" required maxLength={200} autoComplete="name" value={contact.name ?? name} readOnly={Boolean(contact.name)} onChange={event => setName(event.target.value)} /></label>
    <label className="ft-form-field"><span>Số điện thoại</span><input ref={phoneInput} name="phone" type="tel" required pattern="0[0-9]{9}" maxLength={10} autoComplete="tel" value={phone} onChange={handlePhoneChange} /></label>
    {contact.error && <p className="ft-notice is-error" role="alert">{contact.error}</p>}
  </>;
}
