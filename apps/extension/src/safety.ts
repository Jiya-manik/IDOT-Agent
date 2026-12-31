const FORBIDDEN_INPUT_PATTERNS =
  /\b(password|passwd|passcode|otp|one[- ]time|2fa|mfa|verification|cvv|cvc|card[-_ ]?number|cc[-_ ]?(?:number|csc|exp)|ssn|social[-_ ]?security|pin|secret|routing[-_ ]?number)\b/i;

const FORBIDDEN_BUTTON_PATTERNS =
  /\b(pay\s*now|place\s*order|complete\s*purchase|confirm\s*payment|buy\s*now|checkout|delete\s*account|close\s*account|transfer\s*funds|wire\s*transfer)\b/i;

const CAPTCHA_SELECTORS = [
  'iframe[src*="recaptcha"]',
  'iframe[src*="hcaptcha"]',
  'iframe[src*="turnstile"]',
  '.g-recaptcha',
  '.h-captcha',
  '[data-sitekey]',
];

export function isSensitiveFieldDescriptor(descriptor: {
  type?: string;
  name?: string;
  id?: string;
  autocomplete?: string;
  placeholder?: string;
  ariaLabel?: string;
}): { sensitive: boolean; reason?: string } {
  const type = (descriptor.type ?? '').toLowerCase();
  if (type === 'password') {
    return { sensitive: true, reason: 'Password field is strictly protected.' };
  }

  const ac = (descriptor.autocomplete ?? '').toLowerCase();
  if (['current-password', 'new-password', 'one-time-code', 'cc-number', 'cc-csc', 'cc-exp'].includes(ac)) {
    return { sensitive: true, reason: `Sensitive autocomplete field (${ac}) is strictly protected.` };
  }

  const combined = [descriptor.name, descriptor.id, descriptor.placeholder, descriptor.ariaLabel]
    .filter(Boolean)
    .join(' ');
  if (FORBIDDEN_INPUT_PATTERNS.test(combined)) {
    return { sensitive: true, reason: 'Field matches sensitive credential/payment/OTP pattern.' };
  }

  return { sensitive: false };
}

export function isForbiddenActionText(text: string): { forbidden: boolean; reason?: string } {
  if (FORBIDDEN_BUTTON_PATTERNS.test(text)) {
    return {
      forbidden: true,
      reason: 'Action involves payment, checkout, transfer, or account deletion and is blocked by IDOT-Agent.',
    };
  }
  return { forbidden: false };
}

export function isUnsafeUrl(url: string): boolean {
  return /^(javascript|data|file|chrome|chrome-extension|edge):/i.test(url.trim());
}

export function hasCaptchaElementsInDocument(doc: Document): boolean {
  for (const sel of CAPTCHA_SELECTORS) {
    if (doc.querySelector(sel)) return true;
  }
  const bodyText = (doc.body?.innerText ?? '').slice(0, 4000);
  return /\b(verify\s+you\s+are\s+(?:a\s+)?human|i['’]?\s*m\s+not\s+a\s+robot|cloudflare\s*turnstile)\b/i.test(bodyText);
}
