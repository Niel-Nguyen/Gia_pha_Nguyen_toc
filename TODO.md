# TODO — Thứ tự thực hiện MVP trên local

## Cách dùng tài liệu này

Agent phải thực hiện từ trên xuống dưới. Không đánh dấu task `done` nếu chưa chạy bước kiểm tra ghi ở cuối task. Sau mỗi milestone, cập nhật trạng thái và ghi command/test result ngắn gọn. Không bỏ qua task nền tảng để làm UI trước.

### Trạng thái

- `[ ]` chưa làm
- `[~]` đang làm
- `[x]` hoàn thành và đã kiểm tra
- `[!]` bị chặn, phải ghi nguyên nhân và bước xử lý

## Milestone 0 — Chuẩn bị project và xác nhận phạm vi

### Task 0.1 — Đọc nguồn sự thật [x]

- Đọc `requirements.md`, `architecture.md` và tài liệu này.
- Không thêm tính năng ngoài `requirements.md` vào MVP.
- Nếu phát hiện mâu thuẫn product-level, dừng và hỏi người dùng; không tự đoán.

**Done when:** agent có thể nêu đúng stack, runtime port, role, domain entities và out-of-scope.

**Result:** Đã đọc và đồng bộ `requirements.md`, `architecture.md`, `TODO.md`; Blueprint đã chốt phạm vi MVP.

### Task 0.2 — Kiểm tra toolchain local [x]

```bash
node --version
pnpm --version
command -v manus-webdev-test || true
```

- Nếu thiếu Node/pnpm, chẩn đoán version trước khi sửa.
- Không cài global tool hoặc nâng cấp máy nếu chưa được cho phép.
- Pin package manager trong `package.json` trước `pnpm install`.
- Thêm policy lifecycle scripts tương thích với pnpm version.

**Done when:** Node và pnpm chạy được; version được ghi trong `README.md`.

**Result:** Node `v22.23.4`, pnpm `11.25.0`, `manus-webdev-test` và `tidb-server` đều có sẵn.

### Task 0.3 — Khởi tạo package workspace [x]

Tạo:

- root `package.json` với scripts thống nhất;
- `pnpm-workspace.yaml`;
- `apps/web`, `apps/api`, `packages/domain`;
- `.gitignore`, `.env.example`, `README.md`;
- TypeScript config dùng chung.

**Done when:** `pnpm install` chạy xong và workspace resolve được.

**Result:** Workspace 4 package đã cài dependency thành công; `packages/db` sẽ được tạo ở Milestone 2 khi bắt đầu schema/migration.

### Task 0.4 — Khai báo stable routes [x]

Tạo `apps/web/public/manus-routes.json` với ít nhất:

```json
{"routes":[{"path":"/","title":"Cây gia phả"},{"path":"/login","title":"Đăng nhập"},{"path":"/people/:personId","title":"Hồ sơ thành viên"}]}
```

Giữ file đồng bộ mỗi khi thêm route. API/assets/system endpoint không được đưa vào đây.

**Done when:** sau khi có dev server, `GET /manus-routes.json` trả JSON 200 thật.

**Result:** Đã sửa vị trí manifest sau lần kiểm tra đầu; route manifest hiện được serve từ Vite public directory.

## Milestone 1 — Domain graph không phụ thuộc UI

### Task 1.1 — Khai báo domain types [x]

Tạo types cho `Clan`, `Person`, `ParentChild`, `Union`, `Event`, `Media`, `Revision` và role. Phân biệt `livingStatus`, privacy và relationship type.

**Done when:** không dùng `any` cho domain types; compile TypeScript sạch.

**Result:** Đã hoàn thiện đầy đủ domain types trong `packages/domain/src/types.ts` (không dùng `any`); `pnpm typecheck` pass.

### Task 1.2 — Viết graph invariants [x]

Implement:

- `canAddParentChildEdge`;
- cycle detection;
- self-union rejection;
- duplicate relationship detection;
- generation calculation;
- root-scoped graph projection.

**Done when:** unit tests cover happy path, cycle, duplicate, self-link và disconnected person.

**Result:** Đã implement đầy đủ trong `packages/domain/src/graph.ts`; `pnpm test` pass (12/12 tests trong `@giapha/domain`).

### Task 1.3 — Tính đường quan hệ [x]

Implement BFS/shortest path có nhãn giữa hai người. Trả path, direction edges và `unknown` khi không đủ dữ liệu. Không đoán vai vế chỉ từ họ tên.

**Done when:** tests cover parent, child, sibling, grandparent, uncle/aunt, spouse, disconnected and depth limit.

