import {
  hasCaptchaElementsInDocument,
  isForbiddenActionText,
  isSensitiveFieldDescriptor,
  isUnsafeUrl,
} from './safety.js';
import type { DomElementSummary, ExtensionActionCommand, ExtensionActionResult, PageContextSnapshot } from './types.js';

const HIGHLIGHT_CLASS = 'idot-agent-highlight-ring';

function buildUniqueSelector(el: Element): string {
  if (el.id) {
    return `#${CSS.escape(el.id)}`;
  }
  const tag = el.tagName.toLowerCase();
  const name = el.getAttribute('name');
  if (name) {
    return `${tag}[name="${name.replace(/"/g, '\\"')}"]`;
  }
  const aria = el.getAttribute('aria-label');
  if (aria) {
    return `${tag}[aria-label="${aria.replace(/"/g, '\\"')}"]`;
  }
  const parent = el.parentElement;
  if (!parent) return tag;
  const siblings = Array.from(parent.children).filter((c) => c.tagName === el.tagName);
  const index = siblings.indexOf(el) + 1;
  return `${tag}:nth-of-type(${index})`;
}

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
}

function collectPageContext(): PageContextSnapshot {
  const interactiveSelector = 'a[href], button, input, select, textarea, [role="button"], [role="link"]';
  const nodes = Array.from(document.querySelectorAll(interactiveSelector));

  let hasPasswordField = false;
  let hasOtpField = false;
  let hasPaymentForm = false;

  const interactiveElements: DomElementSummary[] = [];

  for (const el of nodes) {
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    const inputEl = el as HTMLInputElement;
    const type = tag === 'input' ? (inputEl.type || 'text').toLowerCase() : undefined;
    const name = el.getAttribute('name') ?? '';
    const id = el.id ?? '';
    const autocomplete = el.getAttribute('autocomplete') ?? '';
    const placeholder = el.getAttribute('placeholder') ?? '';
    const ariaLabel = el.getAttribute('aria-label') ?? '';
    const textLabel = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);

    const sens = isSensitiveFieldDescriptor({ type, name, id, autocomplete, placeholder, ariaLabel });
    if (type === 'password') hasPasswordField = true;
    if (/otp|one[- ]time|2fa|mfa/i.test(`${name} ${id} ${autocomplete} ${placeholder} ${ariaLabel}`)) {
      hasOtpField = true;
    }
    if (/card[-_ ]?number|cvv|cvc|cc-number|cc-csc|checkout/i.test(`${name} ${id} ${autocomplete} ${placeholder}`)) {
      hasPaymentForm = true;
    }

    if (interactiveElements.length < 80) {
      interactiveElements.push({
        tag,
        role: el.getAttribute('role') ?? undefined,
        label: (ariaLabel || placeholder || textLabel || name || id).slice(0, 120) || undefined,
        selector: buildUniqueSelector(el),
        type,
        sensitive: sens.sensitive,
      });
    }
  }

  return {
    url: window.location.href,
    title: document.title,
    interactiveElements,
    captchaDetected: hasCaptchaElementsInDocument(document),
    hasPasswordField,
    hasPaymentForm,
    hasOtpField,
    capturedAt: new Date().toISOString(),
  };
}

function flashHighlight(el: Element) {
  const existing = document.getElementById(HIGHLIGHT_CLASS);
  if (existing) existing.remove();

  const rect = el.getBoundingClientRect();
  const overlay = document.createElement('div');
  overlay.id = HIGHLIGHT_CLASS;
  overlay.style.cssText = `
    position: fixed;
    left: ${Math.max(0, rect.left - 4)}px;
    top: ${Math.max(0, rect.top - 4)}px;
    width: ${rect.width + 8}px;
    height: ${rect.height + 8}px;
    border: 2.5px solid #4f46e5;
    background: rgba(79, 70, 229, 0.14);
    border-radius: 6px;
    pointer-events: none;
    z-index: 2147483647;
    box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.25);
    transition: opacity 0.3s ease;
  `;
  document.documentElement.appendChild(overlay);
  setTimeout(() => {
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 350);
  }, 1800);
}

function resolveTarget(cmd: ExtensionActionCommand): Element | null {
  if (cmd.selector) {
    try {
      const found = document.querySelector(cmd.selector);
      if (found) return found;
    } catch {
      // ignore invalid selector syntax
    }
  }
  if (cmd.coordinates) {
    const found = document.elementFromPoint(cmd.coordinates.x, cmd.coordinates.y);
    if (found) return found;
  }
  return null;
}

