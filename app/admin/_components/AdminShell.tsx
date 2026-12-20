'use client';
import BrandLogo from '../../_components/BrandLogo';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { AdminProvider, useAdmin } from '../_lib/store';
import { tripSections, tripsHref, type TripSection } from '../_lib/trip-navigation';

// ===== Danh sách trang quản trị =====

// Một mục trong menu quản trị.
interface AdminPage {
  href: string;
  title: string;
  icon: string;
  detail?: string; // mô tả ngắn hiển thị ở trang Tổng quan
}

export const adminPages: AdminPage[] = [
  { href: '/admin', title: 'Tổng quan', icon: '⌂' },
  { href: tripsHref, title: 'Lịch trình và phương tiện', icon: '▦', detail: 'Tuyến đường, chuyến xe, tài xế và phương tiện' },
  { href: '/admin/fares', title: 'Giá vé và khuyến mãi', icon: '◇', detail: 'Giá cơ sở, phụ thu và mã giảm giá' },
  { href: '/admin/orders', title: 'Đơn đặt vé', icon: '≡', detail: 'Tra cứu vé và đối soát giao dịch' },
  { href: '/admin/check-in', title: 'Soát vé', icon: '✓', detail: 'Kiểm tra vé và xác nhận hành khách lên xe' },
  { href: '/admin/users', title: 'Quản lý tài khoản', icon: '♙', detail: 'Thông tin và trạng thái tài khoản' },
  { href: '/admin/reports', title: 'Báo cáo doanh thu', icon: '▥', detail: 'Vé bán, doanh thu và tỷ lệ lấp đầy' },
];

// ===== Thông tin tài khoản đang đăng nhập =====

// Hiện tên quản trị viên đang đăng nhập.
function ProfileIdentity() {
  const { accounts, activeActorId } = useAdmin();
  const me = accounts.find(account => account.id === activeActorId);
  return <span><strong>Quản trị viên</strong><small>{me?.name}</small></span>;
}

// Nút đăng xuất: gọi API, thành công thì về trang đăng nhập; lỗi thì hiện thông báo.
function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function logout() {
    setBusy(true);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) {
        throw new Error('Không thể đăng xuất.');
      }
      router.replace('/login?tab=admin');
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return <><button type="button" className="ft-nav-link" disabled={busy} onClick={logout}>Đăng xuất</button>{error&&<p role="alert">{error}</p>}</>;
}

// ===== Khung trang quản trị =====

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false); // menu trên điện thoại đang mở

  function closeMenu() {
    setMenuOpen(false);
  }

  function toggleMenu() {
    setMenuOpen(!menuOpen);
  }

  // Mục con đang mở trong nhóm "Lịch trình và phương tiện" (nếu có).
  const tripSection = tripSections.find(section => section.href === pathname);

  // Trang đang mở: trùng đường dẫn, hoặc là trang con của nó (trừ trang Tổng quan).
  const current = adminPages.find(page => page.href === pathname || (page.href !== '/admin' && pathname.startsWith(page.href + '/')));

  // Một mục con của nhóm "Lịch trình và phương tiện".
  function renderTripSection(section: TripSection) {
    const isActive = section === tripSection;
    return (
      <li key={section.key}>
        <Link prefetch={false} href={section.href} onNavigate={closeMenu} className={`ft-nav-link ${isActive ? 'is-active' : ''}`} aria-current={isActive ? 'page' : undefined}>
          <span aria-hidden="true">{section.icon}</span>{section.label}
        </Link>
      </li>
    );
  }

  // Một mục trong menu: nhóm "Lịch trình và phương tiện" có thêm danh sách mục con, các mục khác là một liên kết.
  function renderNavItem({ href, title, icon }: AdminPage) {
    if (href === tripsHref) {
      return (
        <div key={href} className="ft-operation-group">
          <Link prefetch={false} href={href} onNavigate={closeMenu} className={`ft-nav-link ${tripSection ? 'is-current-group' : ''}`}>
            <span aria-hidden="true">{icon}</span>{title}
          </Link>
          <ul className="ft-operation-links" aria-label={title}>
            {tripSections.map(renderTripSection)}
          </ul>
        </div>
      );
    }
    return (
      <Link prefetch={false} key={href} href={href} onNavigate={closeMenu} className={`ft-nav-link ${href === current?.href ? 'is-active' : ''}`} aria-current={href === pathname ? 'page' : undefined}>
        <span aria-hidden="true">{icon}</span>{title}
      </Link>
    );
  }

  return (
    <AdminProvider>
      <div className="ft-admin-shell" lang="vi">
        <aside className="ft-sidebar">
          <Link prefetch={false} href="/admin" onNavigate={closeMenu} className="ft-brand" aria-label="FunTrip – Tổng quan quản trị">
            <span className="ft-brand-logo">
              <BrandLogo/>
            </span>
          </Link>
          <button type="button" className="ft-mobile-menu" aria-expanded={menuOpen} aria-controls="ft-admin-navigation" onClick={toggleMenu}>
            <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span> Menu
          </button>
          <nav id="ft-admin-navigation" aria-label="Quản trị viên" data-open={menuOpen}>
            {adminPages.map(renderNavItem)}
          </nav>
          <details className="ft-sidebar-footer">
            <summary className="ft-profile-toggle">
              <span className="ft-avatar" aria-hidden="true">AD</span>
              <ProfileIdentity />
              <span className="ft-profile-caret" aria-hidden="true">▴</span>
            </summary>
            <div className="ft-profile-actions">
              <Link prefetch={false} href="/admin/profile" className="ft-nav-link">Thông tin cá nhân</Link>
              <Link prefetch={false} href="/account" className="ft-nav-link">Đổi mật khẩu</Link><LogoutButton />
            </div>
          </details>
        </aside>
        <main className="ft-admin-main">
          <header className="ft-topbar">
            <div className="ft-breadcrumb">Quản trị <span>/</span> {pathname === '/admin/profile' ? 'Thông tin cá nhân' : current?.title}{tripSection && <> <span>/</span> <strong>{tripSection.label}</strong></>}</div>
          </header>
          {children}
        </main>
      </div>
    </AdminProvider>
  );
}
