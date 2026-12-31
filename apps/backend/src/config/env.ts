import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().optional().default(''),
  JWT_SECRET: z.string().optional().default(''),
  JWT_EXPIRES_IN: z.string().default('7d'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
  AI_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(2000).max(120000).default(25000),
  MAX_PAYLOAD_SIZE: z.string().default('8mb'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed');
}

const raw = parsed.data;

export const env = {
  ...raw,
  corsOriginsList: raw.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  geminiConfigured: Boolean(raw.GEMINI_API_KEY && raw.GEMINI_API_KEY.trim().length > 10 && !raw.GEMINI_API_KEY.includes('your-gemini-api-key')),
  mongoConfigured: Boolean(raw.MONGODB_URI && raw.MONGODB_URI.trim().length > 0 && !raw.MONGODB_URI.includes('<username>')),
  jwtConfigured: Boolean(raw.JWT_SECRET && raw.JWT_SECRET.trim().length >= 32),
};

let ephemeralDevJwtSecret: string | null = null;

export function getJwtSecret(): string {
  const configured = (process.env.JWT_SECRET ?? '').trim();
  const isProd = process.env.NODE_ENV === 'production' || env.isProduction;

  if (isProd) {
    if (configured.length < 32) {
      throw new Error('JWT_SECRET must be set to a strong secret (at least 32 chars) in production.');
    }
    return configured;
  }

  if (configured.length >= 16) {
    return configured;
  }

  if (!ephemeralDevJwtSecret) {
    ephemeralDevJwtSecret = crypto.randomBytes(48).toString('hex');
    console.warn('[SECURITY] JWT_SECRET is not set; generated an ephemeral development secret for this process only.');
  }
  return ephemeralDevJwtSecret;
}

export function getMissingConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.MONGODB_URI || process.env.MONGODB_URI.includes('<username>')) {
    missing.push('MONGODB_URI');
  }
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.includes('your-gemini-api-key')) {
    missing.push('GEMINI_API_KEY');
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
    missing.push('JWT_SECRET');
  }
  return missing;
}
