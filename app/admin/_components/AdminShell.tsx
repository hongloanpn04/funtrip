'use client';
import BrandLogo from '../../_components/BrandLogo';


import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminProvider, useAdmin } from '../_lib/store';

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

function ProfileIdentity() {
 const {accounts,activeActorId}=useAdmin();
 return <span><strong>Quản trị viên</strong><small>{accounts.find(a=>a.id===activeActorId)?.name}</small></span>;
}
function LogoutButton() {
 const router=useRouter();const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <><button type="button" className="ft-nav-link" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok)throw new Error('Không thể đăng xuất.');router.replace('/login');router.refresh();}catch(e){setError((e as Error).message);setBusy(false);}}}>Đăng xuất</button>{error&&<p role="alert">{error}</p>}</>;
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
          <Link prefetch={false} href="/admin" onNavigate={closeMenu} className="ft-brand" aria-label="FunTrip – Tổng quan quản trị">
            <span className="ft-brand-logo">
              <BrandLogo/>
            </span>
          </Link>
          <button type="button" className="ft-mobile-menu" aria-expanded={menuOpen} aria-controls="ft-admin-navigation" onClick={() => setMenuOpen(!menuOpen)}>
            <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span> Menu
          </button>
          <nav id="ft-admin-navigation" aria-label="Quản trị viên" data-open={menuOpen}>
            {adminPages.map(({ href, title, icon }) => href === tripsHref ? (
              <div key={href} className="ft-operation-group">
                <Link prefetch={false} href={href} onNavigate={closeMenu} className={`ft-nav-link ${tripSection ? 'is-current-group' : ''}`}>
                  <span aria-hidden="true">{icon}</span>{title}
                </Link>
                <ul className="ft-operation-links" aria-label={title}>
                  {tripSections.map((section) => (
                    <li key={section.key}>
                      <Link prefetch={false} href={section.href} onNavigate={closeMenu} className={`ft-nav-link ${section === tripSection ? 'is-active' : ''}`} aria-current={section === tripSection ? 'page' : undefined}>
                        <span aria-hidden="true">{section.icon}</span>{section.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <Link prefetch={false} key={href} href={href} onNavigate={closeMenu} className={`ft-nav-link ${href === current?.href ? 'is-active' : ''}`} aria-current={href === pathname ? 'page' : undefined}>
                <span aria-hidden="true">{icon}</span>{title}
              </Link>
            ))}
          </nav>
          <details className="ft-sidebar-footer">
            <summary className="ft-profile-toggle">
              <span className="ft-avatar" aria-hidden="true">AD</span>
              <ProfileIdentity />
              <span className="ft-profile-caret" aria-hidden="true">▴</span>
            </summary>
            <div className="ft-profile-actions">
              <Link prefetch={false} href="/account" className="ft-nav-link">Đổi mật khẩu</Link><LogoutButton />
            </div>
          </details>
        </aside>
        <main className="ft-admin-main">
          <header className="ft-topbar">
            <div className="ft-breadcrumb">Quản trị <span>/</span> {current?.title}{tripSection && <> <span>/</span> <strong>{tripSection.label}</strong></>}</div>
          </header>
          {children}
        </main>
      </div>
    </AdminProvider>
  );
}