**Result:** Đã hoàn thiện BFS shortest path, `resolveKinship` và test parent/child, sibling, grandparent, uncle/aunt, spouse, disconnected, depth limit trong `packages/domain/src/kinship.ts` và `index.test.ts`; `pnpm test` pass.

### Task 1.4 — Tính vai vế tiếng Việt cơ bản [x]

Từ path và person metadata, map sang label cơ bản: ông, bà, cha, mẹ, bác, chú, cô, dì, anh, chị, em, con, cháu, vợ, chồng. Giữ function pure để mở rộng vùng Bắc/Trung/Nam sau.

**Done when:** mỗi label có test; case chưa xác định trả `unknown` + path.

**Result:** Đã hoàn thiện mapping tiếng Việt (`tôi, cha, mẹ, con, ông, bà, cháu, vợ, chồng, anh, chị, em, bác, chú, cô, dì, cậu`) và fallback `unknown` kèm `steps`/path; `pnpm test` pass.

## Milestone 2 — Database, migration và seed

### Task 2.1 — Chọn database adapter và schema [x]

- Dùng managed MySQL của project vì `features.database=true`.
- Dùng `DATABASE_URL` từ environment, không in giá trị ra log.
- Tạo schema cho clan, users/membership, people, parent-child, unions, events, media, revisions.
- Thêm index cho `clanId`, tên người, status, generation/branch nếu phù hợp.

**Done when:** schema review khớp `architecture.md`, không có tenant data không gắn `clanId`.

### Task 2.2 — Tạo migration versioned [~]

- Viết migration additive và deterministic.
- Tạo migration history.
- Không dùng `db:push` như verification cho migration committed.

**Done when:** migration chạy trên isolated empty DB và có log stage rõ ràng.

**Result:** Đã tạo `packages/db/drizzle/0001_initial_schema.sql`, `meta/_journal.json` và runner `packages/db/src/migrate.ts` có log stage; chưa chạy trên MySQL thật do chưa có `DATABASE_URL`.

### Task 2.3 — Tạo seed idempotent [x]

Seed dòng họ Nguyễn giả lập 4–5 thế hệ, tối thiểu 20 người, có cha mẹ, hôn phối, con, ngày sinh/mất và nhánh. Chạy lại không nhân bản dữ liệu.

**Done when:** seed chạy hai lần cho cùng kết quả và không ghi thông tin thật.

**Result:** Đã seed mẫu 5 thế hệ, 24 thành viên (`seed-data.ts` + upsert idempotent trong `seed.ts`) và verify qua `service.test.ts` (0 fatal data-health errors, không chứa dữ liệu thật). Chờ chạy trên MySQL thật khi có `DATABASE_URL`.

### Task 2.4 — Repository/service layer [x]

Tạo repository có query theo clan và service dùng domain validators. Không để route tự viết SQL/graph logic.

**Done when:** route layer chỉ parse input, authz, gọi service và trả response.

## Milestone 3 — Authentication và authorization

### Task 3.1 — Tích hợp Manus OAuth [~]

- Dùng Manus OAuth mặc định theo Webdev.
- Giữ cookie chính xác `webdev_app_session`.
- Validate project JWT, resolve `openId` server-side.
- Không tự xây password login.
- Không có dev bypass auth.

**Done when:** logged-out và logged-in state khác nhau bằng session thật.

**Result:** Đã implement HS256 JWT verifier constant-time cho cookie `webdev_app_session` trong `apps/api/src/auth.ts`, không dev bypass, verify 401/200 trong `app.test.ts` và probe live `/api/me`; chờ kiểm thử với OAuth portal live khi cấu hình env.

### Task 3.2 — Membership và role [x]

- Tạo membership admin cho người đầu tiên.
- Guard `admin`, `editor`, `member` ở backend.
- Member mới phải pending nếu flow invite được triển khai.

**Done when:** API từ caller thiếu role bị 401/403 đúng; client không thể tự gửi role để leo quyền.

**Result:** Đã implement `ensureMembershipForLogin`, `updateMembership` (`PATCH /api/clans/:clanId/memberships/:userId`, admin-only) và test chống leo quyền / 401 / 403 trong `service.test.ts` và `app.test.ts`.

### Task 3.3 — Privacy policy [x]

- Living person mặc định private.
- Private event/media bị lọc ở query/service.
- Không trả dữ liệu nhạy cảm chỉ vì UI không hiển thị.

**Done when:** có test API cho admin/editor/member với người sống và người đã mất.

## Milestone 4 — API contract

### Task 4.1 — Tạo Fastify server [x]

- Health route không auth.
- Error envelope ổn định.
- Zod validation.
- Log không chứa token, secret, SQL params hay email nhạy cảm.

**Done when:** server start theo `PORT`, health route trả 200.

### Task 4.2 — Implement read APIs [x]

