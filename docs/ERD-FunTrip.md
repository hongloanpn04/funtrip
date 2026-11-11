# ERD FunTrip

Thay cho sơ đồ và cấu trúc bảng ở mục 3.3.2–3.3.3 của báo cáo. Thiết kế dựa trên các quy trình quản trị, biểu mẫu QT_BM 1–6 và thiết kế xử lý ở trang 19–31, 36–39 và 56–60.

Sơ đồ cũ gắn trạng thái vào ghế của xe, dùng kiểu Boolean cho trạng thái vé và lưu khách hàng, quản trị viên ở hai bảng có dữ liệu xác thực trùng nhau. Thiết kế này theo dõi trạng thái theo chuyến, dùng các trạng thái nghiệp vụ cụ thể và thống nhất tài khoản qua vai trò. Sơ đồ cũ cũng thiếu bảng giá theo hiệu lực, phụ thu, ghi nhận soát vé và lịch sử thao tác.

## 3.3.2. Sơ đồ ERD tổng thể

```mermaid
erDiagram
    direction LR
    VAI_TRO ||--o{ TAI_KHOAN : "được gán"
    VAI_TRO ||--o{ VAI_TRO_QUYEN : "có"
    QUYEN ||--o{ VAI_TRO_QUYEN : "được cấp"
    TAI_KHOAN o|--o{ XAC_THUC_OTP : "xác thực"
    TAI_KHOAN o|--o{ DON_DAT : "đặt"
    TAI_KHOAN o|--o{ YEU_CAU_VE : "tiếp nhận"
    TAI_KHOAN ||--o{ SOAT_VE : "thực hiện"
    TAI_KHOAN o|--o{ NHAT_KY_VE : "thao tác"

    LOAI_XE ||--o{ SO_DO_GHE : "có"
    SO_DO_GHE ||--o{ GHE_MAU : "chứa"
    SO_DO_GHE ||--o{ XE : "được gán"
    SO_DO_GHE ||--o{ CHUYEN_XE : "chốt phiên bản"
    XE ||--o{ CHUYEN_XE : "phục vụ"
    TAI_XE ||--o{ CHUYEN_XE : "được phân công"
    TUYEN ||--o{ CHUYEN_XE : "có"
    CHUYEN_XE ||--o{ GHE_CHUYEN : "mở bán"
    GHE_MAU ||--o{ GHE_CHUYEN : "khởi tạo"

    TUYEN ||--o{ BANG_GIA : "áp dụng"
    LOAI_XE ||--o{ BANG_GIA : "có"
    GHE_MAU o|--o{ BANG_GIA : "định giá riêng"
    KHUYEN_MAI o|--o{ DON_DAT : "giảm giá"
    DON_DAT ||--|{ VE : "gồm"
    GHE_CHUYEN ||--o{ VE : "có lịch sử đặt"
    BANG_GIA o|--o{ VE : "xác định giá"
    PHU_THU o|--o{ VE : "áp dụng"
    VE ||--o| SOAT_VE : "xác nhận lên xe"
    VE ||--o{ YEU_CAU_VE : "đổi hoặc hủy"
    VE ||--o{ NHAT_KY_VE : "ghi nhận"
    GHE_CHUYEN o|--o{ NHAT_KY_VE : "ghế trước và sau"
    DON_DAT ||--o{ GIAO_DICH : "thanh toán hoặc hoàn"
    GIAO_DICH o|--o{ GIAO_DICH : "hoàn từ giao dịch gốc"
    GIAO_DICH ||--|{ PHAN_BO_GIAO_DICH : "phân bổ"
    VE ||--o{ PHAN_BO_GIAO_DICH : "đối soát"
    CHUYEN_XE ||--o{ PHAN_BO_GIAO_DICH : "ghi nhận doanh thu"
```

`||` là đúng một, `o|` là không hoặc một, `o{` là không hoặc nhiều, `|{` là ít nhất một. Sơ đồ thể hiện quan hệ logic. Danh sách dưới đây xác định các khóa ngoại và trường tùy chọn, kể cả những trường tham chiếu phục vụ lưu lịch sử.

