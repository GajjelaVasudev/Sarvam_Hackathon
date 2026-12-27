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
    String? firstAction,
    int? plannedMinutes,
  }) {
    return _client.post<FocusSessionItem>(
      '/api/sessions/start',
      body: <String, dynamic>{
        'taskId': taskId,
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
    bool markTaskDone = true,
  }) {
    return _client.post<void>(
      '/api/sessions/$sessionId/complete',
      body: <String, dynamic>{
        if (summary != null && summary.trim().isNotEmpty)
          'summary': summary.trim(),
        'markTaskDone': markTaskDone,
      },
      parser: (_) {},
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
}