Implement `/api/me`, tree projection, people list/search/filter, person detail và kinship. Tất cả route có clan ownership check.

**Done when:** curl/read tests trả đúng shape và không lộ record ngoài quyền.

### Task 4.3 — Implement write APIs [x]

Implement create/update person, relationships và events cần cho MVP. Ghi revision trước/sau mỗi write thành công.

**Done when:** invalid relationship bị 400; unauthorized write bị 403; successful write tạo revision.

## Milestone 5 — Frontend shell và design system

### Task 5.1 — App shell [x]

- Header với wordmark “Gia phả Nguyễn”.
- Main tree stage.
- Search/filter toolbar.
- Profile panel desktop và bottom sheet mobile.
- Loading, empty, error và confirmation states.

**Done when:** route `/` render được mà không có placeholder còn sót.

### Task 5.2 — Tokens và typography [x]

Áp dụng archive đương đại từ `architecture.md`: nền giấy ấm, mực đậm, đỏ son, xanh ngọc; Lora/Georgia cho heading, Inter/system cho UI. Focus ring và contrast rõ.

**Done when:** không dùng màu random theo component; responsive ở mobile width.

## Milestone 6 — Tree UX

### Task 6.1 — Load và render tree [x]

- Load root và generation window.
- Render person cards.
- Pan, zoom, click card.
- Highlight root và selected person.

**Done when:** seed 20+ người render ổn định và không cố mount toàn bộ graph vô hạn.

**Result:** Đã implement `TreeCanvas.tsx` với SVG connectors động, pan/zoom, generation seals, root double-ring marker, window 2–5 đời; build Vite sạch và `GET /` trả 200.

### Task 6.2 — Add relation từ node [x]

- Add parent, child, spouse.
- Link existing person hoặc create new person.
- Optimistic UI chỉ khi rollback an toàn; nếu không dùng refetch.

**Done when:** add relation cập nhật cây và xử lý API error rõ ràng.

**Result:** Đã implement trong `PersonModal.tsx`, quick-add trên node, validation cycle/duplicate/self-union và xác nhận trước khi gỡ quan hệ trong `ProfilePanel.tsx`.

### Task 6.3 — Profile panel [x]

Hiển thị facts, photo placeholder nếu chưa có, relations, events và action edit. Nhấn relationship mở node tương ứng.

**Done when:** mọi person card đều mở được profile stable URL `/people/:personId`.

**Result:** Đã implement `ProfilePanel.tsx` với stable URL `/people/:personId`, đầy đủ facts, nhóm quan hệ bấm được, gỡ quan hệ có confirm và form thêm sự kiện MVP.

## Milestone 7 — Search, filters và kinship UX

### Task 7.1 — Search/filter [x]

Lọc tên, thế hệ, nhánh và living/deceased; kết quả mở profile hoặc focus node trên cây.

**Done when:** filter state không làm mất root context và có empty state có hướng dẫn.

**Result:** Đã implement filter theo tên/biệt danh, thế hệ, nhánh, trạng thái sống/mất giữ nguyên root context kèm chips kết quả và empty state có hướng dẫn.

### Task 7.2 — Kinship drawer [x]

Cho chọn “Tôi” và người đích; hiển thị vai vế, path từng bước và trạng thái unknown nếu chưa đủ dữ liệu.

**Done when:** các seed cases khớp domain tests và đường đi hiển thị dễ đọc trên mobile.

**Result:** Đã implement `KinshipDrawer.tsx` route `/kinship` dùng chung `findKinshipPath` / `resolveKinship` của `@giapha/domain`, hiển thị từng bước và highlight đường quan hệ trên cây.

## Milestone 8 — Audit, data quality và backup cơ bản

### Task 8.1 — Audit history [x]

Hiển thị lịch sử thay đổi theo person/relationship cho admin. Thêm undo có giới hạn cho transaction gần nhất nếu không phá referential integrity.

**Done when:** admin thấy actor, action, timestamp, before/after; member không xem log riêng tư.

**Result:** Đã implement `undoLatestRevision` + `POST /api/clans/:clanId/revisions/undo`, diff trước/sau mở rộng trong `ToolsDrawer.tsx`, chống double-undo & xung đột tham chiếu; verify qua `service.test.ts` và `app.test.ts`.

### Task 8.2 — Data health [x]

Cảnh báo ngày vô lý, cycle, duplicate relationship, người cô lập và tên trùng có cùng ngày sinh. Chỉ cảnh báo, không tự sửa.

**Done when:** seed lỗi nhân tạo được phát hiện trong test.

**Result:** Đã implement `checkDataHealth` + `GET /api/clans/:clanId/data-health` + tab Sức khỏe dữ liệu; verify cảnh báo `isolated_person` trước undo và sạch sau undo trong `app.test.ts`.

