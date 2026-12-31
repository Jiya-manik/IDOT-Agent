import { AgentAction, RiskLevel } from './types.js';
import { DEFAULT_BLOCKED_DOMAINS } from './schemas.js';

const FORBIDDEN_ACTION_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\b(pay\s*now|place\s*order|complete\s*purchase|confirm\s*payment|checkout|buy\s*now|authorize\s*charge|wire\s*transfer|send\s*money)\b/i,
    reason: 'Automated payments and purchases are strictly prohibited by IDOT-Agent safety policy.',
  },
  {
    regex: /\b(otp|one[- ]time\s*(?:password|code)|2fa|mfa|verification\s*code|authenticator\s*code)\b/i,
    reason: 'Automated OTP / 2FA code entry is strictly prohibited.',
  },
  {
    regex: /\b(password|passwd|passcode|pin\s*code|cvv|cvc|security\s*code|card\s*number|credit\s*card|debit\s*card|ssn|social\s*security)\b/i,
    reason: 'Automated entry into password, payment card, or identity fields is strictly prohibited.',
  },
  {
    regex: /\b(captcha|recaptcha|hcaptcha|turnstile|i\s*am\s*(?:not\s*a\s*robot|human)|bypass\s*security|bypass\s*bot)\b/i,
    reason: 'IDOT-Agent never bypasses CAPTCHAs or anti-bot security controls.',
  },
  {
    regex: /\b(delete\s*account|close\s*account|deactivate\s*account|transfer\s*ownership|revoke\s*all)\b/i,
    reason: 'Irreversible account destruction or ownership transfer actions are blocked.',
  },
];

const CONSEQUENTIAL_ACTION_PATTERNS: RegExp[] = [
  /\b(submit|send|post|publish|delete|remove|confirm|approve|update|save\s*changes|sign\s*out|logout)\b/i,
];

const CAPTCHA_PAGE_PATTERNS: RegExp[] = [
  /\brecaptcha\b/i,
  /\bhcaptcha\b/i,
  /\bcloudflare\s*turnstile\b/i,
  /\bverify\s+you\s+are\s+(?:a\s+)?human\b/i,
  /\bi['’]?\s*m\s+not\s+a\s+robot\b/i,
  /\bsecurity\s+check\s+to\s+continue\b/i,
];

export function extractHostname(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isBlockedDomain(rawUrl?: string, blockedDomains: string[] = DEFAULT_BLOCKED_DOMAINS): string | null {
  const host = extractHostname(rawUrl);
  if (!host) return null;
  for (const domain of blockedDomains) {
    const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!clean) continue;
    if (host === clean || host.endsWith(`.${clean}`)) {
      return clean;
    }
  }
  return null;
}

export function detectCaptchaSignals(text: string): boolean {
  if (!text) return false;
  return CAPTCHA_PAGE_PATTERNS.some((pattern) => pattern.test(text));
}

export interface SafetyEvaluation {
  allowed: boolean;
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  reason?: string;
}

/**
 * Evaluates a proposed agent action against hard safety guardrails.
 * Forbidden actions cannot be overridden by user preference or AI output.
 */
export function evaluateActionSafety(
  action: Pick<AgentAction, 'type' | 'targetDescription' | 'selector' | 'value' | 'url'>,
  options: { requireApprovalBeforeConsequentialAction?: boolean; blockedDomains?: string[] } = {},
): SafetyEvaluation {
  const combinedText = [
    action.targetDescription,
    action.selector ?? '',
    action.url ?? '',
    action.type === 'type' ? (action.value ?? '') : '',
  ].join(' ');

  // Block forbidden navigation domains
  if (action.type === 'navigate' && action.url) {
    const blocked = isBlockedDomain(action.url, options.blockedDomains ?? DEFAULT_BLOCKED_DOMAINS);
    if (blocked) {
      return {
        allowed: false,
        riskLevel: 'forbidden',
        requiresApproval: true,
        reason: `Navigation to sensitive domain "${blocked}" is blocked by privacy policy.`,
      };
    }
    if (/^(javascript|data|file|chrome):/i.test(action.url.trim())) {
      return {
        allowed: false,
        riskLevel: 'forbidden',
        requiresApproval: true,
        reason: `Unsafe URL scheme in navigation target is blocked.`,
      };
    }
  }

  // Block forbidden selector types
  if (action.selector && /input\[type=['"]?password['"]?\]/i.test(action.selector)) {
    return {
      allowed: false,
      riskLevel: 'forbidden',
      requiresApproval: true,
      reason: 'Interacting with password input fields is strictly prohibited.',
    };
  }

  // Check hard forbidden rules
  if (action.type === 'click' || action.type === 'type' || action.type === 'select' || action.type === 'navigate') {
    for (const rule of FORBIDDEN_ACTION_PATTERNS) {
      if (rule.regex.test(combinedText)) {
        return {
          allowed: false,
          riskLevel: 'forbidden',
          requiresApproval: true,
          reason: rule.reason,
        };
      }
    }
  }

  if (action.type === 'blocked') {
    return {
      allowed: false,
      riskLevel: 'forbidden',
      requiresApproval: true,
      reason: action.targetDescription || 'Action blocked by safety policy.',
    };
  }

  // Consequential actions require explicit user approval
  const isConsequential =
    (action.type === 'click' || action.type === 'type' || action.type === 'select') &&
    CONSEQUENTIAL_ACTION_PATTERNS.some((p) => p.test(combinedText));

  if (isConsequential) {
    return {
      allowed: true,
      riskLevel: 'high',
      requiresApproval: true,
      reason: 'Consequential state-changing action requires user confirmation.',
    };
  }

  if (action.type === 'type' || action.type === 'select') {
    return {
      allowed: true,
      riskLevel: 'medium',
      requiresApproval: options.requireApprovalBeforeConsequentialAction ?? true,
      reason: 'Form modification should be reviewed before execution.',
    };
  }

  if (action.type === 'click' || action.type === 'navigate') {
    return {
      allowed: true,
      riskLevel: 'medium',
      requiresApproval: false,
    };
  }

  return {
    allowed: true,
    riskLevel: 'low',
    requiresApproval: false,
  };
}

/**
 * Normalizes an AgentAction by enforcing hard safety guardrails unconditionally.
 */
export function enforceSafetyOnAction(
  action: AgentAction,
  options: { requireApprovalBeforeConsequentialAction?: boolean; blockedDomains?: string[] } = {},
): AgentAction {
  const evaluation = evaluateActionSafety(action, options);
  if (!evaluation.allowed) {
    return {
      ...action,
      type: 'blocked',
      riskLevel: 'forbidden',
      requiresApproval: true,
      blockedReason: evaluation.reason,
      value: undefined,
    };
  }
  return {
    ...action,
    riskLevel: evaluation.riskLevel,
    requiresApproval: action.requiresApproval || evaluation.requiresApproval,
  };
}
