import { PiiCategory, PiiMatch, PiiSeverity } from './types.js';
import { DEFAULT_ENABLED_CATEGORIES } from './schemas.js';

interface PatternRule {
  category: PiiCategory;
  severity: PiiSeverity;
  regex: RegExp;
  source: 'pattern' | 'context';
  reason: string;
  confidence: number;
  /** Optional index of capture group representing the sensitive value itself */
  valueGroup?: number;
  validator?: (value: string, fullText: string, start: number) => boolean;
}

/** Standard Luhn checksum validation for payment card numbers. */
export function passesLuhnCheck(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits[i], 10);
    if (doubleNext) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}

function isValidIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  // Ignore common loopback/unspecified placeholders only if needed — we still redact private/public IPs except version-looking numbers
  return parts.every((p) => {
    if (!/^\d{1,3}$/.test(p)) return false;
    if (p.length > 1 && p.startsWith('0')) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

function isPlausiblePhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return false;
  // Avoid matching all-identical digit strings or plain year ranges
  if (/^(\d)\1+$/.test(digits)) return false;
  // Reject values that look like ISO dates (e.g. 2026-12-31)
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return false;
  return true;
}

function isPlausibleSsn(raw: string): boolean {
  const clean = raw.replace(/\D/g, '');
  if (clean.length !== 9) return false;
  const area = clean.slice(0, 3);
  const group = clean.slice(3, 5);
  const serial = clean.slice(5, 9);
  if (area === '000' || area === '666' || Number(area) >= 900) return false;
  if (group === '00' || serial === '0000') return false;
  return true;
}

function isPlausibleCard(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  return passesLuhnCheck(digits);
}

/** Produce a non-sensitive masked preview such as "j***@e***.com" or "•••• 4242". */
export function maskSensitiveValue(value: string, category: PiiCategory): string {
  const trimmed = value.trim();
  if (!trimmed) return '[REDACTED]';

  switch (category) {
    case 'email': {
      const [local, domain] = trimmed.split('@');
      if (!domain) return '[EMAIL]';
      const domainParts = domain.split('.');
      const tld = domainParts.length > 1 ? '.' + domainParts.pop() : '';
      return `${local[0] ?? '*'}***@${domainParts.join('.')[0] ?? '*'}***${tld}`;
    }
    case 'credit_card': {
      const digits = trimmed.replace(/\D/g, '');
      return `•••• •••• •••• ${digits.slice(-4)}`;
    }
    case 'phone': {
      const digits = trimmed.replace(/\D/g, '');
      return `•••-•••-${digits.slice(-4)}`;
    }
    case 'ssn': {
      const digits = trimmed.replace(/\D/g, '');
      return `•••-••-${digits.slice(-4)}`;
    }
    case 'api_key': {
      if (trimmed.length <= 8) return '••••••••';
      return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
    }
    case 'credential':
      return '••••••••';
    case 'iban':
      return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
    case 'ip_address': {
      const parts = trimmed.split('.');
      return `${parts[0] ?? '*'}.${parts[1] ?? '*'}.•••.•••`;
    }
    case 'national_id': {
      const digits = trimmed.replace(/\D/g, '');
      return digits.length >= 4 ? `•••• •••• ${digits.slice(-4)}` : '••••••••';
    }
    default:
      if (trimmed.length <= 4) return '••••';
      return `${trimmed.slice(0, 2)}${'•'.repeat(Math.min(8, trimmed.length - 3))}${trimmed.slice(-1)}`;
  }
}

const RULES: PatternRule[] = [
  // Email
  {
    category: 'email',
    severity: 'high',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    source: 'pattern',
    reason: 'Matches email address format',
    confidence: 0.98,
  },
  // API Keys / Cloud Secrets / JWTs / Bearer tokens
  {
    category: 'api_key',
    severity: 'critical',
    regex: /\b(?:sk-[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|sk_test_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{16,}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
    source: 'pattern',
    reason: 'Matches secret API key, cloud access key, or JWT token signature',
    confidence: 0.99,
  },
  {
    category: 'api_key',
    severity: 'critical',
    regex: /\b(?:Bearer\s+)([A-Za-z0-9._~+/=-]{20,})/gi,
    valueGroup: 1,
    source: 'context',
    reason: 'Matches Authorization Bearer token',
    confidence: 0.95,
  },
  // Credit / Debit cards (Luhn-validated)
  {
    category: 'credit_card',
    severity: 'critical',
    regex: /\b(?:\d[ -]*?){13,19}\b/g,
    source: 'pattern',
    reason: 'Passes payment card length and Luhn checksum validation',
    confidence: 0.96,
    validator: (val) => isPlausibleCard(val),
  },
  // US Social Security Number
  {
    category: 'ssn',
    severity: 'critical',
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
    source: 'pattern',
    reason: 'Matches US SSN format (XXX-XX-XXXX)',
    confidence: 0.94,
    validator: (val) => isPlausibleSsn(val),
  },
  {
    category: 'ssn',
    severity: 'critical',
    regex: /\b(?:ssn|social\s*security(?:\s*number)?)\s*[:#=-]?\s*(\d{9}|\d{3}\s\d{2}\s\d{4})\b/gi,
    valueGroup: 1,
    source: 'context',
    reason: 'Contextual SSN label with 9-digit value',
    confidence: 0.95,
    validator: (val) => isPlausibleSsn(val),
  },
  // Phone numbers (US & International)
  {
    category: 'phone',
    severity: 'high',
    regex: /(?:\+?\d{1,3}[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/g,
    source: 'pattern',
    reason: 'Matches phone number format',
    confidence: 0.91,
    validator: (val) => isPlausiblePhone(val),
  },
  {
    category: 'phone',
    severity: 'high',
    regex: /\+\d{1,3}[\s-]?\d{4,5}[\s-]?\d{4,6}\b/g,
    source: 'pattern',
    reason: 'Matches international phone number format',
    confidence: 0.9,
    validator: (val) => isPlausiblePhone(val),
  },
  // IBAN
  {
    category: 'iban',
    severity: 'critical',
    regex: /\b[A-Z]{2}\d{2}[A-Z0-9]{4}\d{7}(?:[A-Z0-9]?){0,16}\b/g,
    source: 'pattern',
    reason: 'Matches IBAN bank account format',
    confidence: 0.89,
    validator: (val) => val.length >= 15 && val.length <= 34,
  },
  // National ID (e.g. Aadhaar 12-digit grouped or PAN ABCDE1234F)
  {
    category: 'national_id',
    severity: 'critical',
    regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
    source: 'pattern',
    reason: 'Matches tax/national ID alphanumeric format (PAN)',
    confidence: 0.9,
  },
  {
    category: 'national_id',
    severity: 'high',
    regex: /\b[2-9]\d{3}\s\d{4}\s\d{4}\b/g,
    source: 'pattern',
    reason: 'Matches 12-digit grouped national ID format',
    confidence: 0.84,
  },
  // IPv4 addresses
  {
    category: 'ip_address',
    severity: 'medium',
    regex: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
    source: 'pattern',
    reason: 'Matches IPv4 address format',
    confidence: 0.86,
    validator: (val, text, start) => {
      if (!isValidIpv4(val)) return false;
      // Avoid matching software version strings like "v1.2.3.4"
      if (start > 0 && text[start - 1].toLowerCase() === 'v') return false;
      return true;
    },
  },
  // Contextual Credentials / OTP / PIN / CVV
  {
    category: 'credential',
    severity: 'critical',
    regex: /\b(?:password|passwd|passcode|otp|one[- ]time[- ](?:code|password)|cvv|cvc|pin|secret(?:\s*key)?|api[-_ ]?key)\s*[:=]\s*([^\s,;'"`]{3,64})/gi,
    valueGroup: 1,
    source: 'context',
    reason: 'Sensitive credential/OTP/CVV value adjacent to label',
    confidence: 0.94,
    validator: (val) => !/^\[.*REDACTED.*\]$/i.test(val),
  },
  // Date of birth (contextual)
  {
    category: 'dob',
    severity: 'high',
    regex: /\b(?:dob|date\s*of\s*birth|birth\s*date|born)\s*[:=-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\b/gi,
    valueGroup: 1,
    source: 'context',
    reason: 'Date of birth adjacent to contextual label',
    confidence: 0.92,
  },
  // Street Address
  {
    category: 'address',
    severity: 'medium',
    regex: /\b\d{1,5}\s+(?:[A-Z][a-zA-Z0-9.-]*\s+){1,4}(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Way|Court|Ct\.?|Circle|Cir\.?|Parkway|Pkwy\.?)\b/g,
    source: 'pattern',
    reason: 'Matches physical street address pattern',
    confidence: 0.8,
  },
];

export interface DetectPiiResult {
  matches: PiiMatch[];
  /** Original raw strings keyed by match id (local use ONLY — never send to logs or AI) */
  rawValuesById: Record<string, string>;
  redactedText: string;
  categoryCounts: Record<string, number>;
}

/**
 * Deterministic local PII detection engine.
 * Runs identically in browser (pre-transmission) and backend (second-pass privacy gate).
 */
export function detectPii(
  text: string,
  enabledCategories: Partial<Record<PiiCategory, boolean>> = DEFAULT_ENABLED_CATEGORIES,
): DetectPiiResult {
  if (!text) {
    return { matches: [], rawValuesById: {}, redactedText: '', categoryCounts: {} };
  }

  const rawCandidates: Array<{
    start: number;
    end: number;
    value: string;
    category: PiiCategory;
    severity: PiiSeverity;
    source: 'pattern' | 'context';
    reason: string;
    confidence: number;
  }> = [];

  for (const rule of RULES) {
    const isEnabled = enabledCategories[rule.category] ?? true;
    if (!isEnabled) continue;

    rule.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.regex.exec(text)) !== null) {
      const fullMatch = m[0];
      let value = fullMatch;
      let start = m.index;

      if (rule.valueGroup && m[rule.valueGroup] !== undefined) {
        value = m[rule.valueGroup];
        const relativeOffset = fullMatch.indexOf(value);
        if (relativeOffset >= 0) {
          start = m.index + relativeOffset;
        }
      }

      const end = start + value.length;
      if (value.trim().length === 0) continue;
      if (/^\[REDACTED_[A-Z_]+\]$/.test(value.trim())) continue;

      if (rule.validator && !rule.validator(value, text, start)) {
        continue;
      }

      rawCandidates.push({
        start,
        end,
        value,
        category: rule.category,
        severity: rule.severity,
        source: rule.source,
        reason: rule.reason,
        confidence: rule.confidence,
      });

      // Safety guard against zero-width regex loops
      if (m[0].length === 0) rule.regex.lastIndex++;
    }
  }

  // Sort by severity/confidence priority then longest span, and deduplicate overlaps
  const severityRank: Record<PiiSeverity, number> = { critical: 4, high: 3, medium: 2, low: 1 };
  rawCandidates.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    const rankDiff = severityRank[b.severity] - severityRank[a.severity];
    if (rankDiff !== 0) return rankDiff;
    return b.end - b.start - (a.end - a.start);
  });

  const accepted: typeof rawCandidates = [];
  for (const candidate of rawCandidates) {
    const overlaps = accepted.some((existing) => candidate.start < existing.end && candidate.end > existing.start);
    if (!overlaps) {
      accepted.push(candidate);
    }
  }

  const matches: PiiMatch[] = [];
  const rawValuesById: Record<string, string> = {};
  const categoryCounts: Record<string, number> = {};

  accepted.forEach((item, idx) => {
    const id = `pii_${idx + 1}_${item.category}`;
    matches.push({
      id,
      category: item.category,
      severity: item.severity,
      maskedValue: maskSensitiveValue(item.value, item.category),
      startIndex: item.start,
      endIndex: item.end,
      confidence: item.confidence,
      source: item.source,
      reason: item.reason,
    });
    rawValuesById[id] = item.value;
    categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
  });

  // Build redacted text replacing matches from end to start to preserve offsets
  let redactedText = text;
  for (let i = matches.length - 1; i >= 0; i--) {
    const match = matches[i];
    const token = `[REDACTED_${match.category.toUpperCase()}]`;
    redactedText = redactedText.slice(0, match.startIndex) + token + redactedText.slice(match.endIndex);
  }

  return { matches, rawValuesById, redactedText, categoryCounts };
}

/**
 * Redact text directly using current privacy categories.
 */
export function redactTextLocally(
  text: string,
  enabledCategories: Partial<Record<PiiCategory, boolean>> = DEFAULT_ENABLED_CATEGORIES,
): string {
  return detectPii(text, enabledCategories).redactedText;
}
