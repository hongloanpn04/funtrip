"use client";

import Link from 'next/link';
import { useState } from "react";
import { InlineForm, Modal } from '../_components/ui';
import { useAdmin } from '../_lib/store';
import { seatCodesByFloor, type Data, type Row, type TabKey } from '../_lib/operations';
import { tripSections } from '../_lib/trip-navigation';

type Option = { value: string; label: string };
type Field = {
  key: string;
  label: string;
  type?: "text" | "number" | "select" | "datetime-local";
  placeholder?: string;
  options?: (form: Record<string, string>, data: Data) => Option[];
};
type Column = { key: string; label: string; render?: (row: Row, data: Data) => string };
type TabConfig = {
  title: string; description: string;
  columns: Column[]; fields: Field[];
};

/* ---------- Hằng số & tiện ích ---------- */
const VEHICLE_TYPES = ["Limousine", "Giường nằm", "Ghế ngồi"];
const SEAT_LAYOUT: Record<string, { left: number; right: number }> = {
  "Limousine": { left: 1, right: 2 },
  "Giường nằm": { left: 2, right: 2 },
  "Ghế ngồi": { left: 2, right: 2 },
};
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
      { key: "duration", label: "Thời gian dự kiến", render: (r) => `${r.duration} phút` }, { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã tuyến", placeholder: "VD: T004" },
      { key: "name", label: "Tên tuyến", placeholder: "TP.HCM - Đà Lạt" },
      { key: "from", label: "Điểm đi", placeholder: "TP. Hồ Chí Minh" },
      { key: "to", label: "Điểm đến", placeholder: "Đà Lạt" },
      { key: "distance", label: "Khoảng cách (km)", type: "number", placeholder: "300" },
      { key: "duration", label: "Thời gian dự kiến (phút)", type: "number", placeholder: "360" },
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
    description: "Theo dõi biển số, loại xe, sơ đồ ghế và tình trạng hoạt động.",
    columns: [
      { key: "id", label: "Mã xe" }, { key: "plate", label: "Biển số" }, { key: "type", label: "Loại xe" },
      { key: "seatmap", label: "Sơ đồ ghế", render: (r, d) => labelOf(d, "seats", r.seatmap, "name") },
      { key: "capacity", label: "Số ghế" }, { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã xe", placeholder: "X005" },
      { key: "plate", label: "Biển số", placeholder: "51B-123.45" },
      { key: "type", label: "Loại xe", type: "select", options: () => opt(VEHICLE_TYPES) },
      { key: "seatmap", label: "Sơ đồ ghế", type: "select", options: (f, d) => d.seats.filter((s) => s.type === f.type).map((s) => ({ value: s.id, label: s.name })) },
      { key: "capacity", label: "Số ghế", type: "number", placeholder: "Tự điền theo sơ đồ" },
      { key: "status", label: "Trạng thái", type: "select", options: () => opt(["Sẵn sàng", "Bảo trì"]) },
    ],
  },
  seats: {
    title: "Quản lý sơ đồ ghế",
    description: "Cấu hình sơ đồ ghế theo loại xe và số lượng ghế.",
    columns: [
      { key: "id", label: "Mã sơ đồ" }, { key: "name", label: "Tên sơ đồ" }, { key: "type", label: "Loại xe" },
      { key: "floors", label: "Số tầng" }, { key: "capacity", label: "Số ghế" }, { key: "status", label: "Trạng thái" },
    ],
    fields: [
      { key: "id", label: "Mã sơ đồ", placeholder: "SG004" },
      { key: "name", label: "Tên sơ đồ", placeholder: "Limousine 34 chỗ" },
      { key: "type", label: "Loại xe", type: "select", options: () => opt(VEHICLE_TYPES) },
      { key: "capacity", label: "Số ghế", type: "number", placeholder: "34" },
      { key: "floors", label: "Số tầng", type: "select", options: () => opt(["1", "2"]) },
      { key: "status", label: "Trạng thái", type: "select", options: () => opt(["Đang sử dụng", "Ngưng sử dụng"]) },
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
    if (v("distance") && !(Number(v("distance")) > 0)) errs.push("Khoảng cách phải là số lớn hơn 0.");
    if (v("duration") && (!Number.isInteger(Number(v("duration"))) || Number(v("duration")) < 1)) errs.push("Thời gian dự kiến phải là số phút nguyên dương.");
  }

  if (tab === "drivers") {
    if (v("phone") && !/^0\d{9}$/.test(v("phone"))) errs.push("Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0.");
    if (editingId && !isUsable(v("status")) && hasScheduled("driver", editingId)) errs.push("Tài xế đang được phân công chuyến chưa chạy, không thể chuyển sang tạm nghỉ.");
  }

  if (tab === "vehicles") {
    if (v("plate") && data.vehicles.some((x) => x.plate.toLowerCase() === v("plate").toLowerCase() && x.id !== editingId)) errs.push("Biển số đã được đăng ký cho xe khác.");
    const cap = Number(v("capacity"));
    if (v("capacity") && (!Number.isInteger(cap) || cap < 1 || cap > 60)) errs.push("Số ghế phải là số nguyên từ 1 đến 60.");
    const map = find(data, "seats", v("seatmap"));
    if (map && v("capacity") && map.capacity !== v("capacity")) errs.push(`Số ghế phải khớp với sơ đồ đã chọn (${map.capacity} ghế).`);
    if (editingId && v("status") === "Bảo trì" && hasScheduled("vehicle", editingId)) errs.push("Xe đang được phân công chuyến chưa chạy, không thể chuyển sang bảo trì.");
  }

  if (tab === "seats") {
    const cap = Number(v("capacity"));
    if (v("capacity") && (!Number.isInteger(cap) || cap < 1 || cap > 60)) errs.push("Số ghế phải là số nguyên từ 1 đến 60.");
    if (cap < Number(v("floors"))) errs.push("Mỗi tầng cần có ít nhất một ghế.");
    const current = editingId ? find(data, "seats", editingId) : undefined;
    if (current && data.vehicles.some((vehicle) => vehicle.seatmap === editingId) &&
      ["type", "capacity", "floors"].some((key) => current[key] !== v(key))) {
      errs.push("Sơ đồ đang được gán cho xe. Hãy tạo sơ đồ mới để đổi loại xe, số ghế hoặc số tầng.");
    }
  }

  if (tab === "trips" && v("depart") && v("arrive")) {
    const dep = time(v("depart")), arr = time(v("arrive"));
    const old = editingId ? find(data, "trips", editingId) : undefined;
    if (dep < Date.now() && old?.depart !== v("depart")) errs.push("Ngày giờ xuất bến không được ở quá khứ.");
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

/* ---------- Kiểm tra ràng buộc khi xóa ---------- */
function deleteBlocker(tab: TabKey, row: Row, data: Data): string | null {
  const ids = (list: Row[]) => list.map((t) => t.id).join(", ");
  if (tab === "trips" && Number(row.tickets) > 0) return `Chuyến ${row.id} đã có ${row.tickets} vé đang giữ chỗ, đã thanh toán hoặc đã lên xe.`;
  if (tab === "vehicles" || tab === "drivers") {
    const key = tab === "vehicles" ? "vehicle" : "driver";
    const list = data.trips.filter((t) => t[key] === row.id);
    if (list.length) return `${row.id} đang được dùng trong chuyến: ${ids(list)}.`;
  }
  if (tab === "routes") {
    const list = data.trips.filter((t) => t.route === row.id);
    if (list.length) return `Tuyến ${row.id} đang được sử dụng bởi chuyến: ${ids(list)}.`;
  }
  if (tab === "seats") {
    const list = data.vehicles.filter((v) => v.seatmap === row.id);
    if (list.length) return `Sơ đồ ${row.id} đang được gán cho xe: ${ids(list)}.`;
  }
  return null;
}

/* ---------- Sơ đồ ghế ---------- */
function SeatMap({ type, capacity, floors }: { type: string; capacity: number; floors: number }) {
  const layout = SEAT_LAYOUT[type] ?? SEAT_LAYOUT["Ghế ngồi"];
  const perRow = layout.left + layout.right;
  return (
    <div className="ex-floors">
      {seatCodesByFloor(capacity, floors).map((codes, f) => {
        return (
          <div key={f} className="ex-floor">
            <div className="ex-floor-title">
              {floors > 1 ? `Tầng ${f + 1}` : "Tầng 1"}
              {f === 0 && <span className="ex-driver">Tài xế</span>}
            </div>
            {Array.from({ length: Math.ceil(codes.length / perRow) }, (_, r) => (
              <div key={r} className="ex-seat-row">
                {Array.from({ length: perRow }, (_, c) => {
                  const i = r * perRow + c;
                  const seat = codes[i]
                    ? <span key={c} className="ex-seat">{codes[i]}</span>
                    : <span key={c} className="ex-seat is-empty" />;
                  return c === layout.left ? [<span key={`a${c}`} className="ex-aisle" />, seat] : seat;
                })}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Trang chính ---------- */
export default function TripsAdminPage({ activeTab }: { activeTab: TabKey }) {
  const { operations: data, setOperations: setData, tickets } = useAdmin();
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<{ title: string; type: string; capacity: number; floors: number } | null>(null);

  const config = tabs[activeTab];
  const label = tripSections.find((section) => section.key === activeTab)!.label;
  const rows = activeTab === "trips" ? data.trips.map((trip) => ({ ...trip, tickets: String(tickets.filter((ticket) => ticket.trip === trip.id && ticket.status !== "Đã hủy").length) })) : data[activeTab];
  const filteredRows = (() => {
    const kw = search.trim().toLocaleLowerCase("vi");
    if (!kw) return rows;
    return rows.filter((row) =>
      config.columns.some((c) => (c.render ? c.render(row, data) : row[c.key] ?? "").toLocaleLowerCase("vi").includes(kw)),
    );
  })();

  function openAdd() {
    if (modalOpen && !editingId) return;
    const initial: Record<string, string> = {};
    for (const field of config.fields) {
      initial[field.key] = field.type === "select" ? field.options?.(initial, data)[0]?.value ?? "" : "";
    }
    if (activeTab === "vehicles") initial.capacity = find(data, "seats", initial.seatmap)?.capacity ?? "";
    setEditingId(null); setForm(initial); setErrors([]); setModalOpen(true);
  }
  function openEdit(row: Row) {
    setEditingId(row.id); setForm({ ...row }); setErrors([]); setModalOpen(true);
  }
  function setField(key: string, value: string) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (activeTab === "vehicles" && key === "type") {
        next.seatmap = data.seats.find((seatMap) => seatMap.type === value)?.id ?? "";
      }
      if (activeTab === "vehicles" && (key === "type" || key === "seatmap")) {
        next.capacity = find(data, "seats", next.seatmap)?.capacity ?? "";
      }
      return next;
    });
  }
  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problems = validate(activeTab, form, editingId, data, config.fields);
    if (activeTab === "vehicles" && editingId && find(data, "vehicles", editingId)?.seatmap !== form.seatmap) {
      const assignedTrips = new Set(data.trips.filter((trip) => trip.vehicle === editingId).map((trip) => trip.id));
      if (tickets.some((ticket) => assignedTrips.has(ticket.trip) && ticket.status !== "Đã hủy")) {
        problems.push("Xe đang phục vụ chuyến có vé đặt nên chưa thể đổi sơ đồ ghế.");
      }
    }
    if (activeTab === "trips" && editingId && tickets.some((ticket) => ticket.trip === editingId && ticket.status !== "Đã hủy")) {
      const original = find(data, "trips", editingId);
      if (original && ["route", "vehicle", "depart"].some((key) => original[key] !== form[key])) {
        problems.push("Chuyến đã có vé nên không thể đổi tuyến, xe hoặc giờ xuất bến.");
      }
      if (form.status === "Đã hủy") problems.push("Chuyến đã có vé nên không thể hủy.");
    }
    if (problems.length) { setErrors(problems); return; }
    const next = Object.fromEntries(config.fields.map((f) => [f.key, (form[f.key] ?? "").trim()])) as Row;
    if (activeTab === "trips") next.tickets = editingId ? find(data, "trips", editingId)?.tickets ?? "0" : "0";
    setData((prev) => ({
      ...prev,
      [activeTab]: editingId ? prev[activeTab].map((r) => (r.id === editingId ? next : r)) : [next, ...prev[activeTab]],
    }));
    if (!editingId) setSearch("");
    setModalOpen(false);
    setNotice({ ok: true, text: editingId ? "Cập nhật thành công." : "Thêm mới thành công." });
  }
  function remove(row: Row) {
    const reason = deleteBlocker(activeTab, row, data);
    if (reason) { setNotice({ ok: false, text: `Không thể xóa. ${reason}` }); return; }
    if (!window.confirm(`Bạn có chắc muốn xóa ${row.id}?`)) return;
    setData((prev) => ({ ...prev, [activeTab]: prev[activeTab].filter((r) => r.id !== row.id) }));
    setNotice({ ok: true, text: "Xóa thành công." });
  }
  function openPreview(row: Row) {
        const map = activeTab === "seats" ? row : find(data, "seats", row.seatmap);
    if (!map) return;
    setPreview({
      title: activeTab === "seats" ? row.name : `${row.plate} · ${row.type}`,
      type: map.type,
      capacity: Number(map.capacity),
      floors: Number(map.floors),
    });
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
          <button type="button" className="ft-primary-button" aria-expanded={modalOpen && !editingId} onClick={openAdd}><span aria-hidden="true">＋</span> Thêm mới</button>
        </section>

        <nav className="ft-tabs ft-operation-tabs" aria-label="Danh mục vận hành">
          {tripSections.map(({ key, href, label, icon }) => (
            <Link key={key} href={href} scroll={false} aria-current={key === activeTab ? 'page' : undefined}>
              <span aria-hidden="true">{icon}</span>{label}
            </Link>
          ))}
        </nav>

        {modalOpen && (
          <Editor title={`${editingId ? "Chỉnh sửa" : "Thêm mới"} ${label.toLocaleLowerCase("vi")}`} onClose={() => setModalOpen(false)}>
              <form onSubmit={save} noValidate>
                <div className="ft-form-grid">
                  {config.fields.map((f) => (
                    <label className="ft-form-field" key={f.key}>
                      <span>{f.label}<b> *</b></span>
                      {f.type === "select" ? (
                        <select className="ex-select" value={form[f.key] ?? ""} onChange={(e) => setField(f.key, e.target.value)}>
                          <option value="">— Chọn —</option>
                          {f.options?.(form, data).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : (
                        <input
                          type={f.type ?? "text"}
                          value={form[f.key] ?? ""}
                          placeholder={f.placeholder}
                          disabled={f.key === "id" && Boolean(editingId)}
                          readOnly={activeTab === "vehicles" && f.key === "capacity"}
                          onChange={(e) => setField(f.key, e.target.value)}
                        />
                      )}
                    </label>
                  ))}
                </div>
                <div className="ft-form-note">
                  <span>ⓘ</span> Thay đổi áp dụng cho dữ liệu mẫu trên trình duyệt này.
                </div>
                {errors.length > 0 && <ul className="ex-errors" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
                <div className="ft-modal-actions">
                  <button type="button" className="ft-outline-button" onClick={() => setModalOpen(false)}>Hủy</button>
                  <button type="submit" className="ft-primary-button">{editingId ? "Lưu thay đổi" : "Lưu"}</button>
                </div>
              </form>
          </Editor>
        )}
        <section className="ft-summary-grid">
          <article className="ft-summary-card"><div className="ft-summary-icon mint">▦</div><div><span>Tổng số bản ghi</span><strong>{rows.length}</strong><small>Dữ liệu đang quản lý</small></div></article>
          <article className="ft-summary-card"><div className="ft-summary-icon blue">✓</div><div><span>Đang khai thác</span><strong>{rows.filter((r) => isUsable(r.status)).length}</strong><small>Hoạt động / sẵn sàng / đã lên lịch</small></div></article>
          <article className="ft-summary-card"><div className="ft-summary-icon violet">⌕</div><div><span>Kết quả tìm kiếm</span><strong>{filteredRows.length}</strong><small>Phù hợp với bộ lọc hiện tại</small></div></article>
        </section>

        <section className="ft-data-panel">
          <div className="ft-panel-head">
            <div><h2>Danh sách {label.toLocaleLowerCase("vi")}</h2><p>Thêm, chỉnh sửa hoặc xóa; hệ thống tự kiểm tra ràng buộc dữ liệu.</p></div>
            <div className="ft-panel-actions">
              <label className="ft-search"><span>⌕</span><input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm kiếm thông tin" placeholder="Tìm kiếm thông tin..." /></label>
              <button className="ft-outline-button" onClick={() => setSearch("")}>Làm mới bộ lọc</button>
            </div>
          </div>

          {notice && (
            <div className={`ft-notice ${notice.ok ? "" : "is-error"}`} role="status">
              <span>{notice.ok ? "✓" : "!"}</span>{notice.text}
              <button onClick={() => setNotice(null)} aria-label="Đóng thông báo">×</button>
            </div>
          )}

          <div className="ft-table-wrap">
            <table className="ft-table">
              <thead>
                <tr>{config.columns.map((c) => <th key={c.key}>{c.label}</th>)}<th className="ft-actions-heading">Thao tác</th></tr>
              </thead>
              <tbody>
                {filteredRows.map((row) => (
                  <tr key={row.id}>
                    {config.columns.map((c) => <td key={c.key}>{cell(row, c)}</td>)}
                    <td>
                      <div className="ft-row-actions">
                        {(activeTab === "seats" || activeTab === "vehicles") && <button onClick={() => openPreview(row)}>Xem sơ đồ</button>}
                        <button onClick={() => openEdit(row)}>Sửa</button>
                        <button className="danger" onClick={() => remove(row)}>Xóa</button>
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
          <div className="ft-table-footer">
            <span>Hiển thị <strong>{filteredRows.length}</strong> / {rows.length} bản ghi</span>
                </div>
        </section>
      {preview && (
        <Modal title={`Sơ đồ ghế · ${preview.title}`} onClose={() => setPreview(null)}>
            <SeatMap type={preview.type} capacity={preview.capacity} floors={preview.floors} />
            <div className="ex-legend"><span className="ex-seat">01</span> Ghế khách · {preview.capacity} ghế</div>
        </Modal>
      )}
    </>
  );
}