## 3.3.3. Cấu trúc bảng

**Quy ước**. PK là khóa chính, FK là khóa ngoại, UQ là ràng buộc duy nhất. Các FK bắt buộc trừ trường có ghi “có thể trống”. Mã nghiệp vụ hiển thị có thể dùng `VARCHAR`, khóa kỹ thuật có thể dùng `BIGINT`. Lưu tiền bằng `DECIMAL(14,0)` theo VND, tỷ lệ bằng `DECIMAL`, thời điểm lưu theo UTC và hiển thị theo giờ Việt Nam.

### Tài khoản và phân quyền

| Bảng | Khóa và thuộc tính chính |
| --- | --- |
| `VAI_TRO` | `MaVaiTro` PK, `TenVaiTro` UQ. Các vai trò ban đầu gồm khách hàng, nhân viên bán vé và quản trị viên theo QT_BM 6. |
| `QUYEN` | `MaQuyen` PK, `TenQuyen`. Mỗi quyền tương ứng một chức năng có thể cấp theo vai trò. |
| `VAI_TRO_QUYEN` | PK ghép `(MaVaiTro, MaQuyen)`, mỗi cột đồng thời là FK. |
| `TAI_KHOAN` | `MaTaiKhoan` PK, `MaVaiTro` FK, `SoDienThoai` UQ, `Email` UQ có thể trống, `HoTen`, `MatKhauBam`, `TrangThai`, `TaoLuc`. |
| `XAC_THUC_OTP` | `MaYeuCauOTP` PK, `MaTaiKhoan` FK có thể trống khi đăng ký, `SoDienThoai`, `MucDich`, `MaOTPBam`, `HetHanLuc`, `SuDungLuc` có thể trống, `SoLanThu`. |

### Tuyến, chuyến, phương tiện và ghế

| Bảng | Khóa và thuộc tính chính |
| --- | --- |
| `TUYEN` | `MaTuyen` PK, `TenTuyen`, `DiemDi`, `DiemDen`, `QuangDuongKm`, `ThoiGianDuKienPhut`, `TrangThai`. |
| `TAI_XE` | `MaTaiXe` PK, `HoTen`, `SoDienThoai`, `HangBangLai`, `TrangThai`. |
| `LOAI_XE` | `MaLoaiXe` PK, `TenLoaiXe` UQ. |
| `SO_DO_GHE` | `MaSoDo` PK, `MaLoaiXe` FK, `TenSoDo`, `SoTang`, `TrangThai`. Số ghế lấy từ số dòng ghế mẫu. |
| `GHE_MAU` | `MaGheMau` PK, `MaSoDo` FK, `MaViTri`, `Tang`, `Hang`, `Cot`. UQ `(MaSoDo, MaViTri)` và `(MaSoDo, Tang, Hang, Cot)`. |
| `XE` | `MaXe` PK, `MaSoDo` FK, `BienSo` UQ, `TrangThai`. |
| `CHUYEN_XE` | `MaChuyen` PK, `MaTuyen` FK, `MaXe` FK, `MaTaiXe` FK, `MaSoDo` FK, `BenDi`, `BenDen`, `XuatBenLuc`, `DenDuKienLuc`, `TrangThai`. `MaSoDo` là phiên bản chốt lúc lập chuyến. |
| `GHE_CHUYEN` | `MaGheChuyen` PK, `MaChuyen` FK, `MaGheMau` FK. UQ `(MaChuyen, MaGheMau)`. Trạng thái bán được suy ra từ vé đang chiếm ghế. |

### Giá vé và khuyến mãi

