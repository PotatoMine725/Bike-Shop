# Quy ước repo và quy trình GitHub — website bán xe đạp


## Tổng quan

Toàn bộ code nằm trong **một monorepo **
`bike-shop`** trên tài khoản GitHub cá nhân của chủ repo (không dùng organization). Mọi trao đổi về công việc diễn ra trên **GitHub Issues**; chat ngoài (Zalo, Messenger) chỉ để báo gấp, kết luận phải ghi lại vào issue.

Tài liệu này quy định cách thiết lập repo, đặt tên nhánh, viết commit, viết issue và pull request, CI và quy ước code. Kiến trúc, CSDL, API và lộ trình nằm ở tài liệu thiết kế: @. Khi hai tài liệu mâu thuẫn: tài liệu thiết kế quyết định **làm gì**, tài liệu này quyết định **làm thế nào trên GitHub**.

| Mục | Giá trị |
|---|---|
| Repo | `<owner>/bike-shop` (thay `<owner>` bằng username chủ repo) |
| Nhánh mặc định | `develop` |
| Nhánh production | `main` |
| Kênh trao đổi chính | GitHub Issues + Pull Requests |
| Bảng công việc | GitHub Projects (board của chủ repo) |
| Hạn báo cáo | 2027-01-11 |
| Đóng băng tính năng | 03/01/2027 |

Quy tắc vàng: **không có issue thì không có nhánh, không có PR thì không có merge**.

## Thiết lập repo

Chủ repo làm các bước dưới đây một lần trong ngày đầu. Repo cá nhân chỉ có 1 loại quyền cho thành viên: **collaborator = quyền ghi** (push mọi nhánh, mở/đóng issue, merge PR). Vì vậy bảo vệ nhánh là bắt buộc.

**Chọn public hay private:** repo private trên tài khoản Free không bật được bảo vệ nhánh. Chủ repo nên nhận GitHub Pro miễn phí qua GitHub Student Developer Pack (xác minh bằng email trường) rồi để **private**. Nếu chưa kịp có Pro thì để public, và tuyệt đối không commit `.env` hay khoá API.

1. Tạo repo `bike-shop`, thêm README, `.gitignore` (Python + Node), push khung thư mục lên `main`, tạo nhánh `develop` từ `main`.
2. **Settings › General:**
  - Default branch: `develop`.
  - Pull Requests: bật *Allow squash merging* (mặc định lấy tiêu đề PR làm commit message) và *Allow merge commits*; tắt *Allow rebase merging*.
  - Bật *Automatically delete head branches*.
  - Features: bật Issues, tắt Wiki (tài liệu nằm trong `handbook``/`).
3. **Settings › Collaborators:** mời 4 thành viên bằng username GitHub.
4. **Settings › Branches** (hoặc Rules › Rulesets), áp cho `main` và `develop`:
  - Bắt buộc pull request trước khi merge, tối thiểu 1 approval; bỏ approval cũ khi có commit mới.
  - Bắt buộc status check `backend` và `frontend` pass (bật sau khi workflow chạy lần đầu để GitHub nhận tên check).
  - Bắt buộc giải quyết hết conversation trước khi merge.
  - Chặn force push và xoá nhánh.
  - `main`: chỉ nhận PR từ `develop` (quy ước, kiểm tra khi review).
