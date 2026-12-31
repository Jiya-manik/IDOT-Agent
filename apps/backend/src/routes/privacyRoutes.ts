import { Router } from 'express';
import { getPrivacySettings, updatePrivacySettings, getAuditLogs } from '../controllers/privacyController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { updatePrivacySettingsSchema } from '@idot-agent/shared';

const router = Router();

router.get('/settings', requireAuth, getPrivacySettings);
router.put('/settings', requireAuth, validateBody(updatePrivacySettingsSchema), updatePrivacySettings);
router.get('/audit-logs', requireAuth, getAuditLogs);

export default router;
