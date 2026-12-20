'use client';

import { useState, type FormEvent } from 'react';
import { Heading, InlineForm, Modal, Status, Table } from '../_components/ui';

import { adminRole, customerRole, roles, type Account } from '../_lib/settings';
import { useAdmin } from '../_lib/store';

// Form thêm/sửa tài khoản đang mở. Không có account = đang thêm mới.
interface EditingState {
  account?: Account;
}

// Trang quản lý tài khoản: tìm kiếm, thêm/sửa, khóa/mở khóa và xử lý yêu cầu đặt lại mật khẩu.
export default function UsersPage() {
  const { accounts: users, saveAccount, busy, resetRequests } = useAdmin();

  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [selected, setSelected] = useState<Account>(); // tài khoản đang chờ xác nhận khóa/mở khóa
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<EditingState>();
  const [formError, setFormError] = useState('');

  // Lọc theo vai trò và theo họ tên/số điện thoại (không phân biệt hoa thường).
  const keyword = query.trim().toLocaleLowerCase('vi');
  const rows: Account[] = [];
  for (const user of users) {
    const roleMatch = !role || user.role === role;
    const textMatch = `${user.name} ${user.phone}`.toLocaleLowerCase('vi').includes(keyword);
    if (roleMatch && textMatch) {
      rows.push(user);
    }
  }

  // Đếm quản trị viên đang hoạt động (không bị khóa).
  let activeAdminCount = 0;
  for (const item of users) {
    if (item.role === adminRole && !item.locked) {
      activeAdminCount += 1;
    }
  }

  // Quản trị viên đang hoạt động duy nhất: không được khóa hay hạ vai trò.
  function isLastActiveAdmin(user: Account) {
    return user.role === adminRole && !user.locked && activeAdminCount === 1;
  }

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
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name')).trim();
    const phone = String(fields.get('phone')).trim();
    // Loại tài khoản chỉ chọn lúc tạo mới; sửa tài khoản thì giữ nguyên vai trò cũ.
    const accountRole = editing.account?.role ?? roles.find((item) => item === fields.get('role'));

    // Số điện thoại: 10 số, bắt đầu bằng 0.
    if (!name || !/^0\d{9}$/.test(phone) || !accountRole) {
      setFormError('Nhập họ tên, số điện thoại và loại tài khoản hợp lệ.');
      return;
    }
    if (users.some((user) => user.phone === phone && user.phone !== editing.account?.phone)) {
      setFormError('Số điện thoại này đã có tài khoản.');
      return;
    }
    const account = editing.account;
    try {
      // Chỉ gửi vai trò khi tạo tài khoản mới (không cho đổi vai trò về sau).
      await saveAccount({ id: account?.id, originalPhone: account?.phone, name, phone, ...(!account ? { role: accountRole } : {}), locked: account?.locked ?? false,
        username: String(fields.get('username')??'').trim(), email: String(fields.get('email')??'').trim(), password: String(fields.get('password')??'') });
    } catch(e) {
      setFormError((e as Error).message);
      return;
    }
    setQuery('');
    setRole('');
    setEditing(undefined);
    if (account) {
      setNotice('Đã cập nhật tài khoản.');
    } else {
      setNotice('Đã thêm tài khoản.');
    }
  }

  // Mở form đặt mật khẩu mới cho tài khoản gửi yêu cầu.
  function openResetRequest(accountId: string) {
    const account = users.find(u => u.id === accountId);
    if (account) {
      setFormError('');
      setEditing({ account });
    }
  }

  // Xác nhận khóa hoặc mở khóa tài khoản đang chọn.
  async function toggleLock() {
    if (!selected) {
      return;
    }
    try {
      await saveAccount({ ...selected, email:selected.email||undefined, locked: !selected.locked });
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
    <Heading title="Quản lý tài khoản" description="Tra cứu, cập nhật thông tin và khóa hoặc kích hoạt tài khoản.">
      <button type="button" className="ft-primary-button" aria-expanded={Boolean(editing && !editing.account)} onClick={openAddForm}>+ Thêm tài khoản</button>
    </Heading>
    {editing && <Editor title={editing.account ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={closeEditor}>
      <form onSubmit={submitAccount}>
        <div className="ft-form-grid">
          <label className="ft-form-field"><span>Họ và tên</span><input name="name" required defaultValue={editing.account?.name} /></label>
          <label className="ft-form-field"><span>Số điện thoại</span><input name="phone" type="tel" required pattern="0[0-9]{9}" defaultValue={editing.account?.phone} /></label>
          <label className="ft-form-field"><span>Tên đăng nhập</span><input name="username" required maxLength={50} defaultValue={editing.account?.username ?? editing.account?.phone ?? ''} /></label>
          <label className="ft-form-field"><span>Email</span><input name="email" type="email" required maxLength={200} defaultValue={editing.account?.email ?? ''} /></label>
          <label className="ft-form-field"><span>{editing.account ? 'Mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu'}</span><input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required={!editing.account} /></label>
          {!editing.account && <label className="ft-form-field"><span>Loại tài khoản</span><select name="role" required defaultValue={customerRole}>
            {roles.map(item => <option key={item}>{item}</option>)}
          </select></label>}
        </div>
        {formError && <p className="ft-notice is-error" role="alert">{formError}</p>}
        <div className="ft-modal-actions">
          <button type="button" className="ft-outline-button" onClick={closeEditor}>Hủy</button>
          <button disabled={busy} type="submit" className="ft-primary-button">{editing.account ? 'Lưu thay đổi' : 'Thêm tài khoản'}</button>
        </div>
      </form>
    </Editor>}
    {resetRequests.length > 0 && <section className="ft-data-panel"><h2>Yêu cầu đặt lại mật khẩu</h2><p>Chọn tài khoản để đặt mật khẩu mới và chuyển mật khẩu cho chủ tài khoản.</p>{resetRequests.map(request=><p key={request.id}>{request.name} · {request.phone} <button className="ft-outline-button" onClick={()=>openResetRequest(request.accountId)}>Đặt mật khẩu mới</button></p>)}</section>}
    <section className="ft-data-panel">
      <h2>Danh sách tài khoản</h2>
      <div className="ft-controls">
        <label className="ft-form-field"><span>Họ tên hoặc số điện thoại</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="ft-form-field"><span>Lọc theo vai trò</span><select value={role} onChange={(event) => setRole(event.target.value)}><option value="">Tất cả vai trò</option>{roles.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {notice && <p className="ft-notice" role="status">{notice}</p>}
      <Table paginate headers={['Số điện thoại', 'Họ tên', 'Vai trò', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
        {rows.map((user) => <tr key={user.id}><td className="ft-id">{user.phone}</td><td>{user.name}</td><td>{user.role}</td>
          <td><Status value={user.locked ? 'Đã khóa' : 'Đang hoạt động'} /></td>
          <td>{isLastActiveAdmin(user) ? (
            <small className="ft-secondary">Quản trị viên đang hoạt động cuối cùng</small>
          ) : (
            <div className="ft-row-actions">
              <button onClick={() => openEditForm(user)}>Sửa tài khoản</button>
              <button className={user.locked ? '' : 'danger'} onClick={() => setSelected(user)}>{user.locked ? 'Kích hoạt lại' : 'Khóa tài khoản'}</button>
            </div>
          )}</td></tr>)}
      </Table>
    </section>
    {selected && <Modal title={selected.locked ? 'Kích hoạt lại tài khoản' : 'Khóa tài khoản'} onClose={() => setSelected(undefined)}>
      <p>{selected.name} · {selected.phone} · {selected.role}</p>
      <div className="ft-modal-actions"><button className="ft-outline-button" onClick={() => setSelected(undefined)}>Hủy</button>
        <button disabled={busy} className="ft-primary-button" onClick={toggleLock}>Xác nhận</button></div>
    </Modal>}
  </>;
}
