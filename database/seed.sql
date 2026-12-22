-- Dữ liệu ban đầu FunTrip. Chạy sau schema.sql; không ghi đè dữ liệu đã có.
BEGIN;

INSERT INTO public.tuyen_duong
    (ma_tuyen, ten_tuyen, diem_di, diem_den, quang_duong_km, thoi_gian_phut)
VALUES
    ('T001', 'Bến xe Miền Đông - Bến xe Đà Lạt', 'Bến xe Miền Đông', 'Bến xe Đà Lạt', 300, 360)
ON CONFLICT (ma_tuyen) DO NOTHING;

INSERT INTO public.tai_xe
    (ma_tai_xe, ho_ten, so_dien_thoai, hang_bang_lai)
VALUES
    ('TX001', 'Nguyễn Văn An', '0901234567', 'E')
ON CONFLICT (ma_tai_xe) DO NOTHING;

INSERT INTO public.phuong_tien
    (ma_xe, bien_so, loai_xe, so_cho, so_tang)
VALUES
    ('X001', '51B-123.45', 'Limousine', 34, 1)
ON CONFLICT (ma_xe) DO NOTHING;

INSERT INTO public.tai_khoan
    (ma_tai_khoan, ho_ten, so_dien_thoai, vai_tro)
VALUES
    ('TK001', 'Nguyễn Minh Anh', '0901234560', 'Khách hàng'),
    ('TK002', 'Trần Gia Huy', '0912345670', 'Khách hàng'),
    ('TK004', 'Trần Thanh Duy', '0987654321', 'Quản trị viên')
ON CONFLICT (ma_tai_khoan) DO NOTHING;

INSERT INTO public.chuyen_xe
    (ma_chuyen, ma_tuyen, ma_xe, ma_tai_xe, gio_xuat_ben, gio_den_du_kien)
VALUES
    ('CX001', 'T001', 'X001', 'TX001',
     '2027-01-02 08:00:00+07', '2027-01-02 14:00:00+07')
ON CONFLICT (ma_chuyen) DO NOTHING;

INSERT INTO public.gia_co_so
    (ma_gia, ma_tuyen, loai_xe, pham_vi_ghe, so_tien)
VALUES
    ('G001', 'T001', 'Limousine', 'Tất cả', 280000)
ON CONFLICT (ma_gia) DO NOTHING;

INSERT INTO public.phu_thu
    (ma_phu_thu, loai_phu_thu, tu_ngay, den_ngay, so_tien)
VALUES
    ('PT001', 'Ngày lễ / Tết', '2027-01-01', '2027-01-03', 40000)
ON CONFLICT (ma_phu_thu) DO NOTHING;

INSERT INTO public.ma_giam_gia
    (ma_khuyen_mai, ma_voucher, loai_giam, gia_tri_giam,
     gioi_han_luot, tu_ngay, den_ngay, dieu_kien, don_toi_thieu)
VALUES
    ('KM001', 'FUNTRIP10', 'Phần trăm', 10,
     100, '2026-12-01', '2026-12-31', 'Đơn từ 250.000 đồng', 250000)
ON CONFLICT (ma_khuyen_mai) DO NOTHING;

