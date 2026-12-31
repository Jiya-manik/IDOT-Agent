export interface ExtensionCapturePayload {
  dataUrl: string;
  tab: { id: number; url: string; title: string };
  context?: {
    url: string;
    title: string;
    interactiveElements: Array<{
      tag: string;
      role?: string;
      label?: string;
      selector: string;
      type?: string;
      sensitive: boolean;
    }>;
    captchaDetected: boolean;
    hasPasswordField: boolean;
    hasPaymentForm: boolean;
    hasOtpField: boolean;
  };
  capturedAt?: string;
}

interface BridgeResponse<T = unknown> {
  source: 'IDOT_EXTENSION';
  requestId: string;
  ok: boolean;
  data?: T;
  error?: string;
}

function sendBridgeMessage<T = unknown>(type: string, payload?: unknown, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', handler);
      reject(new Error('IDOT-Agent Chrome Extension did not respond. Ensure it is installed and loaded.'));
    }, timeoutMs);

    const handler = (event: MessageEvent<BridgeResponse<T>>) => {
      if (
        event.source !== window ||
        !event.data ||
        event.data.source !== 'IDOT_EXTENSION' ||
        event.data.requestId !== requestId
      ) {
        return;
      }
      window.clearTimeout(timer);
      window.removeEventListener('message', handler);
      if (event.data.ok) {
        resolve(event.data.data as T);
      } else {
        reject(new Error(event.data.error || 'Extension action failed.'));
      }
    };

    window.addEventListener('message', handler);
    window.postMessage({ source: 'IDOT_DASHBOARD', requestId, type, payload }, window.location.origin);
  });
}

export const extensionBridge = {
  async ping(): Promise<{ installed: boolean; version?: string }> {
    try {
      return await sendBridgeMessage<{ installed: boolean; version: string }>('PING', undefined, 900);
    } catch {
      return { installed: false };
    }
  },
  getLastCapture: () => sendBridgeMessage<ExtensionCapturePayload | null>('GET_LAST_CAPTURE'),
  clearLastCapture: () => sendBridgeMessage<void>('CLEAR_LAST_CAPTURE'),
  executeAction: (action: Record<string, unknown>, tabId?: number) =>
    sendBridgeMessage<{ success: boolean; blocked?: boolean; message: string; durationMs: number }>(
      'EXECUTE_ACTION_ON_TAB',
      { action, tabId },
      10000,
    ),
};
