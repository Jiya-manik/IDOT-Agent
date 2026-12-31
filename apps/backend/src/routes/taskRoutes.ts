import { Router } from 'express';
import { createTask, listTasks, getTaskById, cancelTask, deleteTask } from '../controllers/taskController.js';
import { approveStep, verifyStep } from '../controllers/agentController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createTaskSchema, approveStepSchema, verifyStepSchema } from '@idot-agent/shared';

const router = Router();

router.use(requireAuth);
router.post('/', validateBody(createTaskSchema), createTask);
router.get('/', listTasks);
router.get('/:id', getTaskById);
router.post('/:id/cancel', cancelTask);
router.post('/:id/approve-step', validateBody(approveStepSchema), approveStep);
router.post('/:id/verify-step', validateBody(verifyStepSchema), verifyStep);
router.delete('/:id', deleteTask);

export default router;
