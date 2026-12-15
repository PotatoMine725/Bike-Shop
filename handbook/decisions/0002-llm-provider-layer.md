# 0002 — Lớp provider LLM theo config

- **Trạng thái:** accepted
- **Quyết định:** code chatbot chỉ phụ thuộc interface `LLMProvider`; đổi provider/model bằng biến môi trường, không sửa code.
- **Lý do:** free tier hay hết quota, giới hạn đổi thường xuyên; cần đổi nhanh giữa Gemini, Groq, Cerebras, GitHub Models, OpenRouter…
- **Hệ quả:** đổi model embedding ⇒ phải embed lại toàn bộ `kb_chunks` (số chiều mỗi model khác nhau).

## Cấu trúc (`backend/app/modules/chatbot/llm/`)

| File | Vai trò |
|---|---|
| `types.py` | `Message`, `ToolSpec`, `ToolCall`, `ChatResponse`, `Usage` — kiểu chung, không phụ thuộc provider |
| `base.py` | `LLMProvider` (`chat(messages, tools)`, `embed(texts)`), `LLMError` |
| `openai_compat.py` | Adapter chuẩn OpenAI: OpenAI, Groq, Cerebras, OpenRouter, GitHub Models, Jina, endpoint tự host |
| `gemini.py` | Adapter Gemini REST; chuyển JSON schema của tool sang dạng Gemini chấp nhận |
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
| `LLM_PROVIDER` | `fake`, `gemini`, `groq`, `cerebras`, `openrouter`, `github`, `openai`, `openai_compatible`. `jina` chỉ dùng cho `EMBED_PROVIDER` (không có chat) |
| `LLM_MODEL`, `LLM_API_KEY` | Bắt buộc với provider thật (riêng `openai_compatible` có thể bỏ trống key nếu endpoint không cần) |
| `LLM_BASE_URL` | Bỏ trống = URL mặc định của provider; bắt buộc với `openai_compatible` |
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

Dự phòng khi hết quota: đổi `LLM_PROVIDER=groq`, `LLM_MODEL=<model Groq>`, `LLM_API_KEY=<key Groq>`.

## Lưu ý vận hành

- Embedding tự chia batch (Gemini 100, OpenAI-compatible 64 text/request) và kiểm tra đủ số vector trả về.
- Mọi lỗi từ provider (HTTP, body không phải JSON, Gemini chặn vì safety) đều ném `LLMError`.
- `LLM_BASE_URL`/`EMBED_BASE_URL` do người vận hành đặt và API key được gửi tới đó: chỉ dùng `https://` cho endpoint ngoài máy/mạng nội bộ.
- Provider tự tạo `httpx.AsyncClient`; gọi `await provider.aclose()` khi tắt app (gắn vào lifespan khi module chat dùng provider).

## Chưa làm (cố ý)

Retry/backoff khi 429, streaming (SSE), tự động fallback giữa provider. Thêm khi pipeline chatbot cần.
