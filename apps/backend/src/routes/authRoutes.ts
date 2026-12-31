import { Router } from 'express';
import { register, login, getMe, logout } from '../controllers/authController.js';
import { validateBody } from '../middleware/validate.js';
import { registerSchema, loginSchema } from '@idot-agent/shared';
import { requireAuth, requireDatabase } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.post('/register', authRateLimiter, requireDatabase, validateBody(registerSchema), register);
router.post('/login', authRateLimiter, requireDatabase, validateBody(loginSchema), login);
router.get('/me', requireAuth, getMe);
router.post('/logout', logout);

export default router;
