# Thiết kế hệ thống website bán xe đạp


## Tổng quan & phạm vi

Hệ thống là một website thương mại điện tử bán xe đạp, linh kiện và phụ kiện, gồm storefront cho khách hàng và trang quản trị cho admin. Kiến trúc chọn: **monolith module hoá** (React SPA + FastAPI + PostgreSQL), đủ đơn giản cho nhóm 5 người nhưng tách module rõ để chia việc song song.

**Bắt buộc (theo đề):**

- Phân quyền admin / user (RBAC)
- Đăng nhập email-mật khẩu + Google + Facebook (OAuth 2.0)
- Thanh toán Stripe (Checkout + webhook)
- Email qua Mailtrap (xác thực tài khoản, quên mật khẩu, xác nhận đơn)
- Chatbot AI có RAG (tư vấn sản phẩm, chính sách, tra cứu đơn)
- Deploy lên môi trường public có HTTPS

**Đề xuất thêm (ưu tiên từ trên xuống****; với hạn 11/1/2027 chỉ cam kết 3 mục đầu và dashboard admin, phần còn lại làm khi dư thời gian****):**

- Biến thể sản phẩm (size khung, màu) + tồn kho theo SKU
- Tìm kiếm, lọc theo loại xe / thương hiệu / giá / size; so sánh 2–3 xe
- Hướng dẫn chọn size theo chiều cao (cũng là tool của chatbot)
- Đánh giá sản phẩm (chỉ người đã mua), wishlist
- Mã giảm giá (coupon), sổ địa chỉ, theo dõi trạng thái đơn
- Dashboard admin: doanh thu, đơn theo trạng thái, top sản phẩm, cảnh báo hết hàng
- Thanh toán COD bên cạnh Stripe (tuỳ chọn)

Ngoài phạm vi: app mobile, đa ngôn ngữ, đa kho, tích hợp đơn vị vận chuyển thật.

## Tech stack

Chọn **PostgreSQL** thay vì MySQL vì có extension **pgvector**: lưu embedding cho RAG ngay trong DB chính, không cần thêm vector DB riêng. Ngoài ra JSONB hợp để lưu thông số kỹ thuật xe (mỗi loại xe một bộ thuộc tính khác nhau) và có full-text search sẵn.

| Tầng | Công nghệ | Ghi chú |
|---|---|---|
| Frontend | React 18 + Vite + TypeScript | SPA, build tĩnh |
| UI | Tailwind CSS + shadcn/ui | Component sẵn, dễ thống nhất giao diện |
| State / data | TanStack Query + Zustand | Query cho server state; Zustand cho auth, giỏ hàng tạm |
| Form | React Hook Form + Zod | Validate phía client |
| Router | React Router v7 | Route guard theo role |
| Backend | FastAPI + Pydantic v2 | Async, OpenAPI tự sinh cho FE |
| ORM / migration | SQLAlchemy 2.0 (async) + Alembic | Mọi thay đổi schema qua migration |
| Database | PostgreSQL 16 + pgvector | Dữ liệu nghiệp vụ + vector RAG |
| Cache / queue | Redis | Cache, rate limit, broker cho worker |
| Background job | Celery (hoặc ARQ) | Gửi email, index RAG, hết hạn đơn |
| OAuth | Authlib | Google OIDC + Facebook Login |
| Thanh toán | Stripe Checkout + Webhook | Test mode |
| Email | Mailtrap (Sandbox khi dev, Sending SMTP khi deploy) | Template Jinja2 |
| AI | LLM API (OpenAI / Gemini / Claude) + embedding đa ngôn ngữ | Bọc sau 1 interface để đổi provider |
| Lưu ảnh | Cloudinary (hoặc S3) | Resize, CDN miễn phí |
| Hạ tầng | Docker Compose, Nginx/Caddy, GitHub Actions | CI/CD |

Lưu ý Stripe: tài khoản Stripe không mở được cho doanh nghiệp Việt Nam, nhưng **test mode** đủ cho đồ án. Nếu vận hành thật cần thay bằng VNPay/MoMo — vì vậy module thanh toán nên có interface `PaymentProvider` chung.

## Kiến trúc tổng thể

FE là SPA tĩnh, chỉ nói chuyện với FastAPI; mọi khoá bí mật (Stripe, OAuth, LLM, Mailtrap) chỉ nằm ở backend. Việc chậm hoặc dễ lỗi (email, tạo embedding, huỷ đơn quá hạn) được API đẩy vào Redis cho worker xử lý.

Worker dùng chung code và DB với API (cùng image, khác lệnh chạy). Hai đường đi ngược chiều cần nhớ: Stripe gọi webhook vào `/api/payments/stripe/webhook`, và Google/Facebook redirect về `/api/auth/{provider}/callback`.

