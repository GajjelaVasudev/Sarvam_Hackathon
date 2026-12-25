import type { CalendarService } from '../calendar/calendar.service.js';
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

export class RecommendationService {
  constructor(
    private readonly taskStore: TaskStore,
    private readonly calendarService: CalendarService,
  ) {}

  createTask(input: CreateTaskRequest): TaskRecord {
    return this.taskStore.create(input);
  }

  listTasks(): TaskRecord[] {
    return this.taskStore.list();
  }

  updateTask(id: string, patch: UpdateTaskRequest): TaskRecord {
    return this.taskStore.update(id, patch);
  }

  async getRecommendations(
    request: RecommendationRequest,
    now?: Date,
  ): Promise<RecommendTasksResult> {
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

    return recommendTasks({
      tasks,
      freeSlots: availability.freeSlots,
      currentBlocker: request.currentBlocker,
      recentlyRecommendedIds: request.recentlyRecommendedIds,
      maxAlternatives: request.maxAlternatives,
      now,
      calendarComplete: availability.complete,
      calendarWarning: availability.warning,
    });
  }
}
