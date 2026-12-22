# FunTrip

Ứng dụng Next.js và PostgreSQL gồm giao diện khách hàng, quản trị viên và thanh toán ngân hàng qua SePay.

Tra tên chủ tài khoản nhận hoàn: xem [hướng dẫn cấu hình API ngân hàng](database/BANK_LOOKUP.md). Danh sách ngân hàng tải qua API VietQR; tên chủ tài khoản chỉ tự tra khi đã cấu hình khóa Casso/VietQR riêng. Khi chưa có khóa, giữ cách nhập tên thủ công và hiển thị thông báo rõ ràng.

## Cấu trúc source

Phạm vi: một nhà xe quản lý tập trung, có bốn tài khoản quản trị viên ngang quyền dùng chung dữ liệu; không phân quyền theo cơ sở/chi nhánh. Trang quản lý tài khoản chỉ xem thông tin, thêm khách hàng và khóa/mở khách hàng. Mỗi người tự sửa họ tên, số điện thoại và email của mình tại Thông tin cá nhân; danh sách quản trị tự tải lại mỗi 30 giây, khi quay lại cửa sổ và sau khi cập nhật hồ sơ trong cùng trang. API xác định chủ tài khoản từ phiên đăng nhập, không cho sửa thông tin người khác, tạo thêm admin hoặc khóa/mở admin trên website. Khi có sự cố, người có quyền database xử lý trạng thái `tai_khoan.da_khoa` và thu hồi phiên trong `phien_dang_nhap` ngoài website.

Trang `/login` có hai tab, mặc định Khách hàng (số điện thoại hoặc email); tab Quản trị viên dùng tên đăng nhập và mật khẩu được cấp, không có đăng ký. `/login?tab=admin` mở sẵn tab admin. Máy chủ kiểm tra vai trò riêng cho hai cổng. Tên đăng nhập admin giữ cố định khi sửa số điện thoại liên hệ. Admin chỉ dùng OTP quên mật khẩu sau khi bổ sung email thật trong Thông tin cá nhân; nếu chưa có email, cần khôi phục bằng công cụ quản lý ngoài website.

`npm run db:provision-admins` chỉ hoạt động khi có biến môi trường riêng `FUNTRIP_ADMIN_SETUP` (mảng JSON gồm `name`, `phone`, `email`, `passwordHash`). Công cụ thêm admin còn thiếu cho đủ bốn tài khoản, không đổi thông tin hay mật khẩu admin đã có, không chuyển khách hàng thành admin và không tạo dư khi chạy lại. `npm start` thực hiện bước này sau migration; không cấu hình biến thì bỏ qua. Không lưu mật khẩu hoặc giá trị cấu hình riêng này vào Git.

| Đường dẫn | Nội dung |
| --- | --- |
| app/(main)/ | Trang chủ khách hàng, lịch trình, chọn ghế, thanh toán và lịch sử đặt vé |
| app/_components/ | Header, menu tài khoản, Footer, logo, biểu mẫu và các thành phần dùng chung |
| app/admin/ | Trang quản trị, thành phần và nghiệp vụ giao diện admin |
| app/api/ | API xác thực, danh mục, quản trị, đặt vé, thanh toán và webhook |
| server/ | Kết nối PostgreSQL, phân quyền, tính giá, xử lý vé và thanh toán |
| database/ | schema.sql, seed.sql và hướng dẫn thiết lập database |
| scripts/ | Thiết lập database và kiểm tra tích hợp |
| public/images/funtrip/ | Banner và ảnh điểm đến trong bộ ảnh của dự án |

Đường dẫn /customer chuyển về trang chủ khách hàng. /admin/trips/seats chuyển về quản lý phương tiện để giữ tương thích các liên kết cũ.

## Chạy dự án

1. Chạy npm install.
2. Tạo .env.local theo .env.example và điền thông tin PostgreSQL, SePay.
3. Làm theo [hướng dẫn database](database/README.md). Không chạy lại dữ liệu mẫu nếu đang sử dụng dữ liệu thật.
4. Chạy npm run dev và mở đúng cổng Local hiển thị trong terminal.

