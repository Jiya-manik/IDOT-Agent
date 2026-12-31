import { describe, expect, it } from 'vitest';
import {
  buildRedactionPlanFromOcr,
  detectCaptchaSignals,
  detectPii,
  enforceSafetyOnAction,
  evaluateActionSafety,
  isBlockedDomain,
  passesLuhnCheck,
} from './index.js';

describe('Local PII Detection Engine', () => {
  it('detects emails, phones, SSN, API keys, IPs, credentials, and DOBs', () => {
    const sample = [
      'Email: alex.rivera@example-corp.org',
      'Phone: (415) 555-0194',
      'SSN: 123-45-6789',
      'Key: sk-1234567890abcdefghijklmnop',
      'Server IP: 192.168.10.42',
      'DOB: 04/19/1992',
      'OTP: 849201',
    ].join('\n');

    const res = detectPii(sample);
    const categories = new Set(res.matches.map((m) => m.category));
    expect(categories.has('email')).toBe(true);
    expect(categories.has('phone')).toBe(true);
    expect(categories.has('ssn')).toBe(true);
    expect(categories.has('api_key')).toBe(true);
    expect(categories.has('ip_address')).toBe(true);
    expect(categories.has('dob')).toBe(true);
    expect(categories.has('credential')).toBe(true);

    // Raw sensitive values must not remain in redactedText
    expect(res.redactedText).not.toContain('alex.rivera@example-corp.org');
    expect(res.redactedText).not.toContain('123-45-6789');
    expect(res.redactedText).not.toContain('sk-1234567890abcdefghijklmnop');
    expect(res.redactedText).not.toContain('849201');
    expect(res.redactedText).toContain('[REDACTED_EMAIL]');
    expect(res.redactedText).toContain('[REDACTED_SSN]');
  });

  it('validates credit card numbers with Luhn checksum to avoid false positives', () => {
    expect(passesLuhnCheck('4242 4242 4242 4242')).toBe(true);
    expect(passesLuhnCheck('4242 4242 4242 4243')).toBe(false);

    const cardText = 'Test card 4242 4242 4242 4242 and invalid 4242 4242 4242 4243';
    const res = detectPii(cardText);
    const cards = res.matches.filter((m) => m.category === 'credit_card');
    expect(cards).toHaveLength(1);
    expect(cards[0].maskedValue).toContain('4242');
    expect(res.redactedText).toContain('[REDACTED_CREDIT_CARD]');
  });

  it('respects disabled category toggles', () => {
    const res = detectPii('Email: user@example.com', { email: false });
    expect(res.matches).toHaveLength(0);
    expect(res.redactedText).toBe('Email: user@example.com');
  });

  it('maps OCR word bounding boxes accurately to mask regions', () => {
    const plan = buildRedactionPlanFromOcr(
      {
        fullText: 'Contact user@example.com today',
        confidence: 95,
        imageWidth: 800,
        imageHeight: 600,
        words: [
          { text: 'Contact', confidence: 98, bbox: { x: 20, y: 40, width: 70, height: 20 }, lineIndex: 0 },
          { text: 'user@example.com', confidence: 96, bbox: { x: 100, y: 40, width: 160, height: 20 }, lineIndex: 0 },
          { text: 'today', confidence: 97, bbox: { x: 270, y: 40, width: 55, height: 20 }, lineIndex: 0 },
        ],
        lines: [],
        durationMs: 120,
      },
      { paddingPx: 5, style: 'blackout' },
    );

    expect(plan.regions).toHaveLength(1);
    expect(plan.regions[0].category).toBe('email');
    expect(plan.regions[0].bbox).toEqual({ x: 95, y: 35, width: 170, height: 30 });
    expect(plan.summary.isSafeForTransmission).toBe(true);
    expect(plan.summary.residualPiiCount).toBe(0);
  });

  it('blocks unsafe actions, passwords, OTP, payments, and CAPTCHAs unconditionally', () => {
    expect(
      evaluateActionSafety({ type: 'click', targetDescription: 'Click Pay Now button' }).allowed,
    ).toBe(false);
    expect(
      evaluateActionSafety({ type: 'type', targetDescription: 'Enter OTP verification code', value: '123456' }).allowed,
    ).toBe(false);
    expect(
      evaluateActionSafety({ type: 'type', targetDescription: 'Password', selector: 'input[type="password"]' }).allowed,
    ).toBe(false);
    expect(
      evaluateActionSafety({ type: 'click', targetDescription: 'Solve reCAPTCHA checkbox' }).allowed,
    ).toBe(false);
    expect(
      evaluateActionSafety({ type: 'navigate', targetDescription: 'Open JS', url: 'javascript:alert(1)' }).allowed,
    ).toBe(false);

    const enforced = enforceSafetyOnAction({
      id: 'act_1',
      type: 'click',
      targetDescription: 'Complete Purchase',
      explanation: 'Proceed',
      expectedOutcome: 'Order placed',
      riskLevel: 'low',
      requiresApproval: false,
    });
    expect(enforced.type).toBe('blocked');
    expect(enforced.riskLevel).toBe('forbidden');
  });

  it('detects blocked domains and CAPTCHA signals', () => {
    expect(isBlockedDomain('https://checkout.stripe.com/c/pay/abc')).toBe('stripe.com');
    expect(isBlockedDomain('https://docs.example.org/guide')).toBeNull();
    expect(detectCaptchaSignals('Please verify you are human to continue')).toBe(true);
    expect(detectCaptchaSignals('Welcome to documentation portal')).toBe(false);
  });
});
