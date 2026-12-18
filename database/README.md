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

Quên mật khẩu admin: đặt BOOTSTRAP_ADMIN_PASSWORD trong .env.local rồi chạy npm run db:reset-admin (đặt lại mật khẩu tài khoản admin, mở khóa, xóa phiên cũ và số lần đăng nhập sai), sau đó xóa biến này.

Với database đã có: npm run db:setup chỉ thêm cấu trúc còn thiếu, không đặt lại mật khẩu đã có. Dữ liệu mẫu dùng ON CONFLICT DO NOTHING, không ghi đè bản ghi trùng.

`seed.sql` bổ sung email mẫu `@example.com` cho 11 tài khoản mặc định còn thiếu email khi mã, tên và số điện thoại vẫn khớp dữ liệu mẫu. Email đã có được giữ nguyên. Các địa chỉ này dùng để thử giao diện; người dùng thay bằng email thật trong Thông tin cá nhân khi cần.

Các API quản trị yêu cầu phiên đăng nhập quản trị viên. Khách hàng chỉ được đọc và hủy vé chưa thanh toán của chính mình. Phiên lưu trong cookie HttpOnly; thay mật khẩu hoặc khóa tài khoản sẽ thu hồi các phiên của tài khoản đó.

Danh sách Đơn đặt vé xếp thời điểm đặt/xuất vé mới nhất trước khi phân trang: vé mới ở đầu trang 1, vé cũ ở các trang sau. Ghi chú, thanh toán và soát vé không làm đổi thứ tự này. Vé cũ thiếu nhật ký tạo dùng thời điểm tạo thanh toán, rồi ngày đặt và số thứ tự mã vé làm dự phòng.

Giá đặt vé khách hàng được tính tại máy chủ: giá cơ sở theo tuyến/loại xe/ghế + phụ thu cao nhất theo ngày đi - giảm giá. Giảm phần trăm tính trên giá cơ sở cộng phụ thu. Điều kiện số tiền tối thiểu sử dụng trường Giá trị đơn tối thiểu, không suy diễn từ phần mô tả. Số lượt mã giảm giá tính trên vé chưa hủy. Vé lưu các giá trị đã chốt để cấu hình mới không đổi vé cũ.

Xuất vé thủ công cho phép quản trị viên nhập tổng tiền đã thỏa thuận. Đổi chuyến/ghế giữ nguyên giá vé, ghi rõ trong nhật ký để đối soát. Xác nhận thanh toán thủ công là ghi nhận sau khi quản trị viên kiểm tra tiền bên ngoài. Hoàn tiền dùng quy trình QR và xác nhận giao dịch tiền ra bên dưới.

## Thanh toán QR SePay cho quản trị viên

Điền SEPAY_BANK, SEPAY_ACCOUNT_NUMBER, SEPAY_ACCOUNT_NAME và SEPAY_WEBHOOK_SECRET trong .env.local, rồi khởi động lại server. Không đưa file này hoặc khóa bảo mật lên GitHub.

Trong SePay, tạo webhook cho tài khoản nhận tiền, chọn Tiền vào, dữ liệu JSON và xác thực HMAC-SHA256. Secret Key phải giống SEPAY_WEBHOOK_SECRET. URL nhận là https://<ten-mien-cong-khai>/api/webhooks/sepay; SePay không truy cập được localhost hoặc địa chỉ mạng LAN. Bật gửi lại khi lỗi. Khi chưa cấu hình quy tắc nhận diện mã ở SePay, không bật lọc chỉ giao dịch có mã thanh toán: ứng dụng tự tìm mã FT trong nội dung.

Trong Đơn đặt vé, chọn Thanh toán QR cho vé chờ thanh toán. Mỗi vé có mã chuyển khoản riêng và số tiền đã chốt. Webhook chỉ xác nhận khi chữ ký hợp lệ, đúng tài khoản nhận, nội dung và số tiền; giao dịch trùng không xử lý lại. Sai tiền hoặc tiền đến sau khi hủy được ghi Cần đối soát, không tự xác nhận vé. Không cộng dồn các lần chuyển thiếu tiền và không tự chuyển tiền hoàn trả.