| Bảng | Khóa và thuộc tính chính |
| --- | --- |
| `BANG_GIA` | `MaBangGia` PK, `MaTuyen` FK, `MaLoaiXe` FK, `MaGheMau` FK có thể trống để áp dụng cho mọi ghế, `GiaCoSo`, `HieuLucTu`, `HieuLucDen` có thể trống, `TrangThai`. |
| `PHU_THU` | `MaPhuThu` PK, `LoaiPhuThu` (cuối tuần hoặc lễ/Tết), `SoTien`, `HieuLucTu`, `HieuLucDen`, `TrangThai`. |
| `KHUYEN_MAI` | `MaKhuyenMai` PK, `MaVoucher` UQ, `LoaiGiam`, `GiaTriGiam`, `SoLuotToiDa`, `GiaTriDonToiThieu`, `DieuKienApDung`, `HieuLucTu`, `HieuLucDen`, `TrangThai`. |

### Đặt vé, thanh toán, soát vé và đối soát

| Bảng | Khóa và thuộc tính chính |
| --- | --- |
| `DON_DAT` | `MaDon` PK, `MaTaiKhoan` FK có thể trống khi bán thủ công cho khách vãng lai, `MaKhuyenMai` FK có thể trống, `HoTenLienHe`, `SoDienThoaiLienHe`, `EmailLienHe` có thể trống, `TaoLuc`, `KenhDat`, `TrangThai`. |
| `VE` | `MaVe` PK, `MaDon` FK, `MaGheChuyen` FK, `MaBangGia` và `MaPhuThu` FK có thể trống, `MaQR` UQ, `TenHanhKhach`, `GiaCoSoChot`, `PhuThuChot`, `GiamGiaChot`, `ThanhTienChot`, `TrangThai`, `GiuChoDen` có thể trống. |
| `GIAO_DICH` | `MaGiaoDich` PK, `MaDon` FK, `Loai` (thu tiền hoặc hoàn tiền), `MaGiaoDichGoc` FK tự tham chiếu có thể trống cho khoản thu, `PhuongThuc`, `NhaCungCap`, `MaThamChieu`, `SoTien`, `TrangThai`, `TaoLuc`, `HoanTatLuc` có thể trống. |
| `PHAN_BO_GIAO_DICH` | PK ghép `(MaGiaoDich, MaVe)`, cả hai là FK, `MaChuyenHachToan` FK, `SoTienPhanBo`. Tách doanh thu theo vé và chuyến khi một đơn có nhiều ghế hoặc cả hai chiều. |
| `YEU_CAU_VE` | `MaYeuCau` PK, `MaVe` FK, `MaNguoiXuLy` FK có thể trống, `LoaiYeuCau` (hủy hoặc đổi), `LyDo`, `TrangThai`, `PhiXuLy`, `SoTienDuKienHoan`, `TaoLuc`, `XuLyLuc` có thể trống. |
| `SOAT_VE` | `MaSoat` PK, `MaVe` FK UQ, `MaNhanVien` FK đến tài khoản, `PhuongThuc` (QR hoặc nhập tay), `SoatLuc`. Mỗi dòng ghi nhận một lần soát thành công. |
| `NHAT_KY_VE` | `MaNhatKy` PK, `MaVe` FK, `MaNguoiThaoTac` FK có thể trống nếu hệ thống tự xử lý, `HanhDong`, `NoiDung`, `MaGheCu` và `MaGheMoi` FK đến `GHE_CHUYEN` có thể trống, `ThoiDiem`. |

## Ràng buộc nghiệp vụ