INSERT INTO public.ve (ma_ve,ma_chuyen,ma_khach_hang,ma_ghe,gia_co_so_chot,ma_phu_thu,tien_phu_thu_chot,ma_khuyen_mai,tien_giam_chot,trang_thai,ngay_dat) VALUES
  ('VE001', 'CX001', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0901234560' AND vai_tro='Khách hàng'), '01', 280000, 'PT001', 40000, NULL, 0, 'Đã thanh toán', '2026-12-20'),
  ('VE002', 'CX001', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0912345670' AND vai_tro='Khách hàng'), '02', 280000, 'PT001', 40000, 'KM001', 32000, 'Đã thanh toán', '2026-12-20')
ON CONFLICT (ma_ve) DO NOTHING;

INSERT INTO public.nhat_ky_ve
    (ma_ve, thoi_diem, hanh_dong, ma_nguoi_thao_tac)
SELECT 'VE002', TIMESTAMPTZ '2026-12-20 10:00:00+07',
       'Xác nhận thanh toán', 'TK004'
WHERE NOT EXISTS (
    SELECT 1
    FROM public.nhat_ky_ve
    WHERE ma_ve = 'VE002'
      AND thoi_diem = TIMESTAMPTZ '2026-12-20 10:00:00+07'
      AND hanh_dong = 'Xác nhận thanh toán'
      AND ma_nguoi_thao_tac = 'TK004'
);

-- Dữ liệu bổ sung độc lập; không xóa hoặc cập nhật dữ liệu đang có.
-- Tuyến T002–T007, tài xế TX002–TX007, xe X002–X007, chuyến CX002–CX013. Chạy lại không tạo trùng.

INSERT INTO public.tuyen_duong (ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES
  ('T002', 'Bến xe Miền Đông - Bến xe Nha Trang', 'Bến xe Miền Đông', 'Bến xe Nha Trang', 430, 480),
  ('T003', 'Bến xe Miền Tây - Bến xe Cần Thơ', 'Bến xe Miền Tây', 'Bến xe Cần Thơ', 170, 210),
  ('T004', 'Bến xe Miền Đông - Bến xe Vũng Tàu', 'Bến xe Miền Đông', 'Bến xe Vũng Tàu', 100, 150),
  ('T005', 'Bến xe Đà Nẵng - Bến xe Huế', 'Bến xe Đà Nẵng', 'Bến xe Huế', 100, 150),
  ('T006', 'Bến xe Mỹ Đình - Bến xe Sa Pa', 'Bến xe Mỹ Đình', 'Bến xe Sa Pa', 320, 360),
  ('T007', 'Bến xe Gia Lâm - Bến xe Vĩnh Niệm', 'Bến xe Gia Lâm', 'Bến xe Vĩnh Niệm', 120, 150)
ON CONFLICT DO NOTHING;

INSERT INTO public.tai_xe (ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES
  ('TX002', 'Lê Minh Tuấn', '0891000001', 'E'),
  ('TX003', 'Trần Quốc Bảo', '0891000002', 'E'),
  ('TX004', 'Phạm Hoàng Nam', '0891000003', 'E'),
  ('TX005', 'Võ Thành Đạt', '0891000004', 'E'),
  ('TX006', 'Đặng Đức Hùng', '0891000005', 'E'),
  ('TX007', 'Bùi Văn Phúc', '0891000006', 'E')
ON CONFLICT DO NOTHING;

INSERT INTO public.phuong_tien (ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES
  ('X002', '51B-201.01', 'Limousine', 24, 1),
  ('X003', '51B-201.02', 'Giường nằm', 40, 2),
  ('X004', '51B-201.03', 'Ghế ngồi', 45, 1),
  ('X005', '51B-201.04', 'Limousine', 24, 1),
  ('X006', '51B-201.05', 'Giường nằm', 40, 2),
  ('X007', '51B-201.06', 'Ghế ngồi', 45, 1)
ON CONFLICT DO NOTHING;

INSERT INTO public.tai_khoan (ma_tai_khoan,ho_ten,so_dien_thoai,vai_tro) VALUES
  ('TK005', 'Nguyễn Ngọc Mai', '0881000001', 'Khách hàng'),
  ('TK006', 'Trần Minh Khang', '0881000002', 'Khách hàng'),
  ('TK007', 'Lê Thu Hà', '0881000003', 'Khách hàng'),
  ('TK008', 'Phạm Quốc Huy', '0881000004', 'Khách hàng'),
  ('TK009', 'Võ Bảo Ngọc', '0881000005', 'Khách hàng'),
  ('TK010', 'Đặng Thanh Tâm', '0881000006', 'Khách hàng'),
  ('TK011', 'Bùi Anh Thư', '0881000007', 'Khách hàng'),
  ('TK012', 'Đỗ Gia Bảo', '0881000008', 'Khách hàng'),
  ('TK013', 'Lê Quản Trị', '0881000099', 'Khách hàng')
ON CONFLICT DO NOTHING;

INSERT INTO public.gia_co_so (ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES
  ('G002', 'T002', 'Limousine', 'Tất cả', 320000),
  ('G003', 'T003', 'Giường nằm', 'Tất cả', 160000),
  ('G004', 'T004', 'Ghế ngồi', 'Tất cả', 140000),
  ('G005', 'T005', 'Limousine', 'Tất cả', 120000),
  ('G006', 'T006', 'Giường nằm', 'Tất cả', 300000),
  ('G007', 'T007', 'Ghế ngồi', 'Tất cả', 130000)
ON CONFLICT DO NOTHING;

INSERT INTO public.phu_thu (ma_phu_thu,loai_phu_thu,tu_ngay,den_ngay,so_tien) VALUES
  ('PT002', 'Cao điểm cuối năm', '2026-12-01', '2026-12-31', 20000)
ON CONFLICT DO NOTHING;

INSERT INTO public.ma_giam_gia (ma_khuyen_mai,ma_voucher,loai_giam,gia_tri_giam,gioi_han_luot,tu_ngay,den_ngay,dieu_kien,don_toi_thieu) VALUES
  ('KM002', 'GIAM10', 'Phần trăm', 10, 100, '2026-11-01', '2026-12-31', 'Giảm 10% trên giá cơ sở cộng phụ thu', 0),
  ('KM003', 'GIAM20K', 'Số tiền', 20000, 100, '2026-11-01', '2026-12-31', 'Đơn từ 100.000 đồng', 100000)
ON CONFLICT DO NOTHING;

INSERT INTO public.chuyen_xe (ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien,trang_thai) VALUES
  ('CX002', 'T002', 'X002', 'TX002', '2026-12-05 08:00:00+07', '2026-12-05T09:00:00.000Z', 'Đã lên lịch'),
  ('CX003', 'T003', 'X003', 'TX003', '2026-12-05 08:00:00+07', '2026-12-05T04:30:00.000Z', 'Đã lên lịch'),
  ('CX004', 'T004', 'X004', 'TX004', '2026-12-05 08:00:00+07', '2026-12-05T03:30:00.000Z', 'Đã lên lịch'),
  ('CX005', 'T005', 'X005', 'TX005', '2026-12-05 08:00:00+07', '2026-12-05T03:30:00.000Z', 'Đã lên lịch'),
  ('CX006', 'T006', 'X006', 'TX006', '2026-12-05 08:00:00+07', '2026-12-05T07:00:00.000Z', 'Đã lên lịch'),
  ('CX007', 'T007', 'X007', 'TX007', '2026-12-05 08:00:00+07', '2026-12-05T03:30:00.000Z', 'Đã lên lịch'),
  ('CX008', 'T002', 'X002', 'TX002', '2026-12-07 08:00:00+07', '2026-12-07T09:00:00.000Z', 'Đã lên lịch'),
  ('CX009', 'T003', 'X003', 'TX003', '2026-12-07 08:00:00+07', '2026-12-07T04:30:00.000Z', 'Đã lên lịch'),
  ('CX010', 'T004', 'X004', 'TX004', '2026-12-07 08:00:00+07', '2026-12-07T03:30:00.000Z', 'Đã lên lịch'),
  ('CX011', 'T005', 'X005', 'TX005', '2026-12-07 08:00:00+07', '2026-12-07T03:30:00.000Z', 'Đã lên lịch'),
  ('CX012', 'T006', 'X006', 'TX006', '2026-12-07 08:00:00+07', '2026-12-07T07:00:00.000Z', 'Đã lên lịch'),
  ('CX013', 'T007', 'X007', 'TX007', '2026-12-07 08:00:00+07', '2026-12-07T03:30:00.000Z', 'Đã lên lịch')
ON CONFLICT DO NOTHING;

INSERT INTO public.ve (ma_ve,ma_chuyen,ma_khach_hang,ma_ghe,gia_co_so_chot,ma_phu_thu,tien_phu_thu_chot,ma_khuyen_mai,tien_giam_chot,trang_thai,ngay_dat,ghi_chu) VALUES
  ('VE003', 'CX002', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000001' AND vai_tro='Khách hàng'), '01', 320000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE004', 'CX002', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000002' AND vai_tro='Khách hàng'), '02', 320000, 'PT002', 20000, 'KM002', 34000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE005', 'CX002', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000003' AND vai_tro='Khách hàng'), '03', 320000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE006', 'CX002', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000004' AND vai_tro='Khách hàng'), '04', 320000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE007', 'CX003', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000005' AND vai_tro='Khách hàng'), 'A01', 160000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE008', 'CX003', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000006' AND vai_tro='Khách hàng'), 'A02', 160000, 'PT002', 20000, 'KM002', 18000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE009', 'CX003', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000007' AND vai_tro='Khách hàng'), 'A03', 160000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE010', 'CX003', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000008' AND vai_tro='Khách hàng'), 'A04', 160000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE011', 'CX004', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000001' AND vai_tro='Khách hàng'), '01', 140000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE012', 'CX004', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000002' AND vai_tro='Khách hàng'), '02', 140000, 'PT002', 20000, 'KM002', 16000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE013', 'CX004', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000003' AND vai_tro='Khách hàng'), '03', 140000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE014', 'CX004', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000004' AND vai_tro='Khách hàng'), '04', 140000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE015', 'CX005', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000005' AND vai_tro='Khách hàng'), '01', 120000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE016', 'CX005', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000006' AND vai_tro='Khách hàng'), '02', 120000, 'PT002', 20000, 'KM002', 14000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE017', 'CX005', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000007' AND vai_tro='Khách hàng'), '03', 120000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE018', 'CX005', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000008' AND vai_tro='Khách hàng'), '04', 120000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE019', 'CX006', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000001' AND vai_tro='Khách hàng'), 'A01', 300000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE020', 'CX006', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000002' AND vai_tro='Khách hàng'), 'A02', 300000, 'PT002', 20000, 'KM002', 32000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE021', 'CX006', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000003' AND vai_tro='Khách hàng'), 'A03', 300000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE022', 'CX006', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000004' AND vai_tro='Khách hàng'), 'A04', 300000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE023', 'CX007', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000005' AND vai_tro='Khách hàng'), '01', 130000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE024', 'CX007', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000006' AND vai_tro='Khách hàng'), '02', 130000, 'PT002', 20000, 'KM002', 15000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE025', 'CX007', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000007' AND vai_tro='Khách hàng'), '03', 130000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE026', 'CX007', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000008' AND vai_tro='Khách hàng'), '04', 130000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE027', 'CX008', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000001' AND vai_tro='Khách hàng'), '01', 320000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE028', 'CX008', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000002' AND vai_tro='Khách hàng'), '02', 320000, 'PT002', 20000, 'KM002', 34000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE029', 'CX008', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000003' AND vai_tro='Khách hàng'), '03', 320000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE030', 'CX008', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000004' AND vai_tro='Khách hàng'), '04', 320000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE031', 'CX009', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000005' AND vai_tro='Khách hàng'), 'A01', 160000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE032', 'CX009', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000006' AND vai_tro='Khách hàng'), 'A02', 160000, 'PT002', 20000, 'KM002', 18000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE033', 'CX009', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000007' AND vai_tro='Khách hàng'), 'A03', 160000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE034', 'CX009', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000008' AND vai_tro='Khách hàng'), 'A04', 160000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE035', 'CX010', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000001' AND vai_tro='Khách hàng'), '01', 140000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE036', 'CX010', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000002' AND vai_tro='Khách hàng'), '02', 140000, 'PT002', 20000, 'KM002', 16000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE037', 'CX010', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000003' AND vai_tro='Khách hàng'), '03', 140000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE038', 'CX010', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000004' AND vai_tro='Khách hàng'), '04', 140000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE039', 'CX011', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000005' AND vai_tro='Khách hàng'), '01', 120000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE040', 'CX011', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000006' AND vai_tro='Khách hàng'), '02', 120000, 'PT002', 20000, 'KM002', 14000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE041', 'CX011', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000007' AND vai_tro='Khách hàng'), '03', 120000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE042', 'CX011', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000008' AND vai_tro='Khách hàng'), '04', 120000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE043', 'CX012', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000001' AND vai_tro='Khách hàng'), 'A01', 300000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE044', 'CX012', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000002' AND vai_tro='Khách hàng'), 'A02', 300000, 'PT002', 20000, 'KM002', 32000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE045', 'CX012', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000003' AND vai_tro='Khách hàng'), 'A03', 300000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE046', 'CX012', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000004' AND vai_tro='Khách hàng'), 'A04', 300000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa'),
  ('VE047', 'CX013', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000005' AND vai_tro='Khách hàng'), '01', 130000, NULL, 0, NULL, 0, 'Chờ thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE048', 'CX013', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000006' AND vai_tro='Khách hàng'), '02', 130000, 'PT002', 20000, 'KM002', 15000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE049', 'CX013', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000007' AND vai_tro='Khách hàng'), '03', 130000, 'PT002', 20000, 'KM003', 20000, 'Đã thanh toán', '2026-11-18', 'Vé minh họa'),
  ('VE050', 'CX013', (SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai='0881000008' AND vai_tro='Khách hàng'), '04', 130000, NULL, 0, NULL, 0, 'Đã hủy', '2026-11-18', 'Vé minh họa')
ON CONFLICT DO NOTHING;

INSERT INTO public.nhat_ky_ve (ma_ve,thoi_diem,hanh_dong,ma_nguoi_thao_tac)
SELECT v.ma_ve, TIMESTAMPTZ '2026-11-18 09:00:00+07', 'Tạo vé', 'TK013'
FROM public.ve v
WHERE v.ma_ve IN ('VE003','VE004','VE005','VE006','VE007','VE008','VE009','VE010','VE011','VE012','VE013','VE014','VE015','VE016','VE017','VE018','VE019','VE020','VE021','VE022','VE023','VE024','VE025','VE026','VE027','VE028','VE029','VE030','VE031','VE032','VE033','VE034','VE035','VE036','VE037','VE038','VE039','VE040','VE041','VE042','VE043','VE044','VE045','VE046','VE047','VE048','VE049','VE050')
AND NOT EXISTS (SELECT 1 FROM public.nhat_ky_ve n WHERE n.ma_ve=v.ma_ve AND n.hanh_dong='Tạo vé' AND n.ma_nguoi_thao_tac='TK013');

-- BEGIN DEMO ACCOUNT EMAILS
-- Chỉ bổ sung email mẫu cho đúng tài khoản mẫu đang thiếu; không thay email người dùng đã cập nhật.
WITH samples(id, name, phone, email) AS (VALUES
  ('TK001', 'Nguyễn Minh Anh', '0901234560', 'nguyenminhanh@example.com'),
  ('TK004', 'Trần Thanh Duy', '0987654321', 'tranthanhduy@example.com'),
  ('TK005', 'Nguyễn Ngọc Mai', '0881000001', 'nguyenngocmai@example.com'),
  ('TK006', 'Trần Minh Khang', '0881000002', 'tranminhkhang@example.com'),
  ('TK007', 'Lê Thu Hà', '0881000003', 'lethuha@example.com'),
  ('TK008', 'Phạm Quốc Huy', '0881000004', 'phamquochuy@example.com'),
  ('TK009', 'Võ Bảo Ngọc', '0881000005', 'vobaongoc@example.com'),
  ('TK010', 'Đặng Thanh Tâm', '0881000006', 'dangthanhtam@example.com'),
  ('TK011', 'Bùi Anh Thư', '0881000007', 'buianhthu@example.com'),
  ('TK012', 'Đỗ Gia Bảo', '0881000008', 'dogiabao@example.com'),
  ('TK013', 'Lê Quản Trị', '0881000099', 'lequantri@example.com')
)
UPDATE public.tai_khoan AS a SET email=s.email FROM samples s
WHERE a.ma_tai_khoan=s.id AND a.ho_ten=s.name AND a.so_dien_thoai=s.phone
  AND nullif(btrim(a.email),'') IS NULL
RETURNING a.ma_tai_khoan;
-- END DEMO ACCOUNT EMAILS

COMMIT;
