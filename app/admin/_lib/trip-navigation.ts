import type { TabKey } from './operations';

// Đường dẫn gốc của nhóm trang "Lịch trình và phương tiện".
export const tripsHref = '/admin/trips';

// Mỗi mục con trong menu "Lịch trình và phương tiện".
export type TripSection = {
  key: TabKey;   // 'routes' | 'trips' | 'drivers' | 'vehicles'
  href: string;  // đường dẫn của trang
  label: string; // chữ hiển thị
  icon: string;  // biểu tượng hiển thị trước chữ
};

export const tripSections: TripSection[] = [
  { key: 'routes', href: tripsHref + '/routes', label: 'Tuyến đường', icon: '⇄' },
  { key: 'trips', href: tripsHref, label: 'Chuyến xe', icon: '▦' },
  { key: 'drivers', href: tripsHref + '/drivers', label: 'Tài xế', icon: '♙' },
  { key: 'vehicles', href: tripsHref + '/vehicles', label: 'Phương tiện', icon: '▣' },
];
