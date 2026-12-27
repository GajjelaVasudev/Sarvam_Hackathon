/// Data models mirroring the verified Unstuck backend contracts:
/// - apps/backend/src/modules/recommendations/task.types.ts
/// - apps/backend/src/modules/calendar/calendar.availability.ts
/// - apps/backend/src/modules/recommendations/task-recommendation.engine.ts
/// - apps/backend/src/modules/sessions/restart-context.service.ts
library;

enum TaskPriority { low, medium, high, critical }

enum TaskStatus { todo, inProgress, parked, done }

extension TaskPriorityX on TaskPriority {
  String get apiValue => switch (this) {
        TaskPriority.low => 'LOW',
        TaskPriority.medium => 'MEDIUM',
        TaskPriority.high => 'HIGH',
        TaskPriority.critical => 'CRITICAL',
      };

  String get displayLabel => switch (this) {
        TaskPriority.low => 'Low',
        TaskPriority.medium => 'Medium',
        TaskPriority.high => 'High priority',
        TaskPriority.critical => 'Critical',
      };

  static TaskPriority fromApi(Object? value) {
    return switch (value) {
      'LOW' => TaskPriority.low,
      'HIGH' => TaskPriority.high,
      'CRITICAL' => TaskPriority.critical,
      _ => TaskPriority.medium,
    };
  }
}

extension TaskStatusX on TaskStatus {
  String get apiValue => switch (this) {
        TaskStatus.todo => 'TODO',
        TaskStatus.inProgress => 'IN_PROGRESS',
        TaskStatus.parked => 'PARKED',
        TaskStatus.done => 'DONE',
      };

  static TaskStatus fromApi(Object? value) {
    return switch (value) {
      'IN_PROGRESS' => TaskStatus.inProgress,
      'PARKED' => TaskStatus.parked,
      'DONE' => TaskStatus.done,
      _ => TaskStatus.todo,
    };
  }
}

/// Human-friendly display label for the 7 backend `BlockerCategory` values.
String formatBlockerLabel(String? blocker) {
  return switch (blocker) {
    'OVERWHELM' => 'Overwhelmed',
    'UNCERTAINTY' => 'Unclear start',
    'FEAR_PERFECTIONISM' => 'Perfectionism',
    'BOREDOM' => 'Boredom',
    'LOW_ENERGY' => 'Low energy',
    'DISTRACTION' => 'Distracted',
    'OTHER' => 'Other',
    _ => '',
  };
}

