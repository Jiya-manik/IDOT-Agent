const tabTitleEl = document.getElementById('tabTitle') as HTMLElement;
const tabUrlEl = document.getElementById('tabUrl') as HTMLElement;
const captureToggle = document.getElementById('capturePermissionToggle') as HTMLInputElement;
const captureBtn = document.getElementById('captureBtn') as HTMLButtonElement;
const openDashboardBtn = document.getElementById('openDashboardBtn') as HTMLButtonElement;
const saveConfigBtn = document.getElementById('saveConfigBtn') as HTMLButtonElement;
const backendUrlInput = document.getElementById('backendUrl') as HTMLInputElement;
const dashboardUrlInput = document.getElementById('dashboardUrl') as HTMLInputElement;
const authTokenInput = document.getElementById('authToken') as HTMLInputElement;
const feedbackEl = document.getElementById('feedback') as HTMLElement;
const statusBadge = document.getElementById('statusBadge') as HTMLElement;

function showFeedback(message: string, kind: 'ok' | 'err') {
  feedbackEl.textContent = message;
  feedbackEl.className = `feedback ${kind}`;
}

async function loadState() {
  chrome.runtime.sendMessage({ type: 'GET_STATE' }, (resp) => {
    if (!resp?.ok) {
      showFeedback('Could not read extension state.', 'err');
      return;
    }
    const { config, tab } = resp.data;
    tabTitleEl.textContent = tab?.title ?? 'No active tab';
    tabUrlEl.textContent = tab?.url ?? '—';
    captureToggle.checked = Boolean(config?.capturePermissionGranted);
    backendUrlInput.value = config?.backendUrl ?? 'http://localhost:5000/api';
    dashboardUrlInput.value = config?.dashboardUrl ?? 'http://localhost:5173';
    authTokenInput.value = config?.authToken ?? '';
    if (config?.authToken) {
      statusBadge.textContent = 'Paired';
      statusBadge.className = 'badge badge-ok';
    }
  });
}

captureToggle.addEventListener('change', () => {
  chrome.runtime.sendMessage(
    { type: 'UPDATE_CONFIG', payload: { capturePermissionGranted: captureToggle.checked } },
    (resp) => {
      if (resp?.ok) {
        showFeedback(
          captureToggle.checked
            ? 'Screen capture permission enabled (local OCR only).'
            : 'Screen capture permission revoked.',
          'ok',
        );
      }
    },
  );
});

captureBtn.addEventListener('click', () => {
  captureBtn.disabled = true;
  captureBtn.textContent = 'Capturing locally...';
  chrome.runtime.sendMessage({ type: 'CAPTURE_ACTIVE_TAB' }, (resp) => {
    captureBtn.disabled = false;
    captureBtn.textContent = 'Capture Tab for Redaction';
    if (!resp?.ok) {
      showFeedback(resp?.error ?? 'Capture failed.', 'err');
      return;
    }
    showFeedback('Screenshot captured locally! Open Agent Workspace to run OCR & PII redaction.', 'ok');
  });
});

openDashboardBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
});

saveConfigBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    {
      type: 'UPDATE_CONFIG',
      payload: {
        backendUrl: backendUrlInput.value.trim(),
        dashboardUrl: dashboardUrlInput.value.trim(),
        authToken: authTokenInput.value.trim(),
      },
    },
    (resp) => {
      if (resp?.ok) {
        showFeedback('Settings saved. Syncing heartbeat with backend...', 'ok');
        chrome.runtime.sendMessage({ type: 'SEND_HEARTBEAT' }, (hb) => {
          if (hb?.ok) {
            statusBadge.textContent = 'Connected';
            statusBadge.className = 'badge badge-ok';
            showFeedback('Connected to IDOT-Agent backend successfully.', 'ok');
          } else {
            showFeedback('Settings saved, but backend heartbeat failed (check URL or token).', 'err');
          }
        });
      }
    },
  );
});

void loadState();
