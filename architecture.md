# Architecture — Gia phả dòng họ Nguyễn

## Chosen direction

Blueprint đã chốt: webapp riêng tư cho dòng họ Nguyễn, cây gia phả tương tác, hồ sơ thành viên, quản lý quan hệ, đường quan hệ, vai vế tiếng Việt, tìm kiếm/lọc, role và dữ liệu seed.

Project root: `/home/ubuntu/giapha`.

## Stack

- Frontend: React + TypeScript + Vite.
- Backend: Node.js + TypeScript + Fastify.
- Database: managed MySQL của project cho dữ liệu bền vững; Drizzle ORM và migration có version.
- Auth: Manus OAuth theo contract của Webdev; không tự viết password login.
- Validation: Zod dùng ở API boundary và form.
- Graph: React Flow cho render; domain graph nằm riêng để test được không phụ thuộc UI.
- Testing: Vitest cho domain/API; Playwright chỉ chạy qua isolated test environment khi cần full-stack E2E.
- Runtime: port 3000 theo project config; dev command do `webdev.config` quản lý.

## Project structure

```text
apps/
  web/                  # React app, routes và view models
  api/                  # Fastify routes, auth context và services
packages/
  domain/               # graph, kinship, validation, privacy rules
  db/                   # schema, migrations, seed và repositories
public/
  manus-routes.json     # stable app routes
architecture.md
requirements.md
TODO.md
package.json
pnpm-workspace.yaml
.env.example
```

## Data boundaries

- `Clan` là aggregate root của một dòng họ.
- `Person`, `ParentChild`, `Union`, `Event`, `Media` và `Revision` đều gắn với `clanId`.
- Backend luôn lọc theo `clanId` và role từ session server-side.
- Living person, private event và private media không được trả về cho caller không đủ quyền.
- Graph projection cho UI không được là nguồn dữ liệu chính; DB là nguồn sự thật.

## API boundary dự kiến

```text
GET    /api/me
GET    /api/clans/:clanId/tree?rootPersonId=&generations=
GET    /api/clans/:clanId/people?query=&generation=&branch=&livingStatus=
GET    /api/clans/:clanId/people/:personId
POST   /api/clans/:clanId/people
PATCH  /api/clans/:clanId/people/:personId
POST   /api/clans/:clanId/relationships
DELETE /api/clans/:clanId/relationships/:relationshipId
GET    /api/clans/:clanId/kinship?from=&to=
GET    /api/clans/:clanId/revisions
```

## Domain rules

- Không cho tạo parent-child cycle.
- Một người có thể có nhiều union nhưng không tự liên kết với chính mình.
- Đường quan hệ dùng BFS trên graph vô hướng có nhãn, giới hạn độ sâu để tránh request không kiểm soát.
- Vai vế chỉ trả kết quả chắc chắn từ đường đi; quan hệ không xác định trả `unknown` kèm path.
- Ngày được validate ở boundary; dữ liệu seed phải đi qua cùng validation như dữ liệu người dùng.

## Runtime and commands

```text
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
pnpm test
pnpm build
```

`pnpm dev` là foreground command cho `webdev.config` resident dev command. Không tự chạy service lâu dài bằng terminal nếu runtime declaration hoạt động.

## Design system

### Style options considered

- **Phương án A — archive đương đại:** xác suất 0.07; nền giấy ấm, serif trang trọng, khung tư liệu.
- **Phương án B — dashboard y tế:** xác suất 0.04; xanh lạnh, dense table, ưu tiên dữ liệu hơn cảm xúc.
- **Phương án C — bản đồ dòng họ:** xác suất 0.06; nền xanh mực, đường nối như bản đồ, panel trượt theo node.

Chọn **Phương án A — archive đương đại**.

### Design movement

Editorial archive / modern Vietnamese family archive: cảm giác như một cuốn gia phả được biên tập lại cho màn hình hiện đại.

### Core principles

1. Một màn hình phải thấy được ngữ cảnh dòng họ trước khi mở chi tiết.
2. Tư liệu và con người có trọng lượng ngang nhau.
3. Chữ lớn, tương phản rõ, thao tác chạm dễ cho thành viên lớn tuổi.
4. Màu sắc dùng để phân biệt trạng thái và nhánh, không dùng để trang trí dày đặc.

### Color philosophy

Nền `#F7F2E8` gợi giấy lưu trữ. Mực `#1F2933` giữ khả năng đọc lâu. Đỏ son `#9D3D32` là màu nhận diện cho hành động thêm/sự kiện quan trọng. Xanh ngọc tối `#1F6F68` dùng cho quyền riêng tư, trạng thái đã xác minh và liên kết.

### Layout paradigm

Cây là sân khấu chính chiếm phần lớn màn hình. Toolbar neo ở trên. Profile mở bằng panel bên phải trên desktop và bottom sheet trên mobile. Search và filter nằm trên một dải điều khiển mỏng, không biến trang thành bảng quản trị.

### Signature elements

- Đường quan hệ 2px màu mực với node đầu/cuối đánh dấu bằng vòng kép.
- Card thành viên có viền giấy mảnh và nhãn thế hệ dạng con dấu nhỏ.
- Khung profile dùng đường kẻ đôi lấy cảm hứng từ bìa gia phả.

### Interaction philosophy

Mỗi thao tác quan trọng phải cho thấy tác động vào cây ngay. Add person là action tại node. Edit mở từ profile. Destructive action cần confirm và nêu rõ quan hệ/tư liệu bị ảnh hưởng.

### Animation

- Pan/zoom cây dùng transition nhẹ, không làm node nhảy.
- Profile panel trượt 160–220ms.
- Add relation highlight node mới và đường nối trong 300ms.
- Không dùng animation lặp hoặc parallax gây khó chịu.

### Typography

- Headings: `Lora`, fallback Georgia, dùng cho tên dòng họ và tiêu đề profile.
- Body/UI: `Inter`, fallback system sans-serif.
- Tên người dùng cỡ 20–24px ở card; body tối thiểu 16px; focus ring rõ.

### Brand essence

Nơi mỗi thế hệ có thể tìm thấy vị trí của mình trong dòng họ. Tính cách: ấm áp, điềm tĩnh, đáng tin.

### Brand voice

Microcopy trực tiếp và có tính gia đình.

- “Thêm người thân vào nhánh này”
- “Chọn một người để xem đường quan hệ”

### Wordmark and logo

Wordmark “Gia phả Nguyễn” đặt cạnh biểu tượng hai nhánh cây giao nhau trong khung vuông bo nhẹ. Logo chỉ dùng trong header/app metadata, không thêm minh họa trang trí không cần thiết.

### Signature brand color

Màu đỏ son `#9D3D32`.
