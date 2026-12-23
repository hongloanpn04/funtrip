"use client";

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { InlineForm, Modal, Pagination, usePagination } from '../_components/ui';
import type { Data, Row, TabKey } from '../_lib/operations';
import { tripSections } from '../_lib/trip-navigation';
import { useAdmin } from '../_lib/store';
import CityCombobox from '../_components/CityCombobox';
import DateTime24 from '../_components/DateTime24';
import { duplicateRouteMessage, routeDirectionKey } from '@/lib/fare-routes';
import SearchSuggestions from '@/app/_components/SearchSuggestions';
import { matchesSearch } from '@/lib/search-suggestions';

/* ---------- Kiểu dữ liệu ---------- */

// Dữ liệu trong form, theo tên ô (ví dụ { id: 'CX001', route: 'T001' }).
interface FormValues {
  [key: string]: string;
}

// Đường dẫn API của từng nhóm dữ liệu.
interface Endpoints {
  routes: string;
  trips: string;
  drivers: string;
  vehicles: string;
}

const endpoints: Endpoints = {
  routes: '/api/tuyen_duong', drivers: '/api/tai_xe', vehicles: '/api/phuong_tien', trips: '/api/chuyen_xe',
};

// Một lựa chọn trong ô chọn.
interface Option {
  value: string;
  label: string;
}

// Một ô nhập trong form thêm/sửa.
interface Field {
  key: string;
  label: string;
  type?: "text" | "number" | "select" | "datetime-local" | "city";
  placeholder?: string;
  options?: (form: FormValues, data: Data) => Option[]; // danh sách lựa chọn (tính theo dữ liệu hiện có)
}

// Một cột trong bảng danh sách.
interface Column {
  key: string;
  label: string;
  align?: 'center';
  render?: (row: Row, data: Data) => string; // cách hiển thị riêng (nếu có)
}

// Cấu hình của một tab: tiêu đề, cột bảng và ô nhập.
interface TabConfig {
  title: string;
  description: string;
  columns: Column[];
  fields: Field[];
}

interface TabConfigs {
  routes: TabConfig;
  trips: TabConfig;
  drivers: TabConfig;
  vehicles: TabConfig;
}

// Thông báo trên danh sách (ok = thành công, ngược lại là lỗi).
interface Notice {
  ok: boolean;
  text: string;
}

/* ---------- Hằng số & tiện ích ---------- */
const VEHICLE_TYPES = ["Limousine", "Giường nằm", "Ghế ngồi"];

// Biến danh sách chữ thành danh sách lựa chọn (giá trị = chữ hiển thị).
function opt(list: string[]): Option[] {
  const options: Option[] = [];
  for (const v of list) {
    options.push({ value: v, label: v });
  }
  return options;
}

// Thêm số 0 phía trước cho đủ 2 chữ số.
function pad(n: number) {
  return String(n).padStart(2, "0");
}

