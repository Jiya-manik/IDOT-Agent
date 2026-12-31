import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

const geminiStepSchema = z.object({
  title: z.string().min(1).max(120),
  reasoning: z.string().min(1).max(600),
  action: z.object({
    type: z.enum(['navigate', 'scroll', 'click', 'type', 'select', 'highlight', 'extract', 'wait', 'finish', 'blocked']),
    targetDescription: z.string().min(1).max(300),
    selector: z.string().max(300).optional(),
    coordinates: z
      .object({
        x: z.number().min(0),
        y: z.number().min(0),
      })
      .optional(),
    value: z.string().max(500).optional(),
    url: z.string().max(2048).optional(),
    scrollDelta: z
      .object({
        x: z.number(),
        y: z.number(),
      })
      .optional(),
    explanation: z.string().min(1).max(500),
    expectedOutcome: z.string().min(1).max(300),
  }),
});

export const geminiPlanOutputSchema = z.object({
  summary: z.string().min(1).max(1000),
  explanation: z.string().min(1).max(1200),
  confidence: z.number().min(0).max(1),
  detectedRisks: z.array(z.string().max(300)).max(15).default([]),
  steps: z.array(geminiStepSchema).min(1).max(12),
});

export type GeminiPlanOutput = z.infer<typeof geminiPlanOutputSchema>;

export interface GeminiVisionRequest {
  goal: string;
  targetUrl?: string;
  pageTitle?: string;
  redactedText: string;
  redactedImageDataUrl?: string;
  domElements?: Array<{
    tag: string;
    role?: string;
    label?: string;
    selector: string;
    type?: string;
    sensitive?: boolean;
  }>;
  signal?: AbortSignal;
}

const SYSTEM_INSTRUCTION = `You are IDOT-Agent, a Privacy-Preserving Browser-Based Vision Agent.
You receive REDACTED screenshots and REDACTED OCR text (sensitive regions replaced with blackout/blur or [REDACTED_*] tokens).

STRICT SAFETY RULES (non-negotiable):
1. NEVER propose entering passwords, OTP/2FA codes, CVV/card numbers, SSNs, or API keys.
2. NEVER propose completing payments, purchases, checkout, bank transfers, or deleting accounts.
3. NEVER attempt to solve or bypass CAPTCHAs, reCAPTCHA, hCaptcha, or Cloudflare Turnstile.
4. NEVER infer, guess, or attempt to reconstruct redacted PII values.
5. Keep actions minimal, transparent, and verifiable.
6. Provide clear human-readable reasoning and expectedOutcome for every step.

Respond ONLY with valid JSON matching this exact schema:
{
  "summary": "Brief summary of what you see on the redacted page",
  "explanation": "Human-readable explanation of the overall strategy and any privacy/safety notes",
  "confidence": 0.0-1.0,
  "detectedRisks": ["optional list of risks or warnings"],
  "steps": [
    {
      "title": "Short step title",
      "reasoning": "Why this step is needed",
      "action": {
        "type": "navigate|scroll|click|type|select|highlight|extract|wait|finish|blocked",
        "targetDescription": "Clear target description",
        "selector": "optional CSS selector from DOM context",
        "coordinates": { "x": 100, "y": 200 },
        "value": "optional non-sensitive text for type/select",
        "url": "optional URL for navigate",
        "scrollDelta": { "x": 0, "y": 400 },
        "explanation": "Plain-language explanation shown to user before approval",
        "expectedOutcome": "How to verify the step succeeded"
      }
    }
  ]
}`;

function parseInlineImage(dataUrl?: string): { mimeType: string; data: string } | null {
  if (!dataUrl) return null;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function extractJsonBlock(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) return fenced[1].trim();
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1);
  }
  return raw.trim();
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY ?? '';
  return Boolean(key && key.trim().length > 10 && !key.includes('your-gemini-api-key'));
}

export async function analyzeWithGeminiVision(
  request: GeminiVisionRequest,
): Promise<{ plan: GeminiPlanOutput; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY ?? '';
  const model = process.env.GEMINI_MODEL ?? env.GEMINI_MODEL;

  if (!isGeminiConfigured()) {
    throw new AppError(
      503,
      'GEMINI_NOT_CONFIGURED',
      'Gemini Vision API is not configured. Set GEMINI_API_KEY in apps/backend/.env and restart the backend.',
      { requiredEnvVar: 'GEMINI_API_KEY', model },
    );
  }

  const parts: Array<Record<string, unknown>> = [
    {
      text: [
        `User Goal: ${request.goal}`,
        request.targetUrl ? `Page URL: ${request.targetUrl}` : '',
        request.pageTitle ? `Page Title: ${request.pageTitle}` : '',
        request.redactedText ? `\nRedacted OCR Text:\n${request.redactedText.slice(0, 12000)}` : '\nNo OCR text supplied.',
        request.domElements && request.domElements.length > 0
          ? `\nSafe Interactive DOM Elements:\n${JSON.stringify(
              request.domElements.filter((e) => !e.sensitive).slice(0, 60),
              null,
              2,
            )}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  const inlineImage = parseInlineImage(request.redactedImageDataUrl);
  if (inlineImage) {
    parts.push({
      inline_data: {
        mime_type: inlineImage.mimeType,
        data: inlineImage.data,
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const payload = {
    system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
    },
  };

  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.AI_REQUEST_TIMEOUT_MS);

    const onParentAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const response = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 429 || response.status === 503) {
        lastError = new AppError(
          response.status,
          'GEMINI_TEMPORARY_ERROR',
          `Gemini Vision API temporarily unavailable (HTTP ${response.status}).`,
        );
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 800 * attempt));
          continue;
        }
        throw lastError;
      }

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new AppError(
          502,
          'GEMINI_API_ERROR',
          `Gemini Vision API returned HTTP ${response.status}. Verify GEMINI_API_KEY and model "${model}".`,
          { status: response.status, preview: errBody.slice(0, 300) },
        );
      }

      const json = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
          finishReason?: string;
        }>;
      };

      const rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (!rawText.trim()) {
        throw new AppError(502, 'GEMINI_EMPTY_RESPONSE', 'Gemini Vision returned an empty response.');
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(extractJsonBlock(rawText));
      } catch {
        throw new AppError(502, 'GEMINI_INVALID_JSON', 'Gemini Vision response could not be parsed as valid JSON.');
      }

      const validated = geminiPlanOutputSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new AppError(
          502,
          'GEMINI_SCHEMA_MISMATCH',
          'Gemini Vision response did not match the required task plan schema.',
          validated.error.flatten(),
        );
      }

      return { plan: validated.data, model };
    } catch (err) {
      if (request.signal?.aborted) {
        throw new AppError(499, 'TASK_CANCELLED', 'Task was cancelled before AI analysis completed.');
      }
      if ((err as Error).name === 'AbortError') {
        lastError = new AppError(
          504,
          'GEMINI_TIMEOUT',
          `Gemini Vision API request timed out after ${env.AI_REQUEST_TIMEOUT_MS}ms.`,
        );
        if (attempt < maxAttempts) continue;
        throw lastError;
      }
      if (err instanceof AppError) throw err;
      lastError = new AppError(502, 'GEMINI_NETWORK_ERROR', 'Unable to reach Gemini Vision API. Check network connectivity.');
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onParentAbort);
    }
  }

  throw lastError ?? new AppError(502, 'GEMINI_FAILED', 'Gemini Vision analysis failed.');
}
