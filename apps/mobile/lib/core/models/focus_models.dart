/// Data models matching backend Phase 5B & 5C contracts:
/// - `apps/backend/src/modules/sessions/focus-session.types.ts`
/// - `apps/backend/src/modules/sessions/restart-context.service.ts`
library;

enum FocusStatus { active, paused, completed, interrupted }

extension FocusStatusX on FocusStatus {
  static FocusStatus fromApi(Object? value) => switch (value) {
        'ACTIVE' => FocusStatus.active,
        'PAUSED' => FocusStatus.paused,
        'INTERRUPTED' => FocusStatus.interrupted,
        _ => FocusStatus.completed,
      };
}

class FocusProgressItem {
  const FocusProgressItem({
    required this.summary,
    this.remainingWork,
    this.nextAction,
    this.notes,
    required this.recordedAt,
  });

  final String summary;
  final String? remainingWork;
  final String? nextAction;
  final String? notes;
  final DateTime recordedAt;

  factory FocusProgressItem.fromJson(Map<String, dynamic> json) {
    return FocusProgressItem(
      summary: (json['summary'] as String?) ?? '',
      remainingWork: json['remainingWork'] as String?,
      nextAction: json['nextAction'] as String?,
      notes: json['notes'] as String?,
      recordedAt: DateTime.tryParse((json['recordedAt'] as String?) ?? '') ??
          DateTime.fromMillisecondsSinceEpoch(0),
    );
  }
}

class FocusSessionItem {
  const FocusSessionItem({
    required this.id,
    this.taskId,
    this.stepId,
    required this.title,
    this.blocker,
    required this.status,
    this.firstAction,
    this.nextAction,
    this.remainingWork,
    this.plannedMinutes,
    required this.startedAt,
    this.lastResumedAt,
    this.pausedAt,
    this.interruptedAt,
    this.completedAt,
    required this.activeSeconds,
    this.progress = const <FocusProgressItem>[],
  });

  final String id;
  final String? taskId;
  final String? stepId;
  final String title;
  final String? blocker;
  final FocusStatus status;
  final String? firstAction;
  final String? nextAction;
  final String? remainingWork;
  final int? plannedMinutes;
  final DateTime startedAt;
  final DateTime? lastResumedAt;
  final DateTime? pausedAt;
  final DateTime? interruptedAt;
  final DateTime? completedAt;
  final int activeSeconds;
  final List<FocusProgressItem> progress;

  /// Computes live elapsed active seconds without trusting stale local drift.
  int liveElapsedSeconds(DateTime now) {
    if (status != FocusStatus.active) return activeSeconds;
    final anchor = lastResumedAt ?? startedAt;
    final delta = now.difference(anchor).inSeconds;
    return activeSeconds + (delta > 0 ? delta : 0);
  }

  factory FocusSessionItem.fromJson(Map<String, dynamic> json) {
    final rawProgress = json['progress'];
    return FocusSessionItem(
      id: (json['id'] as String?) ?? '',
      taskId: json['taskId'] as String?,
      stepId: json['stepId'] as String?,
      title: (json['title'] as String?) ?? 'Focus session',
      blocker: json['blocker'] as String?,
      status: FocusStatusX.fromApi(json['focusStatus']),
      firstAction: json['firstAction'] as String?,
      nextAction: json['nextAction'] as String?,
      remainingWork: json['remainingWork'] as String?,
      plannedMinutes: (json['plannedMinutes'] as num?)?.toInt(),
      startedAt: DateTime.tryParse((json['startedAt'] as String?) ?? '') ??
          DateTime.now().toUtc(),
      lastResumedAt: json['lastResumedAt'] is String
          ? DateTime.tryParse(json['lastResumedAt'] as String)
          : null,
      pausedAt: json['pausedAt'] is String
          ? DateTime.tryParse(json['pausedAt'] as String)
          : null,
      interruptedAt: json['interruptedAt'] is String
          ? DateTime.tryParse(json['interruptedAt'] as String)
          : null,
      completedAt: json['completedAt'] is String
          ? DateTime.tryParse(json['completedAt'] as String)
          : null,
      activeSeconds: (json['activeSeconds'] as num?)?.toInt() ?? 0,
      progress: rawProgress is List
          ? rawProgress
              .whereType<Map<String, dynamic>>()
              .map(FocusProgressItem.fromJson)
              .toList(growable: false)
          : const <FocusProgressItem>[],
    );
  }
}

