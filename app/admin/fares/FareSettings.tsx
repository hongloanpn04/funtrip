'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import EditableSelect from '../_components/EditableSelect';
import { useState, type FormEvent, type ReactNode } from 'react';
import { duplicateBaseFareMessage, farePairKey } from '@/lib/fare-routes';
import { isWeekendSurcharge, WEEKEND_SURCHARGE } from '@/lib/surcharges';
import { todayInVietnam } from '@/lib/dates';
import { Heading, InlineForm, Modal, Table } from '../_components/ui';
import { money, routeName } from '../_lib/data';
import { useAdmin } from '../_lib/store';

import { fareSections as sections, type FareEntry as Entry, type FareSection as Section } from '../_lib/settings';

// ===== Cấu hình cố định =====

// Đường dẫn của 3 tab giá vé.
const fareLinks = {
  base: '/admin/fares',
  surcharge: '/admin/fares/surcharge',
  voucher: '/admin/fares/voucher',
};

// Thứ tự 3 tab (giống thứ tự trong fareSections).
const sectionKeys: Section[] = ['base', 'surcharge', 'voucher'];

// Mức phụ thu gợi ý theo loại phụ thu.
interface SurchargeDefaults {
  [kind: string]: string;
}
const surchargeDefaults: SurchargeDefaults = { 'Cuối tuần': '20000', 'Ngày lễ / Tết': '40000' };

const vehicleTypes = ['Limousine', 'Giường nằm', 'Ghế ngồi'];

// Một ô nhập trong form cấu hình giá.
interface FareField {
  key: string;
  label: string;
  options?: string[][]; // danh sách [giá trị, chữ hiển thị] nếu là ô chọn
  type?: string;        // 'number', 'date' hoặc để trống (chữ)
}

// Dữ liệu đọc từ form, theo tên ô.
interface FormValues {
  [key: string]: string;
}

// Bộ lọc tạm khi phát hiện giá cơ sở bị trùng.
interface DuplicateFilter {
  route: string;
  vehicle: string;
}

// Biến danh sách giá trị thành danh sách [giá trị, chữ hiển thị] giống nhau.
function sameValueOptions(values: string[]) {
  const options: string[][] = [];
  for (const value of values) {
    options.push([value, value]);
  }
  return options;
}

// Đổi 'YYYY-MM-DD' thành 'DD/MM/YYYY'.
function displayDate(value: string) {
  return value.split('-').reverse().join('/');
}

