import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import {
  understandRequestSchema,
  type UnderstandRequest,
} from '../modules/agent/agent.schemas.js';
import type { AgentService } from '../modules/agent/agent.service.js';

export function createAgentRouter(agentService: AgentService): Router {
  const router = Router();

  router.post(
    '/understand',
    validateBody(understandRequestSchema),
    async (req, res, next) => {
      try {
        const { intention } = req.body as UnderstandRequest;
        const result = await agentService.understandIntention(intention);

        res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
