# IDOT-Agent — Privacy-Preserving Browser-Based Vision Agent

**IDOT-Agent** is a production-oriented AI browser vision platform that enables visual understanding and safe browser automation **without leaking personally identifiable information (PII)**.

Every captured screenshot runs through **local Tesseract.js OCR**, **deterministic local PII detection**, and **permanent HTML5 Canvas pixel redaction** directly in the user's browser. A **second-pass server-side privacy gate** verifies zero residual PII before any approved payload ever reaches **Google Gemini Vision API**.

---

## Core Capabilities

1. **Local Screen Understanding** — In-browser Tesseract.js OCR with word-level bounding boxes and DOM context extraction via Chrome Extension Manifest V3.
2. **Local PII Detection & Redaction** — Detects emails, phone numbers, Luhn-verified payment cards, SSNs, API keys/JWTs, Bearer tokens, IPv4 addresses, IBANs, DOBs, national IDs, credentials/OTP/CVV, and street addresses; masks exact bounding boxes using blackout, pixelation, or heavy blur.
3. **Privacy-First Data Transmission** — Explicit user approval modal with redacted image preview, category summary, and SHA-256 digest — backed by a strict second-pass server gate that blocks unredacted PII, CAPTCHAs, sensitive domains, and air-gapped accounts.
4. **AI-Based Visual Reasoning** — Server-side Gemini Vision integration with structured JSON task planning, human-readable explanations, timeouts, cancellation (`AbortController`), and retry logic. Zero API keys are ever exposed to the frontend or extension.
5. **Secure Browser Action Execution** — Hard safety guardrails in `@idot-agent/shared`, backend planner, and MV3 extension unconditionally block password/OTP/card entry, payments/checkouts, account deletion, unsafe URL schemes, and CAPTCHA bypassing.

---

## Monorepo Architecture

```text
IDOT-Agent/
├── packages/shared/       # Shared TS types, Zod schemas, PII detector, OCR redactor, safety policy
├── apps/backend/          # Node.js + Express + TypeScript + Mongoose + Gemini Vision API
├── apps/frontend/         # React + Vite + TypeScript + Tailwind CSS enterprise SaaS dashboard
├── apps/extension/        # Chrome Extension Manifest V3 (background SW, content script, popup)
├── tests/e2e/             # Playwright end-to-end smoke tests
├── docs/                  # ARCHITECTURE.md, API.md, DEPLOYMENT.md, SECURITY.md
├── render.yaml            # Render backend deployment blueprint
└── vercel.json            # Vercel frontend deployment config
```

---

## Prerequisites

- **Node.js** `>= 20.0.0`
- **npm** `>= 10`
- **MongoDB Atlas** cluster (or local MongoDB URI)
- **Google Gemini API Key** (for live visual reasoning; local OCR & redaction work offline without it)
- **Google Chrome** (for loading the Manifest V3 extension)

---

## Quick Start (Local Development)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
```bash
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env
```
Edit `apps/backend/.env` and provide:
- `MONGODB_URI`: Your MongoDB Atlas connection string
- `JWT_SECRET`: A strong random secret (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
- `GEMINI_API_KEY`: Your server-side Gemini Vision API key

> **Note:** Never commit `.env` files to Git.

### 3. Build Shared Package & Run Dev Servers
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000/api`
- Health check: `http://localhost:5000/api/health`

### 4. Build & Load the Chrome Extension (Manifest V3)
```bash
npm run build:extension
```
1. Open Chrome and visit `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select `apps/extension/dist`
4. Open the extension popup, enable **Allow Local Screen Capture**, and paste your session token from **Settings → Chrome Extension Pairing** to sync heartbeats.

---

## Production Build & Typecheck

```bash
npm run typecheck
npm run build
```

---

## Automated Testing

```bash
# Run shared unit tests, backend API integration tests (Supertest + mongodb-memory-server), and extension safety tests
npm test

# Run Playwright frontend smoke tests
npx playwright install chromium   # once, if not installed
npm run test:e2e
```

---

## Documentation

- [Architecture & Privacy Pipeline](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Deployment Guide (Vercel, Render, MongoDB Atlas)](docs/DEPLOYMENT.md)
- [Security & Safety Guardrails](docs/SECURITY.md)
- [Development Progress Log](DEVELOPMENT_PROGRESS.md)

---

## License

MIT — Built for privacy-preserving browser AI research and enterprise automation.
