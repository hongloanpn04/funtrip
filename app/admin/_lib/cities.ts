// Tên đô thị dùng cho điểm đón/trả; không phải danh mục đơn vị hành chính.
export const cityOptions = [
 'TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Hải Phòng', 'Huế', 'Cần Thơ',
 'Bà Rịa', 'Bắc Giang', 'Bắc Kạn', 'Bạc Liêu', 'Bắc Ninh', 'Bến Tre', 'Biên Hòa',
 'Buôn Ma Thuột', 'Cà Mau', 'Cam Ranh', 'Cao Bằng', 'Cao Lãnh', 'Châu Đốc',
 'Đà Lạt', 'Điện Biên Phủ', 'Đông Hà', 'Đồng Hới', 'Đồng Xoài', 'Gia Nghĩa',
 'Hà Giang', 'Hà Tiên', 'Hà Tĩnh', 'Hạ Long', 'Hải Dương', 'Hòa Bình', 'Hội An',
 'Hưng Yên', 'Kon Tum', 'Lai Châu', 'Lạng Sơn', 'Lào Cai', 'Long Khánh', 'Long Xuyên',
 'Móng Cái', 'Mỹ Tho', 'Nam Định', 'Nha Trang', 'Ninh Bình', 'Phan Rang - Tháp Chàm',
 'Phan Thiết', 'Phủ Lý', 'Phú Quốc', 'Pleiku', 'Quảng Ngãi', 'Quy Nhơn', 'Rạch Giá',
 'Sa Đéc', 'Sa Pa', 'Sóc Trăng', 'Sơn La', 'Tam Điệp', 'Tam Kỳ', 'Tân An',
 'Tây Ninh', 'Thái Bình', 'Thái Nguyên', 'Thanh Hóa', 'Thủ Dầu Một', 'Thủ Đức',
 'Trà Vinh', 'Tuy Hòa', 'Tuyên Quang', 'Uông Bí', 'Việt Trì', 'Vị Thanh',
 'Vinh', 'Vĩnh Long', 'Vĩnh Yên', 'Vũng Tàu', 'Yên Bái',
];
export const cityAliases: Record<string,string[]> = {
 'TP. Hồ Chí Minh': ['TP HCM','HCM','Sài Gòn','Ho Chi Minh'],
 'Hà Nội': ['HN'], 'Đà Nẵng': ['DN'], 'Buôn Ma Thuột': ['Buôn Mê Thuột','Ban Mê Thuột'],
};
export function normalizeCity(value:string) {
 return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9]/g,'');
}
