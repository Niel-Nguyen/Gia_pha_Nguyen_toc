import type { SessionInfo } from '../api';

interface LoginViewProps {
  session: SessionInfo | null;
  localAuthAvailable: boolean;
  authBusy: boolean;
  authError: string | null;
  onBackToTree: () => void;
  onLocalLogin: () => void;
  onLocalLogout: () => void;
}

export function LoginView({
  session,
  localAuthAvailable,
  authBusy,
  authError,
  onBackToTree,
  onLocalLogin,
  onLocalLogout,
}: LoginViewProps) {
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
          Phiên đăng nhập được lưu bằng cookie HttpOnly. Đăng nhập local chỉ có trên development,
          giới hạn ở máy này và dùng dữ liệu MySQL local.
        </p>
        {session ? (
          <div className="login-note">
            Đang đăng nhập với tên <strong>{session.user.displayName}</strong>.
          </div>
        ) : (
          <div className="login-note">
            {localAuthAvailable
              ? 'Chế độ development local đã bật. Tài khoản local đầu tiên nhận quyền quản trị viên.'
              : 'Local login chưa bật. Với môi trường triển khai, hãy cấu hình Manus OAuth.'}
          </div>
        )}
        {authError && <p className="form-error" role="alert">{authError}</p>}
        <div className="login-actions">
          {!session && localAuthAvailable && (
            <button
              className="button button--primary"
              type="button"
              disabled={authBusy}
              onClick={onLocalLogin}
            >
              {authBusy ? 'Đang đăng nhập...' : 'Đăng nhập local (development)'}
            </button>
          )}
          {session?.authMode === 'local-dev' && (
            <button
              className="button button--secondary"
              type="button"
              disabled={authBusy}
              onClick={onLocalLogout}
            >
              Đăng xuất local
            </button>
          )}
          <button className="button button--primary" type="button" onClick={onBackToTree}>
            ← Quay lại cây gia phả
          </button>
        </div>
      </div>
    </main>
  );
}
