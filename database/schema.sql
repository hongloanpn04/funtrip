-- Cấu trúc cơ sở dữ liệu FunTrip. Chạy được với database mới hoặc đã có bảng.
BEGIN;

CREATE TABLE IF NOT EXISTS public.tuyen_duong (
    ma_tuyen varchar(20) PRIMARY KEY,
    ten_tuyen text NOT NULL,
    diem_di text NOT NULL,
    diem_den text NOT NULL,
    quang_duong_km numeric(8, 2) NOT NULL CHECK (quang_duong_km > 0),
    thoi_gian_phut integer NOT NULL CHECK (thoi_gian_phut > 0),
    trang_thai text NOT NULL DEFAULT 'Đang hoạt động'
        CHECK (trang_thai IN ('Đang hoạt động', 'Tạm ngưng'))
);

CREATE TABLE IF NOT EXISTS public.tai_xe (
    ma_tai_xe varchar(20) PRIMARY KEY,
    ho_ten text NOT NULL,
    so_dien_thoai varchar(10) NOT NULL
        CHECK (so_dien_thoai ~ '^0[0-9]{9}$'),
    hang_bang_lai text NOT NULL,
    trang_thai text NOT NULL DEFAULT 'Đang hoạt động'
        CHECK (trang_thai IN ('Đang hoạt động', 'Tạm nghỉ'))
);

CREATE TABLE IF NOT EXISTS public.phuong_tien (
    ma_xe varchar(20) PRIMARY KEY,
    bien_so text NOT NULL UNIQUE,
    loai_xe text NOT NULL
        CHECK (loai_xe IN ('Limousine', 'Giường nằm', 'Ghế ngồi')),
    so_cho integer NOT NULL CHECK (so_cho BETWEEN 1 AND 50),
    so_tang integer NOT NULL DEFAULT 1 CHECK (so_tang IN (1, 2)),
    trang_thai text NOT NULL DEFAULT 'Sẵn sàng'
        CHECK (trang_thai IN ('Sẵn sàng', 'Bảo trì')),
    CHECK (so_cho >= so_tang)
);