## Cấu trúc repo

Một monorepo, backend chia theo **module nghiệp vụ** (mỗi module có router – service – repository – schema riêng) để 5 người làm song song mà ít conflict.

```
bike-shop/
├── frontend/
│   └── src/
│       ├── api/            # axios client + hàm gọi API (sinh từ OpenAPI)
│       ├── components/     # UI dùng chung (shadcn)
│       ├── features/       # auth, catalog, cart, checkout, account, chat, admin
│       ├── layouts/        # StoreLayout, AdminLayout
│       ├── routes/         # định nghĩa route + ProtectedRoute/AdminRoute
│       ├── stores/         # zustand: authStore, cartStore
│       └── lib/            # utils, format tiền VND, zod schemas
├── backend/
│   ├── app/
│   │   ├── core/           # config, security (JWT, hash), deps, exceptions
│   │   ├── db/             # session, base model
│   │   ├── modules/
│   │   │   ├── auth/       # login, register, oauth, refresh
│   │   │   ├── users/
│   │   │   ├── catalog/    # category, brand, product, variant, image
│   │   │   ├── cart/
│   │   │   ├── orders/
│   │   │   ├── payments/   # PaymentProvider, stripe, webhook
│   │   │   ├── reviews/
│   │   │   ├── coupons/
│   │   │   ├── notifications/  # email service + templates
│   │   │   ├── chatbot/    # rag (ingest, retrieve), tools, llm client
│   │   │   └── admin/      # thống kê dashboard
│   │   ├── workers/        # celery tasks
│   │   └── main.py
│   ├── alembic/
│   └── tests/
├── infra/                  # nginx.conf, docker-compose.prod.yml
├── docker-compose.yml      # dev: db, redis, api, worker, fe
└── .github/workflows/
```

Quy ước: nhánh `main` (production) – `develop` – `feature/<tên>`; merge bằng Pull Request có ít nhất 1 người review và CI xanh.

## Thiết kế CSDL

24 bảng, chia 7 nhóm. Ba nguyên tắc: giá và tồn kho nằm ở **variant (SKU)** chứ không ở product; đơn hàng **snapshot** tên, giá, địa chỉ tại thời điểm mua; tiền lưu số nguyên VND (`BIGINT`).

| Nhóm | Bảng | Cột chính | Quan hệ / ràng buộc |
|---|---|---|---|
| Người dùng | `users` | id, email, password_hash (null nếu chỉ OAuth), full_name, phone, avatar_url, role (`admin`/`customer`), is_active, email_verified_at | email UNIQUE |
| Người dùng | `social_accounts` | user_id, provider (`google`/`facebook`), provider_user_id | UNIQUE(provider, provider_user_id); 1 user – n tài khoản MXH |
| Người dùng | `refresh_tokens` | user_id, token_hash, expires_at, revoked_at, user_agent | Hỗ trợ đăng xuất mọi thiết bị |
| Người dùng | `email_tokens` | user_id, type (`verify`/`reset`), token_hash, expires_at, used_at | Token dùng 1 lần |
| Người dùng | `addresses` | user_id, recipient, phone, line, ward, district, province, is_default | 1 user – n địa chỉ. **Chưa làm:** địa chỉ nhập ở bước checkout, lưu JSONB trên đơn (`ward` bắt buộc, `district` tuỳ chọn) |
| Danh mục | `categories` | parent_id, name, slug | Cây: Xe đạp › Road / MTB / Touring / Trẻ em / Điện; Linh kiện › Phanh / Líp…; Phụ kiện › Mũ / Đèn… |
| Danh mục | `brands` | name, slug, logo_url |  |
| Sản phẩm | `products` | category_id, brand_id, name, slug, type (`bike`/`part`/`accessory`), description, specs JSONB, min_price, avg_rating, is_active | GIN index trên specs + tsvector cho tìm kiếm |
| Sản phẩm | `product_variants` | product_id, sku, attributes JSONB (size, color), price, compare_at_price, stock, weight_g | sku UNIQUE; CHECK stock >= 0 |
| Sản phẩm | `product_images` | product_id, variant_id (null), url, sort_order |  |
| Mua hàng | `carts`, `cart_items` | user_id; cart_id, variant_id, quantity | 1 user – 1 giỏ; guest lưu localStorage, merge khi login |
| Mua hàng | `orders` | code, user_id, status, subtotal, discount, shipping_fee, total, coupon_id, shipping_address JSONB, payment_method, note, contact_email, expires_at | code UNIQUE (vd `BK2612-0042`); `contact_email` do khách nhập, dùng để gửi mail đơn; `expires_at` là hạn thanh toán; `coupon_id` → `coupons` ON DELETE RESTRICT |
| Mua hàng | `order_items` | order_id, variant_id, product_name, variant_label, unit_price, quantity | Snapshot |
| Mua hàng | `order_status_history` | order_id, from_status, to_status, changed_by, created_at | Timeline đơn cho khách + audit |
| Thanh toán | `payments` | order_id, provider, amount, currency, status (`pending`/`paid`/`cancelled`/`refunded`/`review`), idempotency_key, stripe_session_id, checkout_url, stripe_payment_intent_id, paid_at, refund_idempotency_key, stripe_refund_id, refunded_at, review_reason | order_id, stripe_session_id, stripe_payment_intent_id, stripe_refund_id đều UNIQUE: mỗi đơn đúng 1 dòng |
| Thanh toán | `stripe_events` | event_id, type, processed_at | event_id UNIQUE → chống xử lý webhook trùng |
| Khác | `coupons` | code, type (`percent`/`fixed`), value, min_order, max_uses, used_count, is_active, starts_at, expires_at | code UNIQUE, luôn chữ hoa; used_count = lượt đang giữ + đã dùng; is_active = false để tắt mã đã có đơn |
| Khác | `reviews` | product_id, user_id, order_item_id, rating 1–5, comment | UNIQUE(product_id, user_id); chỉ khi đã nhận hàng |
| Khác | `wishlists` | user_id, product_id | PK kép |
| AI | `kb_documents` | source_type (`product`/`faq`/`policy`/`guide`), source_id (chuỗi), is_active, title, content, content_hash, updated_at | Đổi hash → re-index |
| AI | `kb_chunks` | document_id, chunk_index, content, embedding `vector(1024)`, metadata JSONB | HNSW index (cosine) |
| AI | `chat_sessions`, `chat_messages` | user_id (null nếu guest); session_id, role, content, tool_calls JSONB, created_at | Lưu lịch sử + đánh giá chất lượng |

