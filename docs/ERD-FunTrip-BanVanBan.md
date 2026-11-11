# ERD FunTrip bằng văn bản

Bản tra cứu theo sơ đồ Chen một trang. Gồm **24 thực thể, 145 thuộc tính và 34 quan hệ**. Tên bảng và tên trường giữ đúng như trong sơ đồ.

- **Khóa chính (PK)** xác định duy nhất một bản ghi. Khóa ghép dùng nhiều trường cùng nhau.
- **Khóa ngoại (FK)** tham chiếu đến một thực thể khác. Trường ghi **tùy chọn** có thể để trống theo nghiệp vụ.
- Trong bảng quan hệ, cột **Một A gắn với bao nhiêu B?** được đọc theo hướng A → B. Cột kế bên đọc theo hướng ngược lại.

Ví dụ, một đơn có **ít nhất một vé**, còn mỗi vé thuộc **đúng một đơn**.

## 1. Thực thể và thuộc tính

### Tài khoản và phân quyền

| Thực thể | Dùng để lưu | Khóa chính | Thuộc tính còn lại |
| --- | --- | --- | --- |
| `VAI_TRO` | Vai trò tài khoản | `MaVaiTro` | `TenVaiTro` |
| `TAI_KHOAN` | Tài khoản người dùng | `MaTaiKhoan` | `MaVaiTro`, `HoTen`, `SoDienThoai`, `Email`, `MatKhauHash`, `TrangThai` |
| `QUYEN` | Quyền thao tác | `MaQuyen` | `TenQuyen` |
| `VAI_TRO_QUYEN` | Quyền được cấp cho vai trò | `MaVaiTro`, `MaQuyen` | — |

### Tuyến, chuyến xe và sơ đồ ghế

| Thực thể | Dùng để lưu | Khóa chính | Thuộc tính còn lại |
| --- | --- | --- | --- |
| `DIEM_DUNG` | Điểm đón, trả hoặc dừng | `MaDiem` | `TenDiem`, `DiaChi`, `TinhThanh` |
| `TUYEN` | Tuyến đường | `MaTuyen` | `TenTuyen`, `DiemDi`, `DiemDen`, `CuLyKm`, `ThoiGianDuKienPhut`, `TrangThai` |
| `TUYEN_DIEM` | Điểm dừng và thứ tự trên tuyến | `MaTuyenDiem` | `MaTuyen`, `MaDiem`, `ThuTu`, `LoaiDung` |
| `TAI_XE` | Hồ sơ tài xế | `MaTaiXe` | `HoTen`, `SoDienThoai`, `HangBangLai`, `TrangThai` |
| `LOAI_XE` | Loại phương tiện | `MaLoaiXe` | `TenLoaiXe` |
| `SO_DO_GHE` | Cấu hình sơ đồ ghế | `MaSoDo` | `MaLoaiXe`, `TenSoDo`, `SoTang`, `SucChua`, `TrangThai` |
| `XE` | Phương tiện | `MaXe` | `MaSoDo`, `BienSo`, `TrangThai` |
| `GHE_MAU` | Vị trí ghế trong sơ đồ | `MaGheMau` | `MaSoDo`, `MaViTri`, `Tang`, `Hang`, `Cot`, `LoaiGhe` |
| `CHUYEN_XE` | Chuyến xe theo lịch | `MaChuyen` | `MaTuyen`, `MaXe`, `MaTaiXe`, `MaSoDo`, `GioKhoiHanh`, `GioDenDuKien`, `TrangThai` |
| `GHE_CHUYEN` | Vị trí ghế trên một chuyến | `MaGheChuyen` | `MaChuyen`, `MaGheMau`, `TrangThai`, `GiuDenLuc`, `MaPhienGiu` |

### Giá vé và khuyến mãi

| Thực thể | Dùng để lưu | Khóa chính | Thuộc tính còn lại |
| --- | --- | --- | --- |
| `BANG_GIA` | Giá cơ sở theo tuyến và loại xe | `MaBangGia` | `MaTuyen`, `MaLoaiXe`, `MaGheMau` (tùy chọn), `GiaCoSo`, `TuNgay`, `DenNgay` |
| `PHU_THU` | Khoản phụ thu theo thời gian | `MaPhuThu` | `LoaiPhuThu`, `SoTien`, `TuNgay`, `DenNgay`, `TrangThai` |
| `KHUYEN_MAI` | Mã giảm giá | `MaKhuyenMai` | `MaCode`, `LoaiGiam`, `GiaTri`, `TuNgay`, `DenNgay`, `SoLuotToiDa`, `DieuKienApDung`, `TrangThai` |

### Đặt vé, thanh toán và soát vé

