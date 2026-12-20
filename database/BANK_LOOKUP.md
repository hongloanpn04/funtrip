# Tra tên chủ tài khoản nhận hoàn tiền

Danh sách ngân hàng được máy chủ tải từ `https://api.vietqr.io/v3/banks`, làm mới mỗi ngày. Nếu dịch vụ tạm lỗi, dùng danh sách gần nhất hoặc danh sách đi kèm ứng dụng.

## Cấu hình dịch vụ tra cứu

1. Truy cập https://open.casso.vn bằng tài khoản của chủ hệ thống, tạo ứng dụng riêng và đăng ký quyền `paykit:lookup:read` theo hướng dẫn nhà cung cấp. Kiểm tra hạn mức/chi phí trước khi đăng ký gói.
2. Trong Render → dịch vụ FunTrip → Environment, thêm `CASSO_APP_ID` và `CASSO_APP_SECRET` của ứng dụng. Không đưa khóa lên Git hoặc gửi qua chat.
3. Lưu cấu hình và triển khai lại. Khi chạy local, đặt hai biến này trong `.env.local`, rồi khởi động lại web.
4. Nếu đang có API lookup VietQR cũ, có thể dùng `VIETQR_CLIENT_ID` và `VIETQR_API_KEY` thay thế. Khi có đủ cả hai cặp, ứng dụng ưu tiên Casso Open Platform.

Tài liệu: https://www.vietqr.io/tra-cuu-stk và https://www.vietqr.io/api-bank.

## Cách kiểm tra

- Đăng nhập khách hàng hoặc admin, mở form tài khoản nhận hoàn khi hủy vé/hoàn tiền/đổi vé rẻ hơn.
- Chọn ngân hàng từ gợi ý và nhập số tài khoản 6–19 chữ số. Sau khi ngừng nhập khoảng 0,6 giây, ứng dụng tự tra tên. Tên trả về chỉ được xem.
- Đổi ngân hàng hoặc số tài khoản: tên cũ bị xóa, kết quả của yêu cầu cũ không được áp dụng.
- Khi đã bật dịch vụ, không gửi yêu cầu hoàn nếu chưa tra được đầy đủ tên; server đối chiếu lại và dùng tên từ dịch vụ. Không chấp nhận tên bị che một phần.
- Không tìm thấy tài khoản, hết lượt hoặc dịch vụ lỗi: hiển thị lý do và nút tra cứu lại, không tự lấy tên hành khách để thay thế.
- Chưa cấu hình khóa: thông báo chưa bật tra cứu tự động và giữ cách nhập tên thủ công hiện có. Điều này không đồng nghĩa tên đã được ngân hàng xác minh.

API chỉ tra cứu thông tin người nhận, không thực hiện chuyển tiền. Số tài khoản được gửi bằng POST từ trình duyệt tới máy chủ, rồi tới dịch vụ tra cứu; không nằm trong URL. Không ghi log khóa, số tài khoản hoặc phản hồi thô của nhà cung cấp. Kết quả tra cứu chỉ lưu tạm tối đa 5 phút trong bộ nhớ; giới hạn 30 lượt chưa có cache/tài khoản/15 phút.