Dữ liệu khách hàng và admin dùng chung PostgreSQL. Mật khẩu lưu dạng băm, phiên đăng nhập dùng cookie HttpOnly. Khi quên mật khẩu, cả khách hàng và admin chỉ nhập email đã đăng ký của tài khoản đang hoạt động. Khách hàng phải nhập tài khoản ở màn hình đăng nhập trước; máy chủ đối chiếu số điện thoại/email vừa nhập với email khôi phục, không gửi OTP khi thiếu thông tin đối chiếu hoặc không khớp. Admin được đối chiếu theo tên đăng nhập được cấp. OTP và phiên đặt lại mật khẩu chỉ dùng cho tài khoản có email đó, không thể dùng để đổi mật khẩu tài khoản khác. Mã được gửi qua Brevo khi đã cấu hình `BREVO_API_KEY` và `BREVO_SENDER_EMAIL`; không cần mật khẩu ứng dụng Gmail. Khi chưa cấu hình, yêu cầu hỗ trợ cũng tra cứu bằng email đã đăng ký. Xem hướng dẫn trong `database/README.md`.

## Vé và thanh toán

Khách xem lại vé tại /ve-cua-toi, hoặc khung vé chờ trên trang chủ. Đồng hồ dùng hạn do máy chủ trả về, không đặt lại khi mở lại trang. Vé chưa thanh toán tự hủy sau 10 phút; hủy thanh toán cũng hủy vé và mở lại ghế. Mỗi khách chỉ truy cập vé của mình.

Mỗi ghế là một vé và có mã thanh toán riêng. Chỉ webhook SePay hợp lệ mới tự xác nhận đã thanh toán. Tiền đến muộn hoặc sai số tiền được ghi nhận để đối soát. Giữ server và ngrok chạy nếu thử thanh toán trên máy; ngrok cần trỏ đúng cổng ứng dụng. URL webhook là /api/webhooks/sepay.

Giao diện khách hàng được ghép từ Quan265/funtrip, commit 1db36deb998776670768f951ee8ee922353997a9; dùng dữ liệu thật và thanh toán ngân hàng chung với admin.

## Kiểm tra

- npm run lint: kiểm tra source.
- npx tsc --noEmit: kiểm tra TypeScript.
- npm run test:unified: kiểm tra danh mục, giá, ghế, quyền truy cập, lịch sử, hủy vé và webhook bằng tài khoản/vé thử tự dọn; không chuyển tiền thật. Server cần đang chạy. Đặt TEST_BASE_URL nếu dùng cổng khác 3000.
- npm run test:database: kiểm tra nghiệp vụ quản trị; cần FUNTRIP_TEST_PASSWORD của admin và các dữ liệu mẫu mà bài kiểm tra yêu cầu.
- npm run build -- --webpack: tạo bản build production.

Không đưa .env.local, mật khẩu, khóa SePay hoặc dữ liệu kiểm thử lên Git. .next/, node_modules/ và tsconfig.tsbuildinfo được công cụ tự tạo, không cần chỉnh tay.

## Triển khai trên Render

Người chưa đăng nhập được chuyển về /login khi mở trang chủ, lịch trình, đặt vé, thanh toán hoặc lịch sử vé. Đăng nhập thành công mới vào giao diện theo vai trò.

Trên Render, đặt DATABASE_URL bằng Internal Database URL của database PostgreSQL cùng dịch vụ; hoặc đặt đầy đủ PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD trỏ đến database online. localhost trên Render không phải database trong máy cá nhân. Giữ giá trị bí mật trong Environment, không commit vào repo.

Chạy schema/setup database online bằng npm run db:setup sau khi đã đặt biến môi trường. Nếu database chưa có admin, đặt BOOTSTRAP_ADMIN_PASSWORD trước bước setup. Chỉ dùng dữ liệu mẫu khi chủ động chọn; không tự chạy seed trên database đang dùng. Build Command: npm ci && npm run build -- --webpack. Start Command: npm run start. Khai báo thêm cấu hình SePay và cập nhật URL webhook về tên miền Render khi dùng thanh toán thật.

