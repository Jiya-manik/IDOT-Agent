import mongoose, { Schema, Document } from 'mongoose';

export interface IExtensionSession extends Document {
  userId: mongoose.Types.ObjectId;
  extensionId?: string;
  version: string;
  activeTabUrl?: string;
  activeTabTitle?: string;
  capturePermissionGranted: boolean;
  lastHeartbeatAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const extensionSessionSchema = new Schema<IExtensionSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    extensionId: { type: String, maxlength: 128 },
    version: { type: String, default: '1.0.0', maxlength: 32 },
    activeTabUrl: { type: String, maxlength: 2048 },
    activeTabTitle: { type: String, maxlength: 300 },
    capturePermissionGranted: { type: Boolean, default: false },
    lastHeartbeatAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export const ExtensionSession = mongoose.model<IExtensionSession>('ExtensionSession', extensionSessionSchema);