| Thực thể | Dùng để lưu | Khóa chính | Thuộc tính còn lại |
| --- | --- | --- | --- |
| `DON_DAT_VE` | Đơn đặt vé hoặc xuất vé thủ công | `MaDon` | `MaTaiKhoan` (tùy chọn), `MaKhuyenMai` (tùy chọn), `HoTenLienHe`, `SDTLienHe`, `NgayDat`, `TongTien`, `GiamGia`, `ThanhTien`, `TrangThai` |
| `VE` | Vé của một hành khách | `MaVe` | `MaDon`, `MaGheChuyen`, `MaBangGia` (tùy chọn), `MaPhuThu` (tùy chọn), `MaDiemDon` (tùy chọn), `MaDiemTra` (tùy chọn), `TenHanhKhach`, `SDTHanhKhach`, `GiaChot`, `PhuThuChot`, `MaQR`, `TrangThai` |
| `THANH_TOAN` | Giao dịch thu tiền | `MaThanhToan` | `MaDon`, `MaGiaoDichCong`, `PhuongThuc`, `SoTien`, `TrangThai`, `ThoiDiem` |
| `SOAT_VE` | Lần soát vé thành công | `MaSoat` | `MaVe`, `MaNhanVien`, `PhuongThuc`, `SoatLuc` |
| `NHAT_KY` | Lịch sử thao tác trên vé | `MaNhatKy` | `MaTaiKhoan` (tùy chọn), `MaVe`, `HanhDong`, `ThoiDiem`, `NoiDung` |

### Hủy, đổi và hoàn tiền

| Thực thể | Dùng để lưu | Khóa chính | Thuộc tính còn lại |
| --- | --- | --- | --- |
| `YEU_CAU_HUY_DOI` | Yêu cầu hủy hoặc đổi vé | `MaYeuCau` | `MaVe`, `MaGheChuyenMoi` (tùy chọn), `LoaiYeuCau`, `LyDo`, `Phi`, `ChenhLech`, `TrangThai`, `NgayYeuCau` |
| `HOAN_TIEN` | Giao dịch hoàn tiền | `MaHoanTien` | `MaYeuCau`, `MaThanhToan`, `SoTien`, `TrangThai`, `ThoiDiem` |

## 2. Mối quan hệ và bội số

### Tài khoản và phân quyền

| Thực thể A | Quan hệ | Thực thể B | Một A gắn với bao nhiêu B? | Một B gắn với bao nhiêu A? | FK trong B |
| --- | --- | --- | --- | --- | --- |
| `VAI_TRO` | Phân quyền | `TAI_KHOAN` | 0 hoặc nhiều | Đúng 1 | `MaVaiTro` |
| `VAI_TRO` | Có quyền | `VAI_TRO_QUYEN` | 0 hoặc nhiều | Đúng 1 | `MaVaiTro` |
| `QUYEN` | Được cấp | `VAI_TRO_QUYEN` | 0 hoặc nhiều | Đúng 1 | `MaQuyen` |

### Tuyến, chuyến xe và sơ đồ ghế

| Thực thể A | Quan hệ | Thực thể B | Một A gắn với bao nhiêu B? | Một B gắn với bao nhiêu A? | FK trong B |
| --- | --- | --- | --- | --- | --- |
| `TUYEN` | Có điểm | `TUYEN_DIEM` | 0 hoặc nhiều | Đúng 1 | `MaTuyen` |
| `DIEM_DUNG` | Là điểm | `TUYEN_DIEM` | 0 hoặc nhiều | Đúng 1 | `MaDiem` |
| `LOAI_XE` | Phân loại | `SO_DO_GHE` | 0 hoặc nhiều | Đúng 1 | `MaLoaiXe` |
| `SO_DO_GHE` | Gán sơ đồ | `XE` | 0 hoặc nhiều | Đúng 1 | `MaSoDo` |
| `SO_DO_GHE` | Bố trí ghế | `GHE_MAU` | Ít nhất 1 | Đúng 1 | `MaSoDo` |
| `TUYEN` | Có chuyến | `CHUYEN_XE` | 0 hoặc nhiều | Đúng 1 | `MaTuyen` |
| `XE` | Phục vụ | `CHUYEN_XE` | 0 hoặc nhiều | Đúng 1 | `MaXe` |
| `TAI_XE` | Điều khiển | `CHUYEN_XE` | 0 hoặc nhiều | Đúng 1 | `MaTaiXe` |
| `SO_DO_GHE` | Chốt sơ đồ | `CHUYEN_XE` | 0 hoặc nhiều | Đúng 1 | `MaSoDo` |
| `CHUYEN_XE` | Có ghế | `GHE_CHUYEN` | 0 hoặc nhiều | Đúng 1 | `MaChuyen` |
| `GHE_MAU` | Thuộc | `GHE_CHUYEN` | 0 hoặc nhiều | Đúng 1 | `MaGheMau` |

### Giá vé và khuyến mãi