`npm run start` chạy `db:migrate` trước khi khởi động Next.js để database có đủ bảng/cột của bản code đang triển khai. Bước này chỉ áp dụng `database/schema.sql`, hỗ trợ cả `DATABASE_URL` và cấu hình `PG*`, không nạp dữ liệu mẫu và không tạo hay đặt lại tài khoản. Có thể chạy riêng bằng `npm run db:migrate`; nếu cập nhật schema thất bại, ứng dụng dừng khởi động và ghi lỗi để xử lý. Kiểm tra việc bảo toàn dữ liệu trên database local tạm bằng `npm run test:schema-migration`.

## Đăng ký bằng OTP email

Khách nhập họ tên, số điện thoại, email và mật khẩu, nhận OTP qua Brevo, rồi nhập 6 chữ số để xác nhận. Số điện thoại tự động được dùng làm tên đăng nhập; không cần nhập tên đăng nhập riêng. Chỉ sau khi xác nhận đúng, hệ thống mới tạo tài khoản khách hàng và đăng nhập. OTP dùng một lần, có hiệu lực 2 phút giống mã quên mật khẩu, tối đa 5 lần nhập sai; có thể gửi mã mới ngay, không có đếm chờ 60 giây (tối đa 3 lần gửi/email trong 15 phút). Mã mới thay thế mã cũ. Thông tin chờ xác nhận được lưu ở bảng `dang_ky_otp`, tách khỏi tài khoản; mật khẩu và OTP không lưu dạng rõ.

Cấu hình `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (người gửi đã xác minh) và tùy chọn `BREVO_SENDER_NAME`. Chạy `npm run db:migrate` trước khi thử trên localhost; Render tự chạy migration qua `npm start`. Nếu chưa cấu hình/gửi email thất bại, hệ thống không tạo tài khoản. Kiểm thử độc lập bằng `npm run test:registration-otp` (database tạm trên PostgreSQL local, không gửi email thật).


### Thông tin hành khách trên vé

- Khách phải có tài khoản để đặt vé. Máy chủ lấy họ tên, số điện thoại và email từ tài khoản đang đăng nhập, không nhận thông tin người đi khác từ biểu mẫu đặt vé.
- Quản trị viên chọn số điện thoại của tài khoản khách hàng đang hoạt động trước khi xuất vé hoặc đặt vé thay. Không xuất vé mới cho tài khoản quản trị viên, tài khoản bị khóa hoặc khách chưa có tài khoản.
- `ve.ma_khach_hang` liên kết tài khoản đặt vé. Hai cột `ve.ten_hanh_khach` và `ve.so_dien_thoai` đã được bỏ; cập nhật thông tin cá nhân sẽ hiển thị trên danh sách vé, soát vé, email và PDF. Các khoản giá chốt trên vé không thay đổi.
- Migration lưu và kiểm tra đầy đủ thông tin cũ trong bảng kỹ thuật `lien_he_ve_cu` trước khi bỏ cột. View `lien_he_ve` ưu tiên tài khoản, chỉ dùng kho lưu cho vé lịch sử chưa gắn tài khoản. Không tự chuyển quyền sở hữu vé cũ dựa trên số điện thoại trùng nhau.
- Vé lịch sử không có tài khoản vẫn xem và xử lý hủy/hoàn theo điều kiện; việc tạo vé đổi mới yêu cầu tài khoản. Trigger `ve_kiem_tra_chu` bắt buộc tài khoản khách hàng hoạt động cho vé mới và ngăn xóa liên kết tài khoản.
- Chạy `npm run db:migrate` trước khi khởi động bản code này. Chạy `npm run test:ticket-account`, `npm run test:schema-migration` và `npm run test:change-settlement` để kiểm tra bằng database local tạm, tự dọn sau khi chạy; không gửi email hoặc chuyển khoản thật.
