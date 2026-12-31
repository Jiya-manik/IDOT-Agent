import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: 'user' | 'admin';
  organization?: string;
  avatarColor: string;
  extensionTokenHash?: string;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AVATAR_COLORS = ['#2563eb', '#4f46e5', '#7c3aed', '#0ea5e9', '#0f766e', '#1d4ed8'];

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    organization: { type: String, trim: true, maxlength: 100 },
    avatarColor: {
      type: String,
      default: () => AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    },
    extensionTokenHash: { type: String, select: false },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.methods.toDTO = function () {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    role: this.role,
    organization: this.organization ?? undefined,
    avatarColor: this.avatarColor,
    createdAt: this.createdAt.toISOString(),
    lastLoginAt: this.lastLoginAt ? this.lastLoginAt.toISOString() : undefined,
  };
};

export const User = mongoose.model<IUser>('User', userSchema);
