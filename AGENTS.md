# AGENTS.md

Hướng dẫn cho AI agent (Claude Code, Cursor, Copilot...) làm việc trong repo này. Đây là nguồn duy nhất; `CLAUDE.md` chỉ trỏ về đây.

## Dự án

Website bán xe đạp, linh kiện, phụ kiện. Monorepo, nhóm 5 người (TV1–TV5, phân công ở `handbook/design.md`).

- `backend/`: FastAPI, Python 3.12, SQLAlchemy async + Alembic, PostgreSQL + pgvector, Redis, Celery. Mỗi module trong `app/modules/*` gồm `router.py` → `service.py` → `repository.py`, `schemas.py`, `models.py`; router không truy vấn DB trực tiếp.
- `frontend/`: React 18 + Vite + TypeScript strict, TanStack Query, Tailwind. Mỗi feature trong `src/features/*`; gọi API qua hook, không gọi trong component.
- `infra/`: Caddy, compose production, backup. `handbook/`: thiết kế và quy ước.

Đọc trước khi làm: `handbook/design.md` (kiến trúc, DB, API) và `handbook/github-workflow.md` (nhánh, commit, PR, quy trình SDD + TDD). Khác tài liệu thiết kế thì mở issue `discussion` trước, chưa code.

## Lệnh

Chạy đúng như CI (`.github/workflows/`).

```bash
# backend (cd backend)
pip install -r requirements.txt -r requirements-dev.txt
ruff check . && ruff format --check .
alembic upgrade head
pytest -q            # cần Postgres+pgvector và Redis; xem env bên dưới

# frontend (cd frontend)
npm ci
npm run lint && npm run typecheck && npm run test -- --run && npm run build
```

Env cho test backend: `DATABASE_URL=postgresql+asyncpg://test:test@localhost:5432/test`, `REDIS_URL=redis://localhost:6379/0`, `JWT_SECRET=ci-only-secret`, `LLM_PROVIDER=fake` (test không gọi LLM thật). Chạy cả stack: `cp .env.example .env && docker compose up -d`.

## Quy ước

- Nhánh `<loại>/<số-issue>-<mô-tả>` tách từ `develop`; PR vào `develop`, squash. Không có issue thì không có nhánh.
- Commit và tiêu đề PR theo Conventional Commits, tiếng Anh (`feat(chat): add hybrid retrieval`). Chi tiết: `handbook/github-workflow.md`.
- Code, comment, commit: tiếng Anh. Text giao diện: tiếng Việt, gom ở `frontend/src/lib/messages.ts`.
- API: JSON `snake_case`, tiền là số nguyên VND, thời gian ISO 8601 có múi giờ. Đổi API phá vỡ tương thích cần issue `api-change` được duyệt.
- Mỗi PR đổi model có đúng một migration Alembic (autogenerate rồi đọc lại).
- Quy trình: spec → plan → TDD (test đỏ trước, không sửa/xoá test để cho pass). Tài liệu trung gian ở `docs/` (gitignore, không commit).

## Việc agent không được làm

- Push lên `develop`/`main`, merge PR, hoặc làm ngoài phạm vi issue (ý tưởng mới → issue mới).
- Commit secret, file `.env`, thư mục `docs/`, hay dán khoá/dữ liệu người dùng thật vào prompt.

## Quy định: kiểm tra tự động, không kiểm thủ công

Cái gì máy kiểm được thì đưa vào lint, test, pre-commit hoặc CI. Agent không tự đọc code để kiểm tay, và không ghi vào checklist hay tài liệu những điều máy kiểm được.

- Trước khi push, chạy các lệnh ở mục "Lệnh". Đó là toàn bộ phần kiểm tra mà máy làm được; đừng soi lại style, import, kiểu dữ liệu, tên file bằng mắt.
- Gặp quy ước đang phải kiểm tay (ví dụ định dạng tiêu đề PR, `print`/`console.log` sót, nhiều head Alembic, `.env.example` thiếu biến) thì thêm rule vào `ruff`/`eslint`/`.pre-commit-config.yaml`/workflow trong một PR riêng, thay vì ghi thêm vào checklist.
- Thêm quy ước mới vào tài liệu thì thêm luôn cơ chế kiểm tự động đi kèm nếu có thể.
- Con người và agent chỉ review thứ máy không kiểm được: thiết kế, đúng nghiệp vụ, bảo mật, tên gọi dễ hiểu.
