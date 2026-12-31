import { describe, expect, it } from 'vitest';
import { isForbiddenActionText, isSensitiveFieldDescriptor, isUnsafeUrl } from './safety.js';

describe('Chrome Extension MV3 Safety Guardrails', () => {
  it('blocks password, OTP, CVV, and credit card fields', () => {
    expect(isSensitiveFieldDescriptor({ type: 'password' }).sensitive).toBe(true);
    expect(isSensitiveFieldDescriptor({ autocomplete: 'one-time-code' }).sensitive).toBe(true);
    expect(isSensitiveFieldDescriptor({ name: 'card_number' }).sensitive).toBe(true);
    expect(isSensitiveFieldDescriptor({ placeholder: 'Enter CVV' }).sensitive).toBe(true);
    expect(isSensitiveFieldDescriptor({ type: 'text', name: 'search_query' }).sensitive).toBe(false);
  });

  it('blocks payment, checkout, and account deletion actions', () => {
    expect(isForbiddenActionText('Place Order').forbidden).toBe(true);
    expect(isForbiddenActionText('Confirm Payment').forbidden).toBe(true);
    expect(isForbiddenActionText('Delete Account').forbidden).toBe(true);
    expect(isForbiddenActionText('Export Summary').forbidden).toBe(false);
  });

  it('rejects dangerous URL schemes', () => {
    expect(isUnsafeUrl('javascript:alert(1)')).toBe(true);
    expect(isUnsafeUrl('chrome://settings')).toBe(true);
    expect(isUnsafeUrl('https://example.com')).toBe(false);
  });
});
