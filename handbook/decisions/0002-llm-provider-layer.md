# 0002 — Lớp provider LLM theo config

- **Trạng thái:** accepted
- **Quyết định:** code chatbot chỉ phụ thuộc interface `LLMProvider`; đổi provider/model bằng biến môi trường, không sửa code.
- **Lý do:** free tier hay hết quota, giới hạn đổi thường xuyên; cần đổi nhanh giữa Gemini, Groq, Cerebras, OpenRouter… (GitHub Models đã ngừng từ 07/2026 nên không có preset)
- **Hệ quả:** đổi model embedding ⇒ phải embed lại toàn bộ `kb_chunks` (số chiều mỗi model khác nhau).

## Cấu trúc (`backend/app/modules/chatbot/llm/`)

| File | Vai trò |
|---|---|
| `types.py` | `Message`, `ToolSpec`, `ToolCall`, `ChatResponse`, `Usage` — kiểu chung, không phụ thuộc provider |
| `base.py` | `LLMProvider` (`chat(messages, tools)`, `embed(texts)`), `LLMError` |
| `openai_compat.py` | Adapter chuẩn OpenAI: OpenAI, Groq, Cerebras, OpenRouter, Jina, endpoint tự host |
| `gemini.py` | Adapter Gemini REST; chuyển JSON schema của tool sang dạng Gemini chấp nhận |
| `fallback.py` | `FallbackProvider`: chat sang provider dự phòng khi provider chính lỗi tạm thời |
| `fake.py` | Provider offline, xác định (mặc định cho dev/test, không cần key) |
| `factory.py` | `create_chat_provider(settings)`, `create_embedding_provider(settings)` |

## Dùng

```python
from app.core.config import get_settings
from app.modules.chatbot.llm import Message, ToolSpec, create_chat_provider

llm = create_chat_provider(get_settings())
tools = [ToolSpec(name="get_product_detail", description="...", parameters={...JSON schema...})]
res = await llm.chat([Message(role="user", content="Xe này còn hàng không?")], tools=tools)
for call in res.message.tool_calls:   # BE chạy tool rồi gửi lại Message(role="tool", tool_call_id=call.id, name=call.name, content=json)
    ...
```

Tool định nghĩa **một lần** bằng JSON schema; adapter tự chuyển sang format riêng.

## Config (`.env`)

| Biến | Ý nghĩa |
|---|---|
| `LLM_PROVIDER` | `fake`, `gemini`, `groq`, `cerebras`, `openrouter`, `openai`, `openai_compatible`. `jina` chỉ dùng cho `EMBED_PROVIDER` (không có chat) |
| `LLM_MODEL`, `LLM_API_KEY` | Bắt buộc với provider thật (riêng `openai_compatible` có thể bỏ trống key nếu endpoint không cần) |
| `LLM_BASE_URL` | Bỏ trống = URL mặc định của provider; bắt buộc với `openai_compatible` |
| `LLM_MAX_RETRIES` | Mặc định 2. Thử lại khi 429, 500/502/503/504, lỗi mạng; chờ 1s, 2s, 4s… hoặc theo header `Retry-After` (tối đa 30s) |
| `LLM_FALLBACK_PROVIDER/MODEL/BASE_URL/API_KEY` | Tuỳ chọn. Bỏ trống `PROVIDER` = không fallback. Khi chính vẫn lỗi tạm thời sau khi retry thì gửi lại cùng request cho provider này |
| `EMBED_PROVIDER/MODEL/BASE_URL/API_KEY` | Cụm riêng cho embedding. `EMBED_API_KEY` trống thì dùng `LLM_API_KEY` nếu hai provider giống nhau |
| `EMBED_DIMENSIONS` | Số nguyên > 0, mặc định 1024, phải khớp cột `kb_chunks.embedding`; adapter báo lỗi nếu model trả số chiều khác. Đổi số này ⇒ phải có migration đổi cột và embed lại |
| `EMBED_SEND_DIMENSIONS` | Mặc định `true`. Đặt `false` cho model không nhận tham số `dimensions` (vd `text-embedding-ada-002`) |

Ví dụ (Gemini chat + embed):

```env
LLM_PROVIDER=gemini
LLM_MODEL=<model flash>
LLM_API_KEY=...
EMBED_PROVIDER=gemini
EMBED_MODEL=gemini-embedding-001
EMBED_DIMENSIONS=1024
```

Chat chính Gemini, tự chuyển sang Groq khi hết quota:

```env
LLM_FALLBACK_PROVIDER=groq
LLM_FALLBACK_MODEL=openai/gpt-oss-120b
LLM_FALLBACK_API_KEY=...
```

## Lưu ý vận hành

- Embedding tự chia batch (Gemini 100, OpenAI-compatible 64 text/request) và kiểm tra đủ số vector trả về.
- Chỉ lỗi tạm thời (`LLMError.retryable`: 429, 5xx, mạng) mới retry/fallback; lỗi 4xx khác, Gemini chặn safety, body hỏng thì ném thẳng.
- **Embedding không bao giờ fallback**: vector của hai model khác nhau không so sánh được, trộn vào index sẽ làm hỏng kết quả tìm kiếm.
- Free tier Gemini có thể dùng prompt để cải thiện sản phẩm: không gửi dữ liệu khách thật.
- Mọi lỗi từ provider (HTTP, body không phải JSON, Gemini chặn vì safety) đều ném `LLMError`.
- `LLM_BASE_URL`/`EMBED_BASE_URL` do người vận hành đặt và API key được gửi tới đó: chỉ dùng `https://` cho endpoint ngoài máy/mạng nội bộ.
- Provider tự tạo `httpx.AsyncClient`; gọi `await provider.aclose()` khi tắt app (gắn vào lifespan khi module chat dùng provider).

## Lịch sử tool nhiều provider (issue #141)

- `ToolCall.thought_signature` là trường mờ do adapter sinh ra (hiện chỉ Gemini 3.x dùng). Vòng lặp tool phải gửi lại đúng các đối tượng `ToolCall` nhận từ `ToolCalls.calls`, không dựng lại.
- Mọi adapter phải chấp nhận lịch sử trung lập hợp lệ, kể cả bước tool do provider khác tạo; cách vá riêng của từng provider nằm trong adapter (Gemini: chữ ký giả, spec CHAT-096).
- `FallbackProvider` vẫn không giữ trạng thái: mỗi vòng tool thử provider chính trước.
- Đã cân nhắc và bỏ: chuyển bước tool thành văn bản (đưa dữ liệu tool vào role `user`), fallback dính theo lượt (cần trạng thái theo lượt), retry khi gặp 400 rồi chuyển văn bản (phải khớp chuỗi lỗi, tốn quota), lưu chữ ký vào DB (Gemini chỉ kiểm lượt hiện tại).

## Chưa làm (cố ý)

Circuit breaker (hiện mỗi request đều thử provider chính trước). Thêm khi pipeline chatbot cần.
