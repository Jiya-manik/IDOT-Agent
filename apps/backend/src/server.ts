import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env, getMissingConfig } from './config/env.js';

async function bootstrap() {
  const missing = getMissingConfig();
  if (missing.length > 0) {
    console.warn(`[CONFIG] Missing environment variable(s): ${missing.join(', ')}`);
  }

  await connectDatabase(env.MONGODB_URI);

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, () => {
    console.log(`[SERVER] IDOT-Agent backend listening on http://localhost:${env.PORT}`);
    console.log(`[SERVER] Environment: ${env.NODE_ENV} | Gemini Vision: ${env.geminiConfigured ? 'configured' : 'NOT configured'}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[SERVER] Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[FATAL] Failed to start server:', err);
  process.exit(1);
});
