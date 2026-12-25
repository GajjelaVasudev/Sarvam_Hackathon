import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import type { RecommendationService } from '../modules/recommendations/recommendation.service.js';
import type { RestartContextService } from '../modules/sessions/restart-context.service.js';
import {
  createTaskSchema,
  recommendationRequestSchema,
  updateRecommendationOutcomeSchema,
  updateTaskSchema,
  type CreateTaskRequest,
  type RecommendationRequest,
  type UpdateRecommendationOutcomeRequest,
  type UpdateTaskRequest,
} from '../modules/recommendations/task.types.js';

export function createTasksRouter(
  recommendationService: RecommendationService,
  restartContextService?: RestartContextService,
): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      data: recommendationService.listTasks(),
    });
  });

  router.post('/', validateBody(createTaskSchema), (req, res, next) => {
    try {
      const task = recommendationService.createTask(req.body as CreateTaskRequest);
      res.status(201).json({ success: true, data: task });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', validateBody(updateTaskSchema), (req, res, next) => {
    try {
      const task = recommendationService.updateTask(
        req.params.id,
        req.body as UpdateTaskRequest,
      );
      res.status(200).json({ success: true, data: task });
    } catch (err) {
      next(err);
    }
  });

  if (restartContextService) {
    router.get('/:id/restart-context', (req, res, next) => {
      try {
        const context = restartContextService.getTaskRestartContext(req.params.id);
        res.status(200).json({
          success: true,
          data: context,
        });
      } catch (err) {
        next(err);
      }
    });
  }

  return router;
}

export function createRecommendationsRouter(
  recommendationService: RecommendationService,
): Router {
  const router = Router();

  router.post(
    '/recommendations',
    validateBody(recommendationRequestSchema),
    async (req, res, next) => {
      try {
        const result = await recommendationService.getRecommendations(
          req.body as RecommendationRequest,
        );
        res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/recommendations/history', (_req, res) => {
    res.status(200).json({
      success: true,
      data: recommendationService.listHistory(),
    });
  });

  router.patch(
    '/recommendations/:id/outcome',
    validateBody(updateRecommendationOutcomeSchema),
    (req, res, next) => {
      try {
        const { outcome } = req.body as UpdateRecommendationOutcomeRequest;
        const entry = recommendationService.updateRecommendationOutcome(req.params.id, outcome);
        res.status(200).json({
          success: true,
          data: entry,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
