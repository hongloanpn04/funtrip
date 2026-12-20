'use client';

import { useState, type FormEvent } from 'react';
import { Heading, InlineForm, Modal, Status, Table } from '../_components/ui';

import { adminRole, customerRole, roles, type Account } from '../_lib/settings';
import { useAdmin } from '../_lib/store';
import SearchSuggestions from '@/app/_components/SearchSuggestions';
import { matchesSearch } from '@/lib/search-suggestions';

// Tài khoản đang xem. Không có account = đang thêm mới.
interface EditingState {
  account?: Account;
}

// Trang quản lý tài khoản: tra cứu thông tin, thêm khách hàng và khóa/mở khóa.
export default function UsersPage() {
  const { accounts: users, saveAccount, busy } = useAdmin();

  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [selected, setSelected] = useState<Account>(); // tài khoản đang chờ xác nhận khóa/mở khóa
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<EditingState>();
  const [formError, setFormError] = useState('');

  // Lọc theo vai trò và theo họ tên/số điện thoại (không phân biệt hoa thường).
  const rows: Account[] = [];
  for (const user of users) {
    const roleMatch = !role || user.role === role;
    const textMatch = matchesSearch(`${user.name} ${user.phone}`,query);
    if (roleMatch && textMatch) {
      rows.push(user);
    }
  }

  const detailAccount = users.find(user => user.id === editing?.account?.id) ?? editing?.account;

  // Sửa tài khoản hiện dạng hộp thoại; thêm tài khoản hiện dạng form trong trang.
  const Editor = editing?.account ? Modal : InlineForm;

  function openAddForm() {
    if (!editing) {
      setFormError('');
      setEditing({});
    }
  }

  function openEditForm(account: Account) {
    setFormError('');
    setEditing({ account });
  }

  function closeEditor() {
    setEditing(undefined);
  }

  // Lưu form thêm/sửa tài khoản sau khi kiểm tra dữ liệu.
  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) {
      return;
    }
    if(editing.account)return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name')).trim();
    const phone = String(fields.get('phone')).trim();
    // Loại tài khoản chỉ chọn lúc tạo mới; sửa tài khoản thì giữ nguyên vai trò cũ.
    const accountRole = customerRole;

    // Số điện thoại: 10 số, bắt đầu bằng 0.
    if (!/^0\d{9}$/.test(phone)) {
      setFormError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.');
      return;
    }
    if (!name || !accountRole) {
      setFormError('Nhập họ tên và loại tài khoản hợp lệ.');
      return;
    }
    if (users.some((user) => user.phone === phone && user.phone !== editing.account?.phone)) {
      setFormError('Số điện thoại này đã có tài khoản.');
      return;
    }
    try {
      await saveAccount({ name, phone, role: accountRole, locked: false,
        email: String(fields.get('email')??'').trim(), password: String(fields.get('password')??'') });
    } catch(e) {
      setFormError((e as Error).message);
      return;
    }
    setQuery('');
    setRole('');
    setEditing(undefined);
    setNotice('Đã thêm tài khoản khách hàng.');
  }

  // Xác nhận khóa hoặc mở khóa tài khoản đang chọn.
  async function toggleLock() {
    if (!selected || selected.role===adminRole) {
      return;
    }
    try {
      await saveAccount({ id: selected.id, locked: !selected.locked });
    } catch(e) {
      setNotice((e as Error).message);
      setSelected(undefined);
      return;
    }
    if (selected.locked) {
      setNotice('Đã kích hoạt lại tài khoản.');
    } else {
      setNotice('Đã khóa tài khoản.');
    }
    setSelected(undefined);
  }

  return <>
    <Heading title="Quản lý tài khoản" description="Tra cứu thông tin, thêm tài khoản khách hàng và khóa hoặc kích hoạt khách hàng.">
      <button type="button" className="ft-primary-button" aria-expanded={Boolean(editing && !editing.account)} onClick={openAddForm}>+ Thêm tài khoản khách hàng</button>
    </Heading>
    {editing && <Editor title={editing.account ? 'Thông tin tài khoản' : 'Thêm tài khoản khách hàng'} onClose={closeEditor}>
      {detailAccount ? <>
        <div className="ft-form-grid">
          <div className="ft-form-field"><span>Họ và tên</span><div className="ft-account-value">{detailAccount.name}</div></div>
          <div className="ft-form-field"><span>Số điện thoại</span><div className="ft-account-value">{detailAccount.phone}</div></div>
          <div className="ft-form-field"><span>Email</span><div className="ft-account-value">{detailAccount.email || 'Chưa có email'}</div></div>
        </div>
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={closeEditor}>Đóng</button></div>
      </> :
      <form onSubmit={submitAccount}>
        <div className="ft-form-grid">
          <label className="ft-form-field"><span>Họ và tên</span><input name="name" required /></label>
          <label className="ft-form-field"><span>Số điện thoại</span><input name="phone" type="tel" inputMode="numeric" autoComplete="tel" required minLength={10} maxLength={10} pattern="0[0-9]{9}" title="Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0" /></label>
          <label className="ft-form-field"><span>Email</span><input name="email" type="email" required maxLength={200} /></label>
          {!editing.account&&<label className="ft-form-field"><span>Mật khẩu</span><input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>}
        </div>
        {formError && <p className="ft-notice is-error" role="alert">{formError}</p>}
        <div className="ft-modal-actions">
          <button type="button" className="ft-outline-button" onClick={closeEditor}>Hủy</button>
          <button disabled={busy} type="submit" className="ft-primary-button">Thêm</button>
        </div>
      </form>}
    </Editor>}
    <section className="ft-data-panel">
      <h2>Danh sách tài khoản</h2>
      <div className="ft-controls">
        <div className="ft-form-field"><label htmlFor="account-search"><span>Họ tên hoặc số điện thoại</span></label><SearchSuggestions id="account-search" type="search" value={query} onChange={setQuery} options={rows.slice(0,30).map(user=>({value:user.phone,label:user.name,description:user.phone}))}/></div>
        <label className="ft-form-field"><span>Lọc theo vai trò</span><select value={role} onChange={(event) => setRole(event.target.value)}><option value="">Tất cả vai trò</option>{roles.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {notice && <p className="ft-notice" role="status">{notice}</p>}
      <Table paginate headers={['Số điện thoại', 'Họ tên', 'Vai trò', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
        {rows.map((user) => <tr key={user.id}><td className="ft-id">{user.phone}</td><td>{user.name}</td><td>{user.role}</td>
          <td><Status value={user.locked ? 'Đã khóa' : 'Đang hoạt động'} /></td>
          <td><div className="ft-row-actions">
              <button onClick={() => openEditForm(user)}>Thông tin tài khoản</button>
              {user.role!==adminRole&&<button className={user.locked ? '' : 'danger'} onClick={() => setSelected(user)}>{user.locked ? 'Kích hoạt lại' : 'Khóa tài khoản'}</button>}
            </div></td></tr>)}
      </Table>
    </section>
    {selected && <Modal title={selected.locked ? 'Kích hoạt lại tài khoản' : 'Khóa tài khoản'} onClose={() => setSelected(undefined)}>
      <p>{selected.name} · {selected.phone} · {selected.role}</p>
      <div className="ft-modal-actions"><button className="ft-outline-button" onClick={() => setSelected(undefined)}>Hủy</button>
        <button disabled={busy} className="ft-primary-button" onClick={toggleLock}>Xác nhận</button></div>
    </Modal>}
  </>;
}
