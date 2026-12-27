import { createApp } from './app.js';
import { config } from './config/env.js';
import { SqliteSessionStore } from './db/sqlite-session.store.js';
import { CalendarClient } from './modules/calendar/calendar.client.js';
import { CalendarOAuthService } from './modules/calendar/calendar.oauth.js';
import { CalendarService } from './modules/calendar/calendar.service.js';
import { CalendarStore } from './modules/calendar/calendar.store.js';
import { GmailClient } from './modules/gmail/gmail.client.js';
import { GmailOAuthService } from './modules/gmail/gmail.oauth.js';
import { GmailService } from './modules/gmail/gmail.service.js';
import { GmailStore } from './modules/gmail/gmail.store.js';
import { RecommendationHistoryStore } from './modules/recommendations/recommendation-history.store.js';
import { RecommendationService } from './modules/recommendations/recommendation.service.js';
import { TaskStepsStore } from './modules/recommendations/task-steps.store.js';
import { TaskStore } from './modules/recommendations/task.store.js';
import { FocusSessionService } from './modules/sessions/focus-session.service.js';
import { InterventionService } from './modules/sessions/intervention.service.js';
import { RestartContextService } from './modules/sessions/restart-context.service.js';
import { SaarasClient } from './modules/saaras/saaras.client.js';
import { SaarasService } from './modules/saaras/saaras.service.js';
import { SarvamClient } from './modules/sarvam/sarvam.client.js';
import { SarvamService } from './modules/sarvam/sarvam.service.js';
import { NextStepService } from './modules/tasks/next-step.service.js';
import { TaskUnderstandingService } from './modules/tasks/task-understanding.service.js';
import { logger } from './utils/logger.js';

const sessionStore = new SqliteSessionStore(config.SQLITE_DB_PATH);

const sarvamService = new SarvamService(
  new SarvamClient({
    apiKey: config.SARVAM_API_KEY,
    baseUrl: config.SARVAM_API_BASE_URL,
    defaultModel: config.SARVAM_MODEL,
    timeoutMs: config.SARVAM_TIMEOUT_MS,
    maxRetries: config.SARVAM_MAX_RETRIES,
  }),
);

const gmailStore = new GmailStore(sessionStore.db);
const gmailOAuth = new GmailOAuthService({
  clientId: config.GOOGLE_OAUTH_CLIENT_ID,
  clientSecret: config.GOOGLE_OAUTH_CLIENT_SECRET,
  redirectUrl: config.GOOGLE_OAUTH_REDIRECT_URL,
  encryptionKey: config.TOKEN_ENCRYPTION_KEY,
  store: gmailStore,
  timeoutMs: config.GMAIL_TIMEOUT_MS,
});
const gmailClient = new GmailClient({ timeoutMs: config.GMAIL_TIMEOUT_MS });
const gmailService = new GmailService(gmailOAuth, gmailClient, gmailStore, sarvamService);

const calendarStore = new CalendarStore(sessionStore.db);
const calendarOAuth = new CalendarOAuthService({
  clientId: config.GOOGLE_OAUTH_CLIENT_ID,
  clientSecret: config.GOOGLE_OAUTH_CLIENT_SECRET,
  redirectUrl: config.GOOGLE_CALENDAR_REDIRECT_URL,
  encryptionKey: config.TOKEN_ENCRYPTION_KEY,
  store: calendarStore,
  timeoutMs: config.CALENDAR_TIMEOUT_MS,
});
const calendarClient = new CalendarClient({ timeoutMs: config.CALENDAR_TIMEOUT_MS });
const calendarService = new CalendarService(calendarOAuth, calendarClient);

const taskStore = new TaskStore(sessionStore.db);
const taskStepsStore = new TaskStepsStore(sessionStore.db);
const recommendationHistoryStore = new RecommendationHistoryStore(sessionStore.db);
const recommendationService = new RecommendationService(
  taskStore,
  calendarService,
  recommendationHistoryStore,
);
const focusSessionService = new FocusSessionService(sessionStore.db);
const interventionService = new InterventionService(sessionStore.db, sarvamService);
const restartContextService = new RestartContextService(sessionStore.db);
const nextStepService = new NextStepService(sessionStore.db, sarvamService);

const saarasService = new SaarasService(
  new SaarasClient({
    apiKey: config.SARVAM_API_KEY,
    baseUrl: config.SARVAM_REST_BASE_URL,
    defaultModel: config.SAARAS_MODEL,
    maxAudioBytes: config.SAARAS_MAX_AUDIO_BYTES,
    timeoutMs: config.SARVAM_TIMEOUT_MS,
    maxRetries: config.SARVAM_MAX_RETRIES,
  }),
);
const taskUnderstandingService = new TaskUnderstandingService(
  sarvamService,
  saarasService,
  taskStore,
);

const app = createApp({
  corsOrigin: config.CORS_ORIGIN,
  aiRateLimitMax: config.AI_RATE_LIMIT_MAX,
  aiRateLimitWindowMs: config.AI_RATE_LIMIT_WINDOW_MS,
  sessionStore,
  sarvamService,
  saarasService,
  gmailService,
  calendarOAuth,
  calendarService,
  recommendationService,
  taskStepsStore,
  nextStepService,
  focusSessionService,
  interventionService,
  restartContextService,
  taskUnderstandingService,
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

const server = app.listen(config.PORT, config.HOST, () => {
  logger.info('Backend server started', {
    host: config.HOST,
    port: config.PORT,
    env: config.NODE_ENV,
    sqliteDbPath: config.SQLITE_DB_PATH,
    sarvamModel: config.SARVAM_MODEL,
    saarasModel: config.SAARAS_MODEL,
    bulbulModel: config.BULBUL_MODEL,
    sarvamConfigured: Boolean(config.SARVAM_API_KEY),
    gmailConfigured: gmailOAuth.isConfigured(),
    calendarConfigured: calendarOAuth.isConfigured(),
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
