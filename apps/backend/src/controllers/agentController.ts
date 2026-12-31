import { Response, NextFunction } from 'express';
import { detectPii, DEFAULT_ENABLED_CATEGORIES, PiiCategory } from '@idot-agent/shared';
import { Task } from '../models/Task.js';
import { PrivacySettings } from '../models/PrivacySettings.js';
import { AuthRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { runServerPrivacyGate } from '../services/privacyGate.js';
import { analyzeWithGeminiVision, isGeminiConfigured } from '../services/geminiVision.js';
import { buildSafeTaskSteps } from '../services/agentPlanner.js';
import { recordAuditLog } from '../services/auditService.js';
import { serializeTask } from '../services/analyticsService.js';

/** Tracks in-flight Gemini Vision requests so users can cancel them immediately. */
export const activeAbortControllers = new Map<string, AbortController>();

/**
 * Stateless server-side PII scan check (used for verification & preview without storing data).
 */
export async function scanTextForPii(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const settings = await PrivacySettings.findOne({ userId: req.userId });
    const enabledCategories = (settings?.enabledCategories ?? DEFAULT_ENABLED_CATEGORIES) as Partial<
      Record<PiiCategory, boolean>
    >;
    const result = detectPii(text, enabledCategories);

    // NEVER return rawValuesById from the server API — only masked previews & redacted text
    res.status(200).json({
      success: true,
      data: {
        matches: result.matches,
        redactedText: result.redactedText,
        categoryCounts: result.categoryCounts,
        totalDetected: result.matches.length,
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Main AI Vision reasoning & planning endpoint.
 * Enforces:
 * 1. Explicit user approval (`aiTransmissionApproved: true`)
 * 2. Second-pass server-side privacy gate (blocks unredacted PII, CAPTCHAs, blocked domains, local-only mode)
 * 3. Server-side Gemini Vision API call with timeout, retry, and abort support
 * 4. Hard safety guardrails on every proposed action step
 */
export async function analyzeTask(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const startedAt = Date.now();
  const { taskId, redactedText, redactedImageDataUrl, redactionSummary, domContext } = req.body;
  let controller: AbortController | undefined;

  try {
    const task = await Task.findOne({ _id: taskId, userId: req.userId });
    if (!task) {
      throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');
    }

    if (task.cancelRequested || task.status === 'cancelled') {
      throw new AppError(409, 'TASK_CANCELLED', 'Task has already been cancelled.');
    }

    const settings = await PrivacySettings.findOne({ userId: req.userId });

    // SECOND-PASS PRIVACY GATE (strictly BEFORE Gemini call)
    const gate = runServerPrivacyGate({
      goal: task.goal,
      redactedText: redactedText ?? '',
      targetUrl: task.targetUrl,
      redactionSummary,
      captchaDetected: task.captchaDetected,
      domHasPasswordField: domContext?.hasPasswordField,
      domHasPaymentForm: domContext?.hasPaymentForm,
      domHasOtpField: domContext?.hasOtpField,
      settings,
    });

    if (!gate.allowed) {
      task.status = 'blocked';
      task.detectedRisks = [gate.blockReason ?? 'Blocked by privacy gate'];
      task.captchaDetected = task.captchaDetected || gate.captchaDetected;
      task.error = gate.blockReason;
      await task.save();

      await recordAuditLog({
        userId: req.userId!,
        taskId: String(task._id),
        eventType: 'privacy.transmission_blocked',
        severity: 'critical',
        message: gate.blockReason ?? 'External AI transmission blocked by privacy gate.',
        metadata: {
          blockCode: gate.blockCode,
          detectedCategories: gate.detectedCategories,
          blockedDomain: gate.blockedDomain,
        },
      });

      res.status(403).json({
        success: false,
        error: {
          code: gate.blockCode ?? 'PRIVACY_GATE_BLOCKED',
          message: gate.blockReason ?? 'External AI transmission blocked by privacy policy.',
          details: gate,
        },
        data: { task: serializeTask(task) },
        requestId: req.requestId,
      });
      return;
    }

    // Record explicit user approval before making the external call
    task.aiTransmissionApproved = true;
    task.aiApprovedAt = new Date();
    task.status = 'planning';
    task.redactionSummary = redactionSummary;
    task.redactedTextPreview = (redactedText ?? '').slice(0, 4000);
    if (settings?.storeRedactedScreenshots && redactedImageDataUrl) {
      task.redactedImageDataUrl = redactedImageDataUrl;
    }
    await task.save();

    await recordAuditLog({
      userId: req.userId!,
      taskId: String(task._id),
      eventType: 'privacy.transmission_approved',
      severity: 'info',
      message: 'User explicitly approved transmission of redacted content to Gemini Vision.',
      metadata: {
        totalRedacted: redactionSummary.totalRedacted,
        imageHashSha256: redactionSummary.imageHashSha256,
      },
    });

    controller = new AbortController();
    activeAbortControllers.set(String(task._id), controller);

    const { plan, model } = await analyzeWithGeminiVision({
      goal: task.goal,
      targetUrl: task.targetUrl,
      pageTitle: task.pageTitle,
      redactedText: redactedText ?? '',
      redactedImageDataUrl,
      domElements: domContext?.interactiveElements,
      signal: controller.signal,
    });

    const { steps, extraRisks, hasBlockedStep } = buildSafeTaskSteps(plan, settings);

    const hasPendingApproval = steps.some((s) => s.status === 'awaiting_approval');
    task.aiSummary = plan.summary;
    task.explanation = plan.explanation;
    task.aiConfidence = plan.confidence;
    task.aiModel = model;
    task.steps = steps;
    task.detectedRisks = [...plan.detectedRisks, ...extraRisks];
    task.status = hasBlockedStep && steps.every((s) => s.status === 'blocked')
      ? 'blocked'
      : hasPendingApproval
        ? 'awaiting_action_approval'
        : 'executing';
    task.durationMs = Date.now() - startedAt;
    task.error = undefined;
    await task.save();

    await recordAuditLog({
      userId: req.userId!,
      taskId: String(task._id),
      eventType: 'agent.plan_created',
      severity: hasBlockedStep ? 'warning' : 'info',
      message: `Generated ${steps.length} step(s) via ${model} (${steps.filter((s) => s.status === 'blocked').length} blocked by safety policy).`,
      metadata: { confidence: plan.confidence, durationMs: task.durationMs },
    });

    res.status(200).json({
      success: true,
      message: 'AI vision analysis completed safely.',
      data: { task: serializeTask(task) },
      requestId: req.requestId,
    });
  } catch (err) {
    // Update task status cleanly if Gemini is missing/failed/timed out
    if (taskId) {
      const task = await Task.findOne({ _id: taskId, userId: req.userId }).catch(() => null);
      if (task && !['cancelled', 'blocked'].includes(task.status)) {
        const appErr = err as { code?: string; message?: string };
        task.status = appErr.code === 'TASK_CANCELLED' ? 'cancelled' : 'failed';
        task.error = appErr.message ?? 'Analysis failed';
        task.durationMs = Date.now() - startedAt;
        await task.save().catch(() => {});
      }
    }
    next(err);
  } finally {
    if (taskId) {
      activeAbortControllers.delete(String(taskId));
    }
  }
}

export async function approveStep(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { stepNumber, approved } = req.body as { stepNumber: number; approved: boolean };
    const task = await Task.findOne({ _id: req.params.id, userId: req.userId });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');

    const step = task.steps.find((s) => s.stepNumber === stepNumber);
    if (!step) throw new AppError(404, 'STEP_NOT_FOUND', `Step ${stepNumber} not found.`);

    if (step.action.riskLevel === 'forbidden' || step.action.type === 'blocked') {
      throw new AppError(
        403,
        'ACTION_FORBIDDEN',
        step.action.blockedReason ?? 'This action is strictly forbidden by safety policy and cannot be approved.',
      );
    }

    if (approved) {
      step.status = 'pending';
      step.verificationNotes = 'Approved by user for execution.';
      await recordAuditLog({
        userId: req.userId!,
        taskId: String(task._id),
        eventType: 'agent.action_approved',
        severity: 'info',
        message: `User approved Step ${stepNumber}: ${step.title}`,
      });
    } else {
      step.status = 'skipped';
      step.verificationNotes = 'Declined by user.';
      await recordAuditLog({
        userId: req.userId!,
        taskId: String(task._id),
        eventType: 'agent.action_blocked',
        severity: 'warning',
        message: `User declined Step ${stepNumber}: ${step.title}`,
      });
    }

    task.markModified('steps');
    const allResolved = task.steps.every((s) => ['completed', 'skipped', 'blocked', 'failed'].includes(s.status));
    if (allResolved) {
      task.status = task.steps.some((s) => s.status === 'completed') ? 'completed' : 'cancelled';
    } else if (!task.steps.some((s) => s.status === 'awaiting_approval')) {
      task.status = 'executing';
    }
    await task.save();

    res.status(200).json({
      success: true,
      message: approved ? `Step ${stepNumber} approved.` : `Step ${stepNumber} skipped.`,
      data: { task: serializeTask(task) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyStep(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { stepNumber, status, verificationNotes, error, durationMs } = req.body as {
      stepNumber: number;
      status: 'completed' | 'failed' | 'skipped' | 'blocked';
      verificationNotes?: string;
      error?: string;
      durationMs?: number;
    };

    const task = await Task.findOne({ _id: req.params.id, userId: req.userId });
    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found.');

    const step = task.steps.find((s) => s.stepNumber === stepNumber);
    if (!step) throw new AppError(404, 'STEP_NOT_FOUND', `Step ${stepNumber} not found.`);

    step.status = status;
    step.attempts = (step.attempts ?? 0) + 1;
    step.completedAt = new Date().toISOString();
    if (durationMs !== undefined) step.durationMs = durationMs;
    if (verificationNotes) step.verificationNotes = verificationNotes;
    if (error) step.error = error;

    task.markModified('steps');

    const remainingPending = task.steps.some((s) => s.status === 'pending' || s.status === 'running');
    const awaitingApproval = task.steps.some((s) => s.status === 'awaiting_approval');
    if (status === 'failed' && !remainingPending && !awaitingApproval) {
      task.status = 'failed';
      task.error = error ?? `Step ${stepNumber} failed`;
    } else if (!remainingPending && !awaitingApproval) {
      task.status = task.steps.some((s) => s.status === 'completed') ? 'completed' : 'blocked';
    } else if (awaitingApproval) {
      task.status = 'awaiting_action_approval';
    }

    await task.save();

    await recordAuditLog({
      userId: req.userId!,
      taskId: String(task._id),
      eventType: status === 'blocked' ? 'agent.action_blocked' : 'agent.action_executed',
      severity: status === 'failed' || status === 'blocked' ? 'warning' : 'info',
      message: `Step ${stepNumber} (${step.title}) marked ${status}.`,
      metadata: { durationMs, verificationNotes },
    });

    res.status(200).json({
      success: true,
      data: { task: serializeTask(task) },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAgentStatus(_req: AuthRequest, res: Response): Promise<void> {
  res.status(200).json({
    success: true,
    data: {
      geminiConfigured: isGeminiConfigured(),
      geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
    },
  });
}