// Định dạng ngày giờ 'DD/MM/YYYY HH:mm' (không có thì '—', không đọc được thì giữ nguyên).
function fmt(s?: string) {
  if (!s) return "—";
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Đổi chuỗi ngày giờ thành số mili giây (để so sánh).
function time(s: string) {
  return new Date(s).getTime();
}

// Tìm một dòng theo mã trong một nhóm dữ liệu.
function find(data: Data, tab: TabKey, id: string) {
  return data[tab].find((r) => r.id === id);
}

// Giờ đến dự kiến = giờ xuất bến + thời gian dự kiến của tuyến (phút). Thiếu dữ liệu thì trả về ''.
function estimatedArrival(form: FormValues, data: Data) {
  const duration = Number(find(data, 'routes', form.route)?.duration);
  // Calculate with the entered wall-clock date, independent of browser timezone.
  const departure = form.depart ? Date.parse(`${form.depart}:00Z`) : NaN;
  if (!Number.isFinite(departure) || !Number.isFinite(duration) || duration <= 0) return '';
  return new Date(departure + duration * 60_000).toISOString().slice(0, 16);
}

// Chữ hiển thị của một dòng liên quan (ví dụ tên tuyến theo mã tuyến); không tìm thấy thì hiện mã.
function labelOf(data: Data, tab: TabKey, id: string, key: string) {
  return find(data, tab, id)?.[key] ?? id ?? "—";
}

// Trạng thái đang dùng được (tuyến hoạt động, xe sẵn sàng, tài xế đang làm, chuyến đã lên lịch).
function isUsable(s = "") {
  return ["Đang hoạt động", "Sẵn sàng", "Đang sử dụng", "Đã lên lịch"].includes(s);
}

// Màu nhãn trạng thái: đang chạy / dùng được / cảnh báo (bảo trì, tạm nghỉ, ngưng, hủy).
function statusClass(s = "") {
  if (s.includes("chạy")) {
    return "running";
  }
  if (isUsable(s)) {
    return "active";
  }
  // Không phân biệt hoa thường.
  if (/(bảo trì|tạm|ngưng|hủy)/i.test(s)) {
    return "warn";
  }
  return "";
}

// Tên tuyến tự sinh từ điểm đi và điểm đến, ví dụ 'Bến xe A - Bến xe B'.
function generatedName(fields: FormValues) {
  if (fields.from?.trim() && fields.to?.trim()) {
    return `${fields.from.trim()} - ${fields.to.trim()}`;
  }
  return '';
}

// Tuyến chiều ngược lại đã có (để gợi ý khoảng cách và thời gian).
function reverseOf(fields: FormValues, data: Data) {
  if (fields.from?.trim() && fields.to?.trim()) {
    return data.routes.find(route => routeDirectionKey(route.from, route.to) === routeDirectionKey(fields.to, fields.from));
  }
  return undefined;
}

// Giá trị gợi ý của một ô lấy từ tuyến khác (thời gian đổi từ phút sang giờ).
function suggestedValue(route: Row, field: string) {
  if (field === 'duration') {
    return String(Number(route.duration) / 60);
  }
  return route.distance;
}

/* ---------- Cấu hình các đối tượng quản lý ---------- */
const tabs: TabConfigs = {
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
function validate(tab: TabKey, form: FormValues, editingId: string | null, data: Data, fields: Field[]): string[] {
  const errs: string[] = [];
  // Giá trị đã bỏ khoảng trắng hai đầu của một ô.
  function v(k: string) {
    return (form[k] ?? "").trim();
  }

  // Thông tin bắt buộc
  const missing: string[] = [];
  for (const f of fields) {
    if (!v(f.key)) {
      missing.push(f.label);
    }
  }
  if (missing.length) errs.push(`Vui lòng nhập: ${missing.join(", ")}.`);

  // Mã không trùng lặp
  if (v("id") && data[tab].some((r) => r.id.toLowerCase() === v("id").toLowerCase() && r.id !== editingId))
    errs.push("Mã đã tồn tại, vui lòng chọn mã khác.");

  // Xe/tài xế đang được phân công một chuyến chưa chạy.
  function hasScheduled(key: "vehicle" | "driver", id: string) {
    return data.trips.some((t) => t[key] === id && t.status === "Đã lên lịch");
  }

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
    if (v("type")==='Limousine' && cap<Number(v("floors"))*3) errs.push("Limousine cần ít nhất 3 ghế mỗi tầng để hàng cuối đủ 3 ghế.");
    if (editingId && v("status") === "Bảo trì" && hasScheduled("vehicle", editingId)) errs.push("Xe đang được phân công chuyến chưa chạy, không thể chuyển sang bảo trì.");
  }

  if (tab === "trips" && v("depart") && v("arrive")) {
    const dep = time(v("depart"));
    const arr = time(v("arrive"));
    const old = editingId ? find(data, "trips", editingId) : undefined;
    if (dep < Date.now() && old?.depart !== v("depart")) errs.push("Ngày giờ xuất bến không được ở quá khứ.");
    if (arr < Date.now() && old?.arrive !== v("arrive")) errs.push("Ngày giờ đến dự kiến không được ở quá khứ.");
    if (arr <= dep) errs.push("Ngày giờ đến phải sau ngày giờ xuất bến.");
    else {
      // Xe và tài xế không bị trùng lịch phân công trong khoảng thời gian của chuyến
      // Chuyến khác (chưa hủy/chưa hoàn thành) dùng cùng xe hoặc tài xế và có thời gian chồng lên.
      function overlap(key: "vehicle" | "driver") {
        return data.trips.find((t) => t.id !== editingId && t[key] === v(key) && t.status !== "Đã hủy" && t.status !== "Hoàn thành" && time(t.depart) < arr && time(t.arrive) > dep);
      }
      const vOver = overlap("vehicle");
      const dOver = overlap("driver");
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
  const [form, setForm] = useState<FormValues>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [saving, setSaving] = useState(false);

  const config = tabs[activeTab];

  // Ô "Mã" chỉ hiện khi sửa (thêm mới thì server tự sinh mã).
  const formFields: Field[] = [];
  for (const field of config.fields) {
    if (field.key !== 'id' || editingId) {
      formFields.push(field);
    }
  }
  // activeTab luôn là một trong 4 mục của tripSections nên chắc chắn tìm thấy.
  const label = tripSections.find((section) => section.key === activeTab)!.label;
  const rows = data[activeTab];

  // Đang nhập tuyến: tìm các tuyến đã có cùng chiều điểm đi – điểm đến (để cảnh báo trùng).
  const duplicateRoutes: Row[] = [];
  if (activeTab === 'routes' && modalOpen && form.from?.trim() && form.to?.trim()) {
    const previousRoute = data.routes.find(route => route.id === editingId);
    const direction = routeDirectionKey(form.from, form.to);
    // Khi sửa mà không đổi chiều tuyến thì không cần cảnh báo.
    const directionChanged = !previousRoute || routeDirectionKey(previousRoute.from, previousRoute.to) !== direction;
    if (directionChanged) {
      for (const route of data.routes) {
        if (route.id !== editingId && routeDirectionKey(route.from, route.to) === direction) {
          duplicateRoutes.push(route);
        }
      }
    }
  }

  // Chữ hiển thị của một ô trong bảng (dùng để tìm kiếm).
  function cellText(row: Row, c: Column) {
    if (c.render) {
      return c.render(row, data);
    }
    return row[c.key] ?? "";
  }

  // Dòng hiển thị: nếu có tuyến trùng thì chỉ hiện các tuyến trùng; không thì lọc theo từ khóa trên mọi cột.
  let filteredRows: Row[];
  const kw = search.trim().toLocaleLowerCase("vi");
  if (duplicateRoutes.length) {
    filteredRows = duplicateRoutes;
  } else if (!kw) {
    filteredRows = rows;
  } else {
    filteredRows = [];
    for (const row of rows) {
      if (matchesSearch(config.columns.map(c=>cellText(row,c)).join(' '),search)) {
        filteredRows.push(row);
      }
    }
  }

  const pagination = usePagination(filteredRows, activeTab + '|' + search + '|' + filteredRows.map(row => row.id).join('|'));

  // Mở form thêm mới: ô chọn lấy sẵn lựa chọn đầu tiên, các ô khác để trống.
  function openAdd() {
    if (modalOpen && !editingId) return;
    const initial: FormValues = {};
    for (const field of config.fields) {
      if (field.type === "select") {
        initial[field.key] = field.options?.(initial, data)[0]?.value ?? "";
      } else {
        initial[field.key] = "";
      }
    }
    setEditingId(null);
    setForm(initial);
    setErrors([]);
    setModalOpen(true);
  }

  // Mở form sửa. Tuyến lưu thời gian theo phút, form hiển thị theo giờ.
  function openEdit(row: Row) {
    setEditingId(row.id);
    if (activeTab === 'routes') {
      setForm({ ...row, duration: String(Number(row.duration) / 60) });
    } else {
      setForm({ ...row });
    }
    setErrors([]);
    setModalOpen(true);
  }

  // Cập nhật một ô trong form, kèm các giá trị tự điền:
  // - Tuyến: tự sinh tên tuyến; gợi ý khoảng cách/thời gian từ tuyến chiều ngược lại (khi thêm mới).
  // - Chuyến: tự tính giờ đến dự kiến khi đổi tuyến hoặc giờ xuất bến.
  function setField(key: string, inputValue: string) {
    let value = inputValue;
    if (activeTab === 'routes' && (key === 'from' || key === 'to')) setErrors([]);
    // Số ghế: chỉ nhận số, làm tròn xuống và giới hạn 1..50.
    if (activeTab === 'vehicles' && key === 'capacity' && value !== '') {
      const seats = Number(value);
      if (!Number.isFinite(seats)) return;
      value = String(Math.max(1, Math.min(50, Math.trunc(seats))));
    }
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (activeTab === 'routes' && (key === 'from' || key === 'to')) {
        // Chỉ tự đổi tên khi tên đang trống hoặc vẫn là tên tự sinh cũ (chưa bị sửa tay).
        if (!prev.name?.trim() || prev.name.trim() === generatedName(prev)) {
          next.name = generatedName(next);
        }
        if (!editingId) {
          const before = reverseOf(prev, data);
          const reverse = reverseOf(next, data);
          for (const field of ['distance', 'duration']) {
            // Chỉ điền gợi ý khi ô đang trống hoặc vẫn là giá trị gợi ý cũ.
            if (!prev[field]?.trim() || (before && prev[field] === suggestedValue(before, field))) {
              if (reverse) {
                next[field] = suggestedValue(reverse, field);
              } else {
                next[field] = '';
              }
            }
          }
        }
      }
      if (activeTab === 'trips' && (key === 'route' || key === 'depart')) {
        // Chỉ tự tính khi giờ đến đang trống hoặc vẫn là giờ tự tính cũ.
        if (!prev.arrive || prev.arrive === estimatedArrival(prev, data)) {
          next.arrive = estimatedArrival(next, data);
        }
      }
      return next;
    });
  }

  // Lưu form: kiểm tra dữ liệu, gửi lên server, tải lại danh sách.
  // Lưu chuyến xong thì chuyển sang trang giá vé của tuyến + loại xe đó để kiểm tra giá.
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending.current) return;
    const problems = validate(activeTab, form, editingId, data, formFields);
    if (problems.length) {
      setErrors(problems);
      return;
    }
    const next: FormValues = {};
    for (const f of formFields) {
      next[f.key] = (form[f.key] ?? '').trim();
    }
    // The route API stores whole minutes; the form and table use hours.
    if (activeTab === 'routes') next.duration = String(Math.round(Number(next.duration) * 60));

    // Chuyến: đổi giờ Việt Nam (+07:00) sang chuỗi ISO trước khi gửi.
    let payload: FormValues = { ...next };
    if (activeTab === 'trips') {
      payload = { ...payload, depart: new Date(next.depart+':00+07:00').toISOString(), arrive: new Date(next.arrive+':00+07:00').toISOString() };
    }
    pending.current = true;
    setSaving(true);
    setErrors([]);
    try {
      const response = await fetch(endpoints[activeTab], {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, originalId: editingId }),
      });
      const result = await response.json();
      if (!response.ok) {
        setErrors([result.message ?? 'Không thể lưu dữ liệu.']);
        // Trùng tuyến (409): tải lại để thấy tuyến vừa được người khác thêm.
        if (activeTab === 'routes' && response.status === 409) await refresh();
        return;
      }
      await refresh();
      setSearch('');
      setModalOpen(false);
      setNotice(null);
      if (activeTab === 'trips') {
        const vehicleType = find(data, 'vehicles', next.vehicle)?.type ?? '';
        const query = new URLSearchParams({ route: next.route, vehicle: vehicleType });
        router.push('/admin/fares?' + query.toString());
      }
    } catch {
      setErrors(['Không nhận được phản hồi. Hãy tải lại danh sách để kiểm tra trước khi thử lại.']);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  // Xóa một bản ghi sau khi hỏi xác nhận (nêu rõ dữ liệu liên quan bị xóa theo).
  async function remove(row: Row) {
    if (pending.current) return;
    let related = 'Chuyến xe sẽ bị xóa.';
    if (activeTab === 'routes') {
      related = 'Các chuyến xe và cấu hình giá cơ sở gắn với tuyến cũng sẽ bị xóa.';
    } else if (activeTab === 'drivers' || activeTab === 'vehicles') {
      related = 'Các chuyến xe gắn với bản ghi này cũng sẽ bị xóa.';
    }
    const confirmation = `Bạn có chắc muốn xóa ${row.id}?\n${related}\nChỉ được xóa khi các chuyến liên quan chưa có đơn đặt vé. Đơn đã hủy vẫn được giữ lịch sử.`;
    if (!window.confirm(confirmation)) return;
    pending.current = true;
    setSaving(true);
    try {
      const response = await fetch(endpoints[activeTab] + '?id=' + encodeURIComponent(row.id), { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ ok: false, text: result.message ?? 'Không thể xóa dữ liệu.' });
        return;
      }
      await refresh();
      setNotice(null);
    } catch {
      setNotice({ ok: false, text: 'Không nhận được phản hồi. Hãy tải lại danh sách để kiểm tra.' });
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  // Nội dung một ô trong bảng: mã in đậm, trạng thái có màu, còn lại theo cách hiển thị của cột.
  function cell(row: Row, col: Column) {
    if (col.key === "id") return <strong className="ft-id">{row.id}</strong>;
    if (col.key === "status") return <span className={`ft-status ${statusClass(row.status)}`}>{row.status}</span>;
    if (col.render) {
      return col.render(row, data);
    }
    return row[col.key] ?? "—";
  }

  function closeEditorIfIdle() {
    if (!saving) setModalOpen(false);
  }

  // Ô nhập của một trường: chọn ngày giờ / chọn bến xe / ô chọn / ô nhập chữ-số.
  function renderFieldInput(f: Field): ReactNode {
    if (f.type === "datetime-local") {
      // "Ngày giờ đến" không được chọn ngày trước "Ngày giờ xuất bến".
      let minDate: string | undefined = undefined;
      if (f.key === 'arrive') {
        minDate = form.depart?.slice(0, 10);
      }
      return <DateTime24 label={f.label} value={form[f.key] ?? ''} minDate={minDate} onChange={value => setField(f.key, value)} />;
    }
    if (f.type === "city") {
      // Gợi ý thêm các địa điểm đã dùng ở các tuyến khác.
      const existing: string[] = [];
      for (const route of data.routes) {
        existing.push(route.from, route.to);
      }
      return <CityCombobox label={f.label} value={form[f.key] ?? ''} existing={existing} onChange={value => setField(f.key, value)} />;
    }
    if (f.type === "select") {
      const options = f.options?.(form, data);
      // Khi sửa, giá trị đang lưu có thể không còn trong danh sách (ví dụ xe đang bảo trì): vẫn hiện để không mất.
      const keepCurrent = editingId && form[f.key] && !options?.some(o => o.value === form[f.key]);
      return (
                        <select className="ex-select" value={form[f.key] ?? ""} onChange={(e) => setField(f.key, e.target.value)}>
                          <option value="">— Chọn —</option>
                          {keepCurrent && <option value={form[f.key]}>{form[f.key]}</option>}
                          {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
      );
    }
    const isCapacity = activeTab === 'vehicles' && f.key === 'capacity';
    return (
                        <input
                          type={f.type ?? "text"}
                          step={activeTab === 'routes' && f.key === 'duration' ? 'any' : undefined}
                          min={isCapacity ? 1 : undefined}
                          max={isCapacity ? 50 : undefined}
                          inputMode={isCapacity ? 'numeric' : undefined}
                          onKeyDown={event => {
                            // Số ghế: không cho gõ dấu, dấu thập phân hay ký hiệu số mũ.
                            if (isCapacity && ['-', '+', '.', ',', 'e', 'E'].includes(event.key)) event.preventDefault();
                          }}
                          value={form[f.key] ?? ""}
                          placeholder={f.placeholder}
                          disabled={f.key === "id" && Boolean(editingId)}
                          onChange={(e) => setField(f.key, e.target.value)}
                        />
    );
  }

  // Số bản ghi đang khai thác (trạng thái dùng được).
  let usableCount = 0;
  for (const r of rows) {
    if (isUsable(r.status)) {
      usableCount += 1;
    }
  }

  let submitText = editingId ? "Lưu thay đổi" : "Lưu";
  if (saving) {
    submitText = "Đang lưu...";
  }

  // Sửa hiện dạng hộp thoại; thêm mới hiện dạng form trong trang.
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
          <Editor title={`${editingId ? "Chỉnh sửa" : "Thêm mới"} ${label.toLocaleLowerCase("vi")}`} onClose={closeEditorIfIdle}>
              <form onSubmit={save} noValidate>
                <div className="ft-form-grid">
                  {formFields.map((f) => (
                    <label className="ft-form-field" key={f.key}>
                      <span>{f.label}<b> *</b></span>
                      {renderFieldInput(f)}
                    </label>
                  ))}
                </div>
                {duplicateRoutes.length > 0 && <div className="ft-notice is-error" role="alert">
                  <div>{duplicateRouteMessage(duplicateRoutes.map(route => route.id).join(', '))} <a href="#operation-list">Xem tuyến đã có</a></div>
                </div>}
                {errors.length > 0 && <ul className="ex-errors" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
                <div className="ft-modal-actions">
                  <button type="button" className="ft-outline-button" disabled={saving} onClick={() => setModalOpen(false)}>Hủy</button>
                  <button type="submit" className="ft-primary-button" disabled={saving || duplicateRoutes.length > 0}>{submitText}</button>
                </div>
              </form>
          </Editor>
        )}
        <section className="ft-summary-grid ft-trip-stats">
          <article className="ft-summary-card"><div className="ft-summary-icon mint">▦</div><div><span>Tổng số bản ghi</span><strong>{rows.length}</strong></div></article>
          <article className="ft-summary-card"><div className="ft-summary-icon blue">✓</div><div><span>Đang khai thác</span><strong>{usableCount}</strong></div></article>
        </section>

        <section id="operation-list" className="ft-data-panel">
          <div className="ft-panel-head">
            <h2>Danh sách {label.toLocaleLowerCase("vi")}</h2>
            <div className="ft-panel-actions">
              <div className="ft-search"><span>⌕</span><SearchSuggestions value={search} onChange={setSearch} aria-label="Tìm kiếm thông tin" placeholder="Tìm kiếm thông tin..." options={filteredRows.slice(0,30).map(row=>({value:row.id,label:row.id,description:config.columns.filter(c=>c.key!=='id').map(c=>cellText(row,c)).join(' · ')}))}/></div>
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
