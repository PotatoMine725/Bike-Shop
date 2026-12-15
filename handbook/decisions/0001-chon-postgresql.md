# 0001 — Chọn PostgreSQL (+ pgvector)

- **Trạng thái:** accepted
- **Quyết định:** dùng PostgreSQL 16 thay vì MySQL.
- **Lý do:** extension `pgvector` lưu embedding cho RAG ngay trong DB chính (không cần vector DB riêng); JSONB hợp với thông số kỹ thuật xe; có full-text search sẵn.
- **Hệ quả:** image dev/CI/prod là `pgvector/pgvector:pg16`.

Nguồn: [design.md](../design.md).