Chỉ coi tích hợp hoạt động thực tế sau khi đã cấu hình URL công khai, lưu webhook trên SePay và kiểm tra một giao dịch thật. Dữ liệu mô phỏng phải dùng môi trường và khóa riêng.

Quên mật khẩu hỗ trợ gửi mã xác nhận qua Brevo khi đã cấu hình. Khi chưa cấu hình dịch vụ gửi mail, trang giữ luồng hỗ trợ của quản trị viên.

## Đặt lại mật khẩu qua email, giữ nguyên ERD

Trên Brevo, tạo và xác minh địa chỉ gửi trong Senders, Domains & Dedicated IPs; lấy **API key** trong SMTP & API → API Keys. Trên Render → funtrip → Environment, thêm `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (địa chỉ đã xác minh) và tùy chọn `BREVO_SENDER_NAME=Funtrip`, rồi lưu và triển khai lại. Không dùng SMTP key hoặc mật khẩu tài khoản Gmail. Tham khảo [API gửi email của Brevo](https://developers.brevo.com/docs/send-a-transactional-email).

Trang Quên mật khẩu gồm ba màn hình: nhập email → xác nhận mã 8 chữ số → đặt mật khẩu mới. Chỉ mã hợp lệ được chuyển sang bước đặt mật khẩu. Mã có hiệu lực 2 phút, chỉ dùng một lần; gửi lại làm mã và quyền đặt mật khẩu cũ mất hiệu lực. Khách có thể gửi mã mới ngay, không phải chờ 60 giây; ứng dụng không giới hạn số lần gửi mã. Việc gửi thực tế phụ thuộc hạn mức và khả năng tiếp nhận của Brevo. Bước thử mã vẫn được bảo vệ ở mức 5 lần trong 15 phút theo email và IP. Đổi thành công sẽ thu hồi mọi phiên đăng nhập cũ. Không gửi mật khẩu qua email, không ghi mã vào log hay trả mã trong API.

Không thêm bảng/cột hoặc sửa ERD cho chức năng này: mã được băm HMAC theo mật khẩu hiện tại và lưu trong `phien_dang_nhap` với tiền tố `reset:`. Mã email có hiệu lực 2 phút. Xác nhận đúng mã sẽ đổi mã lấy một quyền đặt mật khẩu ngẫu nhiên dùng một lần, lưu với tiền tố `reset-proof:` và `het_han='infinity'`; bước đặt mật khẩu mới không giới hạn thời gian. Các hàng này không thể dùng để đăng nhập. Gửi mã mới sẽ thu hồi quyền cũ; đổi mật khẩu thành công sẽ xóa toàn bộ mã, quyền đặt mật khẩu và phiên đăng nhập. Giới hạn thử mã dùng `thu_dang_nhap`, hỗ trợ thủ công dùng `yeu_cau_mat_khau` hiện có. Khi tài khoản bị khóa, đổi email hoặc đổi mật khẩu, mã/quyền cũ không còn dùng được. API không thông báo email có tồn tại hay không.

Chạy `npm run test:password-email` trên máy để thử bằng bộ gửi Brevo giả lập tách biệt; bài kiểm tra không gửi email thật. Cần cấu hình khóa và địa chỉ gửi đã xác minh, sau đó thử hộp thư thực tế để xác nhận kết nối Brevo.

Báo cáo tính doanh thu của vé đã thanh toán/đã lên xe theo ngày đi, loại vé hủy và hoàn tiền; CSV mở được bằng Excel.

## Hoàn tiền thực tế qua Sacombank

SePay chưa hỗ trợ API hoàn tiền tự động cho Sacombank; [API hoàn tiền](https://developer.sepay.vn/vi/sepay-api/v2/hoan-tien/hoan-tien-giao-dich) hiện chỉ hỗ trợ VietinBank doanh nghiệp. FunTrip giữ Sacombank: quản trị viên nhập ngân hàng, tài khoản và tên người nhận do khách cung cấp; máy chủ tạo QR hoàn đúng tổng tiền đã chốt trên vé. Người quản trị quét QR, kiểm tra người nhận và xác nhận chuyển trong app ngân hàng, bằng tài khoản thu tiền được cấu hình. Tạo QR không chuyển tiền và không tự đánh dấu đã hoàn.

Chỉ tạo yêu cầu cho vé đã thanh toán, chưa lên xe, chưa hoàn và trước giờ đi ít nhất 12 tiếng (giữ điều khoản hiện có). Mốc dùng chung nằm ở `lib/refund-policy.ts`. Một vé chỉ có một yêu cầu và mã hoàn cố định; mở lại hoặc gửi lại không tạo lệnh khác. Trong lúc chờ hoàn, không được đổi chuyến/ghế hoặc soát vé. QR ẩn sau khi đã hoàn hoặc có giao dịch cần đối soát. Các ghi nhận hoàn thủ công trước đây được giữ nguyên, không được coi là giao dịch ngân hàng mới.

Trên SePay, bật **Đồng bộ giao dịch tiền ra** cho tài khoản Sacombank và sửa webhook đang dùng sang **Loại giao dịch: Tất cả** (hoặc thêm webhook Có tiền ra cùng URL và HMAC). URL vẫn là `/api/webhooks/sepay`; không đổi secret. SePay [hỗ trợ đồng bộ tiền ra của Sacombank](https://docs.sepay.vn/cau-hinh-tai-khoan-ngan-hang.html). Không bật bộ lọc chỉ nhận mã thanh toán tiền vào.

Hệ thống chỉ đánh dấu hoàn sau webhook HMAC hợp lệ, chiều tiền ra, đúng tài khoản gửi, mã hoàn, số tiền và thời điểm phù hợp. Khi khớp, vé chuyển Đã hủy, ghế được trả và nhật ký lưu mã giao dịch. Giao dịch sai số tiền, gửi thêm lần nữa hoặc sai trạng thái được lưu Cần đối soát; không tự xác nhận thêm hay cấp lại QR chuyển toàn bộ tiền. Webhook trùng ID hoặc mã tham chiếu ngân hàng không xử lý lại. Dữ liệu được lưu trong `hoan_tien` và `giao_dich_hoan_tien`.

Chạy `npm run test:refunds` với server và PostgreSQL cục bộ để thử quy trình, chữ ký, chống trùng, QR và điều kiện hoàn. Bài kiểm tra không chuyển tiền thật và tự dọn dữ liệu thử. Cần thực hiện và quan sát một lần hoàn thực tế sau khi bật webhook tiền ra trước khi coi kết nối ngân hàng đã được kiểm thử đầu cuối.

Kiểm tra tích hợp: đặt FUNTRIP_TEST_PASSWORD cho tài khoản admin rồi chạy npm run test:database khi server đang chạy. Bài kiểm tra dùng dữ liệu thử và tự dọn, cần seed CX001 còn mở đặt vé. Không dùng trên hệ thống đang phục vụ khách thật.

QR thanh toán có hiệu lực 10 phút tính từ lần tạo đầu tiên, mở lại không đặt lại đồng hồ. Hết hạn ẩn QR và từ chối tải ảnh; thông báo tiền đến sau hạn được ghi Cần đối soát. Vé chưa thanh toán tự động hủy và trả lại ghế sau hạn. Tác vụ chạy mỗi giây khi Next.js server đang hoạt động, đồng thời kiểm tra lại khi đọc dữ liệu hoặc xử lý vé/thanh toán. Khi server tắt, vé quá hạn được xử lý lúc server chạy lại. Hosting serverless cần tác vụ định kỳ bên ngoài để xử lý cả lúc không có yêu cầu.

## Giá vé cho hai chiều

Mã giá cơ sở mới tự tăng theo dạng `G001`, `G002`… và được cấp trong giao dịch để tránh trùng khi lưu đồng thời. Với mã dài tự sinh từ trước, sao lưu bảng giá rồi chạy `database/normalize-base-fare-codes.sql` một lần; tập lệnh có thể chạy lại và chỉ đổi mã, giữ nguyên tuyến, loại xe, phạm vi ghế và số tiền.

Mỗi cặp bến và loại xe chỉ tạo một cấu hình giá, áp dụng cho cả hai chiều. Giao diện và API chặn thêm cấu hình trùng, kể cả khi hai tuyến có mã khác nhau hoặc được lưu đồng thời. Chuyến chưa có giá phù hợp chưa xuất hiện ở phía khách hàng.

Các giá riêng theo chiều đã tồn tại từ trước được giữ nguyên; hệ thống ưu tiên giá đúng chiều trước khi dùng giá của chiều ngược lại. Việc sửa giá không đổi giá đã chốt trên vé cũ. Muốn hợp nhất các cấu hình cũ, quản trị viên tự kiểm tra và xóa cấu hình dư.

Kiểm tra quy tắc giá trên máy: chạy server rồi chạy `npm run test:fares` (mặc định cổng 3000, có thể đổi bằng `TEST_BASE_URL`). Bài kiểm tra tự dọn dữ liệu thử và không chạy với kết nối PostgreSQL online.

Sau khi lưu chuyến xe thành công, giao diện mở trang giá vé với bộ lọc tuyến và loại xe của chuyến đó. Bộ lọc hiển thị các giá đã có cho cả hai chiều; không tự tạo cấu hình giá. Khi chưa có giá, nút Thêm giá cơ sở chỉ điền sẵn tuyến và loại xe, còn số tiền do quản trị viên nhập.

Trang đặt vé hiển thị các mã giảm giá phù hợp sau khi chọn ghế. Khách tích một mã, có thể bỏ tích hoặc đổi mã; máy chủ tính lại giảm giá và tổng thanh toán. Danh sách chỉ gồm mã đang hiệu lực, đủ lượt cho số vé đã chọn, đạt mức giá tối thiểu theo từng vé và còn số tiền dương để thanh toán QR. Máy chủ kiểm tra lại mã lúc đặt vé. Nút Thanh toán được làm mờ và khóa khi chưa chọn ghế hoặc chưa có báo giá hợp lệ.

Chi tiết giá hiển thị tên phụ thu thực tế từ báo giá, ví dụ Phụ thu (Cuối tuần) hoặc Phụ thu (Ngày lễ / Tết). Khi không có phụ thu thì ẩn dòng này; cách tính tiền và quy tắc chọn phụ thu không đổi.

Loại Cuối tuần tự áp dụng vào thứ Sáu, thứ Bảy, Chủ nhật mỗi tuần, xét theo ngày xuất bến ở múi giờ Việt Nam và nằm trong khoảng ngày hiệu lực đã cấu hình. Từ thứ Hai đến thứ Năm không áp dụng loại phụ thu này. Danh sách chuyến và báo giá dùng cùng quy tắc.

## Chặn tuyến đường trùng

Tuyến A → B và B → A được tạo riêng, mỗi tuyến có chuyến xe theo đúng chiều đã chọn. Chỉ chặn tuyến trùng cùng điểm đi và điểm đến theo cùng chiều, kể cả tuyến đang tạm ngưng. Giao diện và API đều kiểm tra; máy chủ tuần tự hóa việc lưu để chặn hai yêu cầu tạo cùng chiều đồng thời. Khi đổi điểm đi/đến cũng không được trùng chiều của tuyến khác. Các tuyến cũ vẫn được giữ nguyên và có thể sửa thông tin mà không tạo thêm bản ghi. Giá cơ sở vẫn dùng chung hai chiều theo loại xe; không được đổi một tuyến đã có giá sang cặp bến khác nếu làm trùng cấu hình giá hiện có.

Khi thêm tuyến, chỉ cần chọn điểm đi và điểm đến là giao diện báo trùng cùng chiều ngay và lọc danh sách tuyến đã có để sửa/xóa. Không cần nhập khoảng cách hoặc thời gian mới thấy tuyến trùng. Chiều ngược lại vẫn được lưu thành tuyến riêng khi nhập đầy đủ thông tin.

Chạy `npm run test:routes` khi server đang chạy để kiểm tra trên máy; có thể đặt `TEST_BASE_URL` nếu dùng cổng khác 3000. Dữ liệu thử được dọn sau kiểm tra.

Khi xóa tuyến, xe hoặc tài xế, máy chủ kiểm tra tất cả chuyến liên quan: chỉ cần có một đơn đặt vé (kể cả vé đã hủy) thì chặn toàn bộ thao tác và báo mã vé/chuyến đang sử dụng. Nếu chưa có đơn, được xóa các chuyến liên quan rồi xóa bản ghi cha; xóa tuyến sẽ xóa cả các giá cơ sở gắn với tuyến. Xóa xe hoặc tài xế giữ nguyên tuyến và bảng giá dùng chung. Xóa chuyến cũng chỉ được khi chưa có đơn. Mọi bước nằm trong một giao dịch, khóa ngoại vẫn được giữ nguyên. Xác nhận trên giao diện nêu rõ dữ liệu bị xóa. Kiểm tra bằng `npm run test:route-delete` trên máy.

## Thông tin cá nhân khách hàng

Thanh tìm tuyến ở đầu trang chủ có điểm đi, điểm đến và nút đảo chiều như trang Lịch trình. Khi mở tìm kiếm, máy chủ gợi ý 5 tuyến chính tài khoản đang đăng nhập đã đặt nhiều nhất, ưu tiên lần đặt gần nhất khi bằng số lượt. Một giao dịch đặt nhiều ghế trên cùng chuyến chỉ tính một lượt; hai chiều được xếp riêng. Vé đã hủy và giữ chỗ quá hạn không tính. Chọn gợi ý hoặc bấm tìm sẽ mở Lịch trình đã lọc; hỗ trợ tìm không dấu. Gợi ý chỉ tải khi mở thanh tìm kiếm, không lưu lịch sử vào trình duyệt. Kiểm tra bằng `npm run test:frequent-routes` trên máy.

Khách hàng sửa tên, số điện thoại và email tại `/thong-tin-ca-nhan`. API chỉ sửa tài khoản đang đăng nhập; ràng buộc hiện có chặn số điện thoại hoặc email trùng. Không thêm bảng hay cột.

Email bắt buộc khi đăng ký, lưu hồ sơ và đặt vé. Tài khoản cũ chưa có email phải bổ sung trong Thông tin cá nhân trước khi đặt vé; không tự điền email giả và không thay đổi tài khoản quản trị.

Trang đặt vé hiển thị thông tin tài khoản ở chế độ chỉ đọc. Máy chủ lấy thông tin từ tài khoản khi tạo vé; thay đổi hồ sơ không sửa lại vé đã đặt. Chạy `npm run test:profile` với máy chủ và PostgreSQL cục bộ để kiểm tra.

## Nhắc khách khi đặt vé cùng ngày

Khi bấm Thanh toán, khách có vé đang giữ, đã thanh toán hoặc đã lên xe cùng ngày khởi hành (giờ Việt Nam) sẽ được nhắc giờ đi, tuyến và mã vé đã đặt. Vé đã hủy, hết hạn thanh toán hoặc thuộc chuyến đã hủy không tính. Khách chọn Quay lại thì không tạo vé/giữ thêm ghế; chọn Tiếp tục đặt vé thì mới tạo vé và chuyển sang thanh toán. Vẫn cho phép đặt giúp người khác.

API kiểm tra ngay trong giao dịch tạo vé; nếu phát sinh vé cùng ngày khác sau lần cảnh báo, khách phải xác nhận danh sách mới. Không thêm bảng/cột. Chạy `npm run test:booking-warning` trên máy để kiểm tra, dữ liệu thử tự dọn.
