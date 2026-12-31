# IDOT-Agent — System Architecture

## High-Level Data Flow

```mermaid
flowchart LR
    subgraph Browser["User Browser (Trusted Local Zone)"]
        Tab["Active Tab DOM"]
        Ext["Chrome Extension MV3"]
        OCR["Tesseract.js Local OCR"]
        PII["Local PII Detector & Bounding-Box Planner"]
        Canvas["HTML5 Canvas Redactor (Blackout / Pixelate / Blur)"]
        UI["React + Tailwind Dashboard"]
        Approval["Explicit User Approval Modal"]
    end

    subgraph Backend["IDOT-Agent Express API (Render)"]
        Auth["JWT Auth + Rate Limit + Helmet"]
        Gate["Second-Pass Privacy Gate"]
        Planner["Safety-Enforced Agent Planner"]
        DB["MongoDB Atlas (Mongoose)"]
    end

    subgraph AI["External AI Provider"]
        Gemini["Google Gemini Vision API"]
    end

    Tab --> Ext
    Ext --> UI
    UI --> OCR
    OCR --> PII
    PII --> Canvas
    Canvas --> Approval
    Approval -->|"Redacted PNG + Redacted OCR Text ONLY"| Auth
    Auth --> Gate
    Gate -->|"Pass (0 Residual PII, No CAPTCHA, Allowed Domain)"| Gemini
    Gemini --> Planner
    Planner -->|"Safety-Checked Steps + Explanations"| UI
    Planner --> DB
    UI -->|"Approved Safe Action Only"| Ext
    Ext -->|"Execute & Verify"| Tab
```

## Trust Boundaries

1. **Trusted Device Zone (Browser + Extension)**
   - Raw screenshots, OCR text containing PII, and `rawValuesById` stay **strictly in browser memory**.
   - Canvas pixel redaction permanently overwrites sensitive bounding boxes before generating the PNG data URL and SHA-256 digest.

2. **Server Privacy Boundary (Express Backend)**
   - Enforces Helmet security headers, strict CORS, MongoDB operator sanitization, rate limiting, and JWT verification.
   - Runs a **second-pass privacy gate** (`apps/backend/src/services/privacyGate.ts`) re-scanning both the user's goal and `redactedText` with `@idot-agent/shared`'s `detectPii()` engine before calling Gemini Vision.
   - Stores redacted previews only if the user explicitly enables `storeRedactedScreenshots` in Privacy Center (off by default).

3. **External AI Boundary (Gemini Vision)**
   - Holds zero direct connection to the frontend or extension.
   - `GEMINI_API_KEY` lives exclusively in server environment variables.
   - Every response is schema-validated via Zod (`geminiPlanOutputSchema`) and passed through `enforceSafetyOnAction()` before reaching the user.
