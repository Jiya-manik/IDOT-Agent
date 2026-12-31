import { Router } from 'express';
import authRoutes from './authRoutes.js';
import userRoutes from './userRoutes.js';
import privacyRoutes from './privacyRoutes.js';
import taskRoutes from './taskRoutes.js';
import agentRoutes from './agentRoutes.js';
import extensionRoutes from './extensionRoutes.js';
import analyticsRoutes from './analyticsRoutes.js';
import { isDatabaseConnected } from '../config/db.js';
import { isGeminiConfigured } from '../services/geminiVision.js';
import { getMissingConfig } from '../config/env.js';

const router = Router();

router.get('/health', (_req, res) => {
  const dbConnected = isDatabaseConnected();
  const geminiConfigured = isGeminiConfigured();
  const missingConfig = getMissingConfig();
  const healthy = dbConnected;

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    data: {
      service: 'IDOT-Agent API',
      version: '1.0.0',
      status: healthy ? (geminiConfigured ? 'ok' : 'partial') : 'degraded',
      database: dbConnected ? 'connected' : 'disconnected',
      geminiConfigured,
      geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
      missingConfig,
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/privacy', privacyRoutes);
router.use('/tasks', taskRoutes);
router.use('/agent', agentRoutes);
router.use('/extension', extensionRoutes);
router.use('/analytics', analyticsRoutes);

export default router;
