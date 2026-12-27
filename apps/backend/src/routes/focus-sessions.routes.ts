import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import type { FocusSessionService } from '../modules/sessions/focus-session.service.js';
import {
  recordInterventionOutcomeSchema,
  requestStuckInterventionSchema,
  type InterventionService,
  type RecordInterventionOutcomeInput,
  type RequestStuckInterventionInput,
} from '../modules/sessions/intervention.service.js';
import type { RestartContextService } from '../modules/sessions/restart-context.service.js';
import {
  completeFocusSessionSchema,
  focusProgressSchema,
  interruptFocusSessionSchema,
  startFocusSessionSchema,
  type CompleteFocusSessionRequest,
  type FocusProgressRequest,
  type InterruptFocusSessionRequest,
  type StartFocusSessionRequest,
} from '../modules/sessions/focus-session.types.js';

export function createFocusSessionsRouter(
  service: FocusSessionService,
  restartContextService?: RestartContextService,
  interventionService?: InterventionService,
): Router {
  const router = Router();

  // Registered before GET /api/sessions/:id so "active" and "history" are not captured as :id
  router.get('/active', (_req, res) => {
    res.status(200).json({
      success: true,
      data: service.getActiveSession(),
    });
  });

  router.get('/history', (_req, res) => {
    res.status(200).json({
      success: true,
      data: service.getHistory(),
    });
  });

  router.post('/start', validateBody(startFocusSessionSchema), (req, res, next) => {
    try {
      const session = service.startSession(req.body as StartFocusSessionRequest);
      res.status(201).json({
        success: true,
        data: session,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/pause', (req, res, next) => {
    try {
      const session = service.pauseSession(req.params.id);
      res.status(200).json({
        success: true,
        data: session,
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/resume', (req, res, next) => {
    try {
      const session = service.resumeSession(req.params.id);
      res.status(200).json({
        success: true,
        data: session,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/progress', validateBody(focusProgressSchema), (req, res, next) => {
    try {
      const result = service.recordProgress(req.params.id, req.body as FocusProgressRequest);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/interrupt', validateBody(interruptFocusSessionSchema), (req, res, next) => {
    try {
      const session = service.interruptSession(
        req.params.id,
        req.body as InterruptFocusSessionRequest,
      );
      res.status(200).json({
        success: true,
        data: session,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/complete', validateBody(completeFocusSessionSchema), (req, res, next) => {
    try {
      const result = service.completeSession(req.params.id, req.body as CompleteFocusSessionRequest);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  });

  if (restartContextService) {
    router.get('/:id/restart-context', (req, res, next) => {
      try {
        const context = restartContextService.getSessionRestartContext(req.params.id);
        res.status(200).json({
          success: true,
          data: context,
        });
      } catch (err) {
        next(err);
      }
    });
  }

  if (interventionService) {
    router.get('/:id/stuck', (req, res, next) => {
      try {
        const items = interventionService.listBySession(req.params.id);
        res.status(200).json({ success: true, data: items });
      } catch (err) {
        next(err);
      }
    });

    router.post(
      '/:id/stuck',
      validateBody(requestStuckInterventionSchema),
      async (req, res, next) => {
        try {
          const item = await interventionService.createStuckIntervention(
            req.params.id,
            req.body as RequestStuckInterventionInput,
          );
          res.status(201).json({ success: true, data: item });
        } catch (err) {
          next(err);
        }
      },
    );

    router.patch(
      '/:id/stuck/:interventionId/outcome',
      validateBody(recordInterventionOutcomeSchema),
      (req, res, next) => {
        try {
          const updated = interventionService.recordOutcome(
            req.params.id,
            req.params.interventionId,
            req.body as RecordInterventionOutcomeInput,
          );
          res.status(200).json({ success: true, data: updated });
        } catch (err) {
          next(err);
        }
      },
    );
  }

  return router;
}
