# Gia phả dòng họ Nguyễn

Webapp riêng tư để khám phá và cộng tác xây dựng gia phả dòng họ Nguyễn. Toàn bộ dữ liệu mặc định là dữ liệu mẫu giả lập (5 thế hệ, 24 thành viên), không chứa thông tin gia đình thật.

## Prerequisites

- Node.js 22+
- pnpm 11+
- MySQL 8 / TiDB (khi chạy backend với dữ liệu bền vững; đặt qua `DATABASE_URL`)

## Setup & Commands (Windows / Docker Desktop)

```powershell
# 1. Cài dependency và tạo cấu hình local
pnpm install
Copy-Item .env.example .env

# 2. Trong .env, đặt MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD và MANUS_JWT_SECRET
#    thành các secret local riêng; DATABASE_URL phải dùng đúng MYSQL_PASSWORD.

# 3. Khởi động MySQL 8.4 trên 127.0.0.1:3306
docker compose up -d

# 4. Migration & seed dữ liệu mẫu vào MySQL
pnpm db:migrate
pnpm db:seed

# 5. Kiểm tra kiểu, test và build
pnpm typecheck
pnpm test
pnpm build

# 6. Chạy API và frontend trong hai terminal riêng
pnpm dev:api    # Fastify API trên http://127.0.0.1:3001
pnpm dev        # Vite trên http://127.0.0.1:3000 (proxy /api -> :3001)
```

Mở `http://127.0.0.1:3000/login` và chọn **Đăng nhập local (development)**. Local login chỉ được bật khi `NODE_ENV=development`, `LOCAL_DEV_AUTH=true`, có `MANUS_JWT_SECRET` và `DATABASE_URL`; API chỉ bind `127.0.0.1`. Tài khoản local đầu tiên nhận role `admin`. Khi đã đăng nhập, UI đọc/ghi dữ liệu qua API vào MySQL thay vì chỉ thay đổi dữ liệu preview trong trình duyệt.

MySQL dùng Docker volume `giapha_mysql_data`, nên dữ liệu còn sau khi container dừng. `docker compose down` giữ volume; chỉ dùng `docker compose down -v` nếu chủ ý xóa toàn bộ DB local.

## Cấu trúc project

- `packages/domain`: Pure TypeScript domain logic (types, graph invariants, cycle detection, generation calculation, root-scoped projection, Vietnamese kinship resolver, privacy rules, data health checks, JSON export/import validation).
- `packages/db`: Drizzle MySQL schema, additive SQL migrations (`0001_initial_schema.sql`, `0002_add_burial_fields.sql`, `0003_anonymous_graves.sql`), idempotent 24-person seed, repository interface (`MySqlFamilyRepository` & `MemoryFamilyRepository`) và `FamilyService`.
- `apps/api`: Fastify server xác thực `webdev_app_session` HS256 JWT, local dev login opt-in chỉ trên loopback, phân quyền `admin`/`editor`/`member`/`pending`, Zod validation, audit log, data health và export/import JSON.
- `apps/web`: React + Vite UI gia phả, hỗ trợ pan/zoom, SVG connectors, phân biệt con ruột (viền đỏ) và con dâu/rể (viền xanh), ngày sinh/ngày mất đủ ngày-tháng-năm hoặc độ chính xác tháng/năm, hồ sơ avatar/mộ phần, tab mộ vô danh riêng không làm phát sinh người trên cây, tìm kiếm/lọc, drawer vai vế, lịch sử audit, kiểm tra dữ liệu và xuất/nhập JSON.

## Routes

- `/` — Cây gia phả tương tác
- `/login` — Đăng nhập local development hoặc Manus OAuth
- `/people/:personId` — Hồ sơ chi tiết thành viên
- `/kinship` — Tra cứu vai vế và đường quan hệ

## Data & privacy policy

- Dữ liệu người còn sống mặc định là `private` và bị redact ở backend đối với role `member`.
- Người chưa được duyệt (`pending`) không được truy cập dữ liệu dòng họ.
- Không commit `.env`, secret, credential hoặc dữ liệu dòng họ thật.
- Local dev login chỉ dành cho máy phát triển, không thay thế Manus OAuth khi triển khai.

## Giới hạn MVP hiện tại

- Âm lịch, lịch ngày giỗ, upload ảnh/tài liệu, PDF/GEDCOM/CSV, link chia sẻ QR và timeline thuộc phase sau (xem `requirements.md`).
- Đã xác minh trên Node.js `v26.15.1` và `pnpm@11.25.0`: `pnpm typecheck`, `pnpm test` (**30/30 passed**: domain 15, db 7, api 8), `pnpm build`, Docker MySQL 8.4 migrations và local UI.
- Manus OAuth live chưa được kiểm tra vì cần thông tin OAuth của môi trường triển khai; local development dùng đăng nhập loopback riêng.
