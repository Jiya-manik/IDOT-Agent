import { Router } from 'express';
import { analyzeTask, scanTextForPii, getAgentStatus } from '../controllers/agentController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { analyzeAgentSchema } from '@idot-agent/shared';
import { aiRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

router.get('/status', getAgentStatus);
router.post('/scan-pii', requireAuth, scanTextForPii);
router.post('/analyze', requireAuth, aiRateLimiter, validateBody(analyzeAgentSchema), analyzeTask);

export default router;
