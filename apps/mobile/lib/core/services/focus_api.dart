import '../models/focus_models.dart';
import '../network/api_client.dart';

/// Thin typed wrapper over verified backend Phase 5B/5C endpoints:
/// - `GET /api/sessions/active`
/// - `POST /api/sessions/start`
/// - `PATCH /api/sessions/:id/pause`
/// - `PATCH /api/sessions/:id/resume`
/// - `POST /api/sessions/:id/progress`
/// - `POST /api/sessions/:id/interrupt`
/// - `POST /api/sessions/:id/complete`
/// - `GET /api/sessions/:id/restart-context`
/// - `GET /api/tasks/:id/restart-context`
class FocusApi {
  FocusApi(this._client);

  final ApiClient _client;

  Future<FocusSessionItem?> getActiveSession() {
    return _client.get<FocusSessionItem?>(
      '/api/sessions/active',
      parser: (data) => data is Map<String, dynamic>
          ? FocusSessionItem.fromJson(data)
          : null,
    );
  }

  Future<FocusSessionItem> startSession({
    required String taskId,
    String? stepId,
    String? firstAction,
    int? plannedMinutes,
  }) {
    return _client.post<FocusSessionItem>(
      '/api/sessions/start',
      body: <String, dynamic>{
        'taskId': taskId,
        if (stepId != null && stepId.trim().isNotEmpty) 'stepId': stepId.trim(),
        if (firstAction != null && firstAction.trim().isNotEmpty)
          'firstAction': firstAction.trim(),
        if (plannedMinutes != null) 'plannedMinutes': plannedMinutes,
      },
      parser: (data) => FocusSessionItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<FocusSessionItem> pauseSession(String sessionId) {
    return _client.patch<FocusSessionItem>(
      '/api/sessions/$sessionId/pause',
      parser: (data) => FocusSessionItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<FocusSessionItem> resumeSession(String sessionId) {
    return _client.patch<FocusSessionItem>(
      '/api/sessions/$sessionId/resume',
      parser: (data) => FocusSessionItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<void> recordProgress({
    required String sessionId,
    required String completed,
    String? remaining,
    String? nextAction,
    String? idempotencyKey,
  }) {
    return _client.post<void>(
      '/api/sessions/$sessionId/progress',
      body: <String, dynamic>{
        'completed': completed.trim(),
        if (remaining != null && remaining.trim().isNotEmpty)
          'remaining': remaining.trim(),
        if (nextAction != null && nextAction.trim().isNotEmpty)
          'nextAction': nextAction.trim(),
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      },
      parser: (_) {},
    );
  }

  Future<FocusSessionItem> interruptSession({
    required String sessionId,
    String? reason,
    String? remaining,
    String? nextAction,
  }) {
    return _client.post<FocusSessionItem>(
      '/api/sessions/$sessionId/interrupt',
      body: <String, dynamic>{
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
        if (remaining != null && remaining.trim().isNotEmpty)
          'remaining': remaining.trim(),
        if (nextAction != null && nextAction.trim().isNotEmpty)
          'nextAction': nextAction.trim(),
      },
      parser: (data) => FocusSessionItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<void> completeSession({
    required String sessionId,
    String? summary,
    String? remaining,
    String? nextAction,
    String? completedStepId,
    // Completing a focus session must NEVER auto-complete the parent task.
    bool markTaskDone = false,
  }) {
    return _client.post<void>(
      '/api/sessions/$sessionId/complete',
      body: <String, dynamic>{
        if (summary != null && summary.trim().isNotEmpty)
          'summary': summary.trim(),
        if (remaining != null && remaining.trim().isNotEmpty)
          'remaining': remaining.trim(),
        if (nextAction != null && nextAction.trim().isNotEmpty)
          'nextAction': nextAction.trim(),
        if (completedStepId != null && completedStepId.trim().isNotEmpty)
          'completedStepId': completedStepId.trim(),
        'markTaskDone': markTaskDone,
      },
      parser: (_) {},
    );
  }

  Future<List<TaskStepItem>> getTaskSteps(String taskId) {
    return _client.get<List<TaskStepItem>>(
      '/api/tasks/$taskId/steps',
      parser: (data) {
        if (data is Map<String, dynamic> && data['steps'] is List) {
          return (data['steps'] as List)
              .whereType<Map<String, dynamic>>()
              .map(TaskStepItem.fromJson)
              .toList(growable: false);
        }
        return const <TaskStepItem>[];
      },
    );
  }

  Future<TaskStepItem> setTaskStepCompleted({
    required String taskId,
    required String stepId,
    required bool isCompleted,
  }) {
    return _client.patch<TaskStepItem>(
      '/api/tasks/$taskId/steps/$stepId',
      body: <String, dynamic>{'isCompleted': isCompleted},
      parser: (data) => TaskStepItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<TaskStepItem> addTaskStep({
    required String taskId,
    required String title,
  }) {
    return _client.post<TaskStepItem>(
      '/api/tasks/$taskId/steps',
      body: <String, dynamic>{'title': title.trim()},
      parser: (data) => TaskStepItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<NextStepGenerationResult> generateNextStep({
    required String taskId,
    String? sessionId,
    String? workSummary,
    String? clarificationAnswer,
    bool forceGenerate = false,
    String? idempotencyKey,
  }) {
    return _client.post<NextStepGenerationResult>(
      '/api/tasks/$taskId/next-step',
      body: <String, dynamic>{
        if (sessionId != null && sessionId.trim().isNotEmpty)
          'sessionId': sessionId.trim(),
        if (workSummary != null && workSummary.trim().isNotEmpty)
          'workSummary': workSummary.trim(),
        if (clarificationAnswer != null &&
            clarificationAnswer.trim().isNotEmpty)
          'clarificationAnswer': clarificationAnswer.trim(),
        'forceGenerate': forceGenerate,
        if (idempotencyKey != null && idempotencyKey.trim().isNotEmpty)
          'idempotencyKey': idempotencyKey.trim(),
      },
      parser: (data) => NextStepGenerationResult.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<RestartContextDetail> getSessionRestartContext(String sessionId) {
    return _client.get<RestartContextDetail>(
      '/api/sessions/$sessionId/restart-context',
      parser: (data) => RestartContextDetail.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<RestartContextDetail> getTaskRestartContext(String taskId) {
    return _client.get<RestartContextDetail>(
      '/api/tasks/$taskId/restart-context',
      parser: (data) => RestartContextDetail.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<StuckInterventionItem> requestStuckIntervention({
    required String sessionId,
    String? explanation,
    String? blocker,
    String? avoidStrategy,
    bool useAi = true,
  }) {
    return _client.post<StuckInterventionItem>(
      '/api/sessions/$sessionId/stuck',
      body: <String, dynamic>{
        if (explanation != null && explanation.trim().isNotEmpty)
          'explanation': explanation.trim(),
        if (blocker != null && blocker.trim().isNotEmpty) 'blocker': blocker,
        if (avoidStrategy != null && avoidStrategy.trim().isNotEmpty)
          'avoidStrategy': avoidStrategy,
        'useAi': useAi,
      },
      parser: (data) => StuckInterventionItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<StuckInterventionItem> recordInterventionOutcome({
    required String sessionId,
    required String interventionId,
    String? correctedBlocker,
    bool? tried,
    bool? helped,
    String? outcomeNotes,
  }) {
    return _client.patch<StuckInterventionItem>(
      '/api/sessions/$sessionId/stuck/$interventionId/outcome',
      body: <String, dynamic>{
        if (correctedBlocker != null) 'correctedBlocker': correctedBlocker,
        if (tried != null) 'tried': tried,
        if (helped != null) 'helped': helped,
        if (outcomeNotes != null && outcomeNotes.trim().isNotEmpty)
          'outcomeNotes': outcomeNotes.trim(),
      },
      parser: (data) => StuckInterventionItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }
}
