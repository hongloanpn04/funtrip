// Tên bến xe dùng thống nhất cho điểm đi và điểm đến.
export const cityOptions = ['Bến xe Miền Đông','Bến xe Miền Tây','Bến xe Đà Lạt','Bến xe Nha Trang','Bến xe Cần Thơ','Bến xe Vũng Tàu','Bến xe Đà Nẵng','Bến xe Huế','Bến xe Mỹ Đình','Bến xe Sa Pa','Bến xe Gia Lâm','Bến xe Vĩnh Niệm','Bến xe Cao Lãnh'];
export const cityAliases: Record<string,string[]> = {
 'TP. Hồ Chí Minh': ['TP HCM','HCM','Sài Gòn','Ho Chi Minh'],
 'Hà Nội': ['HN'], 'Đà Nẵng': ['DN'], 'Buôn Ma Thuột': ['Buôn Mê Thuột','Ban Mê Thuột'],
};
export function normalizeCity(value:string) {
 return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9]/g,'');
}
