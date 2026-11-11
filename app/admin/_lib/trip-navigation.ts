import type { TabKey } from './operations';

export const tripsHref = '/admin/trips';

export const tripSections = [
  { key: 'routes', href: tripsHref + '/routes', label: 'Tuyến đường', icon: '⇄' },
  { key: 'trips', href: tripsHref, label: 'Chuyến xe', icon: '▦' },
  { key: 'drivers', href: tripsHref + '/drivers', label: 'Tài xế', icon: '♙' },
  { key: 'vehicles', href: tripsHref + '/vehicles', label: 'Phương tiện', icon: '▣' },
  { key: 'seats', href: tripsHref + '/seats', label: 'Sơ đồ ghế', icon: '▤' },
] as const satisfies readonly { key: TabKey; href: string; label: string; icon: string }[];
