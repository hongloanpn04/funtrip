'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AdminProvider, useAdmin } from '../_lib/store';
import { tripSections, tripsHref } from '../_lib/trip-navigation';

export const adminPages = [
  { href: '/admin', title: 'Tổng quan', icon: '⌂' },
  { href: tripsHref, title: 'Lịch trình và phương tiện', icon: '▦', detail: 'Tuyến đường, chuyến xe, tài xế và sơ đồ ghế' },
  { href: '/admin/fares', title: 'Giá vé và khuyến mãi', icon: '◇', detail: 'Giá cơ sở, phụ thu và mã giảm giá' },
  { href: '/admin/orders', title: 'Đơn đặt vé', icon: '≡', detail: 'Tra cứu vé và đối soát giao dịch' },
  { href: '/admin/check-in', title: 'Soát vé', icon: '✓', detail: 'Kiểm tra vé và xác nhận hành khách lên xe' },
  { href: '/admin/users', title: 'Tài khoản và phân quyền', icon: '♙', detail: 'Trạng thái tài khoản và quyền theo vai trò' },
  { href: '/admin/reports', title: 'Báo cáo doanh thu', icon: '▥', detail: 'Vé bán, doanh thu và tỷ lệ lấp đầy' },
];

function DemoControls() {
  const { resetDemo } = useAdmin();
  return <div className="ft-demo-controls">
    <span className="ft-demo-label">Dữ liệu mẫu trên trình duyệt</span>
    <button type="button" className="ft-outline-button" onClick={() => {
      if (window.confirm('Khôi phục dữ liệu mẫu ban đầu? Các thay đổi trên trình duyệt này sẽ bị xóa.')) resetDemo();
    }}>Khôi phục dữ liệu mẫu</button>
  </div>;
}

export default function AdminShell({ children, fontClassName }: { children: React.ReactNode; fontClassName: string }) {
  const pathname = usePathname();
  const tripSection = tripSections.find(({ href }) => href === pathname);
  const current = adminPages.find(({ href }) =>
    href === pathname || (href !== '/admin' && pathname.startsWith(href + '/')),
  );
  return (
    <AdminProvider>
      <div className={`ft-admin-shell ${fontClassName}`} lang="vi">
        <aside className="ft-sidebar">
          <Link href="/admin" className="ft-brand" aria-label="FunTrip – Tổng quan quản trị">
            <span className="ft-brand-logo">
              <Image src="/funtrip-logo.jpg" alt="" width={6000} height={3375} sizes="410px" loading="eager" />
            </span>
          </Link>
          <nav aria-label="Quản trị viên">
            {adminPages.map(({ href, title, icon }) => href === tripsHref ? (
              <div key={href} className="ft-operation-group">
                <Link href={href} className={`ft-nav-link ${tripSection ? 'is-current-group' : ''}`}>
                  <span aria-hidden="true">{icon}</span>{title}
                </Link>
                <ul className="ft-operation-links" aria-label={title}>
                  {tripSections.map((section) => (
                    <li key={section.key}>
                      <Link href={section.href} className={`ft-nav-link ${section === tripSection ? 'is-active' : ''}`} aria-current={section === tripSection ? 'page' : undefined}>
                        <span aria-hidden="true">{section.icon}</span>{section.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Link key={href} href={href} className={`ft-nav-link ${href === current?.href ? 'is-active' : ''}`} aria-current={href === pathname ? 'page' : undefined}>
                <span aria-hidden="true">{icon}</span>{title}
              </Link>
            ))}
          </nav>
          <div className="ft-sidebar-footer"><span className="ft-avatar" aria-hidden="true">AD</span><strong>Quản trị viên</strong></div>
        </aside>
        <main className="ft-admin-main">
          <header className="ft-topbar">
            <div className="ft-breadcrumb">Quản trị <span>/</span> {current?.title}{tripSection && <> <span>/</span> <strong>{tripSection.label}</strong></>}</div>
            <DemoControls />
          </header>
          {children}
        </main>
      </div>
    </AdminProvider>
  );
}
