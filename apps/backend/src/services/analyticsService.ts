import mongoose from 'mongoose';
import { Task } from '../models/Task.js';
import { AuditLog } from '../models/AuditLog.js';
import type { DashboardAnalytics, TaskDTO } from '@idot-agent/shared';

export function serializeTask(doc: {
  _id: unknown;
  userId: unknown;
  title: string;
  goal: string;
  targetUrl?: string;
  pageTitle?: string;
  status: TaskDTO['status'];
  explanation?: string;
  aiSummary?: string;
  aiConfidence?: number;
  aiModel?: string;
  aiTransmissionApproved: boolean;
  aiApprovedAt?: Date;
  redactionSummary: TaskDTO['redactionSummary'];
  redactedTextPreview?: string;
  redactedImageDataUrl?: string;
  steps: TaskDTO['steps'];
  detectedRisks: string[];
  captchaDetected: boolean;
  error?: string;
  durationMs?: number;
  createdAt: Date;
  updatedAt: Date;
}): TaskDTO {
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    title: doc.title,
    goal: doc.goal,
    targetUrl: doc.targetUrl,
    pageTitle: doc.pageTitle,
    status: doc.status,
    explanation: doc.explanation,
    aiSummary: doc.aiSummary,
    aiConfidence: doc.aiConfidence,
    aiModel: doc.aiModel,
    aiTransmissionApproved: doc.aiTransmissionApproved,
    aiApprovedAt: doc.aiApprovedAt ? doc.aiApprovedAt.toISOString() : undefined,
    redactionSummary: doc.redactionSummary,
    redactedTextPreview: doc.redactedTextPreview,
    redactedImageDataUrl: doc.redactedImageDataUrl,
    steps: doc.steps ?? [],
    detectedRisks: doc.detectedRisks ?? [],
    captchaDetected: Boolean(doc.captchaDetected),
    error: doc.error,
    durationMs: doc.durationMs,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function getUserDashboardAnalytics(userId: string): Promise<DashboardAnalytics> {
  const objectId = new mongoose.Types.ObjectId(userId);
  const tasks = await Task.find({ userId: objectId }).sort({ createdAt: -1 }).lean();

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const blockedTasks = tasks.filter((t) => t.status === 'blocked').length;
  const failedTasks = tasks.filter((t) => t.status === 'failed').length;
  const activeTasks = tasks.filter((t) =>
    ['draft', 'awaiting_approval', 'planning', 'awaiting_action_approval', 'executing', 'verifying'].includes(t.status),
  ).length;

  const totalPiiRedacted = tasks.reduce((sum, t) => sum + (t.redactionSummary?.totalRedacted ?? 0), 0);

  const durations = tasks.map((t) => t.durationMs).filter((d): d is number => typeof d === 'number' && d > 0);
  const avgTaskDurationMs = durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  const transmissionsBlocked = await AuditLog.countDocuments({
    userId: objectId,
    eventType: 'privacy.transmission_blocked',
  });

  const categoryTotals: Record<string, number> = {};
  for (const t of tasks) {
    const cats = (t.redactionSummary?.categories ?? {}) as Record<string, number>;
    for (const [k, v] of Object.entries(cats)) {
      categoryTotals[k] = (categoryTotals[k] ?? 0) + Number(v || 0);
    }
  }

  const categoryBreakdown = Object.entries(categoryTotals)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  // Build last 7 days activity buckets from real tasks
  const dayBuckets: Map<string, { date: string; tasks: number; piiRedacted: number; blocked: number }> = new Map();
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dayBuckets.set(key, { date: key, tasks: 0, piiRedacted: 0, blocked: 0 });
  }

  for (const t of tasks) {
    const key = new Date(t.createdAt).toISOString().slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (bucket) {
      bucket.tasks += 1;
      bucket.piiRedacted += t.redactionSummary?.totalRedacted ?? 0;
      if (t.status === 'blocked') bucket.blocked += 1;
    }
  }

  return {
    totalTasks,
    completedTasks,
    blockedTasks,
    failedTasks,
    activeTasks,
    totalPiiRedacted,
    transmissionsBlocked,
    avgTaskDurationMs,
    categoryBreakdown,
    dailyActivity: Array.from(dayBuckets.values()),
    recentTasks: tasks.slice(0, 6).map((t) => serializeTask({ ...t, redactedImageDataUrl: undefined })),
  };
}
