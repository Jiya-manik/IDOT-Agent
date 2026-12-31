import {
  DEFAULT_ENABLED_CATEGORIES,
  detectCaptchaSignals,
  detectPii,
  isBlockedDomain,
  PiiCategory,
  RedactionSummary,
} from '@idot-agent/shared';
import type { IPrivacySettings } from '../models/PrivacySettings.js';

export interface PrivacyGateResult {
  allowed: boolean;
  blockCode?: string;
  blockReason?: string;
  detectedCategories: Record<string, number>;
  residualMatches: Array<{ category: PiiCategory; maskedValue: string; reason: string }>;
  captchaDetected: boolean;
  blockedDomain?: string;
}

/**
 * Second-pass server-side privacy gate executed BEFORE any external AI API call.
 * Guarantees that unredacted PII, CAPTCHA pages, blocked domains, or local-only accounts
 * never transmit sensitive payloads to Gemini Vision.
 */
export function runServerPrivacyGate(input: {
  goal: string;
  redactedText: string;
  targetUrl?: string;
  redactionSummary: RedactionSummary;
  captchaDetected?: boolean;
  domHasPasswordField?: boolean;
  domHasPaymentForm?: boolean;
  domHasOtpField?: boolean;
  settings?: Partial<IPrivacySettings> | null;
}): PrivacyGateResult {
  const enabledCategories = (input.settings?.enabledCategories ?? DEFAULT_ENABLED_CATEGORIES) as Partial<
    Record<PiiCategory, boolean>
  >;
  const blockSensitiveDomains = input.settings?.blockSensitiveDomains ?? true;
  const blockedDomains = input.settings?.blockedDomains;
  const allowLocalOcrOnly = input.settings?.allowLocalOcrOnly ?? false;

  if (allowLocalOcrOnly) {
    return {
      allowed: false,
      blockCode: 'LOCAL_ONLY_MODE',
      blockReason: 'Local OCR-Only privacy mode is enabled. External Gemini Vision transmission is disabled in Privacy Settings.',
      detectedCategories: {},
      residualMatches: [],
      captchaDetected: Boolean(input.captchaDetected),
    };
  }

  if (blockSensitiveDomains && input.targetUrl) {
    const matchedDomain = isBlockedDomain(input.targetUrl, blockedDomains);
    if (matchedDomain) {
      return {
        allowed: false,
        blockCode: 'BLOCKED_DOMAIN',
        blockReason: `Domain "${matchedDomain}" is protected by your blocked domains policy. External AI transmission is prohibited.`,
        detectedCategories: {},
        residualMatches: [],
        captchaDetected: Boolean(input.captchaDetected),
        blockedDomain: matchedDomain,
      };
    }
  }

  const captchaDetected = Boolean(input.captchaDetected || detectCaptchaSignals(input.redactedText));
  if (captchaDetected) {
    return {
      allowed: false,
      blockCode: 'CAPTCHA_DETECTED',
      blockReason: 'A CAPTCHA or human-verification challenge was detected. IDOT-Agent never processes or bypasses CAPTCHAs.',
      detectedCategories: {},
      residualMatches: [],
      captchaDetected: true,
    };
  }

  if (input.domHasPaymentForm || input.domHasOtpField) {
    return {
      allowed: false,
      blockCode: 'SENSITIVE_FORM_DETECTED',
      blockReason: 'A payment checkout or OTP verification form was detected on the page. External transmission is blocked for safety.',
      detectedCategories: {},
      residualMatches: [],
      captchaDetected: false,
    };
  }

  // Re-scan both goal and redactedText on the server to catch any residual unredacted PII
  const goalScan = detectPii(input.goal, enabledCategories);
  const textScan = detectPii(input.redactedText, enabledCategories);

  const combinedMatches = [...goalScan.matches, ...textScan.matches];
  const detectedCategories: Record<string, number> = { ...goalScan.categoryCounts };
  for (const [k, v] of Object.entries(textScan.categoryCounts)) {
    detectedCategories[k] = (detectedCategories[k] ?? 0) + v;
  }

  if (combinedMatches.length > 0) {
    return {
      allowed: false,
      blockCode: 'UNREDACTED_PII_DETECTED',
      blockReason: `Blocked transmission: ${combinedMatches.length} unredacted sensitive item(s) detected (${Object.keys(detectedCategories).join(', ')}). Redact locally before sending.`,
      detectedCategories,
      residualMatches: combinedMatches.map((m) => ({
        category: m.category,
        maskedValue: m.maskedValue,
        reason: m.reason,
      })),
      captchaDetected: false,
    };
  }

  if (input.redactionSummary.residualPiiCount > 0 || input.redactionSummary.totalSkipped > 0) {
    return {
      allowed: false,
      blockCode: 'INCOMPLETE_REDACTION',
      blockReason: 'All detected PII regions must be redacted before transmitting to external AI services.',
      detectedCategories: input.redactionSummary.categories,
      residualMatches: [],
      captchaDetected: false,
    };
  }

  return {
    allowed: true,
    detectedCategories: {},
    residualMatches: [],
    captchaDetected: false,
  };
}
