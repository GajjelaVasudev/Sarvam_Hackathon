import type { NextFunction, Request, Response } from 'express';
import { InvalidStateTransitionError } from '../modules/agent/session.state-machine.js';
import {
  ConcurrentModificationError,
  SessionNotFoundError,
} from '../modules/agent/session.store.js';
import { CalendarError } from '../modules/calendar/calendar.errors.js';
import { GmailError } from '../modules/gmail/gmail.errors.js';
import { RecommendationHistoryNotFoundError } from '../modules/recommendations/recommendation-history.store.js';
import { InvalidTaskTransitionError } from '../modules/recommendations/task.state-machine.js';
import { TaskStepNotFoundError } from '../modules/recommendations/task-steps.store.js';
import { TaskNotFoundError } from '../modules/recommendations/task.store.js';
import { FocusSessionError } from '../modules/sessions/focus-session.errors.js';
import { SarvamError } from '../modules/sarvam/sarvam.errors.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested endpoint does not exist.',
    },
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Handle malformed JSON request bodies from express.json()
  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: unknown }).status === 400
  ) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.',
      },
    });
    return;
  }

  if (
    err instanceof TaskNotFoundError ||
    err instanceof TaskStepNotFoundError ||
    err instanceof RecommendationHistoryNotFoundError
  ) {
    res.status(404).json({
      success: false,
      error: {
        code: err instanceof TaskStepNotFoundError ? 'TASK_STEP_NOT_FOUND' : 'TASK_NOT_FOUND',
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof FocusSessionError) {
    res.status(err.httpStatus).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof InvalidTaskTransitionError) {
    res.status(409).json({
      success: false,
      error: {
        code: 'INVALID_TASK_TRANSITION',
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof SessionNotFoundError) {
    res.status(404).json({
      success: false,
      error: {
        code: 'SESSION_NOT_FOUND',
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof InvalidStateTransitionError) {
    res.status(409).json({
      success: false,
      error: {
        code: 'INVALID_STATE_TRANSITION',
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof ConcurrentModificationError) {
    res.status(409).json({
      success: false,
      error: {
        code: 'CONCURRENT_MODIFICATION',
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof CalendarError) {
    logger.warn('Handled CalendarError', {
      code: err.code,
      httpStatus: err.httpStatus,
      providerStatus: err.providerStatus,
    });

    res.status(err.httpStatus).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof GmailError) {
    logger.warn('Handled GmailError', {
      code: err.code,
      httpStatus: err.httpStatus,
      providerStatus: err.providerStatus,
    });

    res.status(err.httpStatus).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof SarvamError) {
    logger.warn('Handled SarvamError', {
      code: err.code,
      httpStatus: err.httpStatus,
      providerStatus: err.providerStatus,
      providerRequestId: err.providerRequestId,
    });

    res.status(err.httpStatus).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  logger.error('Unhandled server error', {
    message: err instanceof Error ? err.message : 'Unknown error',
  });

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    },
  });
}