| Thực thể A | Quan hệ | Thực thể B | Một A gắn với bao nhiêu B? | Một B gắn với bao nhiêu A? | FK trong B |
| --- | --- | --- | --- | --- | --- |
| `TUYEN` | Có giá | `BANG_GIA` | 0 hoặc nhiều | Đúng 1 | `MaTuyen` |
| `LOAI_XE` | Định giá | `BANG_GIA` | 0 hoặc nhiều | Đúng 1 | `MaLoaiXe` |
| `GHE_MAU` | Giá riêng | `BANG_GIA` | 0 hoặc nhiều | 0 hoặc 1 | `MaGheMau` |

### Đặt vé, thanh toán và soát vé

| Thực thể A | Quan hệ | Thực thể B | Một A gắn với bao nhiêu B? | Một B gắn với bao nhiêu A? | FK trong B |
| --- | --- | --- | --- | --- | --- |
| `TAI_KHOAN` | Đặt | `DON_DAT_VE` | 0 hoặc nhiều | 0 hoặc 1 | `MaTaiKhoan` |
| `KHUYEN_MAI` | Áp dụng | `DON_DAT_VE` | 0 hoặc nhiều | 0 hoặc 1 | `MaKhuyenMai` |
| `DON_DAT_VE` | Bao gồm | `VE` | Ít nhất 1 | Đúng 1 | `MaDon` |
| `GHE_CHUYEN` | Được đặt | `VE` | 0 hoặc nhiều | Đúng 1 | `MaGheChuyen` |
| `BANG_GIA` | Chốt giá | `VE` | 0 hoặc nhiều | 0 hoặc 1 | `MaBangGia` |
| `PHU_THU` | Áp dụng | `VE` | 0 hoặc nhiều | 0 hoặc 1 | `MaPhuThu` |
| `DIEM_DUNG` | Điểm đón | `VE` | 0 hoặc nhiều | 0 hoặc 1 | `MaDiemDon` |
| `DIEM_DUNG` | Điểm trả | `VE` | 0 hoặc nhiều | 0 hoặc 1 | `MaDiemTra` |
| `DON_DAT_VE` | Thanh toán | `THANH_TOAN` | 0 hoặc nhiều | Đúng 1 | `MaDon` |
| `VE` | Được soát | `SOAT_VE` | 0 hoặc 1 | Đúng 1 | `MaVe` |
| `TAI_KHOAN` | Thực hiện | `SOAT_VE` | 0 hoặc nhiều | Đúng 1 | `MaNhanVien` |
| `TAI_KHOAN` | Thực hiện | `NHAT_KY` | 0 hoặc nhiều | 0 hoặc 1 | `MaTaiKhoan` |
| `VE` | Ghi nhận | `NHAT_KY` | 0 hoặc nhiều | Đúng 1 | `MaVe` |

### Hủy, đổi và hoàn tiền

| Thực thể A | Quan hệ | Thực thể B | Một A gắn với bao nhiêu B? | Một B gắn với bao nhiêu A? | FK trong B |
| --- | --- | --- | --- | --- | --- |
| `VE` | Yêu cầu | `YEU_CAU_HUY_DOI` | 0 hoặc nhiều | Đúng 1 | `MaVe` |
| `GHE_CHUYEN` | Đổi đến | `YEU_CAU_HUY_DOI` | 0 hoặc nhiều | 0 hoặc 1 | `MaGheChuyenMoi` |
| `YEU_CAU_HUY_DOI` | Hoàn lại | `HOAN_TIEN` | 0 hoặc nhiều | Đúng 1 | `MaYeuCau` |
| `THANH_TOAN` | Hoàn từ | `HOAN_TIEN` | 0 hoặc nhiều | Đúng 1 | `MaThanhToan` |

## 3. Ràng buộc cần nhớ

- **Tài khoản và vai trò** — Số điện thoại là duy nhất. Khóa chính của `VAI_TRO_QUYEN` gồm cả `MaVaiTro` và `MaQuyen`. Hệ thống giữ ít nhất một quản trị viên đang hoạt động.
- **Chuyến xe** — Giờ đến dự kiến sau giờ khởi hành. Xe và tài xế tránh trùng lịch. Chuyến lưu sơ đồ ghế đã chọn khi lập chuyến.
- **Ghế chuyến** — Cặp `(MaChuyen, MaGheMau)` là duy nhất. Một ghế có thể xuất hiện trong nhiều vé qua lịch sử, nhưng tối đa một vé đang chiếm ghế tại một thời điểm.
- **Giá và voucher** — Vé lưu giá đã chốt. Phụ thu có khoảng hiệu lực riêng. Thiết kế áp dụng tối đa một voucher cho mỗi đơn.
- **Soát vé** — Mỗi vé có tối đa một lần soát thành công. Điểm đón và điểm trả là hai khóa ngoại riêng và được đối chiếu với tuyến của chuyến khi có giá trị.
- **Hủy, đổi và hoàn tiền** — Ghế mới chỉ cần cho yêu cầu đổi. Khoản hoàn gắn với giao dịch thu ban đầu. Tổng hoàn thành công không vượt số tiền đã thu.

Đây là thiết kế dữ liệu. Giao diện FunTrip hiện dùng dữ liệu mẫu lưu trong trình duyệt.
