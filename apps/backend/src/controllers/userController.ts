import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { AuthRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';

export async function updateProfile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, organization } = req.body as { name?: string; organization?: string };
    const user = await User.findById(req.userId);
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

    if (name !== undefined) user.name = name;
    if (organization !== undefined) user.organization = organization;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Profile updated.',
      data: {
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          organization: user.organization,
          avatarColor: user.avatarColor,
          createdAt: user.createdAt.toISOString(),
          lastLoginAt: user.lastLoginAt?.toISOString(),
        },
      },
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { currentPassword, newPassword } = req.body as {
      currentPassword: string;
      newPassword: string;
    };

    const user = await User.findById(req.userId).select('+passwordHash');
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    await recordAuditLog({
      userId: String(user._id),
      eventType: 'auth.password_change',
      severity: 'warning',
      message: 'Account password was changed.',
    });

    res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}