Trạng thái đơn: `pending_payment → paid → processing → shipping → delivered`; nhánh phụ `cancelled` (hết hạn thanh toán / khách huỷ) và `paid`/`processing → refunding → refunded` (hoàn tiền). Khách chỉ tự huỷ được đơn đang chờ thanh toán; đơn đã trả tiền muốn huỷ thì liên hệ cửa hàng để admin hoàn tiền. Mọi chuyển trạng thái đi qua 1 hàm `change_status()` để ghi history và gửi email.

## Xác thực & phân quyền

Dùng **JWT access token ngắn hạn + refresh token xoay vòng**. Access token (15 phút) gửi qua header `Authorization: Bearer`, FE giữ trong bộ nhớ; refresh token (7 ngày) nằm trong cookie `httpOnly; Secure; SameSite=Lax`, lưu dạng hash trong `refresh_tokens` để thu hồi được.

**Đăng ký / đăng nhập email:** mật khẩu hash bằng Argon2 (hoặc bcrypt) → gửi email xác thực qua Mailtrap → chỉ cho đặt hàng khi `email_verified_at` có giá trị (**tạm chưa áp dụng:** chưa chặn đặt hàng; khi đăng nhập bằng username, `users.email` có thể trống). Email khai lúc đăng ký chỉ được ghi vào `users.email` sau khi bấm liên kết (`POST /auth/verify-email`, hết hạn 24h, dùng một lần), nên không ai giữ được email của người khác bằng cách đăng ký trước.

**Google / Facebook login:**
- `POST /api/auth/google` nhận Google ID token; BE xác minh token, không tự động liên kết theo email, rồi cấp JWT access token nội bộ.
- `POST /api/auth/facebook` nhận Facebook access token từ FE; BE kiểm tra bằng Graph API `debug_token`, lấy hồ sơ từ `/me`, không tự động liên kết theo email, rồi cấp JWT access token nội bộ.
- Tài khoản mới được tạo với ID provider tương ứng; Facebook email là tùy chọn. Tài khoản hiện hữu chỉ được liên kết sau khi người dùng xác thực tài khoản đó.

Facebook có thể không trả email (người dùng đăng ký bằng SĐT); API vẫn tạo tài khoản dựa trên Facebook ID. Facebook App cần URL chính sách quyền riêng tư và URL xoá dữ liệu trước khi chuyển sang Live mode; cấu hình ứng dụng production cần HTTPS.

**Phân quyền (RBAC):** 2 role `customer` và `admin` (có thể thêm `staff` chỉ xử lý đơn). BE kiểm tra bằng dependency:

