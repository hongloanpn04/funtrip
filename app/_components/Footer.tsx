import React from "react";
import Link from "next/link";
import HomeSectionLink from "./HomeSectionLink";
import styles from "./Footer.module.css";

export default function Footer() {
  return (
    <footer id="lien-he" className={styles.footerWrapper}>
      <div className={styles.footerContainer}>
        {/* CỘT 1: TỔNG ĐÀI & THÔNG TIN CÔNG TY */}
        <div id="ve-chung-toi" className={styles.companyCol}>
          <div className={styles.hotlineBox}>
            <span className={styles.hotlineLabel}>TRUNG TÂM TỔNG ĐÀI &amp; CSKH</span>
            <a href="tel:19006067" className={styles.hotlineNumber}>
              1900 6868
            </a>
          </div>

          <h3 className={styles.companyName}>
            CÔNG TY CỔ PHẦN XE KHÁCH FUNTRIP BUS LINES
          </h3>

          <ul className={styles.contactList}>
            <li>
              <strong>Địa chỉ:</strong> Số 01 Tô Hiến Thành, Phường 3, TP. Đà Lạt,
              Tỉnh Lâm Đồng, Việt Nam.
            </li>
            <li>
              <strong>Email:</strong>{" "}
              <a href="mailto:hotro@funtrip.vn">hotro@funtrip.vn</a>
            </li>
            <li>
              <strong>Điện thoại:</strong>{" "}
              <a href="tel:02838386852">028 3838 6868</a>
            </li>
          </ul>
        </div>

        {/* CỘT 2: LIÊN KẾT NHANH */}
        <div className={styles.linksCol}>
          <h4 className={styles.colHeading}>Funtrip Bus Lines</h4>
          <ul className={styles.linkList}>
            <li>
              <Link prefetch={false} href="/">Về chúng tôi</Link>
            </li>
            <li>
              <a href="#ket-qua">Lịch trình tuyến xe</a>
            </li>
            <li>
              <HomeSectionLink section="tuyen-pho-bien">Tuyến phổ biến</HomeSectionLink>
            </li>
            <li>
              <HomeSectionLink section="khuyen-mai">Khuyến mãi nổi bật</HomeSectionLink>
            </li>
            <li>
              <Link prefetch={false} href="/login">Đăng nhập / Đăng ký</Link>
            </li>
          </ul>
        </div>

        {/* CỘT 3: HỖ TRỢ KHÁCH HÀNG */}
        <div className={styles.linksCol}>
          <h4 className={styles.colHeading}>Hỗ trợ khách hàng</h4>
          <ul className={styles.linkList}>
            <li>
              <Link prefetch={false} href="/ve-cua-toi">Tra cứu thông tin đặt vé</Link>
            </li>
            <li>
              <a href="#">Điều khoản sử dụng</a>
            </li>
            <li>
              <a href="#">Chính sách bảo mật thông tin</a>
            </li>
            <li>
              <a href="#">Quy định đổi / hủy vé</a>
            </li>
            <li>
              <a href="#">Hướng dẫn thanh toán trực tuyến</a>
            </li>
          </ul>
        </div>

        {/* CỘT 4: KẾT NỐI & CHỨNG NHẬN */}
        <div className={styles.connectCol}>
          <h4 className={styles.colHeading}>Kết nối với chúng tôi</h4>
          <div className={styles.socialGroup}>
            <a
              href="#"
              aria-label="Facebook Funtrip"
              className={styles.socialBtn}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" />
              </svg>
            </a>
            <a
              href="#"
              aria-label="YouTube Funtrip"
              className={styles.socialBtn}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M22.54 6.42a2.78 2.78 0 00-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 00-1.94 2A29 29 0 001 11.75a29 29 0 00.46 5.33A2.78 2.78 0 003.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 001.94-2 29 29 0 00.46-5.25 29 29 0 00-.46-5.33zM9.75 15.02V8.48L15.5 11.75l-5.75 3.27z" />
              </svg>
            </a>
            <a
              href="#"
              aria-label="TikTok Funtrip"
              className={styles.socialBtn}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-5.2 1.74 2.89 2.89 0 012.31-4.64 2.93 2.93 0 01.88.13V9.4a6.84 6.84 0 00-1-.05A6.33 6.33 0 005 20.1a6.34 6.34 0 0010.86-4.43v-7a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-1-.1z" />
              </svg>
            </a>
          </div>

          <div className={styles.certBadge}>
            <span className={styles.certCheck}>✓</span>
            <div>
              <strong>ĐÃ THÔNG BÁO</strong>
              <small>BỘ CÔNG THƯƠNG</small>
            </div>
          </div>
        </div>
      </div>

      {/* THANH BẢN QUYỀN ĐÁY TRANG */}
      <div className={styles.bottomBar}>
        <p>
          © 2026 | Bản quyền thuộc về Công ty Cổ Phần Xe Khách Funtrip Bus Lines
          - Đồ án Website Đặt Vé Xe Trực Tuyến.
        </p>
      </div>
    </footer>
  );
}