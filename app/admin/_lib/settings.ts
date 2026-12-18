// ===== Cấu hình giá vé =====

// Một dòng cấu hình giá vé. Ngoài `id`, các cột còn lại thay đổi theo từng nhóm
// (ví dụ: route, vehicle...), nên lưu dạng khóa - giá trị đều là chuỗi.
export type FareEntry = {
  id: string;
  [key: string]: string;
};

// Các nhóm cấu hình giá vé.
export type FareSection = 'base' | 'surcharge' | 'voucher';

// Tên hiển thị của từng nhóm cấu hình giá vé.
export const fareSections: Record<FareSection, string> = {
  base: 'Giá cơ sở',
  surcharge: 'Phụ thu',
  voucher: 'Mã giảm giá',
};

// ===== Tài khoản và vai trò =====

export const adminRole = 'Quản trị viên';
export const customerRole = 'Khách hàng';

// Danh sách vai trò, theo thứ tự hiển thị trong ô chọn.
export const roles = [adminRole, customerRole] as const;

// Vai trò của tài khoản: 'Quản trị viên' | 'Khách hàng'.
export type AccountRole = (typeof roles)[number];

// Một tài khoản người dùng.
export type Account = {
  id: string;
  phone: string;             // số điện thoại
  name: string;              // họ tên
  role: AccountRole;         // vai trò
  locked: boolean;           // true = tài khoản đang bị khóa
  username?: string | null;  // tên đăng nhập (không bắt buộc)
  email?: string | null;     // email (không bắt buộc)
};
