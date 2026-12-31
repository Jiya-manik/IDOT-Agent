import type { ExtensionConfig, TabInfo } from './types.js';

const DEFAULT_CONFIG: ExtensionConfig = {
  backendUrl: 'http://localhost:5000/api',
  dashboardUrl: 'http://localhost:5173',
  authToken: '',
  capturePermissionGranted: false,
};

async function getConfig(): Promise<ExtensionConfig> {
  const stored = await chrome.storage.local.get('idotConfig');
  return { ...DEFAULT_CONFIG, ...(stored.idotConfig ?? {}) };
}

async function saveConfig(patch: Partial<ExtensionConfig>): Promise<ExtensionConfig> {
  const next = { ...(await getConfig()), ...patch };
  await chrome.storage.local.set({ idotConfig: next });
  return next;
}

async function getActiveTab(): Promise<TabInfo | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) return null;
  return {
    id: tab.id,
    windowId: tab.windowId,
    url: tab.url ?? '',
    title: tab.title ?? 'Untitled Tab',
    favIconUrl: tab.favIconUrl,
  };
}

async function sendHeartbeat(): Promise<boolean> {
  const cfg = await getConfig();
  if (!cfg.authToken) return false;
  const tab = await getActiveTab();
  try {
    const res = await fetch(`${cfg.backendUrl.replace(/\/$/, '')}/extension/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.authToken}`,
      },
      body: JSON.stringify({
        extensionId: chrome.runtime.id,
        version: chrome.runtime.getManifest().version,
        activeTabUrl: tab?.url,
        activeTabTitle: tab?.title,
        capturePermissionGranted: cfg.capturePermissionGranted,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function captureActiveTab(): Promise<{ dataUrl: string; tab: TabInfo; context?: unknown }> {
  const cfg = await getConfig();
  if (!cfg.capturePermissionGranted) {
    throw new Error('Screen capture permission is disabled. Enable it in the IDOT-Agent extension popup first.');
  }

  const tab = await getActiveTab();
  if (!tab) throw new Error('No active browser tab detected.');
  if (/^(chrome|edge|about|chrome-extension):/i.test(tab.url)) {
    throw new Error('Browser system pages cannot be captured. Switch to a regular http/https website.');
  }

  const dataUrl =
    tab.windowId !== undefined
      ? await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' })
      : await chrome.tabs.captureVisibleTab({ format: 'png' });

  let context: unknown;
  try {
    const ctxResp = await chrome.tabs.sendMessage(tab.id, { type: 'IDOT_GET_PAGE_CONTEXT' });
    context = ctxResp?.context;
  } catch {
    context = undefined;
  }

  await chrome.storage.local.set({
    lastCapture: { dataUrl, tab, context, capturedAt: new Date().toISOString() },
  });

  void sendHeartbeat();
  return { dataUrl, tab, context };
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get('idotConfig');
  if (!existing.idotConfig) {
    await chrome.storage.local.set({ idotConfig: DEFAULT_CONFIG });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;

  if (type === 'GET_STATE') {
    Promise.all([getConfig(), getActiveTab()]).then(([config, tab]) => {
      sendResponse({ ok: true, data: { config, tab } });
    });
    return true;
  }

  if (type === 'UPDATE_CONFIG') {
    saveConfig(message.payload ?? {})
      .then((config) => {
        void sendHeartbeat();
        sendResponse({ ok: true, data: { config } });
      })
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (type === 'CAPTURE_ACTIVE_TAB') {
    captureActiveTab()
      .then((capture) => sendResponse({ ok: true, data: capture }))
      .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  }

  if (type === 'GET_LAST_CAPTURE') {
    chrome.storage.local.get('lastCapture').then((stored) => {
      sendResponse({ ok: true, data: stored.lastCapture ?? null });
    });
    return true;
  }

  if (type === 'CLEAR_LAST_CAPTURE') {
    chrome.storage.local.remove('lastCapture').then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (type === 'EXECUTE_ACTION_ON_TAB') {
    const action = message.payload?.action;
    const tabId = message.payload?.tabId;
    (async () => {
      const targetTabId = tabId ?? (await getActiveTab())?.id;
      if (targetTabId === undefined) throw new Error('No active tab available for action execution.');
      const resp = await chrome.tabs.sendMessage(targetTabId, {
        type: 'IDOT_EXECUTE_ACTION',
        action,
      });
      return resp;
    })()
      .then((resp) => sendResponse({ ok: Boolean(resp?.ok), data: resp?.result, error: resp?.error }))
      .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    return true;
  }

  if (type === 'OPEN_DASHBOARD') {
    getConfig().then((cfg) => {
      chrome.tabs.create({ url: `${cfg.dashboardUrl.replace(/\/$/, '')}/workspace` });
      sendResponse({ ok: true });
    });
    return true;
  }

  if (type === 'SEND_HEARTBEAT') {
    sendHeartbeat().then((ok) => sendResponse({ ok }));
    return true;
  }

  return false;
});
