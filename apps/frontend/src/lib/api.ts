import type {
  ApiResponse,
  AuditLogDTO,
  DashboardAnalytics,
  PrivacyPolicySettings,
  RedactionSummary,
  TaskDTO,
  UserDTO,
} from '@idot-agent/shared';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';
const TOKEN_KEY = 'idot_agent_jwt';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 30000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const token = getStoredToken();
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: mergedHeaders,
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => null)) as ApiResponse<T> | null;

    if (!res.ok) {
      throw new ApiError(
        res.status,
        json?.error?.code ?? `HTTP_${res.status}`,
        json?.error?.message ?? `Request failed with status ${res.status}`,
        json?.error?.details,
      );
    }

    if (!json || json.data === undefined) {
      return undefined as T;
    }
    return json.data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error).name === 'AbortError') {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'Request timed out. Check backend availability.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach IDOT-Agent backend server.');
  } finally {
    window.clearTimeout(timer);
  }
}

export interface HealthStatus {
  service: string;
  version: string;
  status: 'ok' | 'partial' | 'degraded';
  database: 'connected' | 'disconnected';
  geminiConfigured: boolean;
  geminiModel: string;
  missingConfig: string[];
  timestamp: string;
}

export const api = {
  health: () => request<HealthStatus>('/health'),

  auth: {
    register: (payload: { name: string; email: string; password: string; organization?: string }) =>
      request<{ token: string; user: UserDTO }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    login: (payload: { email: string; password: string }) =>
      request<{ token: string; user: UserDTO }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    me: () => request<{ user: UserDTO }>('/auth/me'),
    logout: () => request<void>('/auth/logout', { method: 'POST' }),
  },

  users: {
    updateProfile: (payload: { name?: string; organization?: string }) =>
      request<{ user: UserDTO }>('/users/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    changePassword: (payload: { currentPassword: string; newPassword: string }) =>
      request<void>('/users/change-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  privacy: {
    getSettings: () => request<{ settings: PrivacyPolicySettings & { updatedAt?: string } }>('/privacy/settings'),
    updateSettings: (payload: Partial<PrivacyPolicySettings>) =>
      request<{ settings: PrivacyPolicySettings & { updatedAt?: string } }>('/privacy/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    getAuditLogs: (params?: { limit?: number; severity?: string }) => {
      const q = new URLSearchParams();
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.severity) q.set('severity', params.severity);
      return request<{ logs: AuditLogDTO[] }>(`/privacy/audit-logs?${q.toString()}`);
    },
  },

  analytics: {
    getDashboard: () => request<DashboardAnalytics>('/analytics/dashboard'),
  },

  extension: {
    getStatus: () =>
      request<{
        connected: boolean;
        session: {
          extensionId?: string;
          version: string;
          activeTabUrl?: string;
          activeTabTitle?: string;
          capturePermissionGranted: boolean;
          lastHeartbeatAt: string;
        } | null;
      }>('/extension/status'),
  },

  tasks: {
    create: (payload: {
      title?: string;
      goal: string;
      targetUrl?: string;
      pageTitle?: string;
      redactedText: string;
      redactedImageDataUrl?: string;
      redactionSummary: RedactionSummary;
      captchaDetected: boolean;
      domContext?: {
        interactiveElements: Array<{
          tag: string;
          role?: string;
          label?: string;
          selector: string;
          type?: string;
          sensitive: boolean;
        }>;
        hasPasswordField: boolean;
        hasPaymentForm: boolean;
        hasOtpField: boolean;
      };
    }) =>
      request<{ task: TaskDTO; privacyGate: { allowed: boolean; blockCode?: string; blockReason?: string } }>(
        '/tasks',
        { method: 'POST', body: JSON.stringify(payload) },
      ),

    list: (params?: { page?: number; limit?: number; status?: string; search?: string }) => {
      const q = new URLSearchParams();
      if (params?.page) q.set('page', String(params.page));
      if (params?.limit) q.set('limit', String(params.limit));
      if (params?.status) q.set('status', params.status);
      if (params?.search) q.set('search', params.search);
      return request<{
        tasks: TaskDTO[];
        pagination: { page: number; limit: number; total: number; totalPages: number };
      }>(`/tasks?${q.toString()}`);
    },

    getById: (id: string) => request<{ task: TaskDTO }>(`/tasks/${id}`),
    cancel: (id: string) => request<{ task: TaskDTO }>(`/tasks/${id}/cancel`, { method: 'POST' }),
    delete: (id: string) => request<void>(`/tasks/${id}`, { method: 'DELETE' }),
    approveStep: (id: string, stepNumber: number, approved: boolean) =>
      request<{ task: TaskDTO }>(`/tasks/${id}/approve-step`, {
        method: 'POST',
        body: JSON.stringify({ stepNumber, approved }),
      }),
    verifyStep: (
      id: string,
      payload: {
        stepNumber: number;
        status: 'completed' | 'failed' | 'skipped' | 'blocked';
        verificationNotes?: string;
        error?: string;
        durationMs?: number;
      },
    ) =>
      request<{ task: TaskDTO }>(`/tasks/${id}/verify-step`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  agent: {
    status: () => request<{ geminiConfigured: boolean; geminiModel: string }>('/agent/status'),
    analyze: (payload: {
      taskId: string;
      aiTransmissionApproved: true;
      redactedText: string;
      redactedImageDataUrl?: string;
      redactionSummary: RedactionSummary;
      domContext?: {
        interactiveElements: Array<{
          tag: string;
          role?: string;
          label?: string;
          selector: string;
          type?: string;
          sensitive: boolean;
        }>;
        hasPasswordField: boolean;
        hasPaymentForm: boolean;
        hasOtpField: boolean;
      };
    }) =>
      request<{ task: TaskDTO }>('/agent/analyze', {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: 40000,
      }),
  },
};
