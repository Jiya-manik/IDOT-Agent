import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString();
}

export function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export const PII_CATEGORY_LABELS: Record<string, string> = {
  email: 'Email Addresses',
  phone: 'Phone Numbers',
  credit_card: 'Payment Cards (Luhn)',
  ssn: 'Social Security (SSN)',
  api_key: 'API Keys & Tokens',
  ip_address: 'IPv4 Addresses',
  iban: 'IBAN Bank Accounts',
  dob: 'Dates of Birth',
  address: 'Street Addresses',
  credential: 'Passwords / OTP / CVV',
  national_id: 'National / Tax IDs',
};

export const TASK_STATUS_META: Record<
  string,
  { label: string; colorClass: string }
> = {
  draft: { label: 'Draft', colorClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  awaiting_approval: { label: 'Awaiting Approval', colorClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  planning: { label: 'AI Planning', colorClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  awaiting_action_approval: { label: 'Confirm Action', colorClass: 'bg-violet-50 text-violet-700 border-violet-200' },
  executing: { label: 'Executing', colorClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  verifying: { label: 'Verifying', colorClass: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  completed: { label: 'Completed', colorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  failed: { label: 'Failed', colorClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  cancelled: { label: 'Cancelled', colorClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  blocked: { label: 'Blocked (Safety)', colorClass: 'bg-red-50 text-red-700 border-red-200' },
};