```python
from app.modules.auth.deps import require_role
from app.modules.auth.models import ADMIN_ROLE

AdminId = Annotated[str, Depends(require_role(ADMIN_ROLE))]  # users.id


@router.post("/admin/products")
async def create_product(admin_id: AdminId): ...
```

Role đọc từ `user_roles` ở mỗi request, không nằm trong JWT.

FE chỉ ẩn/hiện giao diện (`AdminRoute`); quyền thật luôn kiểm ở BE. Ngoài role còn kiểm **quyền sở hữu**: user chỉ xem được đơn, địa chỉ, chat của chính mình.

## Thanh toán Stripe

Dùng **Stripe Checkout (trang thanh toán do Stripe host)**: web không bao giờ chạm vào số thẻ, nên không phải lo PCI. Nguồn sự thật duy nhất về việc “đã trả tiền” là **webhook**, không phải trang redirect `success`.

1. Khách bấm “Đặt hàng” → `POST /api/orders/checkout` với giỏ hàng, địa chỉ, coupon.
2. BE **tính lại toàn bộ giá từ DB** (không tin giá FE gửi), kiểm tồn kho bằng `SELECT … FOR UPDATE`, giữ hàng (trừ stock), giữ một lượt coupon (`UPDATE` có điều kiện, cùng transaction), tạo order `pending_payment`, giữ hàng 35 phút (`orders.expires_at`).
3. BE tạo Checkout Session: `currency="vnd"` (VND là zero-decimal, gửi đúng số đồng), `metadata.order_id`, `expires_at` = 35 phút (Stripe đòi ít nhất 30 phút kể từ lúc tạo session, đặt sát 30 dễ bị từ chối), `success_url`, `cancel_url` → trả `url` cho FE redirect.
4. Stripe gọi `POST /api/payments/stripe/webhook`. BE xác minh chữ ký bằng `stripe.Webhook.construct_event(payload, sig_header, STRIPE_WEBHOOK_SECRET)`, ghi `event_id` vào `stripe_events` (trùng thì bỏ qua).
5. `checkout.session.completed` → order `paid`, cập nhật `payments`, xoá giỏ, đẩy job gửi email xác nhận.
6. `checkout.session.expired` → order `cancelled`, hoàn lại tồn kho và trả lượt coupon. Đơn đã trả tiền rồi hoàn tiền vẫn tính lượt.
7. Trang `success` của FE chỉ hiển thị và poll `GET /api/orders/{code}` tới khi trạng thái là `paid`.

Hoàn tiền: chỉ hoàn **toàn bộ**, chỉ từ đơn `paid` hoặc `processing`, và trả hàng về kho. Admin bấm “Refund” → BE gọi `stripe.Refund.create(payment_intent=…)` → order `refunding` → `refunded` khi Stripe xác nhận thành công (refund có thể `pending` trước khi `succeeded`/`failed`). Đơn đang giao hoặc đã giao thì đổi trả theo chính sách, xử lý ngoài hệ thống. Khi dev local, dùng `stripe listen --forward-to localhost:8000/api/payments/stripe/webhook` để nhận webhook; thẻ test `4242 4242 4242 4242`.

### Đơn cần người kiểm (`review`)

Gặp dữ liệu thanh toán không tự xử lý an toàn được, hệ thống đặt `payments.status = review`, ghi lý do vào `payments.review_reason` và chờ người:

| `review_reason` | Khi nào | Đơn đang ở | Xử lý |
|---|---|---|---|
| `amount_mismatch`, `currency_mismatch`, `order_mismatch` | session báo đã trả nhưng số tiền, tiền tệ hoặc mã đơn không khớp | `pending_payment` hoặc `cancelled` | Tìm giao dịch trên Dashboard theo mã đơn. Hoàn tiền trên Dashboard. Đơn còn `pending_payment` thì chạy lệnh A |
| `payment_status_mismatch` | session hoàn tất nhưng chưa trả tiền | `pending_payment` hoặc `cancelled` | Chờ hoặc kiểm trên Dashboard; chắc chắn không có tiền thì chạy lệnh A nếu đơn còn `pending_payment` |
| `paid_after_cancel` | tiền tới sau khi đơn đã huỷ, kho đã trả | `cancelled` | Hoàn tiền trên Dashboard, báo khách. Không khôi phục đơn |
| `refund_mismatch`, hoàn **toàn bộ** ngoài hệ thống | đơn chưa hoàn trong hệ thống | `paid`, `processing` | Bấm hoàn tiền trong trang admin: hệ thống nhận refund đã có, không hoàn lần hai |
| `refund_mismatch`, hoàn **một phần** | số tiền hoàn khác số đã trả | thường `paid`, `processing` | Vẫn giao hàng: để nguyên. Muốn huỷ hẳn: hoàn nốt trên Dashboard rồi chạy lệnh B, tự báo khách |
| `refund_failed_after_refunded` | Stripe báo thất bại sau khi đã báo thành công | `refunded`, kho đã trả | Khách **chưa nhận được tiền**: hoàn lại trên Dashboard hoặc chuyển khoản, báo khách |

