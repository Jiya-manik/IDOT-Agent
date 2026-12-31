import { Response, NextFunction } from 'express';
import { ExtensionSession } from '../models/ExtensionSession.js';
import { AuthRequest } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';

export async function recordHeartbeat(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { extensionId, version, activeTabUrl, activeTabTitle, capturePermissionGranted } = req.body;

    const existing = await ExtensionSession.findOne({ userId: req.userId });
    const session = await ExtensionSession.findOneAndUpdate(
      { userId: req.userId },
      {
        extensionId,
        version,
        activeTabUrl,
        activeTabTitle,
        capturePermissionGranted,
        lastHeartbeatAt: new Date(),
      },
      { new: true, upsert: true },
    );

    if (!existing) {
      await recordAuditLog({
        userId: req.userId!,
        eventType: 'extension.connected',
        severity: 'info',
        message: `Chrome Extension v${version} connected.`,
      });
    }

    res.status(200).json({
      success: true,
      data: {
        connected: true,
        session: {
          extensionId: session.extensionId,
          version: session.version,
          activeTabUrl: session.activeTabUrl,
          activeTabTitle: session.activeTabTitle,
          capturePermissionGranted: session.capturePermissionGranted,
          lastHeartbeatAt: session.lastHeartbeatAt.toISOString(),
        },
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function getExtensionStatus(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const session = await ExtensionSession.findOne({ userId: req.userId }).lean();
    if (!session) {
      res.status(200).json({
        success: true,
        data: { connected: false, session: null },
        requestId: req.requestId,
      });
      return;
    }

    const ageMs = Date.now() - new Date(session.lastHeartbeatAt).getTime();
    const connected = ageMs < 5 * 60 * 1000;

    res.status(200).json({
      success: true,
      data: {
        connected,
        session: {
          extensionId: session.extensionId,
          version: session.version,
          activeTabUrl: session.activeTabUrl,
          activeTabTitle: session.activeTabTitle,
          capturePermissionGranted: session.capturePermissionGranted,
          lastHeartbeatAt: new Date(session.lastHeartbeatAt).toISOString(),
        },
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}
