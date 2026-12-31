import mongoose, { Schema, Document } from 'mongoose';
import { DEFAULT_BLOCKED_DOMAINS, DEFAULT_ENABLED_CATEGORIES, PiiCategory, RedactionStyle } from '@idot-agent/shared';

export interface IPrivacySettings extends Document {
  userId: mongoose.Types.ObjectId;
  enabledCategories: Record<PiiCategory, boolean>;
  redactionStyle: RedactionStyle;
  redactionPaddingPx: number;
  requireApprovalBeforeAi: boolean;
  requireApprovalBeforeConsequentialAction: boolean;
  blockSensitiveDomains: boolean;
  blockedDomains: string[];
  allowLocalOcrOnly: boolean;
  storeRedactedScreenshots: boolean;
  retentionDays: number;
  createdAt: Date;
  updatedAt: Date;
}

const privacySettingsSchema = new Schema<IPrivacySettings>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    enabledCategories: {
      type: Schema.Types.Mixed,
      default: () => ({ ...DEFAULT_ENABLED_CATEGORIES }),
    },
    redactionStyle: { type: String, enum: ['blackout', 'blur', 'pixelate'], default: 'blackout' },
    redactionPaddingPx: { type: Number, min: 0, max: 24, default: 4 },
    requireApprovalBeforeAi: { type: Boolean, default: true },
    requireApprovalBeforeConsequentialAction: { type: Boolean, default: true },
    blockSensitiveDomains: { type: Boolean, default: true },
    blockedDomains: { type: [String], default: () => [...DEFAULT_BLOCKED_DOMAINS] },
    allowLocalOcrOnly: { type: Boolean, default: false },
    storeRedactedScreenshots: { type: Boolean, default: false },
    retentionDays: { type: Number, min: 1, max: 365, default: 30 },
  },
  { timestamps: true },
);

export const PrivacySettings = mongoose.model<IPrivacySettings>('PrivacySettings', privacySettingsSchema);
