# IDOT-Agent — REST API Reference

Base URL: `http://localhost:5000/api` (development) or `https://<your-render-service>.onrender.com/api` (production).

All protected endpoints require header:
```http
Authorization: Bearer <jwt_token>
```

Standard response envelope:
```json
{
  "success": true,
  "data": {},
  "requestId": "uuid"
}
```

---

## Health & Diagnostics

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns DB connection state, `geminiConfigured`, `geminiModel`, and `missingConfig`. Returns `503` if MongoDB is disconnected. |

## Authentication

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Public | Create user account (bcrypt cost 12), initialize default `PrivacySettings`, return JWT. |
| `POST` | `/auth/login` | Public | Authenticate email + password, return JWT and user DTO. |
| `GET` | `/auth/me` | JWT | Return authenticated user profile. |
| `POST` | `/auth/logout` | Public | Stateless logout acknowledgment. |

## Users

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `PATCH` | `/users/profile` | JWT | Update `name` and `organization`. |
| `POST` | `/users/change-password` | JWT | Verify current password and hash new strong password. |

## Privacy & Audit Trail

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/privacy/settings` | JWT | Fetch user's PII category toggles, mask style, padding, approval gates, and blocked domains. |
| `PUT` | `/privacy/settings` | JWT | Update privacy policy and record an audit event. |
| `GET` | `/privacy/audit-logs?limit=50&severity=info` | JWT | List immutable security and privacy audit log events. |

## Tasks & Execution Lifecycle

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/tasks` | JWT | Persist a new task and screen it through the server privacy gate (no AI call yet). |
| `GET` | `/tasks?page=1&limit=20&status=all&search=` | JWT | Paginated task history scoped strictly to the authenticated user. |
| `GET` | `/tasks/:id` | JWT | Fetch single task details, steps, and optional stored redacted screenshot. |
| `POST` | `/tasks/:id/cancel` | JWT | Cancel task and abort any in-flight Gemini Vision HTTP request. |
| `POST` | `/tasks/:id/approve-step` | JWT | Approve or decline a consequential step. Rejects forbidden steps with `403`. |
| `POST` | `/tasks/:id/verify-step` | JWT | Record execution outcome (`completed`, `failed`, `skipped`, `blocked`), notes, and duration. |
| `DELETE` | `/tasks/:id` | JWT | Delete a task owned by the current user. |

## AI Vision & Privacy Engine

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/agent/status` | Public | Returns `{ geminiConfigured, geminiModel }`. |
| `POST` | `/agent/scan-pii` | JWT | Stateless PII scan returning masked previews & redacted text (never raw values). |
| `POST` | `/agent/analyze` | JWT | **Requires `aiTransmissionApproved: true`**. Runs second-pass privacy gate, calls Gemini Vision securely, enforces safety guardrails on steps. Returns `403` on unredacted PII / CAPTCHA / blocked domain, `503` if `GEMINI_API_KEY` is missing. |

## Analytics & Chrome Extension

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/analytics/dashboard` | JWT | Real MongoDB aggregations: totals, PII counts, blocked transmissions, 7-day trend, category breakdown, recent tasks. |
| `POST` | `/extension/heartbeat` | JWT | Sync MV3 extension version, active tab metadata, and capture permission state. |
| `GET` | `/extension/status` | JWT | Retrieve latest extension session state (`connected` within 5 minutes). |
