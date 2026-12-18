import Link from 'next/link';
import BrandLogo from './BrandLogo';
import HomeSectionLink from './HomeSectionLink';
import CustomerAccountButton from './CustomerAccountButton';
import HeaderRouteSearch from './HeaderRouteSearch';
import styles from './CustomerHeader.module.css';

// Thanh trên cùng của trang khách hàng: logo, ô tìm tuyến (nếu bật) và nút tài khoản.
export function CustomerTopbar({search=false}:{search?:boolean}) {
  let topBarClass = styles.topBar;
  if (search) {
    topBarClass += ' ' + styles.withSearch;
  }
  return <div className={topBarClass}>
    <Link prefetch={false} href="/" className={styles.brandLink} aria-label="Funtrip — Trang chủ"><BrandLogo /></Link>
    {search && <div className={styles.searchSlot}><HeaderRouteSearch /></div>}
    <div className={styles.authAction}>
      <CustomerAccountButton className={styles.loginBtn}>
        <span className={styles.avatarIcon} aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" /></svg></span>
      </CustomerAccountButton>
    </div>
  </div>;
}

// Một mục trong menu điều hướng.
interface NavigationItem {
  href: string;
  label: string;
  id: string;
}

const navigation: NavigationItem[] = [
  {href:'/',label:'TRANG CHỦ',id:'home'},
  {href:'/lich-trinh',label:'LỊCH TRÌNH',id:'schedule'},
  {href:'/#tuyen-pho-bien',label:'TUYẾN PHỔ BIẾN',id:'popular'},
  {href:'/#khuyen-mai',label:'KHUYẾN MÃI',id:'promotions'},
  {href:'/ve-cua-toi',label:'VÉ CỦA TÔI',id:'tickets'},
];

// Phần trên trang chủ mà mục menu cuộn tới (null = mục menu là trang riêng).
function homeSectionOf(id: string): 'tuyen-pho-bien' | 'khuyen-mai' | null {
  if (id === 'popular') {
    return 'tuyen-pho-bien';
  }
  if (id === 'promotions') {
    return 'khuyen-mai';
  }
  return null;
}

// Menu điều hướng chính; mục đang mở được tô đậm.
export function CustomerNav({active}:{active:'home'|'schedule'|'tickets'|'profile'}) {
  return <nav className={styles.navMenu} aria-label="Điều hướng chính">
    {navigation.map(item => {
      const isActive = item.id === active;
      let className = styles.navItem;
      if (isActive) {
        className += ' ' + styles.navItemActive;
      }
      // Mục "Tuyến phổ biến" và "Khuyến mãi" cuộn tới phần tương ứng trên trang chủ.
      const section = homeSectionOf(item.id);
      if (section) {
        return <HomeSectionLink key={item.id} section={section} className={className}>{item.label}</HomeSectionLink>;
      }
      return <Link prefetch={false} key={item.id} href={item.href} className={className} aria-current={isActive ? 'page' : undefined}>{item.label}</Link>;
    })}
  </nav>;
}
