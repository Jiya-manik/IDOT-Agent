import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { PrivacySettings } from '../models/PrivacySettings.js';
import { AuthRequest, signAuthToken } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { env } from '../config/env.js';
import { recordAuditLog } from '../services/auditService.js';

function formatUser(user: {
  _id: unknown;
  name: string;
  email: string;
  role: 'user' | 'admin';
  organization?: string;
  avatarColor: string;
  createdAt: Date;
  lastLoginAt?: Date;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    organization: user.organization ?? undefined,
    avatarColor: user.avatarColor,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : undefined,
  };
}

export async function register(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, email, password, organization } = req.body as {
      name: string;
      email: string;
      password: string;
      organization?: string;
    };

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email address already exists.');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      organization,
      lastLoginAt: new Date(),
    });

    await PrivacySettings.create({ userId: user._id });

    const token = signAuthToken(user, env.JWT_EXPIRES_IN);
    await recordAuditLog({
      userId: String(user._id),
      eventType: 'auth.register',
      severity: 'info',
      message: `Account registered for ${user.email}`,
    });

    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      data: {
        token,
        user: formatUser(user),
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body as { email: string; password: string };

    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    user.lastLoginAt = new Date();
    await user.save();

    // Ensure privacy settings always exist
    const settings = await PrivacySettings.findOne({ userId: user._id });
    if (!settings) {
      await PrivacySettings.create({ userId: user._id });
    }

    const token = signAuthToken(user, env.JWT_EXPIRES_IN);
    await recordAuditLog({
      userId: String(user._id),
      eventType: 'auth.login',
      severity: 'info',
      message: `User signed in from dashboard`,
    });

    res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      data: {
        token,
        user: formatUser(user),
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: AuthRequest, res: Response): Promise<void> {
  const user = req.user!;
  res.status(200).json({
    success: true,
    data: {
      user: formatUser(user),
    },
    requestId: req.requestId,
  });
}

export async function logout(req: AuthRequest, res: Response): Promise<void> {
  // Stateless JWT logout; client discards token.
  res.status(200).json({
    success: true,
    message: 'Signed out successfully.',
    requestId: req.requestId,
  });
}
