import crypto from 'node:crypto';
import { enforceSafetyOnAction, TaskStep } from '@idot-agent/shared';
import type { GeminiPlanOutput } from './geminiVision.js';
import type { IPrivacySettings } from '../models/PrivacySettings.js';

/**
 * Converts a raw Gemini Vision plan into safety-enforced executable TaskSteps.
 * Every step is independently checked against hard safety guardrails regardless of AI output.
 */
export function buildSafeTaskSteps(
  plan: GeminiPlanOutput,
  settings?: Partial<IPrivacySettings> | null,
): { steps: TaskStep[]; extraRisks: string[]; hasBlockedStep: boolean } {
  const extraRisks: string[] = [];
  let hasBlockedStep = false;

  const steps: TaskStep[] = plan.steps.map((raw, index) => {
    const safeAction = enforceSafetyOnAction(
      {
        id: `act_${crypto.randomUUID().slice(0, 8)}`,
        type: raw.action.type,
        targetDescription: raw.action.targetDescription,
        selector: raw.action.selector,
        coordinates: raw.action.coordinates,
        value: raw.action.value,
        url: raw.action.url,
        scrollDelta: raw.action.scrollDelta,
        explanation: raw.action.explanation,
        expectedOutcome: raw.action.expectedOutcome,
        riskLevel: 'low',
        requiresApproval: false,
      },
      {
        requireApprovalBeforeConsequentialAction: settings?.requireApprovalBeforeConsequentialAction ?? true,
        blockedDomains: settings?.blockedDomains,
      },
    );

    if (safeAction.type === 'blocked') {
      hasBlockedStep = true;
      if (safeAction.blockedReason) {
        extraRisks.push(`Step ${index + 1} blocked: ${safeAction.blockedReason}`);
      }
    }

    const status: TaskStep['status'] =
      safeAction.type === 'blocked'
        ? 'blocked'
        : safeAction.requiresApproval
          ? 'awaiting_approval'
          : 'pending';

    return {
      stepNumber: index + 1,
      title: raw.title,
      reasoning: raw.reasoning,
      action: safeAction,
      status,
      attempts: 0,
    };
  });

  return { steps, extraRisks, hasBlockedStep };
}
