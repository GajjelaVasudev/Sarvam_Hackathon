import { createApp } from './app.js';
import { config } from './config/env.js';
import { logger } from './utils/logger.js';

const app = createApp({
  corsOrigin: config.CORS_ORIGIN,
  sarvamConfig: {
    apiKey: config.SARVAM_API_KEY,
    baseUrl: config.SARVAM_API_BASE_URL,
    defaultModel: config.SARVAM_MODEL,
    timeoutMs: config.SARVAM_TIMEOUT_MS,
    maxRetries: config.SARVAM_MAX_RETRIES,
  },
});

const server = app.listen(config.PORT, () => {
  logger.info('Backend server started', {
    port: config.PORT,
    env: config.NODE_ENV,
    sarvamModel: config.SARVAM_MODEL,
    sarvamConfigured: Boolean(config.SARVAM_API_KEY),
  });
});

function shutdown(signal: string): void {
  logger.info('Shutting down server', { signal });
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