5. **Settings › Secrets and variables › Actions:** thêm secret cho deploy (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`) và các khoá cần cho test (vd `STRIPE_WEBHOOK_SECRET` dạng test). Khoá thật (Stripe, OAuth, LLM, Mailtrap) chỉ nằm trong `.env` trên VPS.
6. **Issues › Labels:** xoá label mặc định, tạo bộ label ở phần Issue. **Issues › Milestones:** tạo 4 milestone theo sprint.
7. **Projects:** tạo project dạng Board từ trang cá nhân của chủ repo, liên kết với repo, thêm 4 thành viên quyền Write. Bật workflow có sẵn: *Item added → Todo*, *Pull request merged → Done*, *Item closed → Done*.
8. **Settings › Code security:** bật Dependabot alerts và Secret scanning (nếu có).

## Cấu trúc thư mục

Cấu trúc bên trong `frontend/` và `backend/` theo tài liệu thiết kế; dưới đây là tầng gốc và thư mục `.github/`.

```
bike-shop/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── config.yml          # tắt issue trống
│   │   ├── 1-feature.yml
│   │   ├── 2-bug.yml
│   │   ├── 3-task.yml
│   │   └── 4-discussion.yml    # câu hỏi, đề xuất, đổi API
│   ├── workflows/
│   │   ├── backend.yml
│   │   ├── frontend.yml
│   │   └── deploy.yml
│   ├── pull_request_template.md
│   └── CODEOWNERS
├── backend/                    # FastAPI, xem tài liệu thiết kế
├── frontend/                   # React + Vite + TS
├── infra/                      # Caddyfile, docker-compose.prod.yml, script backup
├── handbook/                   # tài liệu chung — CÓ commit
│   ├── design.md               # bản xuất của tài liệu thiết kế
│   ├── github-workflow.md      # bản xuất của tài liệu này
│   ├── decisions/              # ADR: 0001-chon-postgresql.md, ...
│   └── templates/              # mẫu spec, plan, report, review
├── docs/                       # tài liệu làm việc với agent — GITIGNORED, mỗi người tự tạo
│   ├── specs/
│   ├── plan/
│   ├── report/
│   └── review/
├── docker-compose.yml          # dev: db, redis, api, worker, frontend
├── .env.example
├── .gitignore                  # có dòng /docs/
├── .pre-commit-config.yaml
└── README.md
```

`README.md` phải có: yêu cầu cài đặt (Docker, Node 22+, Python 3.12+), lệnh chạy local (`cp .env.example .env && docker compose up -d`), cách tạo admin đầu tiên, link tới `handbook``/`.

`CODEOWNERS` tự gắn người review theo thư mục (thay username thật):

```
*                                   @tv1
/backend/                           @tv1 @tv2
/backend/app/modules/chatbot/       @tv5
/frontend/                          @tv3 @tv4
/frontend/src/features/chat/        @tv5
/frontend/src/features/admin/       @tv4
/infra/                             @tv1
/.github/                           @tv1
```

CODEOWNERS chỉ tự yêu cầu review trên repo public hoặc khi chủ repo có Pro; nếu không, người mở PR tự chọn reviewer theo bảng trên.

## Nhánh và luồng làm việc

Dùng mô hình 2 nhánh cố định: `develop` là nơi gộp code hằng ngày, `main` chỉ chứa bản đã release và luôn trùng với bản đang chạy trên VPS. Nhánh làm việc luôn tách từ `develop` mới nhất và sống không quá 3 ngày.

Trường hợp lỗi gấp trên production: tạo `hotfix/*` từ `main`, PR thẳng vào `main`, rồi mở PR `main` → `develop` để đồng bộ.

Lệnh hằng ngày:

```bash
git switch develop && git pull
git switch -c feat/23-chat-rag-ingest
# ... code, commit ...
git fetch && git rebase origin/develop      # trước khi mở PR
git push -u origin feat/23-chat-rag-ingest  # sau rebase: git push --force-with-lease
```

## Tên nhánh và commit

**Tên nhánh:** `<loại>/<số-issue>-<mô-tả-ngắn>`, chữ thường, không dấu, nối bằng gạch ngang, tối đa ~40 ký tự.

| Loại | Dùng khi | Ví dụ |
|---|---|---|
| `feat` | Tính năng mới | `feat/23-chat-rag-ingest` |
| `fix` | Sửa lỗi | `fix/41-cart-total-wrong` |
| `refactor` | Đổi cấu trúc, không đổi hành vi | `refactor/50-split-order-service` |
| `chore` | Cấu hình, dependency, CI, Docker | `chore/5-setup-ci` |
| `docs` | Tài liệu | `docs/12-readme-run-local` |
| `test` | Chỉ thêm/sửa test | `test/60-webhook-tests` |
| `hotfix` | Sửa gấp trên `main` (tách từ `main`) | `hotfix/77-checkout-500` |

**Commit message** theo Conventional Commits, tiếng Anh, thì hiện tại, không viết hoa chữ đầu, không dấu chấm cuối, dòng đầu ≤ 72 ký tự:

```
<type>(<scope>): <mô tả>

[thân: vì sao đổi, không phải đổi gì — tuỳ chọn]

[footer: Refs #23 | BREAKING CHANGE: ...]
```

- `type`: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`, `build`.
- `scope` = module: `auth`, `catalog`, `cart`, `order`, `payment`, `email`, `chat`, `admin`, `ui`, `db`, `infra`.
- Ví dụ: `feat(chat): add hybrid retrieval with rrf`, `fix(payment): ignore duplicate stripe events`, `chore(db): add migration for kb_chunks`.
- Commit nhỏ, mỗi commit build được. Trong nhánh feature commit tự do hơn vì sẽ squash; **tiêu đề PR mới là commit cuối cùng trên **
`develop`**, nên tiêu đề PR bắt buộc đúng format này.
- Đổi API phá vỡ tương thích (đổi tên field, bỏ endpoint): thêm `!` sau scope, vd `feat(order)!: rename total to grand_total`, và phải có issue `api-change` được duyệt trước.

## Issue

Mọi việc — tính năng, lỗi, việc vặt, câu hỏi — đều là một issue tạo từ template (issue trống bị tắt). Issue viết tiếng Việt; tên biến, endpoint, lệnh giữ nguyên tiếng Anh trong backtick.

**Quy tắc bắt buộc cho mỗi issue:**

- Tiêu đề: `[KHU VỰC] Động từ + đối tượng`, khu vực là `FE`, `BE`, `AI`, `INFRA`, `DOCS`. Ví dụ: `[BE] Tạo API checkout Stripe`, `[AI] Nạp FAQ vào kb_chunks`.
- Đúng 1 assignee, 1 milestone, và đủ 4 nhóm label: 1 type, 1 area, 1 priority, 1 size.
- Size L là tối đa: việc lớn hơn 3 ngày phải tách. Việc lớn gồm nhiều phần thì tạo issue cha `[EPIC] …` và gắn các issue con bằng tính năng *sub-issues*.
- Tham chiếu chéo bằng `#số`; phụ thuộc ghi ở mục “Phụ thuộc” và gắn label `blocked` nếu đang bị chặn.

**Bộ label** (tạo đúng tên, màu gợi ý):

| Nhóm | Label | Ý nghĩa | Màu |
|---|---|---|---|
| Type | `feature` | Tính năng / màn hình mới | `#0E8A16` |
| Type | `bug` | Lỗi | `#D73A4A` |
| Type | `task` | Việc kỹ thuật, cấu hình, tài liệu | `#C5DEF5` |
| Type | `discussion` | Câu hỏi, đề xuất, cần quyết định | `#D876E3` |
| Area | `area:fe`, `area:be`, `area:ai`, `area:infra`, `area:docs` | Khu vực code | `#1D76DB` |
| Priority | `p0` | Chặn người khác hoặc hỏng luồng mua hàng — xử lý trong ngày | `#B60205` |
| Priority | `p1` | Bắt buộc trong sprint | `#FBCA04` |
| Priority | `p2` | Có thì tốt, làm khi dư thời gian | `#BFD4F2` |
| Size | `size:S`, `size:M`, `size:L` | ≤ nửa ngày / ~1 ngày / 2–3 ngày | `#EDEDED` |
| Khác | `api-change` | Đổi hợp đồng API giữa FE và BE | `#F9D0C4` |
| Khác | `blocked` | Đang chờ issue/người khác | `#000000` |
| Khác | `needs-info` | Thiếu thông tin, chờ người tạo trả lời | `#FEF2C0` |

**Milestone** (= sprint, đặt due date):

| Milestone | Due date |
|---|---|
| `Sprint 1 – Nền tảng` | 20/12/2026 |
| `Sprint 2 – Mua hàng` | 27/12/2026 |
| `Sprint 3 – Admin + deploy` | 03/01/2027 |
| `Sprint 4 – Kiểm thử + báo cáo` | 08/01/2027 |

**Issue templates** — dạng issue form, đặt trong `.github/ISSUE_TEMPLATE/`.

`config.yml`:

```yaml
blank_issues_enabled: false
```

`1-feature.yml`:

```yaml
name: "Tính năng"
description: "Tính năng, màn hình hoặc API mới"
title: "[FE|BE|AI] "
labels: ["feature"]
body:
  - type: textarea
    id: goal
    attributes:
      label: "Mục tiêu"
      description: "Là <vai trò>, tôi muốn <việc> để <lợi ích>."
    validations:
      required: true
  - type: textarea
    id: scope
    attributes:
      label: "Phạm vi"
      description: "Màn hình, endpoint, bảng DB liên quan. Ghi cả những gì KHÔNG làm."
    validations:
      required: true
  - type: textarea
    id: acceptance
    attributes:
      label: "Tiêu chí chấp nhận"
      value: |
        - [ ]
        - [ ]
    validations:
      required: true
  - type: textarea
    id: api
    attributes:
      label: "API / dữ liệu"
      description: "Request/response mẫu nếu có (JSON trong ```json)."
  - type: input
    id: deps
    attributes:
      label: "Phụ thuộc"
      placeholder: "#12, #15"
  - type: dropdown
    id: size
    attributes:
      label: "Ước lượng"
      options: ["S (≤ nửa ngày)", "M (~1 ngày)", "L (2–3 ngày)"]
    validations:
      required: true
```

`2-bug.yml`:

```yaml
name: "Lỗi"
description: "Báo lỗi để sửa"
title: "[FE|BE|AI] "
labels: ["bug"]
body:
  - type: textarea
    id: summary
    attributes:
      label: "Mô tả lỗi"
    validations:
      required: true
  - type: textarea
    id: steps
    attributes:
      label: "Các bước tái hiện"
      value: |
        1.
        2.
    validations:
      required: true
  - type: textarea
    id: expected
    attributes:
      label: "Kết quả mong đợi"
    validations:
      required: true
  - type: textarea
    id: actual
    attributes:
      label: "Kết quả thực tế"
    validations:
      required: true
  - type: dropdown
    id: env
    attributes:
      label: "Môi trường"
      options: ["local", "production (VPS)"]
    validations:
      required: true
  - type: textarea
    id: logs
    attributes:
      label: "Log / ảnh chụp"
      render: text
```

`3-task.yml` (việc kỹ thuật) gồm 2 trường bắt buộc: **Việc cần làm** và **Định nghĩa hoàn thành** (checklist); label `task`.

`4-discussion.yml` (câu hỏi, đề xuất, đổi API) gồm: **Câu hỏi / đề xuất**, **Bối cảnh**, **Các phương án** (A/B kèm ưu nhược), **Cần trả lời trước** (ngày), **Cần ý kiến của** (@username); label `discussion`.

## Trao đổi qua issue

Mỗi trao đổi nằm trong issue của việc đó, để ai đọc lại cũng hiểu vì sao code như vậy. Ba loại comment dưới đây dùng đúng format; còn lại viết tự do nhưng ngắn.

**1. Standup hằng ngày** — mỗi sprint có 1 issue ghim `[DOCS] Standup Sprint N`; mỗi người comment trước 22:00 mỗi ngày:

```markdown
**Hôm nay đã làm:** #23 xong nạp FAQ
**Ngày mai:** #24 hybrid retrieval
**Vướng:** không
```

**2. Cập nhật trong issue** — khi việc kéo dài qua 1 ngày, đổi hướng, hoặc bị chặn:

```markdown
**Tiến độ:** đã xong ingest product; còn FAQ
**Vướng:** chưa có API danh sách FAQ
**Cần:** @tv2 xác nhận response của `GET /admin/kb-documents` trước 18/12
```

Bị chặn → thêm label `blocked` và ghi `Blocked by #<số>`; gỡ label khi hết chặn.

**3. Chốt quyết định** — câu cuối của mọi issue `discussion` trước khi đóng, do người tạo issue viết:

```markdown
**Quyết định:** dùng snake_case cho JSON cả hai phía
**Lý do:** Pydantic mặc định, client sinh từ OpenAPI không cần map
**Việc kéo theo:** #31, #32
```

Quyết định ảnh hưởng kiến trúc (chọn thư viện, đổi schema, đổi luồng thanh toán) thì chép thêm vào `handbook``/decisions/NNNN-ten.md`.

**Đổi hợp đồng API** (label `api-change`): mở issue `discussion` ghi endpoint, request/response **trước và sau** trong khối ```json, tag người làm FE và BE liên quan. Chỉ code sau khi cả hai bên comment **Đồng ý** và có comment chốt quyết định.

**Quy tắc chung:**

- Tag đúng người bằng `@username`; không tag cả nhóm nếu chỉ cần 1 người.
- Thời gian phản hồi khi bị tag: `p0` trong 2 giờ (ban ngày), còn lại trong 24 giờ. Chưa trả lời được thì comment “đã thấy, trả lời trước <giờ>”.
- Đồng ý đơn thuần dùng reaction 👍, không comment “+1”.
- Code, log, JSON luôn trong khối code có ngôn ngữ; log dài bọc trong `<details><summary>Log</summary> … </details>`.
- Lỗi giao diện: kèm ảnh chụp hoặc GIF, không chỉ mô tả bằng chữ.
- Không sửa comment của người khác; sửa nội dung issue gốc thì ghi chú `Cập nhật <ngày>: …` ở cuối.
- Thống nhất qua Zalo/gọi điện → người nêu vấn đề tóm tắt lại vào issue trong ngày.

**Bảng Project** có 4 cột; người được giao tự kéo thẻ:

| Cột | Khi nào chuyển vào |
|---|---|
| Todo | Issue đã đủ label, milestone, assignee |
| In progress | Đã tạo nhánh và bắt đầu code |
| In review | Đã mở PR (không phải draft), CI xanh |
| Done | PR đã merge vào `develop` (tự động) |

## Pull request

Mỗi PR giải quyết **đúng 1 issue**, nhắm dưới ~400 dòng thay đổi (không tính file sinh tự động, lock file, migration). Tiêu đề PR theo format commit, vì đó là commit sẽ nằm trên `develop`: `feat(chat): add hybrid retrieval with rrf`.

`.github/pull_request_template.md`:

```markdown
Closes #

## Thay đổi
-

## Cách kiểm tra
1.

## Ảnh chụp / video (nếu có UI)

## Checklist
- [ ] Tiêu đề PR theo Conventional Commits
- [ ] Spec và plan đã duyệt; tiêu chí chấp nhận đã chép lên issue
- [ ] Test viết trước code (TDD); không sửa/xoá test để cho pass
- [ ] Đã tự chạy local và test luồng liên quan
- [ ] Đã self-review (docs/review/) và sửa hết mục [phải sửa]
- [ ] Có migration Alembic nếu đổi schema (đã chạy upgrade + downgrade)
- [ ] Cập nhật `.env.example` nếu thêm biến môi trường
- [ ] Không commit secret, file `.env`, thư mục `docs/`, `console.log`/`print` debug
- [ ] Đổi API → đã có issue `api-change` được duyệt: #
```

**Quy trình:**

1. Mở **Draft PR** sớm nếu muốn người khác xem hướng làm; chuyển *Ready for review* khi xong và CI xanh.
2. Trước khi request review: cập nhật nhánh với `develop` (`git fetch && git rebase origin/develop`, hoặc nút *Update branch*), tự giải quyết conflict.
3. Reviewer: người sở hữu khu vực theo CODEOWNERS; review trong 24 giờ (`p0`: 2 giờ).
4. Người mở PR tự bấm merge sau khi đủ approval và hết conversation mở.

**Comment review** gắn tiền tố để biết mức độ:

| Tiền tố | Ý nghĩa |
|---|---|
| `[phải sửa]` | Sai logic, bảo mật, thiếu test quan trọng — chặn merge |
| `[nên sửa]` | Cách tốt hơn; tác giả quyết định, có thể tạo issue làm sau |
| `[hỏi]` | Cần giải thích, không chặn |
| `[nit]` | Tiểu tiết (đặt tên, format), không chặn |

Reviewer kiểm tra theo thứ tự: đúng yêu cầu của issue → phân quyền và bảo mật (giá tính ở BE, kiểm tra quyền sở hữu) → xử lý lỗi → test → đặt tên và cấu trúc.

**Cách merge:**

| Từ → vào | Kiểu merge | Ghi chú |
|---|---|---|
| `feat/*`, `fix/*`, … → `develop` | **Squash and merge** | 1 issue = 1 commit trên `develop` |
| `develop` → `main` | **Create a merge commit** | PR release `release: sprint N`; chủ repo merge, kích hoạt deploy |
| `hotfix/*` → `main` | Squash and merge | Sau đó mở PR `main` → `develop` để đồng bộ |

Không squash PR `develop` → `main`: squash làm hai nhánh lệch lịch sử và gây conflict ở lần release sau.

## CI/CD

Ba workflow: `backend.yml` và `frontend.yml` chạy trên mọi PR, `deploy.yml` chạy khi merge vào `main`. Workflow CI **không dùng **
`paths:`**** ở trigger**: nếu PR không đụng thư mục đó, check bắt buộc sẽ không bao giờ chạy và PR bị treo. Thay vào đó job `changes` phát hiện thư mục bị sửa; job chính bị *skip* được GitHub tính là pass.

`backend.yml`:

```yaml
name: backend
on:
  pull_request:
  push:
    branches: [develop, main]

jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      backend: ${{ steps.filter.outputs.backend }}
    steps:
      - uses: actions/checkout@v4
      - uses: dorny/paths-filter@v3
        id: filter
        with:
          filters: |
            backend:
              - 'backend/**'
              - '.github/workflows/backend.yml'

  backend:
    needs: changes
    if: needs.changes.outputs.backend == 'true'
    runs-on: ubuntu-latest
    services:
      postgres:
        image: pgvector/pgvector:pg16
        env:
          POSTGRES_USER: test
          POSTGRES_PASSWORD: test
          POSTGRES_DB: test
        ports: ["5432:5432"]
        options: >-
          --health-cmd "pg_isready -U test"
          --health-interval 5s --health-timeout 5s --health-retries 10
      redis:
        image: redis:7
        ports: ["6379:6379"]
    env:
      DATABASE_URL: postgresql+asyncpg://test:test@localhost:5432/test
      REDIS_URL: redis://localhost:6379/0
      JWT_SECRET: ci-only-secret
      LLM_PROVIDER: fake            # test chatbot dùng LLM giả, không gọi API thật
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: pip
      - run: pip install -r requirements.txt -r requirements-dev.txt
      - run: ruff check . && ruff format --check .
      - run: alembic upgrade head
      - run: pytest -q
```

`frontend.yml` cùng cấu trúc (job `changes` lọc `frontend/**`), job `frontend` chạy:

```yaml
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck      # tsc --noEmit
      - run: npm run test -- --run  # vitest
      - run: npm run build
```

`deploy.yml` (chỉ trên `main`):

1. Build image `api` (dùng chung cho worker) và `frontend`, push lên `ghcr.io/<owner>/bike-shop-*` (tên image phải chữ thường) bằng `GITHUB_TOKEN`, tag = SHA commit + `latest`.
2. SSH vào VPS bằng secret `VPS_SSH_KEY`, chạy `docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d`.
3. Chạy `docker compose exec api alembic upgrade head`.
4. Gọi `GET /api/health`; lỗi → workflow fail, chủ repo deploy lại tag SHA trước đó.

Chạy local trước khi push bằng `pre-commit` (ruff, ruff-format, eslint, prettier, chặn file lớn và file `.env`): mỗi người chạy `pre-commit install` một lần sau khi clone. Version của các action trên nên cập nhật lên bản mới nhất khi tạo file.

## Quy ước code

Formatter và linter là luật: CI fail thì không merge, không tranh luận về style trong review.

| Chủ đề | Backend (Python) | Frontend (TypeScript) |
|---|---|---|
| Phiên bản | Python 3.12 | Node 22+, TypeScript `strict: true` |
| Format / lint | `ruff format`, `ruff check` (dòng 100 ký tự) | Prettier, ESLint |
| Đặt tên | `snake_case` hàm/biến, `PascalCase` class, `UPPER_CASE` hằng | `camelCase` biến/hàm, `PascalCase` component và file component, hook bắt đầu `use` |
| Cấu trúc | Mỗi module: `router.py` → `service.py` → `repository.py`, `schemas.py`, `models.py`; router không truy vấn DB trực tiếp | Mỗi feature: `components/`, `hooks/`, `api.ts`, `types.ts`; gọi API qua TanStack Query hook, không gọi trong component |
| Kiểu dữ liệu | Type hint đầy đủ; Pydantic schema cho mọi request/response | Không dùng `any`; type API sinh từ OpenAPI (`npm run gen:api`) |
| Lỗi | Raise exception nghiệp vụ (`NotFoundError`, `ForbiddenError`), handler chung trả `{"code", "message"}` | Hiển thị `message` từ API bằng toast; màn hình lỗi chung |
| Test | pytest, file `tests/<module>/test_*.py`, fixture DB riêng | Vitest + Testing Library, file `*.test.tsx` cạnh component |
| Ngôn ngữ | Code, comment, commit: tiếng Anh | Text giao diện: tiếng Việt, gom về 1 chỗ (`src/lib/messages.ts`) |

**Quy ước API chung** (áp cho cả hai phía):

- JSON dùng `snake_case`; URL dùng danh từ số nhiều, chữ thường, gạch ngang: `/api/kb-documents`.
- Tiền là số nguyên VND; thời gian là ISO 8601 có múi giờ (`2026-12-20T10:00:00+07:00`).
- Danh sách trả `{ "items": [...], "total": 120, "page": 1, "size": 20 }`.
- Mã lỗi: 400 dữ liệu sai, 401 chưa đăng nhập, 403 không có quyền, 404 không tìm thấy, 409 xung đột (hết hàng, trùng email), 422 validate Pydantic.

**Migration:** mỗi PR đổi model có đúng 1 migration, tạo bằng `alembic revision --autogenerate -m "<mô tả>"` rồi đọc lại trước khi commit. Hai PR cùng tạo migration → người merge sau sửa `down_revision` để chuỗi không bị rẽ nhánh.

**DB dev cũ mất phân quyền (users.id UUID):** bản đầu của migration `c3e5g7i9k103` xoá và tạo lại bảng `user_roles` mà không sao chép dòng, nên DB dev đã chạy bản đó mất toàn bộ role và không khôi phục được. Cách xử lý: dựng lại DB (`docker compose down -v`, rồi `alembic upgrade head`) hoặc gán lại role bằng tay (`INSERT INTO user_roles (user_id, role_name) ...`). Downgrade `c3e5g7i9k103` và `g8j0l2n4q108` từ chối chạy khi còn user hoặc chat có id UUID, vì UUID không có dạng số nguyên; muốn hạ DB dev thì xoá các dòng đó trước.

**Secret:** không bao giờ hard-code khoá; đọc từ `Settings` (pydantic-settings). Lỡ commit khoá → báo ngay trong issue `p0` và **thu hồi khoá đó**, xoá khỏi lịch sử git là chưa đủ.

## Tài liệu làm việc và quy trình SDD + TDD với agent

Mọi thành viên làm việc với AI agent (Claude Code, Cursor, Copilot…) theo **SDD** — Spec-Driven Development, có spec được duyệt rồi mới code — và **TDD** — test viết trước, code sau. Tài liệu trung gian nằm trong `docs/` trên máy mỗi người và **bị gitignore**; phần cần chia sẻ được chép lên issue và PR.

Tạo thư mục ngay sau khi clone (`.gitignore` đã có dòng `/docs/`):

```bash
mkdir -p docs/{specs,plan,report,review}
```

| Thư mục | Chứa | Tên file | Khi nào viết | Chép lên GitHub |
|---|---|---|---|---|
| `docs/specs/` | Mục tiêu, phạm vi, tiêu chí chấp nhận, API, dữ liệu, edge case | `<issue>-<slug>.md`, vd `23-chat-rag-ingest.md` | Trước khi code | Tiêu chí chấp nhận → issue |
| `docs/plan/` | Các bước nhỏ, mỗi bước kèm test viết trước và file sẽ sửa | `<issue>-<slug>.md` | Sau khi spec được duyệt | Không bắt buộc |
| `docs/report/` | Đã làm gì, kết quả test, lệch so với spec, việc còn lại | `<issue>-<slug>.md` | Khi xong, trước khi mở PR | → mô tả PR |
| `docs/review/` | Agent tự review PR của mình; ghi chú khi review PR người khác | `pr-<số>-<slug>.md` | Trước khi request review, hoặc khi được nhờ review | Ý chính → comment review |

Có thể thêm thư mục riêng (vd `docs/notes/`), nhưng 4 thư mục trên là bắt buộc. Dù bị gitignore, không ghi secret hay dữ liệu thật vào `docs/`.

**Quy trình cho mỗi issue:**

1. **Spec.** Đưa issue và tài liệu thiết kế cho agent, yêu cầu viết spec vào `docs/specs/`. Đọc và sửa tới khi đúng; mỗi tiêu chí chấp nhận phải kiểm chứng được (Given / When / Then). Spec lệch tài liệu thiết kế hoặc đổi API → mở issue `discussion` (kèm `api-change`) trước, chưa code.
2. **Plan.** Agent chuyển spec thành plan trong `docs/plan/`: mỗi bước làm xong trong khoảng 30 phút, ghi test nào viết trước và file nào sửa. Duyệt plan rồi mới cho agent code.
3. **TDD từng bước — Red → Green → Refactor.** Agent viết test cho bước đó và chạy: test phải **đỏ đúng lý do**. Viết code tối thiểu để test xanh, refactor khi vẫn xanh, commit. Lặp lại cho bước tiếp theo.
4. **Kiểm tra toàn bộ.** Chạy toàn bộ test + lint như CI trước khi push.
5. **Report.** Agent viết `docs/report/`; dùng làm mục “Thay đổi” và “Cách kiểm tra” của PR.
6. **Self-review.** Agent review diff theo checklist ở phần Pull request, ghi vào `docs/review/`; sửa hết mục `[phải sửa]` rồi mới request review người khác.

**Luật bắt buộc khi làm với agent:**

- Không có test đỏ thì không viết code nghiệp vụ. Ngoại lệ: cấu hình, migration, giao diện thuần; logic trong service, hook, store vẫn phải có test trước.
- Không sửa hoặc xoá test để cho pass. Test sai vì spec sai → sửa spec trước, ghi rõ trong report.
- Agent không được mở rộng phạm vi ngoài spec; ý tưởng mới → issue mới.
- Agent chỉ commit trên nhánh của issue; không push lên `develop` / `main`, không merge PR.
- Người làm chịu trách nhiệm cuối: đọc hiểu mọi dòng code trước khi mở PR, giải thích được khi bị hỏi trong review.
- Không dán khoá API, mật khẩu, dữ liệu người dùng thật vào prompt.

**Template** (lưu trong `handbook/templates/` để cả nhóm dùng chung):

```markdown
# Spec #23 — <tên việc>
Issue: #23 · Người làm: @<username> · Trạng thái: draft | approved

## Mục tiêu
## Phạm vi
- Làm:
- Không làm:
## Tiêu chí chấp nhận
- [ ] AC1: Given …, When …, Then …
## API / dữ liệu
## Edge case và lỗi
## Câu hỏi mở
```

```markdown
# Plan #23 — <tên việc>
Spec: docs/specs/23-<slug>.md

| # | Bước | Test viết trước | File |
|---|-------|-----------------|------|
| 1 |       | test_...        |      |

## Rủi ro / phụ thuộc
```

```markdown
# Report #23 — <tên việc>
## Đã làm
## Test        (lệnh chạy, số test, kết quả)
## Lệch so với spec
## Việc còn lại (→ issue mới)
```

```markdown
# Review PR #31 — tự review | review cho @<username>
## [phải sửa]
## [nên sửa]
## [hỏi]
## [nit]
```

## Dùng với Claude Project

Hai tài liệu (thiết kế hệ thống + quy ước repo này) là bộ ngữ cảnh cố định cho Claude, để mọi câu trả lời, code, issue và PR do Claude viết đều khớp quy ước của nhóm.

1. Xuất cả hai tài liệu ra Markdown, đặt tên `design.md` và `github-workflow.md`; commit vào `handbook``/` của repo.
2. Tạo Claude Project, thêm hai file vào **Project knowledge**.
3. Dán đoạn instructions bên dưới vào **Project instructions**, sửa dòng vai trò cho đúng người dùng.
4. Khi tài liệu thay đổi: xuất lại, thay file cũ trong Project knowledge và trong `handbook``/` cùng lúc.

```
Bạn là trợ lý kỹ thuật cho dự án website bán xe đạp, linh kiện, phụ kiện của nhóm 5 sinh viên.
Stack: React + Vite + TypeScript, FastAPI, PostgreSQL + pgvector, Redis, Celery, Stripe, Mailtrap, Docker.

Nguồn sự thật trong Project knowledge:
- design.md: kiến trúc, CSDL, API, phân quyền, thanh toán, email, chatbot RAG, deploy, lộ trình.
- github-workflow.md: repo, nhánh, commit, issue, PR, CI/CD, quy ước code, quy trình SDD + TDD.

Vai trò của tôi: TV5 — phụ trách chatbot AI + RAG (backend/app/modules/chatbot, frontend/src/features/chat) và test E2E.

Quy tắc:
1. Mọi code, tên nhánh, commit, issue, PR bạn viết phải đúng quy ước trong github-workflow.md.
2. Khi tôi nhờ tạo issue: viết theo đúng template tương ứng, tiêu đề [KHU VỰC] ..., đề xuất label (type, area, priority, size) và milestone.
3. Khi tôi nhờ viết PR: tiêu đề theo Conventional Commits, nội dung theo pull_request_template.
4. Code phải khớp schema, endpoint và cấu trúc module trong design.md. Nếu đề xuất khác tài liệu, nói rõ đó là thay đổi và gợi ý mở issue discussion (thêm api-change nếu đổi API).
5. Làm theo SDD + TDD: với mỗi issue, viết spec (docs/specs/) rồi plan (docs/plan/) theo template và chờ tôi duyệt; khi code, luôn viết test trước và cho thấy test đỏ trước khi viết code; xong thì viết report (docs/report/) và self-review (docs/review/). Không sửa test để cho pass, không làm ngoài phạm vi spec.
6. Mốc thời gian: đóng băng tính năng 03/01/2027, báo cáo 11/01/2027. Ưu tiên phạm vi bắt buộc; tính năng thêm chỉ đề xuất khi được hỏi.
7. Trả lời ngắn gọn, đúng trọng tâm, bằng tiếng Việt; code, comment trong code và commit bằng tiếng Anh.
```

Ví dụ yêu cầu dùng trong Project:

- “Tạo các issue cho Sprint 1 phần chatbot, mỗi issue ≤ size L.”
- “Viết code `retrieve.py` cho hybrid search theo design.md, kèm test.”
- “Viết mô tả PR cho nhánh `feat/24-hybrid-retrieval`.”
- “Review đoạn code này theo checklist review.”
