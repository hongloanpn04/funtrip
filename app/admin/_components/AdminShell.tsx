'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { AdminProvider, useAdmin } from '../_lib/store';
import { adminRole } from '../_lib/settings';
import { tripSections, tripsHref } from '../_lib/trip-navigation';

export const adminPages = [
  { href: '/admin', title: 'Tổng quan', icon: '⌂' },
  { href: tripsHref, title: 'Lịch trình và phương tiện', icon: '▦', detail: 'Tuyến đường, chuyến xe, tài xế và phương tiện' },
  { href: '/admin/fares', title: 'Giá vé và khuyến mãi', icon: '◇', detail: 'Giá cơ sở, phụ thu và mã giảm giá' },
  { href: '/admin/orders', title: 'Đơn đặt vé', icon: '≡', detail: 'Tra cứu vé và đối soát giao dịch' },
  { href: '/admin/check-in', title: 'Soát vé', icon: '✓', detail: 'Kiểm tra vé và xác nhận hành khách lên xe' },
  { href: '/admin/users', title: 'Tài khoản và phân quyền', icon: '♙', detail: 'Vai trò và trạng thái tài khoản' },
  { href: '/admin/reports', title: 'Báo cáo doanh thu', icon: '▥', detail: 'Vé bán, doanh thu và tỷ lệ lấp đầy' },
];

function DemoControls({ showActor }: { showActor: boolean }) {
  const { accounts, activeActorId, resetDemo, setActorId } = useAdmin();
  const admins = accounts.filter((account) => account.role === adminRole && !account.locked);
  return <div className="ft-demo-controls">
    {showActor && <label className="ft-form-field">
      <span>Người thao tác</span>
      <select value={activeActorId ?? ''} disabled={!admins.length} onChange={(event) => setActorId(event.target.value)}>
        {!admins.length && <option value="">Chưa có quản trị viên</option>}
        {admins.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
      </select>
    </label>}
    <button type="button" className="ft-outline-button" onClick={() => {
      if (window.confirm('Đặt lại dữ liệu về trạng thái ban đầu? Các thay đổi trên trình duyệt này sẽ bị xóa.')) resetDemo();
    }}>Đặt lại dữ liệu</button>
  </div>;
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const tripSection = tripSections.find(({ href }) => href === pathname);
  const current = adminPages.find(({ href }) =>
    href === pathname || (href !== '/admin' && pathname.startsWith(href + '/')),
  );
  return (
    <AdminProvider>
      <div className="ft-admin-shell" lang="vi">
        <aside className="ft-sidebar">
          <Link href="/admin" onNavigate={closeMenu} className="ft-brand" aria-label="FunTrip – Tổng quan quản trị">
            <span className="ft-brand-logo">
              <Image src="/funtrip-logo.jpg" alt="" width={6000} height={3375} sizes="410px" loading="eager" />
            </span>
          </Link>
          <button type="button" className="ft-mobile-menu" aria-expanded={menuOpen} aria-controls="ft-admin-navigation" onClick={() => setMenuOpen(!menuOpen)}>
            <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span> Menu
          </button>
          <nav id="ft-admin-navigation" aria-label="Quản trị viên" data-open={menuOpen}>
            {adminPages.map(({ href, title, icon }) => href === tripsHref ? (
              <div key={href} className="ft-operation-group">
                <Link href={href} onNavigate={closeMenu} className={`ft-nav-link ${tripSection ? 'is-current-group' : ''}`}>
                  <span aria-hidden="true">{icon}</span>{title}
                </Link>
                <ul className="ft-operation-links" aria-label={title}>
                  {tripSections.map((section) => (
                    <li key={section.key}>
                      <Link href={section.href} onNavigate={closeMenu} className={`ft-nav-link ${section === tripSection ? 'is-active' : ''}`} aria-current={section === tripSection ? 'page' : undefined}>
                        <span aria-hidden="true">{section.icon}</span>{section.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Link key={href} href={href} onNavigate={closeMenu} className={`ft-nav-link ${href === current?.href ? 'is-active' : ''}`} aria-current={href === pathname ? 'page' : undefined}>
                <span aria-hidden="true">{icon}</span>{title}
              </Link>
            ))}
          </nav>
          <details className="ft-sidebar-footer">
            <summary className="ft-profile-toggle">
              <span className="ft-avatar" aria-hidden="true">AD</span>
              <strong>Quản trị viên</strong>
              <span className="ft-profile-caret" aria-hidden="true">▴</span>
            </summary>
            <div className="ft-profile-actions">
              <Link href="/login" replace className="ft-nav-link">Đăng xuất</Link>
            </div>
          </details>
        </aside>
        <main className="ft-admin-main">
          <header className="ft-topbar">
            <div className="ft-breadcrumb">Quản trị <span>/</span> {current?.title}{tripSection && <> <span>/</span> <strong>{tripSection.label}</strong></>}</div>
            <DemoControls showActor={pathname === '/admin/orders' || pathname === '/admin/check-in'} />
          </header>
          {children}
        </main>
      </div>
    </AdminProvider>
  );
}
