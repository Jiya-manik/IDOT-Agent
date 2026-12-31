import mongoose, { Schema, Document } from 'mongoose';
import type { RedactionSummary, TaskStatus, TaskStep } from '@idot-agent/shared';

export interface ITask extends Document {
  userId: mongoose.Types.ObjectId;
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
  aiApprovedAt?: Date;
  redactionSummary: RedactionSummary;
  redactedTextPreview?: string;
  redactedImageDataUrl?: string;
  steps: TaskStep[];
  detectedRisks: string[];
  captchaDetected: boolean;
  cancelRequested: boolean;
  error?: string;
  durationMs?: number;
  createdAt: Date;
  updatedAt: Date;
}

const agentActionSchema = new Schema(
  {
    id: { type: String, required: true },
    type: {
      type: String,
      enum: ['navigate', 'scroll', 'click', 'type', 'select', 'highlight', 'extract', 'wait', 'finish', 'blocked'],
      required: true,
    },
    targetDescription: { type: String, required: true },
    selector: { type: String },
    coordinates: {
      x: { type: Number },
      y: { type: Number },
    },
    value: { type: String },
    url: { type: String },
    scrollDelta: {
      x: { type: Number },
      y: { type: Number },
    },
    explanation: { type: String, required: true },
    expectedOutcome: { type: String, required: true },
    riskLevel: { type: String, enum: ['low', 'medium', 'high', 'forbidden'], default: 'low' },
    requiresApproval: { type: Boolean, default: false },
    blockedReason: { type: String },
  },
  { _id: false },
);

const taskStepSchema = new Schema(
  {
    stepNumber: { type: Number, required: true },
    title: { type: String, required: true },
    reasoning: { type: String, required: true },
    action: { type: agentActionSchema, required: true },
    status: {
      type: String,
      enum: ['pending', 'awaiting_approval', 'running', 'verified', 'completed', 'failed', 'skipped', 'blocked'],
      default: 'pending',
    },
    verificationNotes: { type: String },
    error: { type: String },
    attempts: { type: Number, default: 0 },
    startedAt: { type: String },
    completedAt: { type: String },
    durationMs: { type: Number },
  },
  { _id: false },
);

const taskSchema = new Schema<ITask>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    goal: { type: String, required: true, trim: true, maxlength: 1500 },
    targetUrl: { type: String, trim: true, maxlength: 2048 },
    pageTitle: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: [
        'draft',
        'awaiting_approval',
        'planning',
        'awaiting_action_approval',
        'executing',
        'verifying',
        'completed',
        'failed',
        'cancelled',
        'blocked',
      ],
      default: 'draft',
      index: true,
    },
    explanation: { type: String },
    aiSummary: { type: String },
    aiConfidence: { type: Number, min: 0, max: 1 },
    aiModel: { type: String },
    aiTransmissionApproved: { type: Boolean, default: false },
    aiApprovedAt: { type: Date },
    redactionSummary: {
      totalDetected: { type: Number, default: 0 },
      totalRedacted: { type: Number, default: 0 },
      totalSkipped: { type: Number, default: 0 },
      categories: { type: Schema.Types.Mixed, default: () => ({}) },
      residualPiiCount: { type: Number, default: 0 },
      isSafeForTransmission: { type: Boolean, default: false },
      imageHashSha256: { type: String },
      style: { type: String, enum: ['blackout', 'blur', 'pixelate'], default: 'blackout' },
    },
    redactedTextPreview: { type: String, maxlength: 10000 },
    redactedImageDataUrl: { type: String },
    steps: { type: [taskStepSchema], default: [] },
    detectedRisks: { type: [String], default: [] },
    captchaDetected: { type: Boolean, default: false },
    cancelRequested: { type: Boolean, default: false },
    error: { type: String },
    durationMs: { type: Number },
  },
  { timestamps: true },
);

taskSchema.index({ userId: 1, createdAt: -1 });

export const Task = mongoose.model<ITask>('Task', taskSchema);