// Trang cấu hình giá vé: giá cơ sở, phụ thu hoặc mã giảm giá (tùy section).
export default function FareSettings({ section }: { section: Section }) {
  const { operations, fares: entries, saveFare, deleteFare, busy, refresh } = useAdmin();

  const router = useRouter();
  const params = useSearchParams();
  const [draft, setDraft] = useState<Entry>();       // dòng đang thêm/sửa
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [duplicateFilter, setDuplicateFilter] = useState<DuplicateFilter>();

  // Bộ lọc giá cơ sở: lấy theo bộ lọc trùng (nếu có), không thì theo đường dẫn (?route=&vehicle=).
  const selectedRoute = duplicateFilter?.route ?? (params.get('route') ?? '');
  const selectedVehicle = duplicateFilter?.vehicle ?? (params.get('vehicle') ?? '');

  // Các loại phụ thu gợi ý (trừ phụ thu cuối tuần): loại có sẵn + loại đã lưu, bỏ trùng.
  const surchargeKinds: string[] = [];
  for (const kind of [...Object.keys(surchargeDefaults), ...entries.surcharge.map(entry => entry.kind)]) {
    if (!surchargeKinds.includes(kind) && !isWeekendSurcharge(kind)) {
      surchargeKinds.push(kind);
    }
  }

  // Phụ thu cuối tuần đang áp dụng: lấy mức cao nhất (bằng nhau thì theo mã); chưa có thì mặc định 0 đồng.
  const weekendEntries: Entry[] = [];
  for (const entry of entries.surcharge) {
    if (isWeekendSurcharge(entry.kind)) {
      weekendEntries.push(entry);
    }
  }
  weekendEntries.sort((a, b) => Number(b.amount) - Number(a.amount) || a.id.localeCompare(b.id));
  const weekendEntry: Entry = weekendEntries[0] ?? { id: '', kind: WEEKEND_SURCHARGE, amount: '0' };

  // When editing a running entry, its saved start date may stay in the past.
  // (Khi sửa một cấu hình đang chạy, ngày bắt đầu đã lưu được phép nằm trong quá khứ.)
  let savedStart: string | undefined = undefined;
  if (draft?.id) {
    savedStart = entries[section].find(entry => entry.id === draft.id)?.start;
  }
  const weeklyDraft = section === 'surcharge' && isWeekendSurcharge(draft?.kind ?? '');

  const routeOptions: string[][] = [];
  for (const route of operations.routes) {
    routeOptions.push([route.id, route.name]);
  }

  // Các ô nhập của từng loại cấu hình.
  const configs = {
    base: [
      { key: 'route', label: 'Tuyến đường', options: routeOptions },
      { key: 'vehicle', label: 'Loại xe', options: sameValueOptions(vehicleTypes) },
      { key: 'amount', label: 'Giá cơ sở (đồng)', type: 'number' },
    ],
    surcharge: [
      { key: 'kind', label: 'Loại phụ thu', options: sameValueOptions(['Cuối tuần', 'Ngày lễ / Tết']) },
      { key: 'start', label: 'Từ ngày', type: 'date' },
      { key: 'end', label: 'Đến ngày', type: 'date' },
      { key: 'amount', label: 'Mức phụ thu (đồng)', type: 'number' },
    ],
    voucher: [
      { key: 'code', label: 'Mã giảm giá' },
      { key: 'kind', label: 'Hình thức giảm', options: sameValueOptions(['Phần trăm', 'Số tiền cố định']) },
      { key: 'amount', label: 'Mức giảm', type: 'number' },
      { key: 'quota', label: 'Số lượng', type: 'number' },
      { key: 'start', label: 'Ngày bắt đầu', type: 'date' },
      { key: 'end', label: 'Hạn sử dụng', type: 'date' },
      { key: 'minimum', label: 'Giá trị đơn tối thiểu (đồng)', type: 'number' },
      { key: 'terms', label: 'Điều kiện áp dụng' },
    ],
  };
  const fields: FareField[] = configs[section];

  // Phụ thu cuối tuần áp dụng hằng tuần nên không có ô ngày.
  let editorFields = fields;
  if (weeklyDraft) {
    editorFields = [];
    for (const field of fields) {
      if (field.key !== 'start' && field.key !== 'end') {
        editorFields.push(field);
      }
    }
  }

  // Bảng phụ thu: gộp "Từ ngày" + "Đến ngày" thành một cột "Thời gian áp dụng".
  let tableFields = fields;
  if (section === 'surcharge') {
    tableFields = [];
    for (const field of fields) {
      if (field.key === 'end') {
        continue;
      }
      if (field.key === 'start') {
        tableFields.push({ ...field, label: 'Thời gian áp dụng' });
      } else {
        tableFields.push(field);
      }
    }
  }

  // Giá cơ sở cùng cặp bến (tính cả chiều ngược lại) và cùng loại xe.
  function matchingPrices(routeId: string, vehicle: string) {
    const route = operations.routes.find(item => item.id === routeId);
    const result: Entry[] = [];
    for (const entry of entries.base) {
      if (vehicle && entry.vehicle !== vehicle) {
        continue;
      }
      if (!routeId) {
        result.push(entry);
        continue;
      }
      const other = operations.routes.find(item => item.id === entry.route);
      if (route && other && farePairKey(route.from, route.to) === farePairKey(other.from, other.to)) {
        result.push(entry);
      }
    }
    return result;
  }

  // Các dòng hiển thị trong bảng.
  const filtered = section === 'base' && Boolean(selectedRoute || selectedVehicle);
  let rows: Entry[];
  if (filtered) {
    rows = matchingPrices(selectedRoute, selectedVehicle);
  } else if (section === 'surcharge') {
    // Phụ thu cuối tuần luôn ở dòng đầu.
    rows = [weekendEntry];
    for (const entry of entries.surcharge) {
      if (!isWeekendSurcharge(entry.kind)) {
        rows.push(entry);
      }
    }
  } else {
    rows = entries[section];
  }

  // Đổi bộ lọc giá cơ sở: cập nhật đường dẫn (?route=&vehicle=) và đóng form.
  function updateFilter(route: string, vehicle: string) {
    const query = new URLSearchParams();
    if (route) query.set('route', route);
    if (vehicle) query.set('vehicle', vehicle);
    setDraft(undefined);
    setDuplicateFilter(undefined);
    setError('');
    setNotice('');
    let url = '/admin/fares';
    if (query.size) {
      url += '?' + query.toString();
    }
    router.replace(url, { scroll: false });
  }

  // Lọc ra các giá trùng và cuộn tới bảng để quản trị viên thấy.
  function revealDuplicates(route: string, vehicle: string) {
    setDuplicateFilter({ route, vehicle });
    requestAnimationFrame(() => document.getElementById('fare-configurations')?.scrollIntoView({ block: 'start' }));
  }

  function closeEditor() {
    setDraft(undefined);
    setDuplicateFilter(undefined);
    setError('');
  }

  // Mở form. Thêm phụ thu mới: mặc định "Ngày lễ / Tết" 40.000đ; thêm giá cơ sở: áp dụng cho tất cả ghế.
  function showEditor(entry: Entry) {
    if (!entry.id && section === 'surcharge') {
      setDraft({ kind: 'Ngày lễ / Tết', amount: '40000', ...entry });
    } else if (!entry.id && section === 'base') {
      setDraft({ ...entry, seat: 'Tất cả' });
    } else {
      setDraft(entry);
    }
    setError('');
    if (!entry.id) {
      setDuplicateFilter(undefined);
    }
  }

  // Chữ hiển thị của một ô trong bảng.
  function format(entry: Entry, field: string) {
    if (field === 'route') {
      return routeName(operations, entry[field]);
    }
    if (field === 'amount') {
      if (entry.kind === 'Phần trăm') {
        return entry.amount + '%';
      }
      return money(Number(entry.amount));
    }
    if (section === 'surcharge' && field === 'start') {
      if (isWeekendSurcharge(entry.kind)) {
        return 'Thứ 6, thứ 7 và Chủ nhật hằng tuần';
      }
      return `${displayDate(entry.start)} – ${displayDate(entry.end)}`;
    }
    if (field === 'start' || field === 'end') {
      return displayDate(entry[field]);
    }
    return entry[field];
  }

  // Thêm cấu hình bị khóa khi bộ lọc tuyến + loại xe đã có giá (phải sửa giá có sẵn).
  const baseFareExists = section === 'base' && Boolean(selectedRoute && selectedVehicle) && rows.length > 0;
  let addTitle: string | undefined = undefined;
  if (section === 'base' && selectedRoute && selectedVehicle && rows.length) {
    addTitle = 'Đã có giá cho tuyến và loại xe này. Chọn Sửa ở cấu hình hiện có.';
  }

  // Bấm "+ Thêm": giá cơ sở thì điền sẵn tuyến và loại xe đang lọc.
  function openAddEditor() {
    if (draft && !draft.id) {
      return;
    }
    if (section === 'base') {
      showEditor({ id: '', route: selectedRoute, vehicle: selectedVehicle });
    } else {
      showEditor({ id: '' });
    }
  }

  // Lưu form sau khi kiểm tra: ngày hợp lệ, phần trăm ≤ 100, mã giảm giá không trùng, đủ trường, giá cơ sở không trùng.
  async function submitFare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) {
      return;
    }
    const form = new FormData(event.currentTarget);
    const values: FormValues = {};
    for (const { key } of editorFields) {
      values[key] = String(form.get(key)).trim();
    }
    if (section === 'base') values.seat = 'Tất cả';
    if (values.code) values.code = values.code.toUpperCase();

    const today = todayInVietnam();
    // Ngày bắt đầu không được trước hôm nay (trừ ngày đã lưu của cấu hình đang chạy); ngày kết thúc không được trước hôm nay.
    if (values.start && ((values.start < today && values.start !== savedStart) || values.end < today)) {
      setError('Vui lòng chọn ngày từ hôm nay trở đi.');
      return;
    }
    if (values.start && values.end < values.start) {
      setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
      return;
    }
    if (values.kind === 'Phần trăm' && Number(values.amount) > 100) {
      setError('Mức giảm phần trăm tối đa là 100%.');
      return;
    }
    if (values.code && rows.some((entry) => entry.id !== draft.id && entry.code === values.code)) {
      setError('Mã giảm giá đã tồn tại.');
      return;
    }
    // Mọi ô đều bắt buộc, trừ "Điều kiện áp dụng".
    if (editorFields.some(({ key }) => key !== 'terms' && !values[key])) {
      setError('Vui lòng điền đầy đủ các trường bắt buộc.');
      return;
    }
    // Giá cơ sở mới (hoặc đổi tuyến/loại xe) không được trùng giá đã có.
    if (section === 'base' && (!draft.id || draft.route !== values.route || draft.vehicle !== values.vehicle)) {
      if (matchingPrices(values.route, values.vehicle).some(entry => entry.id !== draft.id)) {
        revealDuplicates(values.route, values.vehicle);
        setError(duplicateBaseFareMessage);
        return;
      }
    }
    try {
      await saveFare(section, { ...values, id: draft.id });
    } catch (e) {
      const message = (e as Error).message;
      // Server báo trùng giá (vừa có người khác thêm): tải lại rồi hiện các giá trùng.
      if (section === 'base' && message === duplicateBaseFareMessage) {
        try { await refresh(); } catch { /* Keep the validation message if refresh fails. */ }
        revealDuplicates(values.route, values.vehicle);
      }
      setError(message);
      return;
    }
    setNotice('Đã lưu cấu hình.');
    setDraft(undefined);
  }

  // Đổi loại phụ thu: nếu đổi sang loại khác thì điền mức phụ thu gợi ý của loại đó.
  function changeSurchargeKind(kind: string) {
    setDraft(previous => {
      if (!previous) {
        return previous;
      }
      let amount = previous.amount ?? '';
      if (kind !== previous.kind) {
        amount = surchargeDefaults[kind] ?? previous.amount ?? '';
      }
      return { ...previous, kind, amount };
    });
  }

  // Cập nhật một ô trong cấu hình đang sửa.
  function changeDraftField(key: string, value: string) {
    setDraft(previous => {
      if (!previous) {
        return previous;
      }
      return { ...previous, [key]: value };
    });
  }

  // Ô nhập của một trường trong form (phụ thuộc loại cấu hình và loại ô).
  function renderFieldInput({ key, label, options, type }: FareField, current: Entry): ReactNode {
    if (weeklyDraft && key === 'kind') {
      return <input name="kind" value={WEEKEND_SURCHARGE} readOnly />;
    }
    if (section === 'surcharge' && key === 'kind') {
      return <EditableSelect name="kind" label="Loại phụ thu" value={current.kind ?? ''} options={surchargeKinds} onChange={changeSurchargeKind} />;
    }
    if (section === 'surcharge' && key === 'amount') {
      return <input name="amount" type="number" min={0} step={1} required value={current.amount ?? ''} onChange={event => changeDraftField('amount', event.target.value)} />;
    }
    if (options) {
      return <select name={key} required defaultValue={current[key] ?? ''}><option value="">Chọn {label.toLowerCase()}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>;
    }
    if (type === 'date') {
      // Ngày nhỏ nhất: "Đến ngày" không trước "Từ ngày" và hôm nay; "Từ ngày" không trước hôm nay (trừ ngày đã lưu trước đó).
      const today = todayInVietnam();
      let min = today;
      if (key === 'end') {
        if (current.start > today) {
          min = current.start;
        }
      } else if (savedStart && savedStart < today) {
        min = savedStart;
      }
      return <input name={key} type="date" required min={min} value={current[key] ?? ''} onChange={event => changeDraftField(key, event.target.value)} />;
    }
    // Ô số: số lượng và mức giảm của mã giảm giá tối thiểu là 1, còn lại tối thiểu là 0.
    let min: number | undefined = undefined;
    if (type === 'number') {
      min = 0;
      if (key === 'quota' || (section === 'voucher' && key === 'amount')) {
        min = 1;
      }
    }
    let defaultValue: string | undefined = current[key];
    if (defaultValue === undefined || defaultValue === null) {
      defaultValue = key === 'minimum' ? '0' : undefined;
    }
    return <input name={key} type={type ?? 'text'} min={min} required={key !== 'terms'} defaultValue={defaultValue} />;
  }

  // Xóa một cấu hình (hỏi xác nhận trước).
  async function removeEntry(entry: Entry) {
    if (!window.confirm('Xóa cấu hình này?')) {
      return;
    }
    try {
      await deleteFare(section, entry.id);
    } catch(e) {
      setNotice((e as Error).message);
      return;
    }
    setError('');
    setNotice('Đã xóa cấu hình.');
  }

  // Sửa cấu hình hiện dạng hộp thoại; thêm mới hiện dạng form trong trang.
  const Editor = draft?.id ? Modal : InlineForm;

  let editorTitle = `${draft?.id ? 'Sửa' : 'Thêm'} ${sections[section].toLowerCase()}`;
  if (weeklyDraft) {
    editorTitle = 'Sửa phụ thu cuối tuần';
  }

  let filterMessage = 'Chưa có cấu hình giá phù hợp. Bạn có thể chọn Thêm giá cơ sở để tự nhập giá.';
  if (rows.length) {
    filterMessage = 'Đang hiện ' + rows.length + ' cấu hình giá đã có cho bộ lọc này. Chọn Sửa hoặc Xóa ở dòng cần xử lý.';
  }

  const tableHeaders: string[] = [];
  for (const field of tableFields) {
    tableHeaders.push(field.label);
  }
  tableHeaders.push('Thao tác');

  return <>
    <Heading title="Giá vé và khuyến mãi" description="Thiết lập giá cơ sở theo tuyến và loại xe, phụ thu và voucher.">
      <button className="ft-primary-button" aria-expanded={Boolean(draft && !draft.id)} disabled={busy || baseFareExists} title={addTitle} onClick={openAddEditor}>+ Thêm {sections[section].toLowerCase()}</button>
    </Heading>
    <nav className="ft-tabs ft-operation-tabs" aria-label="Nhóm cấu hình giá vé">
      {sectionKeys.map((key) => (
        <Link prefetch={false} key={key} href={fareLinks[key]} scroll={false} aria-current={section === key ? 'page' : undefined}>
          {sections[key]}
        </Link>
      ))}
    </nav>
    {draft && <Editor title={editorTitle} onClose={closeEditor}>
      {section === 'base' && <p className="ft-secondary">Mỗi cặp bến và loại xe chỉ cần một cấu hình giá, áp dụng cho cả hai chiều.</p>}
      {weeklyDraft && <p className="ft-secondary">Tự áp dụng thứ 6, thứ 7 và Chủ nhật hằng tuần theo ngày xuất bến. Nhập 0 đồng để tắt phụ thu.</p>}
      <form onSubmit={submitFare}>
        <div className="ft-form-grid">{editorFields.map((field) => <label key={field.key} className="ft-form-field"><span>{field.label}</span>
          {renderFieldInput(field, draft)}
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
          <option value="">Tất cả loại xe</option>{vehicleTypes.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
      </div>}
      {filtered && <div className="ft-notice" role="status">
        <span>{filterMessage}</span>
        <button type="button" onClick={() => updateFilter('', '')}>Hiện tất cả</button>
      </div>}
      {notice && <p className="ft-notice" role="status">{notice}</p>}
      <Table paginate headers={tableHeaders} empty={!rows.length}>
        {rows.map((entry) => <tr key={entry.id || 'weekend'}>{tableFields.map(({ key }) => <td key={key}>{format(entry, key)}{section === 'base' && key === 'route' && <span className="ft-secondary">Mã giá: {entry.id}</span>}</td>)}<td>
          <div className="ft-row-actions"><button disabled={busy} onClick={() => showEditor(entry)}>Sửa</button>
          {!(section === 'surcharge' && isWeekendSurcharge(entry.kind)) && <button disabled={busy} className="danger" onClick={() => removeEntry(entry)}>Xóa</button>}</div>
        </td></tr>)}
      </Table>
      <p className="ft-secondary">Giá thanh toán = Giá cơ sở + Phụ thu − Mức giảm.</p>
    </section>
  </>;
}
