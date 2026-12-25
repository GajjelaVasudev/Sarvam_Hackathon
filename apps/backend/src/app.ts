import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { AgentService } from './modules/agent/agent.service.js';
import { SarvamClient } from './modules/sarvam/sarvam.client.js';
import { SarvamService } from './modules/sarvam/sarvam.service.js';
import { createAgentRouter } from './routes/agent.routes.js';
import { createDiagnosticsRouter } from './routes/diagnostics.routes.js';
import { createHealthRouter } from './routes/health.routes.js';

export interface CreateAppOptions {
  corsOrigin?: string;
  sarvamService?: SarvamService;
  sarvamConfig?: {
    apiKey: string;
    baseUrl?: string;
    defaultModel?: string;
    timeoutMs?: number;
    maxRetries?: number;
  };
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: options.corsOrigin === '*' || !options.corsOrigin ? true : options.corsOrigin,
    }),
  );
  app.use(express.json({ limit: '16kb' }));

  const sarvamService =
    options.sarvamService ??
    new SarvamService(
      new SarvamClient({
        apiKey: options.sarvamConfig?.apiKey ?? '',
        baseUrl: options.sarvamConfig?.baseUrl,
        defaultModel: options.sarvamConfig?.defaultModel,
        timeoutMs: options.sarvamConfig?.timeoutMs,
        maxRetries: options.sarvamConfig?.maxRetries,
      }),
    );

  const agentService = new AgentService(sarvamService);

  app.use(createHealthRouter());
  app.use('/api/diagnostics', createDiagnosticsRouter(sarvamService));
  app.use('/api/agent', createAgentRouter(agentService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
