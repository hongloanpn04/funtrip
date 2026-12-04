# PostgreSQL cho FunTrip

Thư mục gồm 3 file:
- `schema.sql`: toàn bộ bảng, ràng buộc và cấu trúc hỗ trợ đăng nhập.
- `seed.sql`: toàn bộ dữ liệu ban đầu.
- `README.md`: hướng dẫn sử dụng.

Nếu chạy bằng pgAdmin: chạy `schema.sql` trước, rồi `seed.sql`. Database đang dùng không cần chạy lại chỉ vì việc gộp file.

1. Tạo database fun_trip bằng pgAdmin.
2. Cài dependencies bằng npm install.
3. Điền PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD trong .env.local ở thư mục gốc.
4. Với database mới, đặt BOOTSTRAP_ADMIN_PASSWORD trong .env.local (tối thiểu 8 ký tự).
5. Chạy npm run db:setup -- --seed để tạo bảng, bổ sung đăng nhập và dữ liệu ban đầu.
6. Chạy npm run dev -- --webpack, vào /login, đăng nhập admin với mật khẩu đã đặt ở bước 4.
7. Xóa BOOTSTRAP_ADMIN_PASSWORD khỏi .env.local sau khi tạo quản trị viên. Mật khẩu đã được băm trong database.

Với database đã có: npm run db:setup chỉ thêm cấu trúc còn thiếu, không đặt lại mật khẩu đã có. Dữ liệu mẫu dùng ON CONFLICT DO NOTHING, không ghi đè bản ghi trùng.

`seed.sql` bổ sung email mẫu `@example.com` cho 11 tài khoản mặc định còn thiếu email khi mã, tên và số điện thoại vẫn khớp dữ liệu mẫu. Email đã có được giữ nguyên. Các địa chỉ này dùng để thử giao diện; người dùng thay bằng email thật trong Thông tin cá nhân khi cần.

Các API quản trị yêu cầu phiên đăng nhập quản trị viên. Khách hàng chỉ được đọc và hủy vé chưa thanh toán của chính mình. Phiên lưu trong cookie HttpOnly; thay mật khẩu hoặc khóa tài khoản sẽ thu hồi các phiên của tài khoản đó.

Giá đặt vé khách hàng được tính tại máy chủ: giá cơ sở theo tuyến/loại xe/ghế + phụ thu cao nhất theo ngày đi - giảm giá. Giảm phần trăm tính trên giá cơ sở cộng phụ thu. Điều kiện số tiền tối thiểu sử dụng trường Giá trị đơn tối thiểu, không suy diễn từ phần mô tả. Số lượt mã giảm giá tính trên vé chưa hủy. Vé lưu các giá trị đã chốt để cấu hình mới không đổi vé cũ.

Xuất vé thủ công cho phép quản trị viên nhập tổng tiền đã thỏa thuận. Đổi chuyến/ghế giữ nguyên giá vé, ghi rõ trong nhật ký để đối soát. Xác nhận thanh toán thủ công và hoàn tiền là ghi nhận sau khi quản trị viên xử lý tiền bên ngoài.

## Thanh toán QR SePay cho quản trị viên

Điền SEPAY_BANK, SEPAY_ACCOUNT_NUMBER, SEPAY_ACCOUNT_NAME và SEPAY_WEBHOOK_SECRET trong .env.local, rồi khởi động lại server. Không đưa file này hoặc khóa bảo mật lên GitHub.

Trong SePay, tạo webhook cho tài khoản nhận tiền, chọn Tiền vào, dữ liệu JSON và xác thực HMAC-SHA256. Secret Key phải giống SEPAY_WEBHOOK_SECRET. URL nhận là https://<ten-mien-cong-khai>/api/webhooks/sepay; SePay không truy cập được localhost hoặc địa chỉ mạng LAN. Bật gửi lại khi lỗi. Khi chưa cấu hình quy tắc nhận diện mã ở SePay, không bật lọc chỉ giao dịch có mã thanh toán: ứng dụng tự tìm mã FT trong nội dung.

Trong Đơn đặt vé, chọn Thanh toán QR cho vé chờ thanh toán. Mỗi vé có mã chuyển khoản riêng và số tiền đã chốt. Webhook chỉ xác nhận khi chữ ký hợp lệ, đúng tài khoản nhận, nội dung và số tiền; giao dịch trùng không xử lý lại. Sai tiền hoặc tiền đến sau khi hủy được ghi Cần đối soát, không tự xác nhận vé. Không cộng dồn các lần chuyển thiếu tiền và không tự chuyển tiền hoàn trả.

Chỉ coi tích hợp hoạt động thực tế sau khi đã cấu hình URL công khai, lưu webhook trên SePay và kiểm tra một giao dịch thật. Dữ liệu mô phỏng phải dùng môi trường và khóa riêng.

Quên mật khẩu tạo yêu cầu trong trang Tài khoản để quản trị viên đặt lại mật khẩu và liên hệ chủ tài khoản. Không giả lập gửi email.

Báo cáo tính doanh thu của vé đã thanh toán/đã lên xe theo ngày đi, loại vé hủy và hoàn tiền; CSV mở được bằng Excel.

Kiểm tra tích hợp: đặt FUNTRIP_TEST_PASSWORD cho tài khoản admin rồi chạy npm run test:database khi server đang chạy. Bài kiểm tra dùng dữ liệu thử và tự dọn, cần seed CX001 còn mở đặt vé. Không dùng trên hệ thống đang phục vụ khách thật.