class TaskStepItem {
  const TaskStepItem({
    required this.id,
    required this.taskId,
    required this.title,
    this.actionDescription,
    this.expectedOutcome,
    this.suggestedMinutes,
    this.reason,
    required this.position,
    this.status = 'TODO',
    required this.isCompleted,
    this.completedAt,
  });

  final String id;
  final String taskId;
  final String title;
  final String? actionDescription;
  final String? expectedOutcome;
  final int? suggestedMinutes;
  final String? reason;
  final int position;
  final String status; // 'TODO' | 'IN_PROGRESS' | 'DONE' | 'PARKED'
  final bool isCompleted;
  final DateTime? completedAt;

  factory TaskStepItem.fromJson(Map<String, dynamic> json) {
    final completed = (json['isCompleted'] as bool?) ?? false;
    return TaskStepItem(
      id: (json['id'] as String?) ?? '',
      taskId: (json['taskId'] as String?) ?? '',
      title: (json['title'] as String?) ?? '',
      actionDescription: json['actionDescription'] as String?,
      expectedOutcome: json['expectedOutcome'] as String?,
      suggestedMinutes: (json['suggestedMinutes'] as num?)?.toInt(),
      reason: json['reason'] as String?,
      position: (json['position'] as num?)?.toInt() ?? 0,
      status: (json['status'] as String?) ?? (completed ? 'DONE' : 'TODO'),
      isCompleted: completed,
      completedAt: json['completedAt'] is String
          ? DateTime.tryParse(json['completedAt'] as String)
          : null,
    );
  }
}

class NextStepGenerationResult {
  const NextStepGenerationResult({
    required this.taskId,
    required this.reused,
    required this.source,
    required this.needsClarification,
    this.clarificationQuestion,
    this.step,
  });

  final String taskId;
  final bool reused;
  final String source;
  final bool needsClarification;
  final String? clarificationQuestion;
  final TaskStepItem? step;

  factory NextStepGenerationResult.fromJson(Map<String, dynamic> json) {
    final rawStep = json['step'];
    return NextStepGenerationResult(
      taskId: (json['taskId'] as String?) ?? '',
      reused: (json['reused'] as bool?) ?? false,
      source: (json['source'] as String?) ?? 'sarvam',
      needsClarification: (json['needsClarification'] as bool?) ?? false,
      clarificationQuestion: json['clarificationQuestion'] as String?,
      step: rawStep is Map<String, dynamic>
          ? TaskStepItem.fromJson(rawStep)
          : null,
    );
  }
}

class StuckInterventionItem {
  const StuckInterventionItem({
    required this.id,
    required this.sessionId,
    this.taskId,
    this.stepId,
    required this.detectedBlocker,
    this.correctedBlocker,
    required this.strategy,
    required this.suggestedAction,
    required this.expectedMinutes,
    this.clarificationQuestion,
    this.selectionReason,
    required this.source,
    this.tried,
    this.helped,
    this.outcomeNotes,
  });

  final String id;
  final String sessionId;
  final String? taskId;
  final String? stepId;
  final String detectedBlocker;
  final String? correctedBlocker;
  final String strategy;
  final String suggestedAction;
  final int expectedMinutes;
  final String? clarificationQuestion;
  final String? selectionReason;
  final String source;
  final bool? tried;
  final bool? helped;
  final String? outcomeNotes;