class TaskItem {
  const TaskItem({
    required this.id,
    this.sessionId,
    required this.title,
    this.description,
    this.estimatedMinutes,
    required this.priority,
    this.dueAt,
    required this.status,
    this.blocker,
    this.nextAction,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String? sessionId;
  final String title;
  final String? description;
  final int? estimatedMinutes;
  final TaskPriority priority;
  final DateTime? dueAt;
  final TaskStatus status;
  final String? blocker;
  final String? nextAction;
  final DateTime createdAt;
  final DateTime updatedAt;

  bool get isActive =>
      status == TaskStatus.inProgress || status == TaskStatus.parked;

  bool get isDueToday {
    if (dueAt == null) return false;
    final localDue = dueAt!.toLocal();
    final now = DateTime.now();
    return localDue.year == now.year &&
        localDue.month == now.month &&
        localDue.day == now.day;
  }

  factory TaskItem.fromJson(Map<String, dynamic> json) {
    return TaskItem(
      id: (json['id'] as String?) ?? '',
      sessionId: json['sessionId'] as String?,
      title: (json['title'] as String?) ?? 'Untitled task',
      description: json['description'] as String?,
      estimatedMinutes: (json['estimatedMinutes'] as num?)?.toInt(),
      priority: TaskPriorityX.fromApi(json['priority']),
      dueAt: json['dueAt'] is String
          ? DateTime.tryParse(json['dueAt'] as String)
          : null,
      status: TaskStatusX.fromApi(json['status']),
      blocker: json['blocker'] as String?,
      nextAction: json['nextAction'] as String?,
      createdAt: DateTime.tryParse((json['createdAt'] as String?) ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0),
      updatedAt: DateTime.tryParse((json['updatedAt'] as String?) ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0),
    );
  }
}

class FreeSlotsSummary {
  const FreeSlotsSummary({
    required this.date,
    required this.timeZone,
    required this.slotCount,
    required this.totalAvailableMinutes,
    required this.complete,
    this.warning,
  });

  final String date;
  final String timeZone;
  final int slotCount;
  final int totalAvailableMinutes;
  final bool complete;
  final String? warning;

  factory FreeSlotsSummary.fromJson(Map<String, dynamic> json) {
    return FreeSlotsSummary(
      date: (json['date'] as String?) ?? '',
      timeZone: (json['timeZone'] as String?) ?? 'Asia/Kolkata',
      slotCount: (json['slotCount'] as num?)?.toInt() ?? 0,
      totalAvailableMinutes:
          (json['totalAvailableMinutes'] as num?)?.toInt() ?? 0,
      complete: (json['complete'] as bool?) ?? true,
      warning: json['warning'] as String?,
    );
  }
}

class RecommendedTaskItem {
  const RecommendedTaskItem({
    required this.task,
    required this.durationMinutes,
    this.slotWindow,
    required this.explanation,
    required this.suggestedFirstAction,
  });

  final TaskItem task;
  final int durationMinutes;
  final String? slotWindow;
  final String explanation;
  final String suggestedFirstAction;

  factory RecommendedTaskItem.fromJson(Map<String, dynamic> json) {
    final slot = json['slot'];
    final slotDuration = slot is Map<String, dynamic>
        ? (slot['durationMinutes'] as num?)?.toInt() ?? 0
        : 0;
    final localStart =
        slot is Map<String, dynamic> ? slot['localStart'] as String? : null;
    final localEnd =
        slot is Map<String, dynamic> ? slot['localEnd'] as String? : null;
    final window = (localStart != null && localEnd != null)
        ? '$localStart–$localEnd'
        : null;
    return RecommendedTaskItem(
      task: TaskItem.fromJson(
        (json['task'] as Map<String, dynamic>?) ?? <String, dynamic>{},
      ),
      durationMinutes: slotDuration,
      slotWindow: window,
      explanation: (json['explanation'] as String?) ?? '',
      suggestedFirstAction: (json['suggestedFirstAction'] as String?) ?? '',
    );
  }
}

class RestartSummary {
  const RestartSummary({
    required this.taskId,
    required this.taskTitle,
    required this.completedEntriesCount,
    this.remainingWork,
    this.suggestedNextAction,
    this.lastBlocker,
    required this.totalActiveSeconds,
    required this.restartMessage,
  });

  final String? taskId;
  final String taskTitle;
  final int completedEntriesCount;
  final String? remainingWork;
  final String? suggestedNextAction;
  final String? lastBlocker;
  final int totalActiveSeconds;
  final String restartMessage;

  factory RestartSummary.fromJson(Map<String, dynamic> json) {
    final task = json['task'];
    final completed = json['completedWork'];
    return RestartSummary(
      taskId: json['taskId'] as String?,
      taskTitle: task is Map<String, dynamic>
          ? (task['title'] as String?) ?? 'Task'
          : 'Task',
      completedEntriesCount: completed is List ? completed.length : 0,
      remainingWork: json['remainingWork'] as String?,
      suggestedNextAction: json['suggestedNextAction'] as String?,
      lastBlocker: json['lastBlocker'] as String?,
      totalActiveSeconds: (json['totalActiveSeconds'] as num?)?.toInt() ?? 0,
      restartMessage: (json['restartMessage'] as String?) ?? '',
    );
  }
}

class HomeDashboardData {
  const HomeDashboardData({
    required this.tasks,
    this.recommendation,
    this.freeSlots,
    this.eventsTodayCount,
    this.restartSummary,
    this.calendarUnavailable = false,
  });

  final List<TaskItem> tasks;
  final RecommendedTaskItem? recommendation;
  final FreeSlotsSummary? freeSlots;
  final int? eventsTodayCount;
  final RestartSummary? restartSummary;
  final bool calendarUnavailable;

  int get inProgressCount => tasks.where((t) => t.isActive).length;
}