CREATE TABLE IF NOT EXISTS public.tai_khoan (
    ma_tai_khoan varchar(50) PRIMARY KEY,
    ho_ten text NOT NULL,
    so_dien_thoai varchar(10) NOT NULL UNIQUE
        CHECK (so_dien_thoai ~ '^0[0-9]{9}$'),
    vai_tro text NOT NULL DEFAULT 'Khách hàng'
        CHECK (vai_tro IN ('Quản trị viên', 'Khách hàng')),
    da_khoa boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.chuyen_xe (
    ma_chuyen varchar(20) PRIMARY KEY,
    ma_tuyen varchar(20) NOT NULL REFERENCES public.tuyen_duong (ma_tuyen),
    ma_xe varchar(20) NOT NULL REFERENCES public.phuong_tien (ma_xe),
    ma_tai_xe varchar(20) NOT NULL REFERENCES public.tai_xe (ma_tai_xe),
    gio_xuat_ben timestamptz NOT NULL,
    gio_den_du_kien timestamptz NOT NULL,
    trang_thai text NOT NULL DEFAULT 'Đã lên lịch'
        CHECK (trang_thai IN ('Đã lên lịch', 'Đang chạy', 'Hoàn thành', 'Đã hủy')),
    CHECK (gio_den_du_kien > gio_xuat_ben)
);

CREATE TABLE IF NOT EXISTS public.gia_co_so (
    ma_gia varchar(30) PRIMARY KEY,
    ma_tuyen varchar(20) NOT NULL REFERENCES public.tuyen_duong (ma_tuyen),
    loai_xe text NOT NULL
        CHECK (loai_xe IN ('Limousine', 'Giường nằm', 'Ghế ngồi')),
    pham_vi_ghe text NOT NULL DEFAULT 'Tất cả',
    so_tien bigint NOT NULL CHECK (so_tien >= 0),
    UNIQUE (ma_tuyen, loai_xe, pham_vi_ghe)
);

CREATE TABLE IF NOT EXISTS public.phu_thu (
    ma_phu_thu varchar(30) PRIMARY KEY,
    loai_phu_thu text NOT NULL,
    tu_ngay date NOT NULL,
    den_ngay date NOT NULL,
    so_tien bigint NOT NULL CHECK (so_tien >= 0),
    CHECK (den_ngay >= tu_ngay)
);

CREATE TABLE IF NOT EXISTS public.ma_giam_gia (
    ma_khuyen_mai varchar(30) PRIMARY KEY,
    ma_voucher text NOT NULL UNIQUE,
    loai_giam text NOT NULL
        CHECK (loai_giam IN ('Phần trăm', 'Số tiền')),
    gia_tri_giam numeric(14, 2) NOT NULL CHECK (gia_tri_giam > 0),
    gioi_han_luot integer NOT NULL CHECK (gioi_han_luot > 0),
    tu_ngay date NOT NULL,
    den_ngay date NOT NULL,
    dieu_kien text,
    CHECK (den_ngay >= tu_ngay),
    CHECK (loai_giam <> 'Phần trăm' OR gia_tri_giam <= 100)
);

CREATE TABLE IF NOT EXISTS public.ve (
    ma_ve varchar(30) PRIMARY KEY,
    ma_chuyen varchar(20) NOT NULL REFERENCES public.chuyen_xe (ma_chuyen),
    ten_hanh_khach text NOT NULL,
    so_dien_thoai varchar(10) NOT NULL
        CHECK (so_dien_thoai ~ '^0[0-9]{9}$'),
    ma_ghe varchar(10) NOT NULL,
    gia_co_so_chot bigint NOT NULL CHECK (gia_co_so_chot >= 0),
    ma_phu_thu varchar(30) REFERENCES public.phu_thu (ma_phu_thu),
    tien_phu_thu_chot bigint NOT NULL DEFAULT 0 CHECK (tien_phu_thu_chot >= 0),
    ma_khuyen_mai varchar(30) REFERENCES public.ma_giam_gia (ma_khuyen_mai),
    tien_giam_chot bigint NOT NULL DEFAULT 0 CHECK (tien_giam_chot >= 0),
    gia_ve bigint GENERATED ALWAYS AS
        (gia_co_so_chot + tien_phu_thu_chot - tien_giam_chot) STORED,
    trang_thai text NOT NULL DEFAULT 'Chờ thanh toán'
        CHECK (trang_thai IN ('Chờ thanh toán', 'Đã thanh toán', 'Đã lên xe', 'Đã hủy')),
    ngay_dat date NOT NULL DEFAULT CURRENT_DATE,
    thoi_diem_soat timestamptz,
    da_hoan_tien boolean NOT NULL DEFAULT false,
    ghi_chu text,
    CHECK (gia_ve >= 0),
    CHECK (ma_phu_thu IS NOT NULL OR tien_phu_thu_chot = 0),
    CHECK (ma_khuyen_mai IS NOT NULL OR tien_giam_chot = 0)
);

-- Vé đã đổi (sang vé khác) cũng trả ghế như vé đã hủy.
ALTER TABLE public.ve DROP CONSTRAINT IF EXISTS ve_trang_thai_check;
ALTER TABLE public.ve ADD CONSTRAINT ve_trang_thai_check
    CHECK (trang_thai IN ('Chờ thanh toán', 'Đã thanh toán', 'Đã lên xe', 'Đã hủy', 'Đã đổi'));

-- Mỗi ghế trên một chuyến chỉ có một vé còn hiệu lực (chưa hủy, chưa đổi).
CREATE UNIQUE INDEX IF NOT EXISTS uq_ve_ghe_con_hieu_luc
    ON public.ve (ma_chuyen, ma_ghe)
    WHERE trang_thai NOT IN ('Đã hủy', 'Đã đổi');
DROP INDEX IF EXISTS public.uq_ve_ghe_chua_huy;

CREATE TABLE IF NOT EXISTS public.nhat_ky_ve (
    ma_nhat_ky bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ma_ve varchar(30) NOT NULL REFERENCES public.ve (ma_ve),
    thoi_diem timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    hanh_dong text NOT NULL,
    ma_nguoi_thao_tac varchar(50) REFERENCES public.tai_khoan (ma_tai_khoan)
);

-- Tài khoản đăng nhập và các bảng hỗ trợ.
ALTER TABLE public.tai_khoan ADD COLUMN IF NOT EXISTS ten_dang_nhap text;
ALTER TABLE public.tai_khoan ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.tai_khoan ADD COLUMN IF NOT EXISTS mat_khau_hash text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_username ON public.tai_khoan(lower(ten_dang_nhap)) WHERE ten_dang_nhap IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_email ON public.tai_khoan(lower(email)) WHERE email IS NOT NULL;
ALTER TABLE public.ve ADD COLUMN IF NOT EXISTS ma_khach_hang varchar(50) REFERENCES public.tai_khoan(ma_tai_khoan);
CREATE TABLE IF NOT EXISTS public.phien_dang_nhap (
 token_hash text PRIMARY KEY, ma_tai_khoan varchar(50) NOT NULL REFERENCES public.tai_khoan(ma_tai_khoan), het_han timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.yeu_cau_mat_khau (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ma_tai_khoan varchar(50) NOT NULL REFERENCES public.tai_khoan(ma_tai_khoan), thoi_diem timestamptz NOT NULL DEFAULT now(), da_xu_ly boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS public.thu_dang_nhap (ip text NOT NULL, thoi_diem timestamptz NOT NULL DEFAULT now());
-- Mã OTP đăng ký tài khoản (mỗi số điện thoại một dòng; gửi lại mã thì ghi đè).
CREATE TABLE IF NOT EXISTS public.otp_dang_ky (
    so_dien_thoai varchar(10) PRIMARY KEY CHECK (so_dien_thoai ~ '^0[0-9]{9}$'),
    ma_hash text NOT NULL,              -- băm của mã OTP, không lưu mã gốc
    het_han timestamptz NOT NULL,       -- hạn của mã OTP (5 phút)
    gui_luc timestamptz NOT NULL DEFAULT now(),
    so_lan_sai int NOT NULL DEFAULT 0,  -- sai quá 5 lần phải gửi lại mã
    token_hash text,                    -- băm của token sau khi xác thực OTP
    token_het_han timestamptz,          -- hạn hoàn tất form đăng ký (15 phút)
    da_dung boolean NOT NULL DEFAULT false
);

ALTER TABLE public.ma_giam_gia ADD COLUMN IF NOT EXISTS don_toi_thieu bigint NOT NULL DEFAULT 0 CHECK(don_toi_thieu>=0);


-- Thanh toán QR SePay và nhật ký đối soát.
CREATE TABLE IF NOT EXISTS public.thanh_toan (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 ma_ve varchar(30) NOT NULL REFERENCES public.ve(ma_ve),
 ma_thanh_toan varchar(30) NOT NULL UNIQUE,
 so_tien bigint NOT NULL CHECK(so_tien>=0),
 ngan_hang text NOT NULL,
 so_tai_khoan text NOT NULL,
 ten_chu_tai_khoan text NOT NULL,
 trang_thai text NOT NULL DEFAULT 'Chờ thanh toán' CHECK(trang_thai IN ('Chờ thanh toán','Đã thanh toán','Cần đối soát')),
 tao_luc timestamptz NOT NULL DEFAULT now(),
 thanh_toan_luc timestamptz,
 UNIQUE(ma_ve)
);
-- Free bookings still need payment records for grouped boarding passes and email delivery.
ALTER TABLE public.thanh_toan DROP CONSTRAINT IF EXISTS thanh_toan_so_tien_check;
ALTER TABLE public.thanh_toan ADD CONSTRAINT thanh_toan_so_tien_check CHECK(so_tien>=0);
CREATE TABLE IF NOT EXISTS public.giao_dich_thanh_toan (
 sepay_id bigint PRIMARY KEY,
 thanh_toan_id bigint NOT NULL REFERENCES public.thanh_toan(id),
 ma_tham_chieu text,
 ngan_hang text NOT NULL,
 so_tai_khoan text NOT NULL,
 so_tien bigint NOT NULL CHECK(so_tien>0),
 noi_dung text NOT NULL,
 ket_qua text NOT NULL CHECK(ket_qua IN ('Đã thanh toán','Cần đối soát','Vé đã thanh toán')),
 ghi_chu text NOT NULL,
 nhan_luc timestamptz NOT NULL DEFAULT now()
);
-- A checkout keeps one ticket/payment allocation per seat and shares one bank reference.
ALTER TABLE public.thanh_toan ADD COLUMN IF NOT EXISTS ma_nhom varchar(30);
ALTER TABLE public.thanh_toan ADD COLUMN IF NOT EXISTS ma_ve_luot_di varchar(30) REFERENCES public.ve(ma_ve) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS ix_thanh_toan_nhom ON public.thanh_toan(ma_nhom) WHERE ma_nhom IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_email_ve_pending ON public.nhat_ky_ve(thoi_diem,ma_nhat_ky) WHERE hanh_dong='Email vé điện tử · Chờ gửi';
CREATE INDEX IF NOT EXISTS ix_email_ve_ticket ON public.nhat_ky_ve(ma_ve,ma_nhat_ky DESC) WHERE hanh_dong LIKE 'Email vé điện tử · %';
CREATE UNIQUE INDEX IF NOT EXISTS uq_giao_dich_tham_chieu ON public.giao_dich_thanh_toan(ngan_hang,so_tai_khoan,ma_tham_chieu) WHERE ma_tham_chieu IS NOT NULL;

-- BEGIN BANK REFUNDS
CREATE TABLE IF NOT EXISTS public.hoan_tien (
 id uuid PRIMARY KEY,
 ma_ve varchar(30) NOT NULL UNIQUE REFERENCES public.ve(ma_ve),
 ma_hoan varchar(30) NOT NULL UNIQUE,
 so_tien bigint NOT NULL CHECK(so_tien>0),
 ngan_hang_nhan varchar(6) NOT NULL CHECK(ngan_hang_nhan ~ '^[0-9]{6}$'),
 ten_ngan_hang text NOT NULL,
 so_tai_khoan_nhan varchar(19) NOT NULL,
 ten_nguoi_nhan text NOT NULL,
 ngan_hang_gui text NOT NULL,
 so_tai_khoan_gui text NOT NULL,
 ly_do text NOT NULL,
 trang_thai text NOT NULL DEFAULT 'Chờ chuyển tiền' CHECK(trang_thai IN ('Chờ chuyển tiền','Cần đối soát','Đã hoàn tiền')),
 ma_nguoi_tao varchar(50) NOT NULL REFERENCES public.tai_khoan(ma_tai_khoan),
 tao_luc timestamptz NOT NULL DEFAULT clock_timestamp(),
 hoan_luc timestamptz,
 ma_tham_chieu text
);
CREATE TABLE IF NOT EXISTS public.giao_dich_hoan_tien (
 sepay_id bigint PRIMARY KEY,
 hoan_tien_id uuid NOT NULL REFERENCES public.hoan_tien(id),
 ma_tham_chieu text,
 ngan_hang text NOT NULL,
 so_tai_khoan text NOT NULL,
 so_tien bigint NOT NULL CHECK(so_tien>0),
 noi_dung text NOT NULL,
 ket_qua text NOT NULL CHECK(ket_qua IN ('Đã hoàn tiền','Cần đối soát')),
 ghi_chu text NOT NULL,
 nhan_luc timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_hoan_tien_tham_chieu ON public.giao_dich_hoan_tien(ngan_hang,so_tai_khoan,ma_tham_chieu) WHERE ma_tham_chieu IS NOT NULL;
-- Lịch sử hủy vé có phí: tiền khách thực trả, phí hủy, số tiền hoàn và thời điểm hủy.
ALTER TABLE public.hoan_tien ADD COLUMN IF NOT EXISTS loai text NOT NULL DEFAULT 'Hoàn toàn bộ';
ALTER TABLE public.hoan_tien DROP CONSTRAINT IF EXISTS hoan_tien_loai_check;
ALTER TABLE public.hoan_tien ADD CONSTRAINT hoan_tien_loai_check CHECK (loai IN ('Hoàn toàn bộ','Hủy vé','Hoàn chênh lệch đổi vé'));
ALTER TABLE public.hoan_tien ADD COLUMN IF NOT EXISTS tien_da_tra bigint CHECK (tien_da_tra >= 0);
ALTER TABLE public.hoan_tien ADD COLUMN IF NOT EXISTS ty_le_phi numeric(5,2) NOT NULL DEFAULT 0 CHECK (ty_le_phi BETWEEN 0 AND 100);
ALTER TABLE public.hoan_tien ADD COLUMN IF NOT EXISTS phi_huy bigint NOT NULL DEFAULT 0 CHECK (phi_huy >= 0);
ALTER TABLE public.hoan_tien ADD COLUMN IF NOT EXISTS huy_luc timestamptz;
-- END BANK REFUNDS

-- BEGIN TICKET EXCHANGES
-- Một lần đổi vé: vé cũ -> vé mới, chốt số tiền đã trả, giá mới, phí đổi và chênh lệch (dương = khách trả thêm).
CREATE TABLE IF NOT EXISTS public.doi_ve (
 id uuid PRIMARY KEY,
 ma_doi varchar(30) NOT NULL UNIQUE,
 ma_ve_cu varchar(30) NOT NULL REFERENCES public.ve(ma_ve),
 ma_ve_moi varchar(30) NOT NULL UNIQUE REFERENCES public.ve(ma_ve),
 tien_da_tra bigint NOT NULL CHECK (tien_da_tra >= 0),
 gia_ve_moi bigint NOT NULL CHECK (gia_ve_moi >= 0),
 ty_le_phi numeric(5,2) NOT NULL CHECK (ty_le_phi BETWEEN 0 AND 100),
 phi_doi bigint NOT NULL CHECK (phi_doi >= 0),
 chenh_lech bigint NOT NULL,
 trang_thai text NOT NULL CHECK (trang_thai IN ('Chờ thanh toán','Hoàn tất','Hết hạn','Đã hủy')),
 ngan_hang text,
 so_tai_khoan text,
 ten_chu_tai_khoan text,
 ma_nguoi_tao varchar(50) NOT NULL REFERENCES public.tai_khoan(ma_tai_khoan),
 tao_luc timestamptz NOT NULL DEFAULT clock_timestamp(),
 hoan_tat_luc timestamptz,
 CHECK (chenh_lech = gia_ve_moi + phi_doi - tien_da_tra),
 CHECK (chenh_lech <= 0 OR (ngan_hang IS NOT NULL AND so_tai_khoan IS NOT NULL AND ten_chu_tai_khoan IS NOT NULL))
);
-- Mỗi vé chỉ có tối đa một lần đổi đang chờ hoặc đã hoàn tất.
CREATE UNIQUE INDEX IF NOT EXISTS uq_doi_ve_cu_hieu_luc ON public.doi_ve(ma_ve_cu) WHERE trang_thai IN ('Chờ thanh toán','Hoàn tất');
CREATE INDEX IF NOT EXISTS ix_doi_ve_cho ON public.doi_ve(tao_luc) WHERE trang_thai='Chờ thanh toán';
CREATE TABLE IF NOT EXISTS public.giao_dich_doi_ve (
 sepay_id bigint PRIMARY KEY,
 doi_ve_id uuid NOT NULL REFERENCES public.doi_ve(id),
 ma_tham_chieu text,
 ngan_hang text NOT NULL,
 so_tai_khoan text NOT NULL,
 so_tien bigint NOT NULL CHECK (so_tien > 0),
 noi_dung text NOT NULL,
 ket_qua text NOT NULL CHECK (ket_qua IN ('Đã thanh toán','Cần đối soát')),
 ghi_chu text NOT NULL,
 nhan_luc timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- END TICKET EXCHANGES

COMMIT;
