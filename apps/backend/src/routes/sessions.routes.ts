import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import {
  clarifyResponseSchema,
  completeSessionSchema,
  correctBlockerRequestSchema,
  createSessionRequestSchema,
  parkSessionSchema,
  recordProgressSchema,
  speakSessionSchema,
} from '../modules/agent/agent.schemas.js';
import type { AgentService } from '../modules/agent/agent.service.js';
import { formatSpokenCoachingText } from '../modules/agent/intervention.policy.js';
import {
  bulbulLanguageSchema,
  type BulbulLanguage,
} from '../modules/bulbul/bulbul.types.js';
import type { BulbulService } from '../modules/bulbul/bulbul.service.js';

function resolveLanguage(
  requested?: string,
  detected?: string | null,
): BulbulLanguage | undefined {
  const reqParsed = requested ? bulbulLanguageSchema.safeParse(requested) : null;
  if (reqParsed?.success) return reqParsed.data;
  const detParsed = detected ? bulbulLanguageSchema.safeParse(detected) : null;
  if (detParsed?.success) return detParsed.data;
  return undefined;
}

export function createSessionsRouter(deps: {
  agentService: AgentService;
  bulbulService: BulbulService;
}): Router {
  const router = Router();

  router.post('/', validateBody(createSessionRequestSchema), async (req, res, next) => {
    try {
      const session = await deps.agentService.createSession(req.body);
      res.status(201).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', (_req, res) => {
    res.status(200).json({ success: true, data: deps.agentService.listSessions() });
  });

  router.get('/:id', (req, res, next) => {
    try {
      const session = deps.agentService.getSession(req.params.id);
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/clarify', validateBody(clarifyResponseSchema), async (req, res, next) => {
    try {
      const { answer, blocker } = req.body as { answer: string; blocker?: Parameters<AgentService['answerClarification']>[2] };
      const session = await deps.agentService.answerClarification(req.params.id, answer, blocker);
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/correct-blocker',
    validateBody(correctBlockerRequestSchema),
    (req, res, next) => {
      try {
        const { blocker, note, customFirstAction } = req.body as {
          blocker: Parameters<AgentService['correctBlocker']>[1];
          note?: string;
          customFirstAction?: string;
        };
        const session = deps.agentService.correctBlocker(
          req.params.id,
          blocker,
          note,
          customFirstAction,
        );
        res.status(200).json({ success: true, data: session });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/:id/start', (req, res, next) => {
    try {
      const session = deps.agentService.startWorking(req.params.id);
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/progress', validateBody(recordProgressSchema), (req, res, next) => {
    try {
      const { summary, nextAction, idempotencyKey } = req.body as {
        summary: string;
        nextAction?: string;
        idempotencyKey?: string;
      };
      const session = deps.agentService.recordProgress(
        req.params.id,
        summary,
        nextAction,
        idempotencyKey,
      );
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/complete', validateBody(completeSessionSchema), (req, res, next) => {
    try {
      const { summary } = req.body as { summary?: string };
      const session = deps.agentService.completeSession(req.params.id, summary);
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/park', validateBody(parkSessionSchema), (req, res, next) => {
    try {
      const { reason, nextAction } = req.body as { reason?: string; nextAction?: string };
      const session = deps.agentService.parkSession(req.params.id, reason, nextAction);
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/resume', (req, res, next) => {
    try {
      const session = deps.agentService.resumeSession(req.params.id);
      res.status(200).json({ success: true, data: session });
    } catch (err) {
      next(err);
    }
  });

  // On-demand Bulbul TTS for the session's intervention / first action
  router.post('/:id/speak', validateBody(speakSessionSchema), async (req, res, next) => {
    try {
      const session = deps.agentService.getSession(req.params.id);
      const { targetLanguageCode, speaker } = req.body as {
        targetLanguageCode?: string;
        speaker?: string;
      };

      const text = formatSpokenCoachingText({
        task: session.task,
        blocker: session.blocker,
        firstAction: session.firstAction,
        clarificationQuestion: session.clarificationQuestion,
        state: session.state,
      });

      const audio = await deps.bulbulService.synthesizeSpeech({
        text,
        targetLanguageCode: resolveLanguage(targetLanguageCode, session.detectedLanguageCode),
        speaker,
        codec: 'mp3',
        sampleRate: 22050,
      });

      res.status(200).json({
        success: true,
        data: {
          text,
          audio,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