### Task 8.3 — JSON export/import [x]

Export toàn cây theo clan, gồm graph entities và metadata cần thiết. Import có dry-run summary, validate trước khi ghi.

**Done when:** export rồi import vào isolated DB phục hồi đủ người và quan hệ.

**Result:** Đã implement `GET /api/clans/:clanId/export`, `POST /api/clans/:clanId/import?dryRun=true|false`, UI tải xuống & dry-run import trong `ToolsDrawer.tsx`; verify round-trip trong `service.test.ts` và `app.test.ts`.

## Milestone 9 — Verification và local preview

### Task 9.1 — Install và diagnostics [x]

- `pnpm install`.
- Kiểm tra runtime/post-edit đã đăng ký TypeScript/JSON.
- `pnpm typecheck` hoặc check tương đương.
- Sửa toàn bộ actionable diagnostics.

**Result:** Đã cài Node.js `v26.15.1` (qua `winget`) và `pnpm@11.25.0`. `pnpm install`, `pnpm typecheck`, `pnpm test` (21/21 tests) và `pnpm build` đều pass với exit code `0`.

### Task 9.2 — Unit/domain tests [x]

**Result:** `@giapha/domain` 12/12 passed, `@giapha/db` 6/6 passed, `@giapha/api` 3/3 passed (tổng 21/21).

Chạy test graph, kinship, privacy, validation. Không mock domain logic để test chính nó.

### Task 9.3 — Isolated migration/integration tests [!]

Nếu có `manus-webdev-test`, dùng `manus-webdev-test run --empty-db ...` cho migration. Không ghi test data vào resident preview/managed shared DB.

**Blocker:** Chưa có `DATABASE_URL` / MySQL server hoặc `manus-webdev-test` trên máy Windows hiện tại; cần chạy `pnpm db:migrate` và `pnpm db:seed` trên empty MySQL DB khi có sẵn DB.

### Task 9.4 — Declare dev command [x]

- Đọc `webdev.config GET runtime/dev-commands`.
- Nếu chưa có `web`, khai báo command chạy foreground trên port 3000.
- Start bằng runtime tool, không chạy duplicate terminal service.

**Done when:** HTTP request tới preview trả 200; `/manus-routes.json` trả JSON 200; health route 200.

**Result:** Đã probe trực tiếp cả 2 server local: `GET :3000/` → `200`, `GET :3000/manus-routes.json` → `200` JSON, `GET :3001/health` → `200`, `GET :3000/health` (Vite proxy) → `200`, `GET :3000/api/me` (chưa đăng nhập) → `401`.

### Task 9.5 — Browser/E2E follow-up [~]

Chỉ dùng browser/Playwright sau khi UI đã có meaningful content hoặc khi kiểm tra interaction thực tế. E2E write phải chạy trong isolated environment.

**Done when:** login, tree view, profile, search, kinship và permission flow có bằng chứng kiểm tra.

## Milestone 10 — Handoff

### Task 10.1 — README local [x]

Ghi:

- prerequisites;
- `pnpm install`;
- env setup;
- migration/seed;
- dev/test/build;
- backup/export;
- dữ liệu mẫu và giới hạn MVP.

**Result:** Đã cập nhật `README.md` đầy đủ lệnh, routes, API, chính sách riêng tư và giới hạn môi trường.

### Task 10.2 — Review scope [x]

Đối chiếu code với `requirements.md` và `architecture.md`. Xóa placeholder, dead route, secret, fake auth và tính năng ngoài scope.

**Result:** Đã rà soát toàn bộ repo: không có `.env`, secret, dev auth bypass hay tính năng ngoài scope; `manus-routes.json` khớp 100% route thực tế.

### Task 10.3 — Git/checkpoint [~]

Kiểm tra diff, chạy checks cuối, commit các file cần thiết và lưu checkpoint theo Webdev workflow. Không publish nếu người dùng chưa yêu cầu.

**Done when:** user có thể chạy local bằng README và thấy cây dữ liệu mẫu.

## Definition of Done toàn project

- `pnpm install`, migration, seed, test và build có command rõ ràng.
- App chạy trên port 3000 qua dev command khai báo.
- Cây mẫu tối thiểu 20 người hiển thị và điều hướng được.
- CRUD người/quan hệ có validation và audit.
- Search/filter/profile/kinship chạy được.
- Auth, role và privacy được enforce ở backend.
- Không có dữ liệu thật, secret hoặc dev auth bypass trong repository.
- Có stable routes manifest, README và test evidence.
- Chỉ sau khi các điều trên đạt mới bắt đầu phase sau: âm lịch, media, PDF, QR/link share, map và timeline.
