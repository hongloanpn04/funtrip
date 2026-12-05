"use client";

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from "react";
import { InlineForm, Modal, Pagination, usePagination } from '../_components/ui';
import type { Data, Row, TabKey } from '../_lib/operations';
import { tripSections } from '../_lib/trip-navigation';
import { useAdmin } from '../_lib/store';
import CityCombobox from '../_components/CityCombobox';
import DateTime24 from '../_components/DateTime24';
import { duplicateRouteMessage, routeDirectionKey } from '@/lib/fare-routes';

const endpoints: Record<TabKey, string> = {
  routes: '/api/tuyen_duong', drivers: '/api/tai_xe', vehicles: '/api/phuong_tien', trips: '/api/chuyen_xe',
};
type Option = { value: string; label: string };
type Field = {
  key: string;
  label: string;
  type?: "text" | "number" | "select" | "datetime-local" | "city";
  placeholder?: string;
  options?: (form: Record<string, string>, data: Data) => Option[];
};
type Column = { key: string; label: string; align?: 'center'; render?: (row: Row, data: Data) => string };
type TabConfig = {
  title: string; description: string;
  columns: Column[]; fields: Field[];
};

/* ---------- Hằng số & tiện ích ---------- */
const VEHICLE_TYPES = ["Limousine", "Giường nằm", "Ghế ngồi"];
const opt = (list: string[]): Option[] => list.map((v) => ({ value: v, label: v }));
const pad = (n: number) => String(n).padStart(2, "0");
const fmt = (s?: string) => {
  if (!s) return "—";
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const time = (s: string) => new Date(s).getTime();
const find = (data: Data, tab: TabKey, id: string) => data[tab].find((r) => r.id === id);
function estimatedArrival(form: Record<string, string>, data: Data) {
  const duration = Number(find(data, 'routes', form.route)?.duration);
  // Calculate with the entered wall-clock date, independent of browser timezone.
  const departure = form.depart ? Date.parse(`${form.depart}:00Z`) : NaN;
  if (!Number.isFinite(departure) || !Number.isFinite(duration) || duration <= 0) return '';
  return new Date(departure + duration * 60_000).toISOString().slice(0, 16);
}
const labelOf = (data: Data, tab: TabKey, id: string, key: string) => find(data, tab, id)?.[key] ?? id ?? "—";
const isUsable = (s = "") => ["Đang hoạt động", "Sẵn sàng", "Đang sử dụng", "Đã lên lịch"].includes(s);
const statusClass = (s = "") =>
  s.includes("chạy") ? "running" : isUsable(s) ? "active" : /(bảo trì|tạm|ngưng|hủy)/i.test(s) ? "warn" : "";

/* ---------- Cấu hình các đối tượng quản lý ---------- */
const tabs: Record<TabKey, TabConfig> = {
  routes: {
    title: "Quản lý tuyến đường",
    description: "Quản lý điểm đi, điểm đến và thông tin tuyến đường.",
    columns: [
      { key: "id", label: "Mã tuyến" }, { key: "name", label: "Tên tuyến" }, { key: "from", label: "Điểm đi" },
      { key: "to", label: "Điểm đến" }, { key: "distance", label: "Khoảng cách", render: (r) => `${r.distance} km` },
      { key: "duration", label: "Thời gian dự kiến", render: (r) => `${(Number(r.duration) / 60).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} giờ` }, { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã tuyến", placeholder: "VD: T004" },
      { key: "name", label: "Tên tuyến", placeholder: "TP.HCM - Đà Lạt" },
      { key: "from", label: "Điểm đi", type: "city" },
      { key: "to", label: "Điểm đến", type: "city" },
      { key: "distance", label: "Khoảng cách (km)", type: "number", placeholder: "300" },
      { key: "duration", label: "Thời gian dự kiến (giờ)", type: "number", placeholder: "VD: 6 hoặc 1.5" },
      { key: "status", label: "Trạng thái", type: "select", options: () => opt(["Đang hoạt động", "Tạm ngưng"]) },
    ],
  },
  trips: {
    title: "Quản lý chuyến xe",
    description: "Sắp xếp chuyến, tuyến, xe, tài xế và thời gian khởi hành.",
    columns: [
      { key: "id", label: "Mã chuyến" },
      { key: "route", label: "Tuyến đường", render: (r, d) => labelOf(d, "routes", r.route, "name") },
      { key: "vehicle", label: "Xe", render: (r, d) => labelOf(d, "vehicles", r.vehicle, "plate") },
      { key: "driver", label: "Tài xế", render: (r, d) => labelOf(d, "drivers", r.driver, "name") },
      { key: "depart", label: "Xuất bến", render: (r) => fmt(r.depart) },
      { key: "arrive", label: "Dự kiến đến", render: (r) => fmt(r.arrive) },
      { key: "tickets", label: "Vé đã đặt" },
      { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã chuyến", placeholder: "VD: CX004" },
      { key: "route", label: "Tuyến đường", type: "select", options: (_, d) => d.routes.filter((r) => isUsable(r.status)).map((r) => ({ value: r.id, label: r.name })) },
      { key: "vehicle", label: "Xe", type: "select", options: (_, d) => d.vehicles.filter((v) => v.status === "Sẵn sàng").map((v) => ({ value: v.id, label: `${v.plate} · ${v.type}` })) },
      { key: "driver", label: "Tài xế", type: "select", options: (_, d) => d.drivers.filter((x) => isUsable(x.status)).map((x) => ({ value: x.id, label: x.name })) },
      { key: "depart", label: "Ngày giờ xuất bến", type: "datetime-local" },
      { key: "arrive", label: "Ngày giờ đến dự kiến", type: "datetime-local" },
      { key: "status", label: "Trạng thái", type: "select", options: () => opt(["Đã lên lịch", "Đang chạy", "Hoàn thành", "Đã hủy"]) },
    ],
  },
  drivers: {
    title: "Quản lý tài xế",
    description: "Quản lý hồ sơ tài xế và tình trạng phân công chuyến.",
    columns: [
      { key: "id", label: "Mã tài xế" }, { key: "name", label: "Họ và tên" }, { key: "phone", label: "Số điện thoại" },
      { key: "license", label: "Hạng bằng lái" }, { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã tài xế", placeholder: "TX005" },
      { key: "name", label: "Họ và tên", placeholder: "Nguyễn Văn A" },
      { key: "phone", label: "Số điện thoại", placeholder: "0901234567" },
      { key: "license", label: "Hạng bằng lái", type: "select", options: () => opt(["D", "E", "FC"]) },
      { key: "status", label: "Trạng thái", type: "select", options: () => opt(["Đang hoạt động", "Tạm nghỉ"]) },
    ],
  },
  vehicles: {
    title: "Quản lý phương tiện",
    description: "Quản lý biển số, loại xe, số ghế, số tầng và trạng thái hoạt động.",
    columns: [
      { key: "id", label: "Mã xe" }, { key: "plate", label: "Biển số" }, { key: "type", label: "Loại xe" },
      { key: "capacity", label: "Số ghế", align: 'center' }, { key: "floors", label: "Số tầng", align: 'center' }, { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã xe", placeholder: "X005" },
      { key: "plate", label: "Biển số", placeholder: "51B-123.45" },
      { key: "type", label: "Loại xe", type: "select", options: () => opt(VEHICLE_TYPES) },
      { key: "capacity", label: "Số ghế", type: "number", placeholder: "34" },
      { key: "floors", label: "Số tầng", type: "select", options: () => opt(["1", "2"]) },
      { key: "status", label: "Trạng thái", type: "select", options: () => opt(["Sẵn sàng", "Bảo trì"]) },
    ],
  },
};

/* ---------- Kiểm tra dữ liệu (thêm mới / chỉnh sửa) ---------- */
function validate(tab: TabKey, form: Record<string, string>, editingId: string | null, data: Data, fields: Field[]): string[] {
  const errs: string[] = [];
  const v = (k: string) => (form[k] ?? "").trim();

  // Thông tin bắt buộc
  const missing = fields.filter((f) => !v(f.key)).map((f) => f.label);
  if (missing.length) errs.push(`Vui lòng nhập: ${missing.join(", ")}.`);

  // Mã không trùng lặp
  if (v("id") && data[tab].some((r) => r.id.toLowerCase() === v("id").toLowerCase() && r.id !== editingId))
    errs.push("Mã đã tồn tại, vui lòng chọn mã khác.");

  const hasScheduled = (key: "vehicle" | "driver", id: string) =>
    data.trips.some((t) => t[key] === id && t.status === "Đã lên lịch");

  if (tab === "routes") {
    if (v("from") && v("to") && v("from").toLowerCase() === v("to").toLowerCase()) errs.push("Điểm đi và điểm đến không được trùng nhau.");
    if (v("from") && v("to")) {
      const previous = data.routes.find(route => route.id === editingId);
      const direction = routeDirectionKey(v("from"), v("to"));
      if (!previous || routeDirectionKey(previous.from, previous.to) !== direction) {
        const duplicate = data.routes.find(route => route.id !== editingId && routeDirectionKey(route.from, route.to) === direction);
        if (duplicate) errs.push(duplicateRouteMessage(duplicate.id));
      }
    }
    if (v("distance") && !(Number(v("distance")) > 0)) errs.push("Khoảng cách phải là số lớn hơn 0.");
    if (v("duration") && (!Number.isFinite(Number(v("duration"))) || Math.round(Number(v("duration")) * 60) < 1)) errs.push("Thời gian dự kiến phải là số giờ dương hợp lệ.");
  }

  if (tab === "drivers") {
    if (v("phone") && !/^0\d{9}$/.test(v("phone"))) errs.push("Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.");
    if (editingId && !isUsable(v("status")) && hasScheduled("driver", editingId)) errs.push("Tài xế đang được phân công chuyến chưa chạy, không thể chuyển sang tạm nghỉ.");
  }

  if (tab === "vehicles") {
    if (v("plate") && data.vehicles.some((x) => x.plate.toLowerCase() === v("plate").toLowerCase() && x.id !== editingId)) errs.push("Biển số đã được đăng ký cho xe khác.");
    const cap = Number(v("capacity"));
    if (v("capacity") && (!Number.isInteger(cap) || cap < 1 || cap > 50)) errs.push("Số ghế phải là số nguyên từ 1 đến 50.");
    if (v("capacity") && cap < Number(v("floors"))) errs.push("Mỗi tầng cần có ít nhất một ghế.");
    if (editingId && v("status") === "Bảo trì" && hasScheduled("vehicle", editingId)) errs.push("Xe đang được phân công chuyến chưa chạy, không thể chuyển sang bảo trì.");
  }

  if (tab === "trips" && v("depart") && v("arrive")) {
    const dep = time(v("depart")), arr = time(v("arrive"));
    const old = editingId ? find(data, "trips", editingId) : undefined;
    if (dep < Date.now() && old?.depart !== v("depart")) errs.push("Ngày giờ xuất bến không được ở quá khứ.");
    if (arr < Date.now() && old?.arrive !== v("arrive")) errs.push("Ngày giờ đến dự kiến không được ở quá khứ.");
    if (arr <= dep) errs.push("Ngày giờ đến phải sau ngày giờ xuất bến.");
    else {
      // Xe và tài xế không bị trùng lịch phân công trong khoảng thời gian của chuyến
      const overlap = (key: "vehicle" | "driver") =>
        data.trips.find((t) => t.id !== editingId && t[key] === v(key) && t.status !== "Đã hủy" && t.status !== "Hoàn thành" && time(t.depart) < arr && time(t.arrive) > dep);
      const vOver = overlap("vehicle"), dOver = overlap("driver");
      if (vOver) errs.push(`Xe đã được phân công chuyến ${vOver.id} (${fmt(vOver.depart)} – ${fmt(vOver.arrive)}).`);
      if (dOver) errs.push(`Tài xế đã được phân công chuyến ${dOver.id} (${fmt(dOver.depart)} – ${fmt(dOver.arrive)}).`);
    }
  }
  return errs;
}

/* ---------- Trang chính ---------- */
export default function TripsAdminPage({ activeTab }: { activeTab: TabKey }) {
  const { operations: data, refresh } = useAdmin();
  const router = useRouter();
  const pending = useRef(false);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [saving, setSaving] = useState(false);

  const config = tabs[activeTab];
  const formFields = config.fields.filter(field => field.key !== 'id' || editingId);
  const label = tripSections.find((section) => section.key === activeTab)!.label;
  const rows = data[activeTab];
  const previousRoute = data.routes.find(route => route.id === editingId);
  const duplicateRoutes = activeTab === 'routes' && modalOpen && form.from?.trim() && form.to?.trim()
    && (!previousRoute || routeDirectionKey(previousRoute.from, previousRoute.to) !== routeDirectionKey(form.from, form.to))
    ? data.routes.filter(route => route.id !== editingId && routeDirectionKey(route.from, route.to) === routeDirectionKey(form.from, form.to))
    : [];
  const filteredRows = (() => {
    if (duplicateRoutes.length) return duplicateRoutes;
    const kw = search.trim().toLocaleLowerCase("vi");
    if (!kw) return rows;
    return rows.filter((row) =>
      config.columns.some((c) => (c.render ? c.render(row, data) : row[c.key] ?? "").toLocaleLowerCase("vi").includes(kw)),
    );
  })();

  const pagination = usePagination(filteredRows, activeTab + '|' + search + '|' + filteredRows.map(row => row.id).join('|'));

  function openAdd() {
    if (modalOpen && !editingId) return;
    const initial: Record<string, string> = {};
    for (const field of config.fields) {
      initial[field.key] = field.type === "select" ? field.options?.(initial, data)[0]?.value ?? "" : "";
    }
    setEditingId(null); setForm(initial); setErrors([]); setModalOpen(true);
  }
  function openEdit(row: Row) {
    setEditingId(row.id);
    setForm({ ...row, ...(activeTab === 'routes' ? { duration: String(Number(row.duration) / 60) } : {}) });
    setErrors([]); setModalOpen(true);
  }
  function setField(key: string, value: string) {
    if (activeTab === 'routes' && (key === 'from' || key === 'to')) setErrors([]);
    if (activeTab === 'vehicles' && key === 'capacity' && value !== '') {
      const seats = Number(value);
      if (!Number.isFinite(seats)) return;
      value = String(Math.max(1, Math.min(50, Math.trunc(seats))));
    }
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (activeTab === 'routes' && (key === 'from' || key === 'to')) {
        const generatedName = (fields: Record<string, string>) =>
          fields.from?.trim() && fields.to?.trim()
            ? `${fields.from.trim()} - ${fields.to.trim()}`
            : '';
        if (!prev.name?.trim() || prev.name.trim() === generatedName(prev)) {
          next.name = generatedName(next);
        }
        if (!editingId) {
          const reverseOf = (fields: Record<string, string>) => fields.from?.trim() && fields.to?.trim()
            ? data.routes.find(route => routeDirectionKey(route.from, route.to) === routeDirectionKey(fields.to, fields.from)) : undefined;
          const before = reverseOf(prev), reverse = reverseOf(next);
          for (const field of ['distance', 'duration']) {
            const suggested = (route: Row) => field === 'duration' ? String(Number(route.duration) / 60) : route.distance;
            if (!prev[field]?.trim() || (before && prev[field] === suggested(before))) next[field] = reverse ? suggested(reverse) : '';
          }
        }
      }
      if (activeTab === 'trips' && (key === 'route' || key === 'depart')) {
        if (!prev.arrive || prev.arrive === estimatedArrival(prev, data)) {
          next.arrive = estimatedArrival(next, data);
        }
      }
      return next;
    });
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending.current) return;
    const problems = validate(activeTab, form, editingId, data, formFields);
    if (problems.length) { setErrors(problems); return; }
    const next = Object.fromEntries(formFields.map((f) => [f.key, (form[f.key] ?? '').trim()]));
    // The route API stores whole minutes; the form and table use hours.
    if (activeTab === 'routes') next.duration = String(Math.round(Number(next.duration) * 60));
    pending.current = true;
    setSaving(true);
    setErrors([]);
    try {
      const response = await fetch(endpoints[activeTab], {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...next, ...(activeTab === 'trips' ? { depart: new Date(next.depart+':00+07:00').toISOString(), arrive: new Date(next.arrive+':00+07:00').toISOString() } : {}), originalId: editingId }),
      });
      const result = await response.json();
      if (!response.ok) { setErrors([result.message ?? 'Không thể lưu dữ liệu.']); if (activeTab === 'routes' && response.status === 409) await refresh(); return; }
      await refresh();
      setSearch(''); setModalOpen(false);
      setNotice(null);
      if (activeTab === 'trips') {
        const vehicleType = find(data, 'vehicles', next.vehicle)?.type ?? '';
        const query = new URLSearchParams({ route: next.route, vehicle: vehicleType });
        router.push('/admin/fares?' + query.toString());
      }
    } catch {
      setErrors(['Không nhận được phản hồi. Hãy tải lại danh sách để kiểm tra trước khi thử lại.']);
    } finally { pending.current = false; setSaving(false); }
  }
  async function remove(row: Row) {
    if (pending.current) return;
    const related = activeTab === 'routes'
      ? 'Các chuyến xe và cấu hình giá cơ sở gắn với tuyến cũng sẽ bị xóa.'
      : activeTab === 'drivers' || activeTab === 'vehicles'
        ? 'Các chuyến xe gắn với bản ghi này cũng sẽ bị xóa.'
        : 'Chuyến xe sẽ bị xóa.';
    const confirmation = `Bạn có chắc muốn xóa ${row.id}?\n${related}\nChỉ được xóa khi các chuyến liên quan chưa có đơn đặt vé. Đơn đã hủy vẫn được giữ lịch sử.`;
    if (!window.confirm(confirmation)) return;
    pending.current = true; setSaving(true);
    try {
      const response = await fetch(endpoints[activeTab] + '?id=' + encodeURIComponent(row.id), { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) { setNotice({ ok: false, text: result.message ?? 'Không thể xóa dữ liệu.' }); return; }
      await refresh();
      setNotice(null);
    } catch { setNotice({ ok: false, text: 'Không nhận được phản hồi. Hãy tải lại danh sách để kiểm tra.' }); }
    finally { pending.current = false; setSaving(false); }
  }
  const cell = (row: Row, col: Column) => {
    if (col.key === "id") return <strong className="ft-id">{row.id}</strong>;
    if (col.key === "status") return <span className={`ft-status ${statusClass(row.status)}`}><span />{row.status}</span>;
    return col.render ? col.render(row, data) : row[col.key] ?? "—";
  };

  const Editor = editingId ? Modal : InlineForm;

  return (
    <>
        <section className="ft-page-heading">
          <div>
                <h1>{config.title}</h1>
            <p>{config.description}</p>
          </div>
          <button type="button" className="ft-primary-button" aria-expanded={modalOpen && !editingId} disabled={saving} onClick={openAdd}><span aria-hidden="true">＋</span> Thêm mới</button>
        </section>

        <nav className="ft-tabs ft-operation-tabs" aria-label="Danh mục vận hành">
          {tripSections.map(({ key, href, label, icon }) => (
            <Link prefetch={false} key={key} href={href} scroll={false} aria-current={key === activeTab ? 'page' : undefined}>
              <span aria-hidden="true">{icon}</span>{label}
            </Link>
          ))}
        </nav>

        {modalOpen && (
          <Editor title={`${editingId ? "Chỉnh sửa" : "Thêm mới"} ${label.toLocaleLowerCase("vi")}`} onClose={() => { if (!saving) setModalOpen(false); }}>
              <form onSubmit={save} noValidate>
                <div className="ft-form-grid">
                  {formFields.map((f) => (
                    <label className="ft-form-field" key={f.key}>
                      <span>{f.label}<b> *</b></span>
                      {f.type === "datetime-local" ? <DateTime24 label={f.label} value={form[f.key] ?? ''} minDate={f.key === 'arrive' ? form.depart?.slice(0, 10) : undefined} onChange={value => setField(f.key, value)} /> : f.type === "city" ? <CityCombobox label={f.label} value={form[f.key] ?? ''} existing={data.routes.flatMap(route => [route.from, route.to])} onChange={value => setField(f.key, value)} /> : f.type === "select" ? (
                        <select className="ex-select" value={form[f.key] ?? ""} onChange={(e) => setField(f.key, e.target.value)}>
                          <option value="">— Chọn —</option>
                          {editingId && form[f.key] && !f.options?.(form, data).some(o => o.value === form[f.key]) && <option value={form[f.key]}>{form[f.key]}</option>}
                          {f.options?.(form, data).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : (
                        <input
                          type={f.type ?? "text"}
                          step={activeTab === 'routes' && f.key === 'duration' ? 'any' : undefined}
                          min={activeTab === 'vehicles' && f.key === 'capacity' ? 1 : undefined}
                          max={activeTab === 'vehicles' && f.key === 'capacity' ? 50 : undefined}
                          inputMode={activeTab === 'vehicles' && f.key === 'capacity' ? 'numeric' : undefined}
                          onKeyDown={event => {
                            if (activeTab === 'vehicles' && f.key === 'capacity' && ['-', '+', '.', ',', 'e', 'E'].includes(event.key)) event.preventDefault();
                          }}
                          value={form[f.key] ?? ""}
                          placeholder={f.placeholder}
                          disabled={f.key === "id" && Boolean(editingId)}
                          onChange={(e) => setField(f.key, e.target.value)}
                        />
                      )}
                    </label>
                  ))}
                </div>
                {duplicateRoutes.length > 0 && <div className="ft-notice is-error" role="alert">
                  <div>{duplicateRouteMessage(duplicateRoutes.map(route => route.id).join(', '))} <a href="#operation-list">Xem tuyến đã có</a></div>
                </div>}
                {errors.length > 0 && <ul className="ex-errors" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
                <div className="ft-modal-actions">
                  <button type="button" className="ft-outline-button" disabled={saving} onClick={() => setModalOpen(false)}>Hủy</button>
                  <button type="submit" className="ft-primary-button" disabled={saving || duplicateRoutes.length > 0}>{saving ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Lưu"}</button>
                </div>
              </form>
          </Editor>
        )}
        <section className="ft-summary-grid ft-trip-stats">
          <article className="ft-summary-card"><div className="ft-summary-icon mint">▦</div><div><span>Tổng số bản ghi</span><strong>{rows.length}</strong></div></article>
          <article className="ft-summary-card"><div className="ft-summary-icon blue">✓</div><div><span>Đang khai thác</span><strong>{rows.filter((r) => isUsable(r.status)).length}</strong></div></article>
        </section>

        <section id="operation-list" className="ft-data-panel">
          <div className="ft-panel-head">
            <h2>Danh sách {label.toLocaleLowerCase("vi")}</h2>
            <div className="ft-panel-actions">
              <label className="ft-search"><span>⌕</span><input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm kiếm thông tin" placeholder="Tìm kiếm thông tin..." /></label>
              <button className="ft-outline-button" onClick={() => setSearch("")}>Làm mới bộ lọc</button>
            </div>
          </div>

          {duplicateRoutes.length > 0 && <p className="ft-notice" role="status">Đang hiển thị tuyến đã có cho cặp điểm đi – điểm đến bạn vừa chọn. Bạn có thể sửa hoặc xóa ở đây.</p>}

          {notice && (
            <div className={`ft-notice ${notice.ok ? "" : "is-error"}`} role="status">
              <span>{notice.ok ? "✓" : "!"}</span>{notice.text}
              <button onClick={() => setNotice(null)} aria-label="Đóng thông báo">×</button>
            </div>
          )}

          <div className="ft-table-wrap">
            <table className="ft-table ft-responsive-table">
              <thead>
                <tr>{config.columns.map((c) => <th key={c.key} className={c.align === 'center' ? 'ft-number-center' : undefined}>{c.label}</th>)}<th className="ft-actions-heading">Thao tác</th></tr>
              </thead>
              <tbody>
                {pagination.visible.map((row) => (
                  <tr key={row.id}>
                    {config.columns.map((c) => <td key={c.key} data-label={c.label} className={c.align === 'center' ? 'ft-number-center' : undefined}>{cell(row, c)}</td>)}
                    <td data-label="Thao tác">
                      <div className="ft-row-actions">
                        <button disabled={saving} onClick={() => openEdit(row)}>Sửa</button>
                        <button className="danger" disabled={saving} onClick={() => remove(row)}>Xóa</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredRows.length === 0 && (
                  <tr><td colSpan={config.columns.length + 1} className="ft-empty"><strong>Không tìm thấy dữ liệu</strong><p>Thử thay đổi từ khóa tìm kiếm hoặc thêm bản ghi mới.</p></td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination state={pagination} />
        </section>
    </>
  );
}
