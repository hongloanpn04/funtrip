'use client';

import { useState } from 'react';
import { Heading, InlineForm, Modal, Status, Table } from '../_components/ui';

import { adminRole, customerRole, roles, type initialAccounts } from '../_lib/settings';
import { useAdmin } from '../_lib/store';

export default function UsersPage() {
  const { accounts: users, setAccounts: setUsers, permissions: matrix, setPermissions: setMatrix } = useAdmin();

  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [selected, setSelected] = useState<(typeof initialAccounts)[number]>();
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<{ account?: (typeof initialAccounts)[number] }>();
  const [formError, setFormError] = useState('');
  const rows = users.filter((user) => (!role || user.role === role) &&
    `${user.name} ${user.phone}`.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));
  const isLastActiveAdmin = (user: (typeof initialAccounts)[number]) =>
    user.role === adminRole && !user.locked && users.filter((item) => item.role === adminRole && !item.locked).length === 1;

  const Editor = editing?.account ? Modal : InlineForm;

  return <>
    <Heading title="Tài khoản và phân quyền" description="Tra cứu tài khoản, khóa hoặc kích hoạt lại và thiết lập quyền theo vai trò.">
      <button type="button" className="ft-primary-button" aria-expanded={Boolean(editing && !editing.account)} onClick={() => { if (!editing) { setFormError(''); setEditing({}); } }}>+ Thêm tài khoản</button>
    </Heading>
    {editing && <Editor title={editing.account ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={() => setEditing(undefined)}>
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get('name')).trim();
        const phone = String(fields.get('phone')).trim();
        const accountRole = roles.find((item) => item === fields.get('role'));
        if (!name || !/^0\d{9}$/.test(phone) || !accountRole) {
          setFormError('Nhập họ tên, số điện thoại hợp lệ và chọn vai trò.');
          return;
        }
        if (users.some((user) => user.phone === phone && user.phone !== editing.account?.phone)) {
          setFormError('Số điện thoại này đã có tài khoản.');
          return;
        }
        const account = editing.account;
        if (account && accountRole !== adminRole && isLastActiveAdmin(account)) {
          setFormError('Cần giữ ít nhất một quản trị viên đang hoạt động.');
          return;
        }
        const id = account?.id ?? 'TK-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), (word) => word.toString(16).padStart(8, '0')).join('');
        const entry = { id, name, phone, role: accountRole, locked: account?.locked ?? false };
        setUsers((current) => account ? current.map((user) => user.id === account.id ? entry : user) : [entry, ...current]);
        setQuery('');
        setRole('');
        setEditing(undefined);
        setNotice(account ? 'Đã cập nhật tài khoản.' : 'Đã thêm tài khoản.');
      }}>
        <div className="ft-form-grid">
          <label className="ft-form-field"><span>Họ và tên</span><input name="name" required defaultValue={editing.account?.name} /></label>
          <label className="ft-form-field"><span>Số điện thoại</span><input name="phone" type="tel" required pattern="0[0-9]{9}" defaultValue={editing.account?.phone} /></label>
          <label className="ft-form-field"><span>Vai trò</span><select name="role" required defaultValue={editing.account?.role ?? customerRole}>
            {roles.map((item) => <option key={item}>{item}</option>)}
          </select></label>
        </div>
        {formError && <p className="ft-notice is-error" role="alert">{formError}</p>}
        <div className="ft-modal-actions">
          <button type="button" className="ft-outline-button" onClick={() => setEditing(undefined)}>Hủy</button>
          <button type="submit" className="ft-primary-button">{editing.account ? 'Lưu thay đổi' : 'Thêm tài khoản'}</button>
        </div>
      </form>
    </Editor>}
    <section className="ft-data-panel">
      <h2>Danh sách tài khoản</h2>
      <div className="ft-controls">
        <label className="ft-form-field"><span>Họ tên hoặc số điện thoại</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="ft-form-field"><span>Vai trò</span><select value={role} onChange={(event) => setRole(event.target.value)}><option value="">Tất cả vai trò</option>{roles.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      {notice && <p className="ft-notice" role="status">{notice}</p>}
      <Table headers={['Số điện thoại', 'Họ tên', 'Vai trò', 'Trạng thái', 'Thao tác']} empty={!rows.length}>
        {rows.map((user) => <tr key={user.id}><td className="ft-id">{user.phone}</td><td>{user.name}</td><td>{user.role}</td>
          <td><Status value={user.locked ? 'Đã khóa' : 'Đang hoạt động'} /></td>
          <td><div className="ft-row-actions">
            <button onClick={() => { setFormError(''); setEditing({ account: user }); }}>Sửa tài khoản</button>
            <button className={user.locked ? '' : 'danger'} disabled={isLastActiveAdmin(user)} onClick={() => setSelected(user)}>{user.locked ? 'Kích hoạt lại' : 'Khóa tài khoản'}</button>
          </div>{isLastActiveAdmin(user) && <small className="ft-secondary">Quản trị viên đang hoạt động cuối cùng</small>}</td></tr>)}
      </Table>
    </section>
    <section className="ft-data-panel">
      <h2>Phân quyền theo vai trò</h2>
      <Table headers={['Chức năng', ...roles]}>
        {matrix.map(({ label, allowed }) => <tr key={label}><td>{label}</td>{allowed.map((enabled, index) =>
          <td key={roles[index]}><input type="checkbox" aria-label={`${roles[index]}: ${label}`} checked={enabled} onChange={() => {
            setMatrix(matrix.map((item) => item.label === label ? { ...item, allowed: item.allowed.map((value, i) => i === index ? !value : value) } : item));
          }} /></td>)}</tr>)}
      </Table>
    </section>
    {selected && <Modal title={selected.locked ? 'Kích hoạt lại tài khoản' : 'Khóa tài khoản'} onClose={() => setSelected(undefined)}>
      <p>{selected.name} · {selected.phone} · {selected.role}</p>
      <div className="ft-modal-actions"><button className="ft-outline-button" onClick={() => setSelected(undefined)}>Hủy</button>
        <button className="ft-primary-button" onClick={() => {
          setUsers((current) => current.map((user) => user.id === selected.id ? { ...user, locked: !user.locked } : user));
          setNotice(selected.locked ? 'Đã kích hoạt lại tài khoản.' : 'Đã khóa tài khoản.');
          setSelected(undefined);
        }}>Xác nhận</button></div>
    </Modal>}
  </>;
}
