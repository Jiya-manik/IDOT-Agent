export interface ExtensionConfig {
  backendUrl: string;
  dashboardUrl: string;
  authToken: string;
  capturePermissionGranted: boolean;
}

export interface TabInfo {
  id: number;
  windowId?: number;
  url: string;
  title: string;
  favIconUrl?: string;
}

export interface DomElementSummary {
  tag: string;
  role?: string;
  label?: string;
  selector: string;
  type?: string;
  sensitive: boolean;
}

export interface PageContextSnapshot {
  url: string;
  title: string;
  interactiveElements: DomElementSummary[];
  captchaDetected: boolean;
  hasPasswordField: boolean;
  hasPaymentForm: boolean;
  hasOtpField: boolean;
  capturedAt: string;
}

export interface ExtensionActionCommand {
  id: string;
  type: 'navigate' | 'scroll' | 'click' | 'type' | 'select' | 'highlight' | 'extract' | 'wait' | 'finish' | 'blocked';
  targetDescription: string;
  selector?: string;
  coordinates?: { x: number; y: number };
  value?: string;
  url?: string;
  scrollDelta?: { x: number; y: number };
}

export interface ExtensionActionResult {
  success: boolean;
  blocked?: boolean;
  message: string;
  extractedText?: string;
  durationMs: number;
}
