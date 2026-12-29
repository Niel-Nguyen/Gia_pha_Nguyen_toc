# Gia phả dòng họ Nguyễn

Webapp riêng tư để khám phá và cộng tác xây dựng gia phả dòng họ Nguyễn. Toàn bộ dữ liệu mặc định là dữ liệu mẫu giả lập (5 thế hệ, 24 thành viên), không chứa thông tin gia đình thật.

## Prerequisites

- Node.js 22+
- pnpm 11+
- MySQL 8 / TiDB (khi chạy backend với dữ liệu bền vững; đặt qua `DATABASE_URL`)

## Setup & Commands

```bash
# 1. Cài dependency
pnpm install

# 2. Cấu hình biến môi trường (sao chép từ .env.example, không commit .env)
cp .env.example .env

# 3. Migration & seed dữ liệu mẫu (khi có DATABASE_URL)
pnpm db:migrate
pnpm db:seed

# 4. Kiểm tra kiểu và chạy test
pnpm typecheck
pnpm test

# 5. Chạy local
pnpm dev        # Frontend Vite trên http://127.0.0.1:3000 (proxy /api -> :3001)
pnpm dev:api    # Fastify API trên http://127.0.0.1:3001

# 6. Build
pnpm build
```

## Cấu trúc project

- `packages/domain`: Pure TypeScript domain logic (types, graph invariants, cycle detection, generation calculation, root-scoped projection, Vietnamese kinship resolver, privacy rules, data health checks, JSON export/import validation).
- `packages/db`: Drizzle MySQL schema, additive SQL migration (`drizzle/0001_initial_schema.sql`), idempotent 24-person seed, repository interface (`MySqlFamilyRepository` & `MemoryFamilyRepository`) và `FamilyService`.
- `apps/api`: Fastify server xác thực `webdev_app_session` HS256 JWT (không có dev auth bypass), phân quyền `admin`/`editor`/`member`/`pending`, Zod validation, audit log, data health và export/import JSON.
- `apps/web`: React + Vite UI theo phong cách archive đương đại (`#F7F2E8`, `#1F2933`, `#9D3D32`, `#1F6F68`, `Lora` + `Inter`), hỗ trợ pan/zoom, SVG connectors, chọn nút gốc, thêm người/quan hệ, panel hồ sơ (desktop & bottom sheet mobile), tìm kiếm/lọc, drawer vai vế, lịch sử audit, kiểm tra dữ liệu và xuất/nhập JSON.

## Routes

- `/` — Cây gia phả tương tác
- `/login` — Thông tin đăng nhập Manus OAuth
- `/people/:personId` — Hồ sơ chi tiết thành viên
- `/kinship` — Tra cứu vai vế và đường quan hệ

## Data & privacy policy

- Dữ liệu người còn sống mặc định là `private` và bị redact ở backend đối với role `member`.
- Người chưa được duyệt (`pending`) không được truy cập dữ liệu dòng họ.
- Không commit `.env`, secret, credential hoặc dữ liệu dòng họ thật.

## Giới hạn MVP hiện tại

- Âm lịch, lịch ngày giỗ, upload ảnh/tài liệu, PDF/GEDCOM/CSV, link chia sẻ QR, mộ phần/bản đồ/timeline thuộc phase sau (xem `requirements.md`).
- Đã xác minh trên Node.js `v26.15.1` và `pnpm@11.25.0`: `pnpm install`, `pnpm typecheck`, `pnpm test` (**21/21 passed**: domain 12, db 6, api 3), `pnpm build` và probe live cả 2 server (`GET :3000/` 200, `GET :3000/manus-routes.json` 200, `GET :3001/health` 200, `GET :3000/health` 200, `GET :3000/api/me` 401).
- Chưa chạy migration trên MySQL thật và chưa kiểm tra Manus OAuth live do chưa có `DATABASE_URL` / biến OAuth trong môi trường local này.
