import { Router } from 'express';
import { recordHeartbeat, getExtensionStatus } from '../controllers/extensionController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { extensionHeartbeatSchema } from '@idot-agent/shared';

const router = Router();

router.use(requireAuth);
router.post('/heartbeat', validateBody(extensionHeartbeatSchema), recordHeartbeat);
router.get('/status', getExtensionStatus);

export default router;
