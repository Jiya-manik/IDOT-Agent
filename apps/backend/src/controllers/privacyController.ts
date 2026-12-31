import { Response, NextFunction } from 'express';
import { DEFAULT_ENABLED_CATEGORIES, DEFAULT_PRIVACY_SETTINGS } from '@idot-agent/shared';
import { PrivacySettings } from '../models/PrivacySettings.js';
import { AuditLog } from '../models/AuditLog.js';
import { AuthRequest } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';

function serializePrivacySettings(doc: {
  enabledCategories: Record<string, boolean>;
  redactionStyle: string;
  redactionPaddingPx: number;
  requireApprovalBeforeAi: boolean;
  requireApprovalBeforeConsequentialAction: boolean;
  blockSensitiveDomains: boolean;
  blockedDomains: string[];
  allowLocalOcrOnly: boolean;
  storeRedactedScreenshots: boolean;
  retentionDays: number;
  updatedAt?: Date;
}) {
  return {
    enabledCategories: { ...DEFAULT_ENABLED_CATEGORIES, ...doc.enabledCategories },
    redactionStyle: doc.redactionStyle,
    redactionPaddingPx: doc.redactionPaddingPx,
    requireApprovalBeforeAi: doc.requireApprovalBeforeAi,
    requireApprovalBeforeConsequentialAction: doc.requireApprovalBeforeConsequentialAction,
    blockSensitiveDomains: doc.blockSensitiveDomains,
    blockedDomains: doc.blockedDomains,
    allowLocalOcrOnly: doc.allowLocalOcrOnly,
    storeRedactedScreenshots: doc.storeRedactedScreenshots,
    retentionDays: doc.retentionDays,
    updatedAt: doc.updatedAt?.toISOString(),
  };
}

export async function getPrivacySettings(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    let settings = await PrivacySettings.findOne({ userId: req.userId });
    if (!settings) {
      settings = await PrivacySettings.create({ userId: req.userId, ...DEFAULT_PRIVACY_SETTINGS });
    }
    res.status(200).json({
      success: true,
      data: { settings: serializePrivacySettings(settings) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function updatePrivacySettings(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    let settings = await PrivacySettings.findOne({ userId: req.userId });
    if (!settings) {
      settings = await PrivacySettings.create({ userId: req.userId, ...DEFAULT_PRIVACY_SETTINGS });
    }

    const patch = req.body as Record<string, unknown>;
    if (patch.enabledCategories && typeof patch.enabledCategories === 'object') {
      settings.enabledCategories = {
        ...DEFAULT_ENABLED_CATEGORIES,
        ...settings.enabledCategories,
        ...(patch.enabledCategories as Record<string, boolean>),
      };
      settings.markModified('enabledCategories');
    }

    const scalarFields = [
      'redactionStyle',
      'redactionPaddingPx',
      'requireApprovalBeforeAi',
      'requireApprovalBeforeConsequentialAction',
      'blockSensitiveDomains',
      'blockedDomains',
      'allowLocalOcrOnly',
      'storeRedactedScreenshots',
      'retentionDays',
    ] as const;

    for (const field of scalarFields) {
      if (patch[field] !== undefined) {
        (settings as unknown as Record<string, unknown>)[field] = patch[field];
      }
    }

    await settings.save();

    await recordAuditLog({
      userId: req.userId!,
      eventType: 'privacy.settings_updated',
      severity: 'info',
      message: 'Privacy and redaction policy settings updated.',
      metadata: {
        redactionStyle: settings.redactionStyle,
        allowLocalOcrOnly: settings.allowLocalOcrOnly,
        requireApprovalBeforeAi: settings.requireApprovalBeforeAi,
        blockedDomainsCount: settings.blockedDomains.length,
      },
    });

    res.status(200).json({
      success: true,
      message: 'Privacy settings saved.',
      data: { settings: serializePrivacySettings(settings) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAuditLogs(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const filter: Record<string, unknown> = { userId: req.userId };
    if (severity && ['info', 'warning', 'critical'].includes(severity)) {
      filter.severity = severity;
    }

    const logs = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    res.status(200).json({
      success: true,
      data: {
        logs: logs.map((l) => ({
          id: String(l._id),
          userId: String(l.userId),
          taskId: l.taskId ? String(l.taskId) : undefined,
          eventType: l.eventType,
          severity: l.severity,
          message: l.message,
          metadata: l.metadata,
          createdAt: new Date(l.createdAt).toISOString(),
        })),
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}
