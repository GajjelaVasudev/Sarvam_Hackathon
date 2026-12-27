import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { AgentService } from './modules/agent/agent.service.js';
import { InMemorySessionStore, type SessionRepository } from './modules/agent/session.store.js';
import { BulbulClient } from './modules/bulbul/bulbul.client.js';
import { BulbulService } from './modules/bulbul/bulbul.service.js';
import { SaarasClient } from './modules/saaras/saaras.client.js';
import { SaarasService } from './modules/saaras/saaras.service.js';
import { SarvamClient } from './modules/sarvam/sarvam.client.js';
import { SarvamService } from './modules/sarvam/sarvam.service.js';
import { createAgentRouter } from './routes/agent.routes.js';
import { createCalendarRouter } from './routes/calendar.routes.js';
import { createDiagnosticsRouter } from './routes/diagnostics.routes.js';
import { createFocusSessionsRouter } from './routes/focus-sessions.routes.js';
import { createGmailRouter } from './routes/gmail.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import {
  createRecommendationsRouter,
  createTasksRouter,
} from './routes/recommendations.routes.js';
import { createSessionsRouter } from './routes/sessions.routes.js';
import { createSpeechRouter } from './routes/speech.routes.js';
import { createTaskUnderstandingRouter } from './routes/task-understanding.routes.js';
import type { CalendarOAuthService } from './modules/calendar/calendar.oauth.js';
import type { CalendarService } from './modules/calendar/calendar.service.js';
import type { GmailService } from './modules/gmail/gmail.service.js';
import type { RecommendationService } from './modules/recommendations/recommendation.service.js';
import type { TaskStepsStore } from './modules/recommendations/task-steps.store.js';
import type { FocusSessionService } from './modules/sessions/focus-session.service.js';
import type { InterventionService } from './modules/sessions/intervention.service.js';
import type { RestartContextService } from './modules/sessions/restart-context.service.js';
import type { NextStepService } from './modules/tasks/next-step.service.js';
import type { TaskUnderstandingService } from './modules/tasks/task-understanding.service.js';

export interface CreateAppOptions {
  corsOrigin?: string;
  aiRateLimitMax?: number;
  aiRateLimitWindowMs?: number;
  sarvamService?: SarvamService;
  saarasService?: SaarasService;
  bulbulService?: BulbulService;
  sessionStore?: SessionRepository;
  gmailService?: GmailService;
  calendarOAuth?: CalendarOAuthService;
  calendarService?: CalendarService;
  recommendationService?: RecommendationService;
  taskStepsStore?: TaskStepsStore;
  nextStepService?: NextStepService;
  focusSessionService?: FocusSessionService;
  interventionService?: InterventionService;
  restartContextService?: RestartContextService;
  taskUnderstandingService?: TaskUnderstandingService;
  sarvamConfig?: {
    apiKey: string;
    baseUrl?: string;
    restBaseUrl?: string;
    defaultModel?: string;
    saarasModel?: string;
    saarasMaxAudioBytes?: number;
    bulbulModel?: string;
    bulbulDefaultSpeaker?: string;
    bulbulDefaultLanguage?: string;
    timeoutMs?: number;
    maxRetries?: number;
  };
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  const parsedOrigins =
    !options.corsOrigin || options.corsOrigin === '*'
      ? true
      : options.corsOrigin.split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: parsedOrigins }));

  const aiRateLimiter = createRateLimiter({
    maxRequests: options.aiRateLimitMax ?? 60,
    windowMs: options.aiRateLimitWindowMs ?? 60_000,
    keyPrefix: 'ai',
  });

  // Protect credit-consuming AI routes from abuse or retry storms
  app.use('/api/speech', aiRateLimiter);
  app.use('/api/agent', aiRateLimiter);
  app.use('/api/tasks/understand', aiRateLimiter);
  app.use('/api/tasks/:id/next-step', aiRateLimiter);
  app.use('/api/sessions/:id/stuck', aiRateLimiter);

  // Larger JSON body limit for endpoints carrying base64 audio
  app.use('/api/speech', express.json({ limit: '8mb' }));
  app.use('/api/tasks/understand/voice', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '32kb' }));

  const apiKey = options.sarvamConfig?.apiKey ?? '';

  const sarvamService =
    options.sarvamService ??
    new SarvamService(
      new SarvamClient({
        apiKey,
        baseUrl: options.sarvamConfig?.baseUrl,
        defaultModel: options.sarvamConfig?.defaultModel,
        timeoutMs: options.sarvamConfig?.timeoutMs,
        maxRetries: options.sarvamConfig?.maxRetries,
      }),
    );

  const saarasService =
    options.saarasService ??
    new SaarasService(
      new SaarasClient({
        apiKey,
        baseUrl: options.sarvamConfig?.restBaseUrl,
        defaultModel: options.sarvamConfig?.saarasModel,
        maxAudioBytes: options.sarvamConfig?.saarasMaxAudioBytes,
        timeoutMs: options.sarvamConfig?.timeoutMs,
        maxRetries: options.sarvamConfig?.maxRetries,
      }),
    );

  const bulbulService =
    options.bulbulService ??
    new BulbulService(
      new BulbulClient({
        apiKey,
        baseUrl: options.sarvamConfig?.restBaseUrl,
        defaultModel: options.sarvamConfig?.bulbulModel,
        defaultSpeaker: options.sarvamConfig?.bulbulDefaultSpeaker,
        defaultLanguage: options.sarvamConfig?.bulbulDefaultLanguage,
        timeoutMs: options.sarvamConfig?.timeoutMs,
        maxRetries: options.sarvamConfig?.maxRetries,
      }),
    );

  const sessionStore = options.sessionStore ?? new InMemorySessionStore();
  const agentService = new AgentService(sarvamService, sessionStore);

  app.use(createHealthRouter());
  app.use('/api/diagnostics', createDiagnosticsRouter(sarvamService));
  app.use('/api/agent', createAgentRouter(agentService));
  app.use(
    '/api/speech',
    createSpeechRouter({
      saarasService,
      bulbulService,
      agentService,
    }),
  );
  if (options.focusSessionService) {
    app.use(
      '/api/sessions',
      createFocusSessionsRouter(
        options.focusSessionService,
        options.restartContextService,
        options.interventionService,
      ),
    );
  }

  app.use(
    '/api/sessions',
    createSessionsRouter({
      agentService,
      bulbulService,
    }),
  );

  if (options.gmailService) {
    app.use('/api/gmail', createGmailRouter(options.gmailService));
  }

  if (options.calendarOAuth) {
    app.use('/api/calendar', createCalendarRouter(options.calendarOAuth, options.calendarService));
  }

  if (options.taskUnderstandingService) {
    app.use('/api/tasks', createTaskUnderstandingRouter(options.taskUnderstandingService));
  }

  if (options.recommendationService) {
    app.use(
      '/api/tasks',
      createTasksRouter(
        options.recommendationService,
        options.restartContextService,
        options.taskStepsStore,
        options.nextStepService,
      ),
    );
    app.use('/api/calendar', createRecommendationsRouter(options.recommendationService));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
