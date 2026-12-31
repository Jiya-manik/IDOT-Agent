export type PiiCategory =
  | 'email'
  | 'phone'
  | 'credit_card'
  | 'ssn'
  | 'api_key'
  | 'ip_address'
  | 'iban'
  | 'dob'
  | 'address'
  | 'credential'
  | 'national_id';

export type PiiSeverity = 'low' | 'medium' | 'high' | 'critical';

export type RedactionStyle = 'blackout' | 'blur' | 'pixelate';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrWord {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  lineIndex?: number;
}

export interface OcrLine {
  text: string;
  confidence: number;
  bbox: BoundingBox;
  words: OcrWord[];
}

export interface OcrResult {
  fullText: string;
  confidence: number;
  imageWidth: number;
  imageHeight: number;
  words: OcrWord[];
  lines: OcrLine[];
  durationMs: number;
}

export interface PiiMatch {
  id: string;
  category: PiiCategory;
  severity: PiiSeverity;
  /** Masked preview safe for UI/logging (never raw secret in logs) */
  maskedValue: string;
  /** Original raw text — kept strictly local, stripped before backend transmission */
  startIndex: number;
  endIndex: number;
  confidence: number;
  source: 'pattern' | 'context' | 'dom';
  reason: string;
}

export interface RedactionRegion {
  id: string;
  category: PiiCategory;
  severity: PiiSeverity;
  maskedPreview: string;
  bbox: BoundingBox;
  enabled: boolean;
  reason: string;
  source: 'ocr' | 'manual' | 'dom';
}

export interface RedactionSummary {
  totalDetected: number;
  totalRedacted: number;
  totalSkipped: number;
  categories: Record<string, number>;
  residualPiiCount: number;
  isSafeForTransmission: boolean;
  imageHashSha256?: string;
  style: RedactionStyle;
}

export type TaskStatus =
  | 'draft'
  | 'awaiting_approval'
  | 'planning'
  | 'awaiting_action_approval'
  | 'executing'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'blocked';

export type AgentActionType =
  | 'navigate'
  | 'scroll'
  | 'click'
  | 'type'
  | 'select'
  | 'highlight'
  | 'extract'
  | 'wait'
  | 'finish'
  | 'blocked';

export type RiskLevel = 'low' | 'medium' | 'high' | 'forbidden';

export interface AgentAction {
  id: string;
  type: AgentActionType;
  targetDescription: string;
  selector?: string;
  coordinates?: { x: number; y: number };
  value?: string;
  url?: string;
  scrollDelta?: { x: number; y: number };
  explanation: string;
  expectedOutcome: string;
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  blockedReason?: string;
}

export interface TaskStep {
  stepNumber: number;
  title: string;
  reasoning: string;
  action: AgentAction;
  status: 'pending' | 'awaiting_approval' | 'running' | 'verified' | 'completed' | 'failed' | 'skipped' | 'blocked';
  verificationNotes?: string;
  error?: string;
  attempts: number;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
}

export interface PrivacyPolicySettings {
  enabledCategories: Record<PiiCategory, boolean>;
  redactionStyle: RedactionStyle;
  redactionPaddingPx: number;
  requireApprovalBeforeAi: boolean;
  requireApprovalBeforeConsequentialAction: boolean;
  blockSensitiveDomains: boolean;
  blockedDomains: string[];
  allowLocalOcrOnly: boolean;
  storeRedactedScreenshots: boolean;
  retentionDays: number;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  organization?: string;
  avatarColor: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface TaskDTO {
  id: string;
  userId: string;
  title: string;
  goal: string;
  targetUrl?: string;
  pageTitle?: string;
  status: TaskStatus;
  explanation?: string;
  aiSummary?: string;
  aiConfidence?: number;
  aiModel?: string;
  aiTransmissionApproved: boolean;
  aiApprovedAt?: string;
  redactionSummary: RedactionSummary;
  redactedTextPreview?: string;
  redactedImageDataUrl?: string;
  steps: TaskStep[];
  detectedRisks: string[];
  captchaDetected: boolean;
  error?: string;
  durationMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDTO {
  id: string;
  userId: string;
  taskId?: string;
  eventType:
    | 'auth.login'
    | 'auth.register'
    | 'auth.password_change'
    | 'privacy.settings_updated'
    | 'privacy.redaction_applied'
    | 'privacy.transmission_blocked'
    | 'privacy.transmission_approved'
    | 'agent.plan_created'
    | 'agent.action_approved'
    | 'agent.action_blocked'
    | 'agent.action_executed'
    | 'agent.task_cancelled'
    | 'extension.connected'
    | 'extension.captured';
  severity: 'info' | 'warning' | 'critical';
  message: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

export interface DashboardAnalytics {
  totalTasks: number;
  completedTasks: number;
  blockedTasks: number;
  failedTasks: number;
  activeTasks: number;
  totalPiiRedacted: number;
  transmissionsBlocked: number;
  avgTaskDurationMs: number;
  categoryBreakdown: Array<{ category: string; count: number }>;
  dailyActivity: Array<{ date: string; tasks: number; piiRedacted: number; blocked: number }>;
  recentTasks: TaskDTO[];
}
