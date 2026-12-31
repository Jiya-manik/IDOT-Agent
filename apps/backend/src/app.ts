import express from 'express';
import { env } from './config/env.js';
import {
  corsMiddleware,
  helmetMiddleware,
  requestIdMiddleware,
  sanitizeInputMiddleware,
} from './middleware/security.js';
import { generalRateLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import apiRoutes from './routes/index.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(requestIdMiddleware);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  app.use(generalRateLimiter);
  app.use(express.json({ limit: env.MAX_PAYLOAD_SIZE }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(sanitizeInputMiddleware);

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      data: {
        name: 'IDOT-Agent Backend',
        docs: '/api/health',
      },
    });
  });

  app.use('/api', apiRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
