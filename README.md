# Bike Shop

Website thương mại điện tử bán xe đạp, linh kiện và phụ kiện. React + Vite + TypeScript (frontend), FastAPI + PostgreSQL/pgvector + Redis + Celery (backend).

## Yêu cầu

- Docker + Docker Compose
- Node 22+
- Python 3.12+

## Chạy local

```bash
cp .env.example .env
docker compose up -d
```

- Frontend: http://localhost:5173
- API: http://localhost:8000 (docs: `/docs`, health: `/api/health`)

## Google Login (local)

1. In Google Cloud Console, create an OAuth Client ID of type **Web application** and add `http://localhost:5173` to **Authorized JavaScript origins**.
2. Set `GOOGLE_CLIENT_ID` in the root `.env`. The same public ID is passed to the frontend by Docker Compose and used by FastAPI to verify ID-token audience.
3. When running Vite directly in PowerShell, set the frontend variable before starting it:

	```powershell
	$env:VITE_GOOGLE_CLIENT_ID = "your-google-client-id"
	npm run dev
	```

Google Identity Services sends an ID token to `POST /api/auth/google`; FastAPI verifies it and returns the Bike Shop JWT. The ID-token flow does not use `GOOGLE_CLIENT_SECRET`; never expose that secret to the frontend.

## Facebook Login (local)

1. Configure Facebook Login for your app in Meta for Developers and add `http://localhost:5173` to its allowed JavaScript SDK domains.
2. Set `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` in the root `.env`. Docker Compose passes only the public App ID to the frontend; the App Secret stays on the backend.
3. If running Vite directly in PowerShell, pass the public App ID to the frontend:

	```powershell
	$env:VITE_FACEBOOK_APP_ID = "your-facebook-app-id"
	npm run dev
	```

The Facebook JS SDK returns an access token to the frontend, which sends it to `POST /api/auth/facebook`. FastAPI validates it with Facebook Graph API and returns the Bike Shop JWT. For production deployments, set the GitHub Actions repository variable `FACEBOOK_APP_ID` so the frontend image build can include the public App ID. Never expose `FACEBOOK_APP_SECRET` to the frontend.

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

## Dựng VPS mới

Cần VM Ubuntu 24.04 (2 vCPU, 4 GB RAM), IP tĩnh, cổng 22/80/443 mở ở firewall của nhà cung cấp, và bản ghi DNS `A` của domain trỏ về IP đó.

```bash
# trên VM, đăng nhập bằng user SSH sẽ dùng để deploy
curl -fsSLO https://raw.githubusercontent.com/potatomine725/bike-shop/main/infra/bootstrap-vps.sh
SITE_ADDRESS=shop.example.com bash bootstrap-vps.sh
```

Script cài Docker, clone repo vào `~/bike-shop`, sinh `.env` (mật khẩu DB và JWT ngẫu nhiên, không ghi đè nếu đã có), bật firewall `ufw` và cron backup 03:00. Chạy lại được. Nếu image GHCR để private, thêm `GHCR_USER` và `GHCR_TOKEN` (PAT `read:packages`) khi chạy.

Sau đó:
1. Điền khoá OAuth, Stripe, Mailtrap, LLM, Cloudinary vào `~/bike-shop/.env`.
2. Thêm GitHub Secrets `VPS_HOST` (domain), `VPS_USER`, `VPS_SSH_KEY` và biến `FACEBOOK_APP_ID`.
3. Merge vào `main`: `deploy.yml` build image, chạy migration, bật stack và kiểm tra `/api/health`.
4. Tạo admin đầu tiên (mục dưới).

## Tạo admin đầu tiên

Chạy một lần, sau khi migration đã chạy. Lệnh sẽ hỏi mật khẩu hai lần và không hiện chữ.

Local:

```bash
docker compose exec api alembic upgrade head
docker compose exec api python -m app.modules.auth.create_admin --username ten-dang-nhap
```

Trên server, ở thư mục `~/bike-shop` (deploy đã tự chạy migration):

```bash
docker compose -f infra/docker-compose.prod.yml exec api python -m app.modules.auth.create_admin --username ten-dang-nhap
```

- Mật khẩu: 8–72 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt.
- Chạy lại với cùng tên thì không đổi gì, kể cả mật khẩu. Đã có admin khác, hoặc tên đã thuộc về một khách, thì lệnh từ chối.
- Đăng nhập bằng tên đăng nhập này. Tài khoản không có email nên không dùng được "quên mật khẩu"; đổi mật khẩu ở trang tài khoản.
- Không có API tự nâng quyền.

## Cấu trúc

```
backend/    FastAPI, module hoá theo nghiệp vụ (app/modules/*)
frontend/   React + Vite + TS (src/features/*)
infra/      Caddyfile, docker-compose.prod.yml, bootstrap-vps.sh, backup.sh
handbook/   Tài liệu chung: design.md, github-workflow.md, decisions/, templates/
.github/    CI (backend, frontend, deploy), issue/PR templates, CODEOWNERS
```

## Tài liệu

- [Thiết kế hệ thống](handbook/design.md)
- [Quy ước repo và quy trình GitHub](handbook/github-workflow.md)

Quy tắc: không có issue thì không có nhánh, không có PR thì không có merge. Nhánh `<loại>/<số-issue>-<mô-tả>` tách từ `develop`; commit theo Conventional Commits.
