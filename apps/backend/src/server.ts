import { createApp } from './app.js';
import { config } from './config/env.js';
import { SqliteSessionStore } from './db/sqlite-session.store.js';
import { logger } from './utils/logger.js';

const sessionStore = new SqliteSessionStore(config.SQLITE_DB_PATH);

const app = createApp({
  corsOrigin: config.CORS_ORIGIN,
  sessionStore,
  sarvamConfig: {
    apiKey: config.SARVAM_API_KEY,
    baseUrl: config.SARVAM_API_BASE_URL,
    restBaseUrl: config.SARVAM_REST_BASE_URL,
    defaultModel: config.SARVAM_MODEL,
    saarasModel: config.SAARAS_MODEL,
    saarasMaxAudioBytes: config.SAARAS_MAX_AUDIO_BYTES,
    bulbulModel: config.BULBUL_MODEL,
    bulbulDefaultSpeaker: config.BULBUL_DEFAULT_SPEAKER,
    bulbulDefaultLanguage: config.BULBUL_DEFAULT_LANGUAGE,
    timeoutMs: config.SARVAM_TIMEOUT_MS,
    maxRetries: config.SARVAM_MAX_RETRIES,
  },
});

const server = app.listen(config.PORT, () => {
  logger.info('Backend server started', {
    port: config.PORT,
    env: config.NODE_ENV,
    sqliteDbPath: config.SQLITE_DB_PATH,
    sarvamModel: config.SARVAM_MODEL,
    saarasModel: config.SAARAS_MODEL,
    bulbulModel: config.BULBUL_MODEL,
    sarvamConfigured: Boolean(config.SARVAM_API_KEY),
  });
});

function shutdown(signal: string): void {
  logger.info('Shutting down server', { signal });
  server.close(() => {
    sessionStore.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