1. **Lập chuyến và giữ ghế.** Giờ đến phải sau giờ đi. Kiểm tra trùng khoảng giờ theo xe và tài xế khi lập hoặc sửa chuyến. Khi tạo chuyến, sao chép danh sách ghế của phiên bản sơ đồ đã chốt sang `GHE_CHUYEN`. Khi cấu hình ghế thay đổi, tạo phiên bản sơ đồ mới cho các chuyến sau.
2. **Một ghế chỉ có một vé đang chiếm chỗ.** Vé có bốn trạng thái chính gồm chờ thanh toán, đã thanh toán, đã lên xe và đã hủy. Trên MySQL có thể dùng một cột sinh giá trị `MaGheChuyen` cho ba trạng thái đầu và `NULL` cho vé đã hủy, rồi đặt UQ trên cột sinh. Khóa dòng ghế theo chuyến khi giữ chỗ hoặc đổi ghế. Hết thời gian giữ chỗ thì hủy vé chờ thanh toán trong cùng giao dịch trước khi cấp ghế cho người tiếp theo.
3. **Giá và voucher.** Giá riêng theo ghế ưu tiên hơn giá chung theo loại xe. Các khoảng hiệu lực cùng phạm vi giá không chồng nhau. Tính giá cơ sở và phụ thu theo chuyến, kiểm tra voucher tại thời điểm đặt và chốt từng khoản trên vé. Thiết kế chọn một voucher mỗi đơn và ưu tiên phụ thu lễ/Tết nếu trùng cuối tuần. Hạn mức voucher được kiểm tra khi giữ chỗ và giải phóng nếu đơn hết hạn.
4. **Thanh toán, hủy và hoàn.** Mỗi vé phân bổ trong giao dịch phải thuộc cùng đơn. Tổng tiền phân bổ bằng số tiền giao dịch. Khoản hoàn tham chiếu khoản thu gốc và tổng hoàn thành công không vượt số đã thu. Kiểm tra thời hạn hủy và trạng thái vé trước khi nhả ghế. Đổi vé ghi ghế cũ và ghế mới, đồng thời lưu các khoản thu hoặc hoàn phát sinh nếu có.
5. **Soát vé và phân quyền.** Chỉ ghi `SOAT_VE` sau khi xác nhận đúng vé, đúng chuyến và đã thanh toán. Ghi dòng soát và đổi trạng thái vé trong cùng giao dịch. UQ trên mã vé chặn lần soát thành công thứ hai. Khi khóa hoặc hạ quyền, kiểm tra còn ít nhất một quản trị viên đang hoạt động. Lưu mật khẩu và OTP dưới dạng băm.
6. **Báo cáo.** Doanh thu thuần theo chuyến bằng tổng khoản thu thành công trừ tổng khoản hoàn thành công từ `PHAN_BO_GIAO_DICH`, dùng chuyến được ghi nhận khi phát sinh giao dịch. Với tỷ lệ lấp đầy, lấy số ghế của các vé đang ở trạng thái đã thanh toán hoặc đã lên xe chia cho tổng ghế chuyến. Khi gộp theo tuyến hoặc kỳ, cộng tử số và mẫu số trước khi chia. Màn hình tổng quan và báo cáo đọc dữ liệu tổng hợp từ các bảng nghiệp vụ.

## Đối chiếu biểu mẫu quản trị

| Biểu mẫu | Bảng chính |
| --- | --- |
| QT_BM 1 · Thêm tuyến, chuyến, tài xế, phương tiện, sơ đồ ghế | `TUYEN`, `CHUYEN_XE`, `TAI_XE`, `XE`, `SO_DO_GHE`, `GHE_MAU`, `GHE_CHUYEN` |
| QT_BM 2 · Thêm bảng giá, phụ thu, voucher | `BANG_GIA`, `PHU_THU`, `KHUYEN_MAI` |
| QT_BM 3 · Xuất vé, xác nhận thanh toán, đổi/hủy, hoàn tiền | `DON_DAT`, `VE`, `YEU_CAU_VE`, `GIAO_DICH`, `PHAN_BO_GIAO_DICH`, `NHAT_KY_VE` |
| QT_BM 4 · Nhập mã vé và xác nhận lên xe | `VE`, `CHUYEN_XE`, `SOAT_VE`, `NHAT_KY_VE` |
| QT_BM 5 · Lọc kỳ, tuyến, chuyến và xuất báo cáo | Dữ liệu tổng hợp từ `GIAO_DICH`, `PHAN_BO_GIAO_DICH`, `CHUYEN_XE`, `GHE_CHUYEN` và `VE` |
| QT_BM 6 · Tạo/sửa tài khoản, khóa/kích hoạt và phân quyền | `TAI_KHOAN`, `VAI_TRO`, `QUYEN`, `VAI_TRO_QUYEN` |

