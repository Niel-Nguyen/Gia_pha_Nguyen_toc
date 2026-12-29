interface LoginViewProps {
  onBackToTree: () => void;
}

export function LoginView({ onBackToTree }: LoginViewProps) {
  return (
    <main className="login-shell">
      <div className="login-card">
        <div className="brand-lockup">
          <div className="brand-mark">枝</div>
          <div>
            <p className="eyebrow">LƯU GIỮ CỘI NGUỒN</p>
            <h1>Gia phả dòng họ Nguyễn</h1>
          </div>
        </div>
        <h2>Đăng nhập riêng tư</h2>
        <p className="intro-copy">
          Dữ liệu người còn sống và tư liệu dòng họ được bảo vệ bởi phiên xác thực Manus OAuth
          (cookie <code>webdev_app_session</code>). Hệ thống không sử dụng mật khẩu riêng và không có
          chế độ bỏ qua xác thực.
        </p>
        <div className="login-note">
          <strong>Trạng thái hiện tại:</strong> Bạn đang chạy bản xem trước dữ liệu mẫu giả lập (24
          thành viên, 5 thế hệ). Khi kết nối backend và cấu hình OAuth, thành viên đầu tiên đăng nhập
          sẽ nhận quyền <code>admin</code>.
        </div>
        <div className="login-actions">
          <button className="button button--primary" type="button" onClick={onBackToTree}>
            ← Quay lại cây gia phả mẫu
          </button>
        </div>
      </div>
    </main>
  );
}
