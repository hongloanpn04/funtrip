// ===== Danh sách bến xe =====

// Tên bến xe dùng thống nhất cho điểm đi và điểm đến.
export const cityOptions: string[] = [
  'Bến xe Miền Đông',
  'Bến xe Miền Tây',
  'Bến xe Đà Lạt',
  'Bến xe Nha Trang',
  'Bến xe Cần Thơ',
  'Bến xe Vũng Tàu',
  'Bến xe Đà Nẵng',
  'Bến xe Huế',
  'Bến xe Mỹ Đình',
  'Bến xe Sa Pa',
  'Bến xe Gia Lâm',
  'Bến xe Vĩnh Niệm',
  'Bến xe Cao Lãnh',
];

// ===== Tên gọi khác =====

// Bảng tên gọi khác: khóa là tên chính, giá trị là các tên khác cũng được dùng khi tìm kiếm.
export type CityAliases = {
  [city: string]: string[];
};

export const cityAliases: CityAliases = {
  'TP. Hồ Chí Minh': ['TP HCM', 'HCM', 'Sài Gòn', 'Ho Chi Minh'],
  'Hà Nội': ['HN'],
  'Đà Nẵng': ['DN'],
  'Buôn Ma Thuột': ['Buôn Mê Thuột', 'Ban Mê Thuột'],
};

// ===== Chuẩn hóa để so khớp khi tìm kiếm =====

// Đưa tên về dạng không dấu, chữ thường, chỉ giữ chữ và số.
// Ví dụ: 'Bến xe Đà Lạt' -> 'benxedalat'.
export function normalizeCity(value: string): string {
  return value
    .normalize('NFD')                  // tách chữ và dấu thành ký tự riêng
    .replace(/[\u0300-\u036f]/g, '')   // bỏ các dấu
    .replace(/[đĐ]/g, 'd')             // đ/Đ -> d
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');        // bỏ khoảng trắng và ký tự đặc biệt
}
