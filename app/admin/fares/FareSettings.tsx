'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import EditableSelect from '../_components/EditableSelect';
import { useState } from 'react';
import { duplicateBaseFareMessage, farePairKey } from '@/lib/fare-routes';
import { isWeekendSurcharge, WEEKEND_SURCHARGE } from '@/lib/surcharges';
import { todayInVietnam } from '@/lib/dates';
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
  const { operations, fares: entries, saveFare, deleteFare, busy, refresh } = useAdmin();

  const router = useRouter();
  const params = useSearchParams();
  const [draft, setDraft] = useState<Entry>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [duplicateFilter, setDuplicateFilter] = useState<{ route: string; vehicle: string }>();
  const selectedRoute = duplicateFilter?.route ?? (params.get('route') ?? '');
  const selectedVehicle = duplicateFilter?.vehicle ?? (params.get('vehicle') ?? '');
  const surchargeKinds = Array.from(new Set([...Object.keys(surchargeDefaults), ...entries.surcharge.map(entry => entry.kind)])).filter(kind => !isWeekendSurcharge(kind));
  const weekendEntry = entries.surcharge.filter(entry => isWeekendSurcharge(entry.kind)).sort((a, b) => Number(b.amount) - Number(a.amount) || a.id.localeCompare(b.id))[0]
    ?? { id: '', kind: WEEKEND_SURCHARGE, amount: '0' };
  // When editing a running entry, its saved start date may stay in the past.
  const savedStart = draft?.id ? entries[section].find(entry => entry.id === draft.id)?.start : undefined;
  const weeklyDraft = section === 'surcharge' && isWeekendSurcharge(draft?.kind ?? '');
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
  const editorFields = weeklyDraft ? fields.filter(({ key }) => key !== 'start' && key !== 'end') : fields;
  const tableFields = section === 'surcharge' ? fields.filter(({ key }) => key !== 'end').map(field => field.key === 'start' ? { ...field, label: 'Thời gian áp dụng' } : field) : fields;
  function matchingPrices(routeId: string, vehicle: string) {
    const route = operations.routes.find(item => item.id === routeId);
    return entries.base.filter(entry => {
      if (vehicle && entry.vehicle !== vehicle) return false;
      if (!routeId) return true;
      const other = operations.routes.find(item => item.id === entry.route);
      return route && other && farePairKey(route.from, route.to) === farePairKey(other.from, other.to);
    });
  }
  const filtered = section === 'base' && Boolean(selectedRoute || selectedVehicle);
  const rows = filtered ? matchingPrices(selectedRoute, selectedVehicle) : section === 'surcharge'
    ? [weekendEntry, ...entries.surcharge.filter(entry => !isWeekendSurcharge(entry.kind))] : entries[section];

  function updateFilter(route: string, vehicle: string) {
    const query = new URLSearchParams();
    if (route) query.set('route', route);
    if (vehicle) query.set('vehicle', vehicle);
    setDraft(undefined);
    setDuplicateFilter(undefined);
    setError('');
    setNotice('');
    router.replace('/admin/fares' + (query.size ? '?' + query.toString() : ''), { scroll: false });
  }

  function revealDuplicates(route: string, vehicle: string) {
    setDuplicateFilter({ route, vehicle });
    requestAnimationFrame(() => document.getElementById('fare-configurations')?.scrollIntoView({ block: 'start' }));
  }

  function closeEditor() {
    setDraft(undefined);
    setDuplicateFilter(undefined);
    setError('');
  }

  function showEditor(entry: Entry) {
    setDraft(!entry.id && section === 'surcharge'
      ? { kind: 'Ngày lễ / Tết', amount: '40000', ...entry }
      : !entry.id && section === 'base' ? { ...entry, seat: 'Tất cả' } : entry);
    setError('');
    if (!entry.id) setDuplicateFilter(undefined);
  }

  function format(entry: Entry, field: string) {
    if (field === 'route') return routeName(operations, entry[field]);
    if (field === 'amount') return entry.kind === 'Phần trăm' ? entry.amount + '%' : money(Number(entry.amount));
    if (section === 'surcharge' && field === 'start') return isWeekendSurcharge(entry.kind) ? 'Thứ 6, thứ 7 và Chủ nhật hằng tuần' : `${entry.start.split('-').reverse().join('/')} – ${entry.end.split('-').reverse().join('/')}`;
    if (field === 'start' || field === 'end') return entry[field].split('-').reverse().join('/');
    return entry[field];
  }

  const Editor = draft?.id ? Modal : InlineForm;

  return <>
    <Heading title="Giá vé và khuyến mãi" description="Thiết lập giá cơ sở theo tuyến và loại xe, phụ thu và voucher.">
      <button className="ft-primary-button" aria-expanded={Boolean(draft && !draft.id)} disabled={busy || (section === 'base' && Boolean(selectedRoute && selectedVehicle) && rows.length > 0)} title={section === 'base' && selectedRoute && selectedVehicle && rows.length ? 'Đã có giá cho tuyến và loại xe này. Chọn Sửa ở cấu hình hiện có.' : undefined} onClick={() => { if (!draft || draft.id) showEditor({ id: '', ...(section === 'base' ? { route: selectedRoute, vehicle: selectedVehicle } : {}) }); }}>+ Thêm {sections[section].toLowerCase()}</button>
    </Heading>
    <nav className="ft-tabs ft-operation-tabs" aria-label="Nhóm cấu hình giá vé">
      {(Object.keys(sections) as Section[]).map((key) => (
        <Link prefetch={false} key={key} href={fareLinks[key]} scroll={false} aria-current={section === key ? 'page' : undefined}>
          {sections[key]}
        </Link>
      ))}
    </nav>
    {draft && <Editor title={weeklyDraft ? 'Sửa phụ thu cuối tuần' : `${draft.id ? 'Sửa' : 'Thêm'} ${sections[section].toLowerCase()}`} onClose={closeEditor}>
      {section === 'base' && <p className="ft-secondary">Mỗi cặp bến và loại xe chỉ cần một cấu hình giá, áp dụng cho cả hai chiều.</p>}
      {weeklyDraft && <p className="ft-secondary">Tự áp dụng thứ 6, thứ 7 và Chủ nhật hằng tuần theo ngày xuất bến. Nhập 0 đồng để tắt phụ thu.</p>}
      <form onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const values = Object.fromEntries(editorFields.map(({ key }) => [key, String(form.get(key)).trim()]));
        if (section === 'base') values.seat = 'Tất cả';
        if (values.code) values.code = values.code.toUpperCase();
        if (values.start && ((values.start < todayInVietnam() && values.start !== savedStart) || values.end < todayInVietnam())) return setError('Vui lòng chọn ngày từ hôm nay trở đi.');
        if (values.start && values.end < values.start) return setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
        if (values.kind === 'Phần trăm' && Number(values.amount) > 100) return setError('Mức giảm phần trăm tối đa là 100%.');
        if (values.code && rows.some((entry) => entry.id !== draft.id && entry.code === values.code)) return setError('Mã giảm giá đã tồn tại.');
        if (editorFields.some(({ key }) => key !== 'terms' && !values[key])) return setError('Vui lòng điền đầy đủ các trường bắt buộc.');
        if (section === 'base' && (!draft.id || draft.route !== values.route || draft.vehicle !== values.vehicle)) {
          if (matchingPrices(values.route, values.vehicle).some(entry => entry.id !== draft.id)) {
            revealDuplicates(values.route, values.vehicle);
            return setError(duplicateBaseFareMessage);
          }
        }
        try { await saveFare(section, { ...values, id: draft.id }); }
        catch (e) {
          const message = (e as Error).message;
          if (section === 'base' && message === duplicateBaseFareMessage) {
            try { await refresh(); } catch { /* Keep the validation message if refresh fails. */ }
            revealDuplicates(values.route, values.vehicle);
          }
          setError(message);
          return;
        }
        setNotice('Đã lưu cấu hình.');
        setDraft(undefined);
      }}>
        <div className="ft-form-grid">{editorFields.map(({ key, label, options, type }) => <label key={key} className="ft-form-field"><span>{label}</span>
          {weeklyDraft && key === 'kind' ? <input name="kind" value={WEEKEND_SURCHARGE} readOnly />
          : section === 'surcharge' && key === 'kind' ? <EditableSelect name="kind" label="Loại phụ thu" value={draft.kind ?? ''} options={surchargeKinds} onChange={kind => setDraft(previous => previous ? {
            ...previous, kind, amount: kind !== previous.kind ? surchargeDefaults[kind] ?? previous.amount ?? '' : previous.amount ?? '',
          } : previous)} /> : section === 'surcharge' && key === 'amount' ? <input name="amount" type="number" min={0} step={1} required value={draft.amount ?? ''} onChange={event => setDraft(previous => previous ? { ...previous, amount: event.target.value } : previous)} />
          : options ? <select name={key} required defaultValue={draft[key] ?? ''}><option value="">Chọn {label.toLowerCase()}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
          : type === 'date' ? <input name={key} type="date" required min={key === 'end' ? (draft.start > todayInVietnam() ? draft.start : todayInVietnam()) : savedStart && savedStart < todayInVietnam() ? savedStart : todayInVietnam()} value={draft[key] ?? ''} onChange={event => setDraft(previous => previous ? { ...previous, [key]: event.target.value } : previous)} />
          : <input name={key} type={type ?? 'text'} min={type === 'number' ? (key === 'quota' || (section === 'voucher' && key === 'amount') ? 1 : 0) : undefined} required={key !== 'terms'} defaultValue={draft[key] ?? (key === 'minimum' ? '0' : undefined)} />}
        </label>)}</div>
        {error && <p className="ft-notice is-error" role="alert">{error}</p>}
        <div className="ft-modal-actions"><button type="button" className="ft-outline-button" onClick={closeEditor}>Hủy</button><button disabled={busy} className="ft-primary-button">{busy ? 'Đang lưu...' : 'Lưu cấu hình'}</button></div>
      </form>
    </Editor>}
    <section id="fare-configurations" className="ft-data-panel" aria-label={sections[section]}>
      {section === 'base' && <div className="ft-form-grid" role="group" aria-label="Bộ lọc giá cơ sở">
        <label className="ft-form-field"><span>Tuyến đường</span><select aria-label="Lọc theo tuyến đường" value={selectedRoute} onChange={event => updateFilter(event.target.value, selectedVehicle)}>
          <option value="">Tất cả tuyến đường</option>{routeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="ft-form-field"><span>Loại xe</span><select aria-label="Lọc theo loại xe" value={selectedVehicle} onChange={event => updateFilter(selectedRoute, event.target.value)}>
          <option value="">Tất cả loại xe</option>{['Limousine', 'Giường nằm', 'Ghế ngồi'].map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
      </div>}
      {filtered && <div className="ft-notice" role="status">
        <span>{rows.length ? 'Đang hiện ' + rows.length + ' cấu hình giá đã có cho bộ lọc này. Chọn Sửa hoặc Xóa ở dòng cần xử lý.' : 'Chưa có cấu hình giá phù hợp. Bạn có thể chọn Thêm giá cơ sở để tự nhập giá.'}</span>
        <button type="button" onClick={() => updateFilter('', '')}>Hiện tất cả</button>
      </div>}
      {notice && <p className="ft-notice" role="status">{notice}</p>}
      <Table paginate headers={[...tableFields.map(({ label }) => label), 'Thao tác']} empty={!rows.length}>
        {rows.map((entry) => <tr key={entry.id || 'weekend'}>{tableFields.map(({ key }) => <td key={key}>{format(entry, key)}{section === 'base' && key === 'route' && <span className="ft-secondary">Mã giá: {entry.id}</span>}</td>)}<td>
          <div className="ft-row-actions"><button disabled={busy} onClick={() => showEditor(entry)}>Sửa</button>
          {!(section === 'surcharge' && isWeekendSurcharge(entry.kind)) && <button disabled={busy} className="danger" onClick={async () => {
            if (!window.confirm('Xóa cấu hình này?')) return;
            try { await deleteFare(section, entry.id); } catch(e) { setNotice((e as Error).message); return; }
            setError('');
            setNotice('Đã xóa cấu hình.');
          }}>Xóa</button>}</div>
        </td></tr>)}
      </Table>
      <p className="ft-secondary">Giá thanh toán = Giá cơ sở + Phụ thu − Mức giảm.</p>
    </section>
  </>;
}