Lưu ý:

- **Không sửa `orders.status` bằng SQL**: kho, lịch sử và lượt coupon sẽ lệch.
- Đơn `pending_payment` có `review` không tự hết: job bỏ qua, khách và admin huỷ đều nhận 409, và **khách không đặt được đơn mới** tới khi chạy lệnh A.
- Với đơn trả sai số liệu, `payments` không lưu `payment_intent`, nên webhook hoàn tiền chỉ ghi log “matches no payment”. Bình thường.

Lệnh A (huỷ đơn `pending_payment`, trả kho), chạy ở thư mục gốc repo trên VPS, thay `ORDER_ID` bằng `id` trong trang admin:

```bash
docker compose -f infra/docker-compose.prod.yml exec -T api python - <<'PY'
import asyncio

from app.db.session import SessionLocal
from app.modules.orders.service import OrderService

ORDER_ID = 0


async def main():
    async with SessionLocal() as s:
        print(await OrderService(s).cancel_order(ORDER_ID, changed_by=None))
        await s.commit()


asyncio.run(main())
PY
```

Lệnh B (ghi nhận đơn `paid`/`processing` đã hoàn tiền, trả kho); `re_...` là mã refund trên Dashboard:

```bash
docker compose -f infra/docker-compose.prod.yml exec -T api python - <<'PY'
import asyncio

from app.db.session import SessionLocal
from app.modules.orders.refund_service import RefundService
from app.modules.orders.service import OrderService

ORDER_ID = 0
REFUND_ID = "re_..."


async def main():
    async with SessionLocal() as s:
        orders = OrderService(s)
        print(await orders.change_status(ORDER_ID, ["paid", "processing"], "refunding", None))
        print(await RefundService(s).finish(ORDER_ID, REFUND_ID, None))
        await s.commit()


asyncio.run(main())
PY
```

In ra `True` là đã đổi; `False` là đơn không ở trạng thái phù hợp và không có gì đổi.

Khi deploy, `FRONTEND_URL` phải là địa chỉ thật của trang web: Stripe đưa khách về đó sau khi thanh toán. Nếu có khoá Stripe mà biến này còn trỏ `localhost`, API ghi một dòng cảnh báo lúc khởi động.

## Email (Mailtrap)

Email luôn gửi **bất đồng bộ qua worker** (Celery, thử lại tối đa 3 lần, cách nhau 30 giây, 2 phút, 8 phút) để request API không bị chậm hay lỗi theo SMTP. Template HTML viết bằng Jinja2 (tự escape), mỗi mail có thêm bản chữ thường.

`EmailService` (`app/modules/notifications/`) gửi qua SMTP của Mailtrap, cổng 2525, STARTTLS. Nó không biết gì về đơn hàng nên mail đặt lại mật khẩu dùng lại được. Chế độ chọn bằng `MAILTRAP_MODE`:

| `MAILTRAP_MODE` | Biến cần có | Mail tới đâu |
|---|---|---|
| `sandbox` (mặc định, dev/test) | `MAILTRAP_USERNAME`, `MAILTRAP_PASSWORD` | Inbox ảo của Mailtrap, khách không nhận |
| `sending` (cần tên miền đã xác minh) | `MAILTRAP_API_TOKEN`, `MAILTRAP_SENDER` | Hộp thư thật |

Thiếu cấu hình thì worker chỉ ghi cảnh báo rồi bỏ qua mail. Khoá trong Redis chống gửi trùng khi một job chạy hai lần. Lỗi mail không bao giờ làm đổi đơn hàng. Đơn huỷ khi chưa trả tiền không có mail.

Mọi mail kế thừa `templates/base.html` và `templates/base.txt`; mỗi mail bắt buộc tự điền chữ trên nút và câu "hãy bỏ qua thư". Mail xác thực được gửi một lần cho mỗi token. Job của nó chứa email và token, nên **không chạy worker ở mức log `debug` trên máy chủ thật**.

`POST /auth/register` gửi mail tới bất kỳ địa chỉ nào được gõ vào, nên có ba mức giới hạn (cửa sổ trượt trong Redis, Redis chết thì đếm trong tiến trình):

