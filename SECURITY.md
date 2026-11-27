# NexusAI Security & Access Control Architecture

NexusAI enforces enterprise-grade security standards across authentication, authorization, query execution, and audit logging.

---

## 1. Authentication & Session Management

- **JSON Web Tokens (JWT)**: Cryptographically signed tokens utilizing the `HS256` algorithm with minimum 32-character secrets and 24-hour expiration windows.
- **Password Security**: Passwords are saved and verified using `bcryptjs` with salt work factors ($\ge 10$).
- **Session Protection**: No plain-text passwords stored; Authorization Bearer tokens are validated per-request.

---

## 2. Network & Transport Security Layer

- **HTTP Security Headers (Helmet)**: Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection`, and HSTS protections.
- **Cross-Origin Resource Sharing (CORS)**: Configured with restricted origins and explicit allowed headers (`Authorization`, `Content-Type`).
- **Per-IP Rate Limiting** (in-memory store; for multi-instance deployments, back it with a shared store such as Redis):
  - **Authentication Endpoints** (`/api/auth/*`): 30 requests per 15-minute window to defend against brute-force password guessing.
  - **AI Intelligence Endpoints** (`/api/ai/*`): 40 requests per 1-minute window to protect external model quotas and compute resources.
  - **General API Endpoints** (`/api/*`): 300 requests per minute with standard `RateLimit-*` headers.
- **Controlled Payload Limits**: Request bodies are capped at 25MB to prevent memory exhaustion / DoS attacks via oversized multipart payloads.

---

## 3. Role-Based Access Control (RBAC)

| Capability | Admin | Analyst | Manager |
| :--- | :---: | :---: | :---: |
| View Dashboards & KPIs | Yes | Yes | Yes |
| Run What-If Simulations | Yes | Yes | Yes |
| Export PDF Reports | Yes | Yes | Yes |
| Ingest Datasets (CSV/XLSX) | Yes | Yes | No |
| Run Raw SQL Queries | Yes | Yes | No |
| Connect Power BI Feeds | Yes | Yes | Yes |
| Manage User Accounts | Yes | No | No |
| Access Audit Trail Logs | Yes | No | No |

---

## 4. SQL Security & Injection Mitigation

User-submitted and AI-generated SQL is validated by `server/sqlSecurityService.ts` **before** it reaches the database. Validation parses the query into an Abstract Syntax Tree (AST) with `node-sql-parser` (PostgreSQL dialect) rather than matching keywords:

1. **Single read-only statement**: the query must parse as exactly one `SELECT` (including `WITH ... SELECT`). Any other statement type (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `CREATE`, ...) and any stacked statement (`SELECT 1; DROP ...`) is rejected, as is any query that fails to parse.
2. **Table allow-list**: every table referenced (joins, subqueries, unions and CTEs included) must be the active dataset view `uploaded_data` or a per-dataset table matching `dataset_<id>`. Application tables (`users`, `audit_logs`, `datasets`, ...) and other schemas (`pg_catalog`, `information_schema`) are rejected. CTE names defined inside the same query are permitted.
3. **`SELECT ... INTO` blocked**: in PostgreSQL this creates a table, so it is treated as a write.
4. **Function deny-list** (defense in depth): `pg_*` (e.g. `pg_read_file`, `pg_sleep`), `lo_*`, `dblink*`, `set_config`, `current_setting`, `*_to_xml` helpers, `txid_*`, `version`, `current_user`, `session_user`, `current_database` and `current_schema` are rejected.
5. **Row cap and timeout**: if the query has no `LIMIT`, one is appended (default 500 rows). Execution is raced against a timeout (default 5 seconds).
6. **Audit trail**: blocked, successful and failed executions are all recorded (`SQL_EXECUTE_BLOCKED`, `SQL_EXECUTE_SUCCESS`, `SQL_EXECUTE_FAILED`).

These checks are covered by automated tests in `tests/pipeline.test.ts`.

**Known limitation and recommended hardening:** validation happens in application code. For production, also run query execution under a dedicated read-only PostgreSQL role that has `SELECT` permission only on dataset tables. That moves the guarantee into the database itself, so a parser gap cannot expose application data.

---

## 5. Audit Trail Logging

Every security-sensitive operation generates an audit record (written append-only by the application; it is not enforced as immutable at the database level):
- `user_id`: Identity of the performing user.
- `action`: E.g., `SQL_EXECUTE_SUCCESS`, `SQL_EXECUTE_BLOCKED`, `SQL_EXECUTE_FAILED`.
- `query_text`: Exact SQL query processed.
- `status`: `SUCCESS` or `ERROR`.
- `duration_ms`: Duration of execution.
- `error_message`: Reason a query was blocked or failed.
- `created_at`: UTC timestamp of the operation.
