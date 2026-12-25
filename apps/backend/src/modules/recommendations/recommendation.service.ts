import type { CalendarService } from '../calendar/calendar.service.js';
import type {
  RecommendationHistoryRecord,
  RecommendationHistoryStore,
  RecommendationOutcome,
} from './recommendation-history.store.js';
import {
  recommendTasks,
  type RecommendTasksResult,
} from './task-recommendation.engine.js';
import type { TaskStore } from './task.store.js';
import type {
  CreateTaskRequest,
  RecommendationRequest,
  TaskRecord,
  UpdateTaskRequest,
} from './task.types.js';

export interface RecommendationServiceResult extends RecommendTasksResult {
  historyId: string | null;
}

export class RecommendationService {
  constructor(
    private readonly taskStore: TaskStore,
    private readonly calendarService: CalendarService,
    private readonly historyStore?: RecommendationHistoryStore,
  ) {}

  createTask(input: CreateTaskRequest): TaskRecord {
    return this.taskStore.create(input);
  }

  getTask(id: string): TaskRecord | null {
    return this.taskStore.get(id);
  }

  listTasks(): TaskRecord[] {
    return this.taskStore.list();
  }

  updateTask(id: string, patch: UpdateTaskRequest): TaskRecord {
    return this.taskStore.update(id, patch);
  }

  listHistory(limit = 20): RecommendationHistoryRecord[] {
    return this.historyStore ? this.historyStore.list(limit) : [];
  }

  updateRecommendationOutcome(
    historyId: string,
    outcome: Exclude<RecommendationOutcome, 'PENDING'>,
  ): RecommendationHistoryRecord {
    if (!this.historyStore) {
      throw new Error('Recommendation history store is not configured.');
    }
    return this.historyStore.updateOutcome(historyId, outcome);
  }

  async getRecommendations(
    request: RecommendationRequest,
    now?: Date,
  ): Promise<RecommendationServiceResult> {
    const tasks = this.taskStore.list();
    const availability = await this.calendarService.getFreeSlots({
      date: request.date,
      timezone: request.timezone,
      workingStart: request.workingStart,
      workingEnd: request.workingEnd,
      minMinutes: request.minMinutes,
      bufferBefore: request.bufferBefore,
      bufferAfter: request.bufferAfter,
      now,
    });

    const persistedRecent = this.historyStore ? this.historyStore.getRecentTaskIds(5) : [];
    const mergedRecent = Array.from(
      new Set([...(request.recentlyRecommendedIds ?? []), ...persistedRecent]),
    );

    const result = recommendTasks({
      tasks,
      freeSlots: availability.freeSlots,
      currentBlocker: request.currentBlocker,
      recentlyRecommendedIds: mergedRecent,
      maxAlternatives: request.maxAlternatives,
      now,
      calendarComplete: availability.complete,
      calendarWarning: availability.warning,
    });

    let historyId: string | null = null;
    if (this.historyStore && result.recommended) {
      const recorded = this.historyStore.record(result.recommended.task.id, request.idempotencyKey);
      historyId = recorded.entry.id;
    }

    return {
      ...result,
      historyId,
    };
  }
}