| Biến | Mặc định | Đếm theo | Vượt mức |
|---|---|---|---|
| `REGISTER_RATE_PER_HOUR` | 30 / giờ | IP của khách | 429 `rate_limited` kèm `Retry-After` |
| `REGISTER_EMAIL_PER_DAY` | 5 / 24 giờ | Địa chỉ nhận (Redis chỉ giữ mã băm) | 429 `rate_limited` kèm `Retry-After` |
| `VERIFICATION_MAIL_PER_DAY` | 120 / 24 giờ | Toàn shop | Vẫn tạo tài khoản (201), không gửi mail, ghi log cảnh báo |

Đăng ký không thành công thì không tính vào mức của địa chỉ nhận, nhưng vẫn tính vào mức IP. Mức toàn shop dùng chung hạn mức mail/ngày của gói Mailtrap với mail đơn hàng.

| Email | Kích hoạt | Nội dung chính |
|---|---|---|
| Xác thực tài khoản | Đăng ký bằng email | Link chứa token, hết hạn 24h, câu bỏ qua nếu không đăng ký |
| Đặt lại mật khẩu | `POST /auth/forgot-password` | Link chứa token, hết hạn 30 phút |
| Xác nhận đơn hàng | Webhook thanh toán thành công | Mã đơn, danh sách sản phẩm, tổng tiền, địa chỉ |
| Cập nhật trạng thái đơn | Admin chuyển `shipping` / `delivered` | Trạng thái mới + link theo dõi |
| Hoàn tiền | Admin refund | Số tiền, thời gian dự kiến |
| Nhắc giỏ hàng (tuỳ chọn) | Celery beat, giỏ bỏ quên > 24h | Sản phẩm còn trong giỏ |
| Cảnh báo hết hàng (cho admin) | stock < ngưỡng sau khi bán | SKU, tồn hiện tại |

Token trong link chỉ lưu dạng hash, dùng 1 lần. API `forgot-password` luôn trả cùng một thông báo dù email có tồn tại hay không, để tránh lộ danh sách tài khoản.

## Chatbot AI + RAG

> Chi tiết và yêu cầu nghiệm thu: [`chatbot-spec.md`](chatbot-spec.md). Khi hai tài liệu khác nhau thì spec chatbot thắng.

Chatbot kết hợp **RAG** (trả lời từ kiến thức của shop) và **tool calling** (tra dữ liệu sống: giá, tồn kho, đơn hàng). RAG cho nội dung văn bản; số liệu thay đổi liên tục thì lấy qua tool để không bị cũ.

**Nguồn tri thức:** mô tả + thông số sản phẩm; FAQ; chính sách bảo hành, đổi trả, vận chuyển; bảng size; bài hướng dẫn chọn xe (road vs MTB vs touring…). Admin quản lý FAQ/chính sách trong trang admin.

**Pipeline nạp dữ liệu (chạy trong worker):**

1. Khi product/FAQ được tạo hoặc sửa → đẩy job `reindex(source_type, source_id)`.
2. Ghép thành văn bản chuẩn (vd “Tên – Loại – Thương hiệu – Thông số – Mô tả”), tính `content_hash`; hash không đổi thì bỏ qua.
3. Chia chunk ~400–600 token, overlap ~50; mỗi sản phẩm thường chỉ 1–2 chunk.
4. Tạo embedding bằng model đa ngôn ngữ 1024 chiều (vd `bge-m3` chạy local, hoặc API embedding có tuỳ chọn số chiều) → lưu `kb_chunks` kèm metadata (category, brand, product_id; không có price vì giá là dữ liệu sống).

**Pipeline trả lời:**

1. FE gửi tin nhắn tới `POST /api/chat/sessions/{id}/messages`, nhận phản hồi dạng stream (SSE).
2. Retrieve **hybrid**: vector search (cosine, top 8) + full-text search của Postgres, gộp bằng Reciprocal Rank Fusion; không lọc metadata (lọc giá/loại/hãng nằm ở tool `search_products`).
3. Prompt = system prompt (vai trò tư vấn viên, chỉ dùng thông tin được cung cấp, không bịa giá) + các chunk + 8 tin nhắn gần nhất.
4. LLM có thể gọi tool; BE thực thi rồi trả kết quả cho LLM viết câu trả lời cuối.
5. Câu trả lời kèm **thẻ sản phẩm** (link, ảnh, giá) để khách bấm mua ngay.

| Tool | Đầu vào | Quyền |
|---|---|---|
| `search_products` | từ khoá, category, brand, giá min/max, size | Mọi người |
| `get_product_detail` | product_id | Mọi người — giá + tồn kho realtime |
| `recommend_frame_size` | chiều cao (cm), loại xe | Mọi người |
| `get_order_status` | mã đơn | Chỉ user đã đăng nhập, đúng chủ đơn |