  factory StuckInterventionItem.fromJson(Map<String, dynamic> json) {
    return StuckInterventionItem(
      id: (json['id'] as String?) ?? '',
      sessionId: (json['sessionId'] as String?) ?? '',
      taskId: json['taskId'] as String?,
      stepId: json['stepId'] as String?,
      detectedBlocker: (json['detectedBlocker'] as String?) ?? 'OTHER',
      correctedBlocker: json['correctedBlocker'] as String?,
      strategy: (json['strategy'] as String?) ?? 'DIRECT_RESUME',
      suggestedAction: (json['suggestedAction'] as String?) ?? '',
      expectedMinutes: (json['expectedMinutes'] as num?)?.toInt() ?? 5,
      clarificationQuestion: json['clarificationQuestion'] as String?,
      selectionReason: json['selectionReason'] as String?,
      source: (json['source'] as String?) ?? 'deterministic',
      tried: json['tried'] as bool?,
      helped: json['helped'] as bool?,
      outcomeNotes: json['outcomeNotes'] as String?,
    );
  }
}

class RestartContextDetail {
  const RestartContextDetail({
    this.sessionId,
    this.taskId,
    required this.taskTitle,
    this.taskDescription,
    this.taskStatus,
    this.lastSessionStatus,
    this.lastBlocker,
    required this.completedWork,
    this.steps = const <TaskStepItem>[],
    this.nextUnfinishedStep,
    this.remainingWork,
    this.suggestedNextAction,
    required this.totalActiveSeconds,
    this.lastInterruptionAt,
    required this.restartMessage,
    this.interventionSuggestion,
  });

  final String? sessionId;
  final String? taskId;
  final String taskTitle;
  final String? taskDescription;
  final String? taskStatus;
  final String? lastSessionStatus;
  final String? lastBlocker;
  final List<FocusProgressItem> completedWork;
  final List<TaskStepItem> steps;
  final TaskStepItem? nextUnfinishedStep;
  final String? remainingWork;
  final String? suggestedNextAction;
  final int totalActiveSeconds;
  final DateTime? lastInterruptionAt;
  final String restartMessage;
  final String? interventionSuggestion;

  factory RestartContextDetail.fromJson(Map<String, dynamic> json) {
    final task = json['task'];
    final completed = json['completedWork'];
    final rawSteps = json['steps'];
    final rawNextStep = json['nextUnfinishedStep'];
    final interruption = json['lastInterruption'];
    final intervention = json['intervention'];

    return RestartContextDetail(
      sessionId: json['sessionId'] as String?,
      taskId: json['taskId'] as String?,
      taskTitle: task is Map<String, dynamic>
          ? (task['title'] as String?) ?? 'Task'
          : 'Task',
      taskDescription:
          task is Map<String, dynamic> ? task['description'] as String? : null,
      taskStatus:
          task is Map<String, dynamic> ? task['status'] as String? : null,
      lastSessionStatus: json['lastSessionStatus'] as String?,
      lastBlocker: json['lastBlocker'] as String?,
      completedWork: completed is List
          ? completed
              .whereType<Map<String, dynamic>>()
              .map(FocusProgressItem.fromJson)
              .toList(growable: false)
          : const <FocusProgressItem>[],
      steps: rawSteps is List
          ? rawSteps
              .whereType<Map<String, dynamic>>()
              .map(TaskStepItem.fromJson)
              .toList(growable: false)
          : const <TaskStepItem>[],
      nextUnfinishedStep: rawNextStep is Map<String, dynamic>
          ? TaskStepItem.fromJson(rawNextStep)
          : null,
      remainingWork: json['remainingWork'] as String?,
      suggestedNextAction: json['suggestedNextAction'] as String?,
      totalActiveSeconds: (json['totalActiveSeconds'] as num?)?.toInt() ?? 0,
      lastInterruptionAt: interruption is Map<String, dynamic> &&
              interruption['at'] is String
          ? DateTime.tryParse(interruption['at'] as String)
          : null,
      restartMessage: (json['restartMessage'] as String?) ?? '',
      interventionSuggestion: intervention is Map<String, dynamic>
          ? intervention['suggestion'] as String?
          : null,
    );
  }
}
