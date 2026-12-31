# IDOT-Agent — Security & Safety Model

## Hard Guarantees (Non-Negotiable)

| Control | Enforcement Layers |
| --- | --- |
| No raw PII sent to external AI | Local Tesseract OCR + local bounding-box Canvas redaction + client transmission gate + **backend second-pass privacy gate** |
| Zero exposed API keys | `GEMINI_API_KEY` exists strictly in backend `process.env`; never referenced in `apps/frontend` or `apps/extension` |
| Explicit user consent before AI calls | Zod enforces `aiTransmissionApproved: true` literal; UI requires reviewing redacted image & SHA-256 hash |
| No automated payments / purchases | Blocked by `@idot-agent/shared/safetyPolicy.ts`, backend `agentPlanner.ts`, and extension `safety.ts` |
| No password / OTP / CVV / SSN entry | Blocked by selector rules, autocomplete attribute checks, and keyword regexes |
| No CAPTCHA bypass | Detected via DOM selectors (`recaptcha`, `hcaptcha`, `turnstile`) and OCR text patterns; halts pipeline immediately |
| User data isolation | All task, settings, audit, and extension queries scope strictly by authenticated `req.userId` |
| Defense-in-depth HTTP hardening | `helmet`, strict CORS, MongoDB operator sanitization (`$`, `__proto__`), request size limits, JWT auth, per-route rate limiting |

## Password & Token Hygiene
- Passwords are hashed using `bcryptjs` with cost factor **12** and excluded from default Mongoose projections (`select: false`).
- Password policy enforces ≥ 8 characters with uppercase, lowercase, and numeric characters.
- Production mode rejects startup if `JWT_SECRET` is missing.