An toàn và chi phí: rate limit 20 tin/phút mỗi session (Redis); từ chối câu hỏi ngoài phạm vi shop; tool chạy với quyền của user hiện tại (không bao giờ tin `user_id` do LLM sinh ra); giới hạn token đầu ra; nếu không tìm được thông tin thì nói rõ và gợi ý liên hệ hotline. Đánh giá: chuẩn bị bộ ~30 câu hỏi mẫu kèm đáp án đúng để chạy lại mỗi khi đổi prompt hoặc cách chunk.

## API endpoints

Tất cả dưới prefix `/api`, JSON, phân trang kiểu `?page=&size=`, lỗi theo dạng chung `{ "code": "…", "message": "…" }`. FE sinh client TypeScript từ `/api/openapi.json` (vd `openapi-typescript`) để hai bên luôn khớp kiểu.

| Module | Endpoint | Quyền |
|---|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Public |
| Auth | `POST /auth/verify-email`, `POST /auth/forgot-password`, `POST /auth/reset-password` | Public |
| Auth | `POST /auth/google` (Google ID token), `POST /auth/facebook` (Facebook access token) | Public |
| User | `GET/PATCH /me`, `PATCH /me/password`, `GET/POST/PATCH/DELETE /me/addresses` (chưa làm: chưa có sổ địa chỉ) | Customer |
| Catalog | `GET /categories`, `GET /brands` | Public |
| Catalog | `GET /products?q=&category=&brand=&min_price=&max_price=&frame_size=&sort=&page=&page_size=` → `{ items, page, page_size, total }`, `GET /products/{slug}` | Public |
| Catalog | `GET /products/{id}/reviews`, `POST /products/{id}/reviews` | Public / Customer |
| Cart | `GET /cart`, `POST /cart/items`, `PATCH /cart/items/{id}`, `DELETE /cart/items/{id}`, `POST /cart/merge`. Mọi thao tác ghi trả 200 kèm giỏ mới (dạng như `GET /cart`); riêng `DELETE` cũng trả 200 kèm giỏ, không phải 204, để FE khỏi gọi lại `GET` | Customer |
| Order | `POST /coupons/validate`, `POST /orders/quote` (xem trước phí ship và tổng tiền), `POST /orders/checkout`, `GET /orders`, `GET /orders/{code}`, `POST /orders/{code}/cancel` | Customer |
| Payment | `POST /payments/stripe/webhook` | Stripe (xác minh chữ ký) |
| Wishlist | `GET /wishlist`, `POST/DELETE /wishlist/{product_id}` | Customer |
| Chat | `POST /chat/sessions`, `POST /chat/sessions/{id}/messages` (SSE), `GET /chat/sessions/{id}` | Public (rate limit) |
| Admin | `CRUD /admin/products`, `/admin/variants`, `/admin/categories`, `/admin/brands`, `POST /admin/uploads`, `PUT /admin/products/{id}/images` | Admin |
| Admin | `GET /admin/orders?q=&status=&date_from=&date_to=`, `GET /admin/orders/{id}`, `PATCH /admin/orders/{id}/status`, `POST /admin/orders/{id}/refund` | Admin |
| Admin | `GET/PATCH /admin/users` (khoá tài khoản, đổi role), `CRUD /admin/coupons`, `CRUD /admin/kb-documents` | Admin |
| Admin | `GET /admin/stats?from=&to=` (doanh thu, số đơn, top sản phẩm, hết hàng) | Admin |

## Deploy & DevOps

Mọi service đều chạy bằng Docker, nên dev và production dùng cùng image. Có 2 phương án deploy; khuyến nghị **A** vì đủ mọi thành phần (worker, Redis) và học được nhiều nhất.

|  | A. 1 VPS + Docker Compose | B. PaaS miễn phí / rẻ |
|---|---|---|
| Frontend | Nginx/Caddy serve file build | Vercel hoặc Netlify |
| Backend + worker | Container `api`, `worker` | Render / Railway |
| Database | Container Postgres (image `pgvector/pgvector:pg16`) + backup hằng ngày | Neon hoặc Supabase (có pgvector) |
| Redis | Container | Upstash |
| HTTPS | Caddy tự lấy chứng chỉ Let’s Encrypt | Có sẵn |
| Ưu / nhược | Toàn quyền, chi phí cố định; phải tự quản trị server | Ít công sức; free tier hay “ngủ”, cold start chậm |

Cần 1 tên miền (hoặc subdomain miễn phí) vì OAuth redirect URI, Stripe webhook và xác minh domain Mailtrap đều cần URL HTTPS cố định. Phương án A: Caddy làm reverse proxy, `/` → frontend, `/api` → FastAPI (cùng domain nên cookie refresh và CORS đơn giản).

