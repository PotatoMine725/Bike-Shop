# Bike Shop

Website thương mại điện tử bán xe đạp, linh kiện và phụ kiện. React + Vite + TypeScript (frontend), FastAPI + PostgreSQL/pgvector + Redis + Celery (backend).

## Yêu cầu

- Docker + Docker Compose
- Node 22+ (vitest/jsdom bản mới yêu cầu Node ≥ 22; tài liệu thiết kế ghi Node 20+)
- Python 3.12+

## Chạy local

```bash
cp .env.example .env
docker compose up -d
```

- Frontend: http://localhost:5173
- API: http://localhost:8000 (docs: `/api/docs`, health: `/api/health`)

Chạy riêng từng phần (không Docker):

```bash
# backend
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
uvicorn app.main:app --reload
pytest -q && ruff check . && ruff format --check .

# frontend
cd frontend && npm ci
npm run dev
npm run lint && npm run typecheck && npm run test -- --run
```

Sau khi clone, chạy một lần: `pip install pre-commit && pre-commit install`.
Thư mục làm việc cá nhân (đã gitignore): `mkdir -p docs/{specs,plan,report,review}`.

## Tạo admin đầu tiên

Chưa có — sẽ thêm script seed (`backend/scripts/create_admin.py`) khi module `auth` xong. Không có API tự nâng quyền.

## Cấu trúc

```
backend/    FastAPI, module hoá theo nghiệp vụ (app/modules/*)
frontend/   React + Vite + TS (src/features/*)
infra/      Caddyfile, docker-compose.prod.yml, backup.sh
handbook/   Tài liệu chung: design.md, github-workflow.md, decisions/, templates/
.github/    CI (backend, frontend, deploy), issue/PR templates, CODEOWNERS
```

## Tài liệu

- [Thiết kế hệ thống](handbook/design.md)
- [Quy ước repo và quy trình GitHub](handbook/github-workflow.md)

Quy tắc: không có issue thì không có nhánh, không có PR thì không có merge. Nhánh `<loại>/<số-issue>-<mô-tả>` tách từ `develop`; commit theo Conventional Commits.
