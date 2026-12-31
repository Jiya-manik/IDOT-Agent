import { AuditLog } from '../models/AuditLog.js';
import type { AuditLogDTO } from '@idot-agent/shared';

interface RecordAuditParams {
  userId: string;
  taskId?: string;
  eventType: AuditLogDTO['eventType'];
  severity?: AuditLogDTO['severity'];
  message: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  try {
    await AuditLog.create({
      userId: params.userId,
      taskId: params.taskId,
      eventType: params.eventType,
      severity: params.severity ?? 'info',
      message: params.message,
      metadata: params.metadata,
    });
  } catch (err) {
    // Audit write failures should never crash user-facing control paths, but must be logged.
    console.warn('[AUDIT] Failed to persist audit log:', err instanceof Error ? err.message : err);
  }
}
