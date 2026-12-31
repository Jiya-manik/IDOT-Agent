import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import { getUserDashboardAnalytics } from '../services/analyticsService.js';

export async function getDashboardAnalytics(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const analytics = await getUserDashboardAnalytics(req.userId!);
    res.status(200).json({
      success: true,
      data: analytics,
      requestId: req.requestId,
    });
  } catch (err) {
    next(err);
  }
}