QR thanh toán có hiệu lực 10 phút tính từ lần tạo đầu tiên, mở lại không đặt lại đồng hồ. Hết hạn ẩn QR và từ chối tải ảnh; thông báo tiền đến sau hạn được ghi Cần đối soát. Vé chưa thanh toán tự động hủy và trả lại ghế sau hạn. Tác vụ chạy mỗi giây khi Next.js server đang hoạt động, đồng thời kiểm tra lại khi đọc dữ liệu hoặc xử lý vé/thanh toán. Khi server tắt, vé quá hạn được xử lý lúc server chạy lại. Hosting serverless cần tác vụ định kỳ bên ngoài để xử lý cả lúc không có yêu cầu.

## Giá vé cho hai chiều

Mỗi cặp bến và loại xe chỉ tạo một cấu hình giá, áp dụng cho cả hai chiều. Giao diện và API chặn thêm cấu hình trùng, kể cả khi hai tuyến có mã khác nhau hoặc được lưu đồng thời. Chuyến chưa có giá phù hợp chưa xuất hiện ở phía khách hàng.

Các giá riêng theo chiều đã tồn tại từ trước được giữ nguyên; hệ thống ưu tiên giá đúng chiều trước khi dùng giá của chiều ngược lại. Việc sửa giá không đổi giá đã chốt trên vé cũ. Muốn hợp nhất các cấu hình cũ, quản trị viên tự kiểm tra và xóa cấu hình dư.

Kiểm tra quy tắc giá trên máy: chạy server rồi chạy `npm run test:fares` (mặc định cổng 3000, có thể đổi bằng `TEST_BASE_URL`). Bài kiểm tra tự dọn dữ liệu thử và không chạy với kết nối PostgreSQL online.

Sau khi lưu chuyến xe thành công, giao diện mở trang giá vé với bộ lọc tuyến và loại xe của chuyến đó. Bộ lọc hiển thị các giá đã có cho cả hai chiều; không tự tạo cấu hình giá. Khi chưa có giá, nút Thêm giá cơ sở chỉ điền sẵn tuyến và loại xe, còn số tiền do quản trị viên nhập.

## Chặn tuyến đường trùng

Không thêm tuyến có cùng cặp điểm đi và điểm đến với tuyến đã có, kể cả chiều ngược lại hoặc tuyến đang tạm ngưng. Giao diện và API đều kiểm tra; máy chủ tuần tự hóa việc lưu để chặn cả hai yêu cầu đồng thời. Khi đổi điểm đi/đến cũng không được trùng tuyến khác. Các tuyến cũ vẫn được giữ nguyên và có thể sửa thông tin mà không tạo thêm bản ghi.

Khi thêm tuyến, chỉ cần chọn điểm đi và điểm đến là giao diện báo trùng ngay và lọc danh sách tuyến đã có để sửa/xóa. Không cần nhập khoảng cách hoặc thời gian mới thấy tuyến trùng. Cặp bến chưa có tuyến vẫn cần đầy đủ thông tin để lưu tuyến mới.

Chạy `npm run test:routes` khi server đang chạy để kiểm tra trên máy; có thể đặt `TEST_BASE_URL` nếu dùng cổng khác 3000. Dữ liệu thử được dọn sau kiểm tra.

Khi xóa tuyến, xe hoặc tài xế, máy chủ kiểm tra tất cả chuyến liên quan: chỉ cần có một đơn đặt vé (kể cả vé đã hủy) thì chặn toàn bộ thao tác và báo mã vé/chuyến đang sử dụng. Nếu chưa có đơn, được xóa các chuyến liên quan rồi xóa bản ghi cha; xóa tuyến sẽ xóa cả các giá cơ sở gắn với tuyến. Xóa xe hoặc tài xế giữ nguyên tuyến và bảng giá dùng chung. Xóa chuyến cũng chỉ được khi chưa có đơn. Mọi bước nằm trong một giao dịch, khóa ngoại vẫn được giữ nguyên. Xác nhận trên giao diện nêu rõ dữ liệu bị xóa. Kiểm tra bằng `npm run test:route-delete` trên máy.

## Thông tin cá nhân khách hàng

Khách hàng sửa tên, số điện thoại và email tại `/thong-tin-ca-nhan`. API chỉ sửa tài khoản đang đăng nhập; ràng buộc hiện có chặn số điện thoại hoặc email trùng. Không thêm bảng hay cột.

Email bắt buộc khi đăng ký, lưu hồ sơ và đặt vé. Tài khoản cũ chưa có email phải bổ sung trong Thông tin cá nhân trước khi đặt vé; không tự điền email giả và không thay đổi tài khoản quản trị.

Trang đặt vé hiển thị thông tin tài khoản ở chế độ chỉ đọc. Máy chủ lấy thông tin từ tài khoản khi tạo vé; thay đổi hồ sơ không sửa lại vé đã đặt. Chạy `npm run test:profile` với máy chủ và PostgreSQL cục bộ để kiểm tra.

## Nhắc khách khi đặt vé cùng ngày

Khi bấm Thanh toán, khách có vé đang giữ, đã thanh toán hoặc đã lên xe cùng ngày khởi hành (giờ Việt Nam) sẽ được nhắc giờ đi, tuyến và mã vé đã đặt. Vé đã hủy, hết hạn thanh toán hoặc thuộc chuyến đã hủy không tính. Khách chọn Quay lại thì không tạo vé/giữ thêm ghế; chọn Tiếp tục đặt vé thì mới tạo vé và chuyển sang thanh toán. Vẫn cho phép đặt giúp người khác.

API kiểm tra ngay trong giao dịch tạo vé; nếu phát sinh vé cùng ngày khác sau lần cảnh báo, khách phải xác nhận danh sách mới. Không thêm bảng/cột. Chạy `npm run test:booking-warning` trên máy để kiểm tra, dữ liệu thử tự dọn.
