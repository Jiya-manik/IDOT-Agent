import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/env.js';
import { User, IUser } from '../models/User.js';
import { isDatabaseConnected } from '../config/db.js';

export interface AuthRequest extends Request {
  user?: IUser;
  userId?: string;
  requestId?: string;
}

interface JwtPayload {
  sub: string;
  email: string;
  role: 'user' | 'admin';
  iat?: number;
  exp?: number;
}

export function signAuthToken(user: { _id: unknown; email: string; role: 'user' | 'admin' }, expiresIn = '7d'): string {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: expiresIn as jwt.SignOptions['expiresIn'] },
  );
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  if (!isDatabaseConnected()) {
    res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'MongoDB is not connected. Configure MONGODB_URI in apps/backend/.env and restart the server.',
      },
      requestId: req.requestId,
    });
    return;
  }

  const header = req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: {
        code: 'AUTH_REQUIRED',
        message: 'Authentication token missing. Please sign in.',
      },
      requestId: req.requestId,
    });
    return;
  }

  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: 'AUTH_REQUIRED',
        message: 'Authentication token is empty.',
      },
      requestId: req.requestId,
    });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret()) as JwtPayload;
    const user = await User.findById(payload.sub);
    if (!user) {
      res.status(401).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'Account associated with this token no longer exists.',
        },
        requestId: req.requestId,
      });
      return;
    }
    req.user = user;
    req.userId = String(user._id);
    next();
  } catch (err) {
    const isExpired = err instanceof jwt.TokenExpiredError;
    res.status(401).json({
      success: false,
      error: {
        code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
        message: isExpired ? 'Session expired. Please sign in again.' : 'Invalid authentication token.',
      },
      requestId: req.requestId,
    });
  }
}

export function requireDatabase(_req: Request, res: Response, next: NextFunction): void {
  if (!isDatabaseConnected()) {
    res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'MongoDB is not connected. Set MONGODB_URI in apps/backend/.env and restart.',
      },
    });
    return;
  }
  next();
}
