# Requirements — Gia phả dòng họ Nguyễn

## Product goal

Xây dựng một webapp riêng tư để các thành viên dòng họ Nguyễn xem, bổ sung và bảo tồn gia phả trên máy local. Phiên bản đầu tiên dùng dữ liệu mẫu, không nhập dữ liệu gia đình thật.

## Users and roles

- `admin`: quản lý cây, người dùng, vai trò và toàn bộ dữ liệu.
- `editor`: thêm/sửa người, quan hệ, sự kiện và tư liệu trong phạm vi được cấp.
- `member`: xem dữ liệu được phép; có thể gửi đề xuất ở giai đoạn sau.
- Người chưa được duyệt không được xem dữ liệu dòng họ.

## MVP requirements

### Family tree

- Hiển thị cây theo thế hệ.
- Pan, zoom và chọn một thành viên làm nút gốc.
- Hỗ trợ cha/mẹ, con, vợ/chồng, nhiều thế hệ.
- Không tạo quan hệ vòng.
- Có dữ liệu seed dòng họ Nguyễn giả lập gồm nhiều thế hệ.

### Person profile

- Họ tên, tên thường gọi, giới tính.
- Ảnh đại diện.
- Trạng thái còn sống/đã mất.
- Ngày sinh, ngày mất, nơi sinh, nơi mất.
- Tiểu sử.
- Cha mẹ, vợ/chồng, con và quan hệ gần.

### Kinship

- Chọn một thành viên làm người tham chiếu.
- Tính đường đi giữa hai thành viên.
- Hiển thị các vai vế tiếng Việt cơ bản: ông, bà, cha, mẹ, bác, chú, cô, dì, anh, chị, em, con, cháu, vợ, chồng.
- Nếu chưa đủ dữ liệu để kết luận, hiển thị đường quan hệ thay vì đoán.

### Search and filters

- Tìm theo tên và tên thường gọi.
- Lọc theo thế hệ, nhánh và trạng thái còn sống/đã mất.
- Mở profile từ kết quả tìm kiếm.

### Privacy and collaboration

- Dữ liệu người còn sống mặc định riêng tư.
- Phân quyền theo dòng họ và vai trò.
- API phải kiểm tra quyền, không chỉ ẩn trên giao diện.
- Ghi audit log cho thay đổi dữ liệu.

### Sample data and local operation

- Chạy được trên project local tại `/home/ubuntu/giapha`.
- Có lệnh cài dependency, migrate/seed, dev, test và build.
- Có `.env.example`; không commit secret.
- Dữ liệu mẫu không dùng thông tin thật.

## Later requirements

- Ngày âm lịch và lịch ngày giỗ.
- Upload ảnh/tài liệu.
- Import/export JSON, CSV, GEDCOM.
- Link chia sẻ read-only theo nhánh, expiry/revoke và QR.
- PDF cây gia phả và sách theo thế hệ.
- Mộ phần, timeline, bản đồ, phát hiện trùng và merge.

## Out of scope

- DNA và matching kho hồ sơ lịch sử.
- Cây gia phả toàn thế giới.
- Native mobile app.
- Thanh toán và subscription.
- AI suy đoán quan hệ.

## Acceptance baseline

MVP đạt khi admin có thể tạo cây seed, thêm ít nhất 20 người, thêm/sửa quan hệ, tìm kiếm, xem vai vế giữa hai người, đăng nhập bằng cơ chế được chọn của project, kiểm tra quyền của member/editor và chạy test cho domain graph cùng API permission.
