'use client';

import Link from 'next/link';
import EditableSelect from '../_components/EditableSelect';
import { useState } from 'react';
import { Heading, InlineForm, Modal, Table } from '../_components/ui';
import { money, routeName } from '../_lib/data';
import { useAdmin } from '../_lib/store';

import { fareSections as sections, type FareEntry as Entry, type FareSection as Section } from '../_lib/settings';

const fareLinks: Record<Section, string> = {
  base: '/admin/fares',
  surcharge: '/admin/fares/surcharge',
  voucher: '/admin/fares/voucher',
};
const surchargeDefaults: Record<string, string> = { 'Cuối tuần': '20000', 'Ngày lễ / Tết': '40000' };

export default function FareSettings({ section }: { section: Section }) {
  const { operations, fares: entries, saveFare, deleteFare, busy } = useAdmin();

  const [draft, setDraft] = useState<Entry>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const surchargeKinds = Array.from(new Set([...Object.keys(surchargeDefaults), ...entries.surcharge.map(entry => entry.kind)]));
  const routeOptions = operations.routes.map((route) => [route.id, route.name]);
  const configs = {
    base: [
      { key: 'route', label: 'Tuyến đường', options: routeOptions },
      { key: 'vehicle', label: 'Loại xe', options: ['Limousine', 'Giường nằm', 'Ghế ngồi'].map((value) => [value, value]) },
      { key: 'amount', label: 'Giá cơ sở (đồng)', type: 'number' },
    ],
    surcharge: [
      { key: 'kind', label: 'Loại phụ thu', options: ['Cuối tuần', 'Ngày lễ / Tết'].map((value) => [value, value]) },
      { key: 'start', label: 'Từ ngày', type: 'date' },
      { key: 'end', label: 'Đến ngày', type: 'date' },
      { key: 'amount', label: 'Mức phụ thu (đồng)', type: 'number' },
    ],
    voucher: [
      { key: 'code', label: 'Mã giảm giá' },
      { key: 'kind', label: 'Hình thức giảm', options: ['Phần trăm', 'Số tiền cố định'].map((value) => [value, value]) },
      { key: 'amount', label: 'Mức giảm', type: 'number' },
      { key: 'quota', label: 'Số lượng', type: 'number' },
      { key: 'start', label: 'Ngày bắt đầu', type: 'date' },
      { key: 'end', label: 'Hạn sử dụng', type: 'date' },
      { key: 'minimum', label: 'Giá trị đơn tối thiểu (đồng)', type: 'number' },
      { key: 'terms', label: 'Điều kiện áp dụng' },
    ],
  };
  const fields = configs[section];
  const rows = entries[section];

  function showEditor(entry: Entry) {
    setDraft(!entry.id && section === 'surcharge'
      ? { ...entry, kind: 'Cuối tuần', amount: '20000' }
      : !entry.id && section === 'base' ? { ...entry, seat: 'Tất cả' } : entry);
    setError('');
  }

  function format(entry: Entry, field: string) {
    if (field === 'route') return routeName(operations, entry[field]);
    if (field === 'amount') return entry.kind === 'Phần trăm' ? entry.amount + '%' : money(Number(entry.amount));
    if (field === 'start' || field === 'end') return entry[field].split('-').reverse().join('/');
    return entry[field];
  }

  const Editor = draft?.id ? Modal : InlineForm;

  return <>
    <Heading title="Giá vé và khuyến mãi" description="Thiết lập giá cơ sở theo tuyến và loại xe, phụ thu và voucher.">
      <button className="ft-primary-button" aria-expanded={Boolean(draft && !draft.id)} onClick={() => { if (!draft || draft.id) showEditor({ id: '' }); }}>+ Thêm {sections[section].toLowerCase()}</button>
    </Heading>
    <nav className="ft-tabs ft-operation-tabs" aria-label="Nhóm cấu hình giá vé">
      {(Object.keys(sections) as Section[]).map((key) => (
        <Link key={key} href={fareLinks[key]} scroll={false} aria-current={section === key ? 'page' : undefined}>
          {sections[key]}
        </Link>
      ))}
    </nav>
    {draft && <Editor title={`${draft.id ? 'Sửa' : 'Thêm'} ${sections[section].toLowerCase()}`} onClose={() => setDraft(undefined)}>
      <form onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const values = Object.fromEntries(fields.map(({ key }) => [key, String(form.get(key)).trim()]));
        if (section === 'base') values.seat = 'Tất cả';
        if (values.code) values.code = values.code.toUpperCase();
        if (values.start && values.end < values.start) return setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
        if (values.kind === 'Phần trăm' && Number(values.amount) > 100) return setError('Mức giảm phần trăm tối đa là 100%.');
        if (values.code && rows.some((entry) => entry.id !== draft.id && entry.code === values.code)) return setError('Mã giảm giá đã tồn tại.');
        if (fields.some(({ key }) => key !== 'terms' && !values[key])) return setError('Vui lòng điền đầy đủ các trường bắt buộc.');
        try { await saveFare(section, { ...values, id: draft.id }); }
        catch (e) { setError((e as Error).message); return; }
        setNotice('Đã lưu cấu hình.');
        setDraft(undefined);
      }}>
        <div className="ft-form-grid">{fields.map(({ key, label, options, type }) => <label key={key} className="ft-form-field"><span>{label}</span>
          {section === 'surcharge' && key === 'kind' ? <EditableSelect name="kind" label="Loại phụ thu" value={draft.kind ?? ''} options={surchargeKinds} onChange={kind => setDraft(previous => previous ? {
            ...previous, kind, amount: kind !== previous.kind ? surchargeDefaults[kind] ?? previous.amount ?? '' : previous.amount ?? '',
          } : previous)} /> : section === 'surcharge' && key === 'amount' ? <input name="amount" type="number" min={0} step={1} required value={draft.amount ?? ''} onChange={event => setDraft(previous => previous ? { ...previous, amount: event.target.value } : previous)} />
          : options ? <select name={key} required defaultValue={draft[key] ?? ''}><option value="">Chọn {label.toLowerCase()}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
          : <input name={key} type={type ?? 'text'} min={type === 'number' ? (key === 'quota' || (section === 'voucher' && key === 'amount') ? 1 : 0) : undefined} required={key !== 'terms'} defaultValue={draft[key] ?? (key === 'minimum' ? '0' : undefined)} />}
        </label>)}</div>
        {error && <p className="ft-notice is-error" role="alert">{error}</p>}
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={() => setDraft(undefined)}>Hủy</button><button disabled={busy} className="ft-primary-button">{busy ? 'Đang lưu...' : 'Lưu cấu hình'}</button></div>
      </form>
    </Editor>}
    <section className="ft-data-panel" aria-label={sections[section]}>
      {notice && <p className="ft-notice" role="status">{notice}</p>}
      <Table paginate headers={[...fields.map(({ label }) => label), 'Thao tác']} empty={!rows.length}>
        {rows.map((entry) => <tr key={entry.id}>{fields.map(({ key }) => <td key={key}>{format(entry, key)}</td>)}<td>
          <div className="ft-row-actions"><button disabled={busy} onClick={() => showEditor(entry)}>Sửa</button>
          <button disabled={busy} className="danger" onClick={async () => {
            if (!window.confirm('Xóa cấu hình này?')) return;
            try { await deleteFare(section, entry.id); } catch(e) { setNotice((e as Error).message); return; }
            setNotice('Đã xóa cấu hình.');
          }}>Xóa</button></div>
        </td></tr>)}
      </Table>
      <p className="ft-secondary">Giá thanh toán = Giá cơ sở + Phụ thu − Mức giảm.</p>
    </section>
  </>;
}