**CI/CD (GitHub Actions):**

1. Mọi Pull Request: lint (ruff, eslint), type-check (mypy tuỳ chọn, tsc), test (pytest với Postgres service container, vitest).
2. Merge vào `main`: build image → push GitHub Container Registry → SSH vào VPS chạy `docker compose pull && docker compose up -d` → `alembic upgrade head`.
3. Healthcheck `GET /api/health`; lỗi thì quay về tag image trước.

**Biến môi trường** (`.env`, không commit; trên GitHub dùng Secrets): `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID/SECRET`, `FACEBOOK_APP_ID/SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `MAILTRAP_*`, `LLM_API_KEY`, `CLOUDINARY_URL`, `FRONTEND_URL`. Commit file `.env.example` để cả nhóm biết cần biến nào.

Theo dõi: Sentry (bản miễn phí) cho lỗi FE + BE; log JSON từ container.

## Bảo mật, hiệu năng, testing

**Bảo mật**

- Giá, giảm giá, phí ship luôn tính ở BE; webhook Stripe bắt buộc xác minh chữ ký.
- Rate limit (Redis) cho register, login, forgot-password, chat: chặn dò mật khẩu và spam LLM.
- CORS chỉ cho domain FE; cookie refresh `httpOnly` + `Secure`; access token không lưu localStorage.
- Upload ảnh: kiểm MIME + kích thước (≤ 5 MB), đẩy thẳng lên Cloudinary, không lưu trên server.
- ORM + Pydantic chặn SQL injection và dữ liệu sai kiểu; React tự escape chống XSS (không dùng `dangerouslySetInnerHTML` cho nội dung người dùng/LLM).
- Khoá bí mật chỉ nằm trong biến môi trường; admin đầu tiên tạo bằng script seed, không có API tự nâng quyền.

**Hiệu năng**

- Index: `products(slug)`, `products(category_id, is_active)`, GIN trên `specs` và tsvector, `orders(user_id, created_at)`, HNSW trên `kb_chunks.embedding`.
- Cache Redis cho danh mục, thương hiệu, trang chủ (TTL 5 phút, xoá khi admin sửa).
- Tránh N+1 bằng `selectinload`; phân trang mọi danh sách; ảnh qua CDN Cloudinary kèm resize theo kích thước hiển thị.
- FE: lazy-load route admin và widget chat, TanStack Query cache dữ liệu catalog.

**Testing**

- BE: pytest + httpx `AsyncClient`, DB test riêng; bắt buộc test cho auth, RBAC, tính tiền đơn, webhook (dùng payload mẫu), trừ/hoàn tồn kho.
- FE: Vitest + React Testing Library cho form, giỏ hàng, route guard.
- E2E (tuỳ chọn): Playwright cho luồng đăng ký → thêm giỏ → thanh toán bằng thẻ test.
- Chatbot: bộ câu hỏi mẫu ở phần RAG, chấm thủ công hoặc bằng script.

## Phân công & lộ trình

Chia theo **module dọc** để mỗi người sở hữu trọn một mảng, giao tiếp với nhau qua hợp đồng API (OpenAPI) chốt ở Sprint 0. Hạn báo cáo là 11/1/2027, còn 4 tuần tính từ 14/12/2026: mỗi tuần là 1 sprint, đóng băng tính năng ngày 3/1 và chừa 9–10/1 làm dự phòng. Tuần 3 có nghỉ Tết dương lịch 1/1 nên deploy phải xong trước 31/12. Cả 5 người làm song song ngay từ tuần 1: FE dùng dữ liệu giả theo hợp đồng API trong lúc chờ BE, TV5 nạp RAG từ dữ liệu seed.

| Thành viên | Vai trò | Phụ trách chính |
|---|---|---|
| TV1 | Tech lead + BE nền tảng | Kiến trúc, auth/OAuth/RBAC, CI/CD, deploy, review PR |
| TV2 | BE thương mại | Catalog, giỏ hàng, đơn hàng, Stripe, coupon, tồn kho, mail đơn hàng, mail xác thực |
| TV3 | FE storefront | Trang chủ, danh sách/lọc, chi tiết, giỏ, checkout, tài khoản |
| TV4 | FE admin + email | Dashboard, CRUD sản phẩm, quản lý đơn/user, template email + worker (trừ mail đơn hàng và mail xác thực) |
| TV5 — @Hoang Nguyen | AI + QA | Pipeline RAG, tool calling, API + widget chat, test E2E |

Mỗi sprint kết thúc bằng 1 bản chạy được trên nhánh `develop`; từ 31/12 mọi tính năng phải chạy trên môi trường deploy, không chỉ local.
