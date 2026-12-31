import { Response, NextFunction } from 'express';
import { Task } from '../models/Task.js';
import { PrivacySettings } from '../models/PrivacySettings.js';
import { AuthRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { serializeTask } from '../services/analyticsService.js';
import { recordAuditLog } from '../services/auditService.js';
import { runServerPrivacyGate } from '../services/privacyGate.js';
import { activeAbortControllers } from './agentController.js';

export async function createTask(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const {
      title,
      goal,
      targetUrl,
      pageTitle,
      redactedText,
      redactedImageDataUrl,
      redactionSummary,
      captchaDetected,
      domContext,
    } = req.body;

    const settings = await PrivacySettings.findOne({ userId: req.userId });

    // Run server-side privacy gate immediately to flag blocked tasks early (does NOT transmit to AI)
    const gate = runServerPrivacyGate({
      goal,
      redactedText: redactedText ?? '',
      targetUrl,
      redactionSummary,
      captchaDetected,
      domHasPasswordField: domContext?.hasPasswordField,
      domHasPaymentForm: domContext?.hasPaymentForm,
      domHasOtpField: domContext?.hasOtpField,
      settings,
    });

    const autoTitle =
      title || (goal.length > 60 ? `${goal.slice(0, 57).trim()}...` : goal);

    const status = !gate.allowed
      ? gate.blockCode === 'CAPTCHA_DETECTED' ||
        gate.blockCode === 'BLOCKED_DOMAIN' ||
        gate.blockCode === 'SENSITIVE_FORM_DETECTED'
        ? 'blocked'
        : 'awaiting_approval'
      : 'awaiting_approval';

    const task = await Task.create({
      userId: req.userId,
      title: autoTitle,
      goal,
      targetUrl,
      pageTitle,
      status,
      aiTransmissionApproved: false,
      redactionSummary,
      redactedTextPreview: (redactedText ?? '').slice(0, 4000),
      redactedImageDataUrl: settings?.storeRedactedScreenshots ? redactedImageDataUrl : undefined,
      detectedRisks: !gate.allowed && gate.blockReason ? [gate.blockReason] : [],
      captchaDetected: Boolean(captchaDetected || gate.captchaDetected),
      steps: [],
    });

    await recordAuditLog({
      userId: req.userId!,
      taskId: String(task._id),
      eventType: !gate.allowed ? 'privacy.transmission_blocked' : 'privacy.redaction_applied',
      severity: !gate.allowed ? 'warning' : 'info',
      message: !gate.allowed
        ? `Task created with privacy warning: ${gate.blockReason}`
        : redactionSummary.totalRedacted > 0
          ? `Task created after local redaction (${redactionSummary.totalRedacted} item(s) masked).`
          : 'Task created after local scan (no PII detected).',
      metadata: {
        totalDetected: redactionSummary.totalDetected,
        totalRedacted: redactionSummary.totalRedacted,
        categories: redactionSummary.categories,
        gateAllowed: gate.allowed,
        blockCode: gate.blockCode,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Task created and screened by privacy gate.',
      data: {
        task: serializeTask(task),
        privacyGate: gate,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function listTasks(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const filter: Record<string, unknown> = { userId: req.userId };
    if (status && status !== 'all') {
      filter.status = status;
    }
    if (search) {
      filter.$or = [
        { title: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
        { goal: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
        { targetUrl: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      ];
    }

    const [tasks, total] = await Promise.all([
      Task.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-redactedImageDataUrl')
        .lean(),
      Task.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        tasks: tasks.map((t) => serializeTask(t)),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTaskById(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!task) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');
    }
    res.status(200).json({
      success: true,
      data: { task: serializeTask(task) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelTask(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.userId });
    if (!task) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');
    }

    task.cancelRequested = true;
    if (!['completed', 'failed'].includes(task.status)) {
      task.status = 'cancelled';
    }
    await task.save();

    const controller = activeAbortControllers.get(String(task._id));
    if (controller) {
      controller.abort();
      activeAbortControllers.delete(String(task._id));
    }

    await recordAuditLog({
      userId: req.userId!,
      taskId: String(task._id),
      eventType: 'agent.task_cancelled',
      severity: 'info',
      message: `Task "${task.title}" was cancelled by user.`,
    });

    res.status(200).json({
      success: true,
      message: 'Task cancelled.',
      data: { task: serializeTask(task) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteTask(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const deleted = await Task.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!deleted) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');
    }
    res.status(200).json({
      success: true,
      message: 'Task deleted.',
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}
