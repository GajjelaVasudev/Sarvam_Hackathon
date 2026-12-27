import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import type { RecommendationService } from '../modules/recommendations/recommendation.service.js';
import {
  createTaskStepSchema,
  TaskStepNotFoundError,
  updateTaskStepSchema,
  type CreateTaskStepRequest,
  type TaskStepsStore,
  type UpdateTaskStepRequest,
} from '../modules/recommendations/task-steps.store.js';
import type { RestartContextService } from '../modules/sessions/restart-context.service.js';
import {
  generateNextStepRequestSchema,
  type GenerateNextStepRequest,
  type NextStepService,
} from '../modules/tasks/next-step.service.js';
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
  taskStepsStore?: TaskStepsStore,
  nextStepService?: NextStepService,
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

  if (taskStepsStore) {
    router.get('/:id/steps', (req, res, next) => {
      try {
        const steps = taskStepsStore.listByTask(req.params.id);
        const nextUnfinishedStep = steps.find((s) => !s.isCompleted) ?? null;
        res.status(200).json({
          success: true,
          data: {
            steps,
            nextUnfinishedStep,
          },
        });
      } catch (err) {
        next(err);
      }
    });

    router.post('/:id/steps', validateBody(createTaskStepSchema), (req, res, next) => {
      try {
        const step = taskStepsStore.create(req.params.id, req.body as CreateTaskStepRequest);
        res.status(201).json({ success: true, data: step });
      } catch (err) {
        next(err);
      }
    });

    router.patch('/:id/steps/:stepId', validateBody(updateTaskStepSchema), (req, res, next) => {
      try {
        const step = taskStepsStore.update(
          req.params.id,
          req.params.stepId,
          req.body as UpdateTaskStepRequest,
        );
        res.status(200).json({ success: true, data: step });
      } catch (err) {
        next(err);
      }
    });

    router.delete('/:id/steps/:stepId', (req, res, next) => {
      try {
        const deleted = taskStepsStore.delete(req.params.id, req.params.stepId);
        if (!deleted) {
          throw new TaskStepNotFoundError(req.params.stepId);
        }
        res.status(200).json({ success: true, data: { deleted: true } });
      } catch (err) {
        next(err);
      }
    });
  }

  if (nextStepService) {
    router.post(
      '/:id/next-step',
      validateBody(generateNextStepRequestSchema),
      async (req, res, next) => {
        try {
          const result = await nextStepService.generateNextStep(
            req.params.id,
            req.body as GenerateNextStepRequest,
          );
          res.status(200).json({ success: true, data: result });
        } catch (err) {
          next(err);
        }
      },
    );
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
