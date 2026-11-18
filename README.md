# FunTrip

Ứng dụng Next.js sử dụng PostgreSQL để quản lý tuyến, chuyến xe, vé và thanh toán QR.

## Cấu trúc

| Thư mục | Nội dung |
| --- | --- |
| `app/admin/` | Các trang quản trị và CSS chung `admin.css` |
| `app/admin/_components/` | Thành phần giao diện dùng lại |
| `app/admin/_lib/` | Kiểu dữ liệu, định dạng, danh sách lựa chọn và trạng thái quản trị |
| `app/_components/` | Biểu mẫu tài khoản và kiểm tra phiên đăng nhập |
| `app/api/` | API đăng nhập, quản trị, vé và webhook SePay |
| `server/` | Kết nối PostgreSQL và xử lý nghiệp vụ phía máy chủ |
| `database/` | `schema.sql`, `seed.sql` và hướng dẫn cơ sở dữ liệu |
| `scripts/` | Tạo cơ sở dữ liệu và kiểm tra tích hợp |
| `public/` | Tài nguyên công khai |

Dữ liệu ban đầu nằm trong `database/seed.sql`; giao diện lấy dữ liệu từ PostgreSQL

## Chạy dự án

1. Cài thư viện bằng `npm install`.
2. Thiết lập cấu hình PostgreSQL trong `.env.local` theo `.env.example`.
3. Làm theo [hướng dẫn database](database/README.md) để tạo bảng, dữ liệu và tài khoản ban đầu.
4. Chạy `npm run dev`.

Kiểm tra kiểu dữ liệu bằng `npx tsc --noEmit`. Tạo bản production bằng `npm run build -- --webpack`.

`.next/`, `node_modules/` và `tsconfig.tsbuildinfo` do công cụ tự tạo. Không đưa `.env.local`, mật khẩu hoặc khóa SePay lên Git.

Đường dẫn `/admin/trips/seats` chỉ chuyển hướng sang trang phương tiện để giữ tương thích các liên kết cũ.
