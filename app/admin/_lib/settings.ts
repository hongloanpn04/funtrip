export type FareEntry = { id: string; [key: string]: string };
export type FareSection = 'base' | 'surcharge' | 'voucher';
export const fareSections = { base: 'Giá cơ sở', surcharge: 'Phụ thu', voucher: 'Mã giảm giá' };
export const initialFares: Record<FareSection, FareEntry[]> = {
  base: [
    { id: 'base-1', route: 'T001', vehicle: 'Limousine', seat: 'Tất cả', amount: '280000' },
    { id: 'base-2', route: 'T003', vehicle: 'Giường nằm', seat: 'A01', amount: '320000' },
  ],
  surcharge: [{ id: 'fee-1', kind: 'Ngày lễ / Tết', start: '2027-01-01', end: '2027-01-03', amount: '40000' }],
  voucher: [{ id: 'voucher-1', code: 'FUNTRIP10', kind: 'Phần trăm', amount: '10', quota: '100', start: '2026-11-01', end: '2026-12-31', terms: 'Đơn từ 250.000 ₫' }],
};

export const adminRole = 'Quản trị viên';
export const customerRole = 'Khách hàng';
export const roles = [adminRole, customerRole] as const;
export const initialPermissions = [
  { label: 'Tìm và đặt vé', allowed: [true, true] },
  { label: 'Quản lý đơn đặt vé', allowed: [true, false] },
  { label: 'Soát vé', allowed: [true, false] },
  { label: 'Quản lý lịch trình và giá vé', allowed: [true, false] },
  { label: 'Quản lý tài khoản và phân quyền', allowed: [true, false] },
  { label: 'Xem báo cáo doanh thu', allowed: [true, false] },
];
export const initialAccounts: { id: string; phone: string; name: string; role: (typeof roles)[number]; locked: boolean }[] = [
  { id: 'TK001', phone: '0901234560', name: 'Nguyễn Minh Anh', role: customerRole, locked: false },
  { id: 'TK002', phone: '0905551212', name: 'Võ Ngọc Mai', role: customerRole, locked: true },
  { id: 'TK003', phone: '0912345671', name: 'Lê Hoàng Linh', role: customerRole, locked: false },
  { id: 'TK004', phone: '0987654321', name: 'Trần Thanh Duy', role: adminRole, locked: false },
];