async function executeSafeAction(cmd: ExtensionActionCommand): Promise<ExtensionActionResult> {
  const start = performance.now();
  const done = (result: Omit<ExtensionActionResult, 'durationMs'>): ExtensionActionResult => ({
    ...result,
    durationMs: Math.round(performance.now() - start),
  });

  if (cmd.type === 'blocked') {
    return done({ success: false, blocked: true, message: `Blocked by safety policy: ${cmd.targetDescription}` });
  }

  if (hasCaptchaElementsInDocument(document)) {
    return done({
      success: false,
      blocked: true,
      message: 'CAPTCHA detected on this page. IDOT-Agent halts automation to respect site security.',
    });
  }

  switch (cmd.type) {
    case 'scroll': {
      const dx = cmd.scrollDelta?.x ?? 0;
      const dy = cmd.scrollDelta?.y ?? 400;
      window.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
      return done({ success: true, message: `Scrolled page by (${dx}, ${dy}) px.` });
    }
    case 'navigate': {
      if (!cmd.url || isUnsafeUrl(cmd.url)) {
        return done({ success: false, blocked: true, message: 'Unsafe or missing navigation URL blocked.' });
      }
      window.location.assign(cmd.url);
      return done({ success: true, message: `Navigating to ${cmd.url}` });
    }
    case 'wait': {
      await new Promise((r) => setTimeout(r, 800));
      return done({ success: true, message: 'Waited for page update.' });
    }
    case 'finish': {
      return done({ success: true, message: 'Agent marked task complete.' });
    }
    case 'highlight': {
      const target = resolveTarget(cmd);
      if (!target) return done({ success: false, message: 'Could not locate target element to highlight.' });
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashHighlight(target);
      return done({ success: true, message: `Highlighted "${cmd.targetDescription}".` });
    }
    case 'extract': {
      const target = resolveTarget(cmd);
      const text = (target ? target.textContent : document.body?.innerText) ?? '';
      return done({
        success: true,
        message: 'Extracted text (must pass local PII redaction before AI use).',
        extractedText: text.trim().slice(0, 4000),
      });
    }
    case 'click': {
      const target = resolveTarget(cmd);
      if (!target) return done({ success: false, message: `Target element not found for "${cmd.targetDescription}".` });
      const textCheck = isForbiddenActionText(`${cmd.targetDescription} ${(target.textContent ?? '').slice(0, 120)}`);
      if (textCheck.forbidden) {
        return done({ success: false, blocked: true, message: textCheck.reason ?? 'Forbidden action blocked.' });
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashHighlight(target);
      (target as HTMLElement).click();
      return done({ success: true, message: `Clicked "${cmd.targetDescription}".` });
    }
    case 'type': {
      const target = resolveTarget(cmd) as HTMLInputElement | HTMLTextAreaElement | null;
      if (!target) return done({ success: false, message: `Input not found for "${cmd.targetDescription}".` });

      const sens = isSensitiveFieldDescriptor({
        type: target.type,
        name: target.name,
        id: target.id,
        autocomplete: target.getAttribute('autocomplete') ?? '',
        placeholder: target.placeholder,
        ariaLabel: target.getAttribute('aria-label') ?? '',
      });
      if (sens.sensitive) {
        return done({ success: false, blocked: true, message: sens.reason ?? 'Sensitive field blocked.' });
      }

      target.focus();
      target.value = cmd.value ?? '';
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      flashHighlight(target);
      return done({ success: true, message: `Entered non-sensitive value into "${cmd.targetDescription}".` });
    }
    case 'select': {
      const target = resolveTarget(cmd) as HTMLSelectElement | null;
      if (!target || target.tagName.toLowerCase() !== 'select') {
        return done({ success: false, message: `Select element not found for "${cmd.targetDescription}".` });
      }
      target.value = cmd.value ?? '';
      target.dispatchEvent(new Event('change', { bubbles: true }));
      flashHighlight(target);
      return done({ success: true, message: `Selected option in "${cmd.targetDescription}".` });
    }
    default:
      return done({ success: false, message: `Unsupported action type: ${cmd.type}` });
  }
}

// Listen for messages from the MV3 background service worker
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'IDOT_GET_PAGE_CONTEXT') {
    sendResponse({ ok: true, context: collectPageContext() });
    return true;
  }

  if (message?.type === 'IDOT_EXECUTE_ACTION' && message.action) {
    executeSafeAction(message.action as ExtensionActionCommand)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  return false;
});

// Bridge between the IDOT-Agent React dashboard (localhost or deployed origin) and the extension
window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || event.data.source !== 'IDOT_DASHBOARD') return;
  const { requestId, type, payload } = event.data;

  if (type === 'PING') {
    window.postMessage(
      { source: 'IDOT_EXTENSION', requestId, ok: true, data: { installed: true, version: '1.0.0' } },
      window.location.origin,
    );
    return;
  }

  chrome.runtime.sendMessage({ type, payload }, (response) => {
    window.postMessage(
      {
        source: 'IDOT_EXTENSION',
        requestId,
        ok: Boolean(response?.ok),
        data: response?.data,
        error: response?.error,
      },
      window.location.origin,
    );
  });
});
