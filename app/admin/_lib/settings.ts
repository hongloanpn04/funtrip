export type FareEntry = { id: string; [key: string]: string };
export type FareSection = 'base' | 'surcharge' | 'voucher';
export const fareSections = { base: 'Giá cơ sở', surcharge: 'Phụ thu', voucher: 'Mã giảm giá' };
export const adminRole = 'Quản trị viên';
export const customerRole = 'Khách hàng';
export const roles = [adminRole, customerRole] as const;
export type Account = { id: string; phone: string; name: string; role: (typeof roles)[number]; locked: boolean; username?: string | null; email?: string | null };
