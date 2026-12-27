import '../models/unstuck_models.dart';
import '../network/api_client.dart';
import '../network/api_exception.dart';

/// Thin typed wrapper over the verified backend endpoints used by Phase 3.
/// Zero invented endpoints; every route matches `apps/backend/src/routes/`.
class UnstuckApi {
  UnstuckApi(this._client);

  final ApiClient _client;

  /// `GET /api/tasks`
  Future<List<TaskItem>> listTasks() {
    return _client.get<List<TaskItem>>(
      '/api/tasks',
      parser: (data) {
        if (data is! List) return <TaskItem>[];
        return data
            .whereType<Map<String, dynamic>>()
            .map(TaskItem.fromJson)
            .toList(growable: false);
      },
    );
  }

  /// `PATCH /api/tasks/:id`
  Future<TaskItem> updateTaskStatus(String id, TaskStatus status) {
    return _client.patch<TaskItem>(
      '/api/tasks/$id',
      body: <String, dynamic>{'status': status.apiValue},
      parser: (data) => TaskItem.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  /// `GET /api/calendar/free-slots`
  Future<FreeSlotsSummary> getFreeSlots() {
    return _client.get<FreeSlotsSummary>(
      '/api/calendar/free-slots',
      parser: (data) => FreeSlotsSummary.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  /// `GET /api/calendar/events/today`
  Future<int> getTodayEventsCount() {
    return _client.get<int>(
      '/api/calendar/events/today',
      parser: (data) {
        if (data is Map<String, dynamic>) {
          return (data['count'] as num?)?.toInt() ?? 0;
        }
        return 0;
      },
    );
  }

  /// `POST /api/calendar/recommendations`
  Future<RecommendedTaskItem?> getBestRecommendation() {
    return _client.post<RecommendedTaskItem?>(
      '/api/calendar/recommendations',
      body: <String, dynamic>{'maxAlternatives': 2},
      parser: (data) {
        if (data is Map<String, dynamic> &&
            data['recommended'] is Map<String, dynamic>) {
          return RecommendedTaskItem.fromJson(
            data['recommended'] as Map<String, dynamic>,
          );
        }
        return null;
      },
    );
  }

  /// `GET /api/tasks/:id/restart-context`
  Future<RestartSummary?> getTaskRestartContext(String taskId) {
    return _client.get<RestartSummary?>(
      '/api/tasks/$taskId/restart-context',
      parser: (data) => data is Map<String, dynamic>
          ? RestartSummary.fromJson(data)
          : null,
    );
  }

  /// Aggregates Home Dashboard data cleanly, degrading gracefully when
  /// Calendar is disconnected instead of failing the entire screen.
  Future<HomeDashboardData> fetchHomeDashboard() async {
    final tasks = await listTasks();

    FreeSlotsSummary? freeSlots;
    int? eventsCount;
    RecommendedTaskItem? recommendation;
    bool calendarUnavailable = false;

    try {
      final results = await Future.wait<dynamic>(<Future<dynamic>>[
        getFreeSlots(),
        getTodayEventsCount(),
        getBestRecommendation(),
      ]);
      freeSlots = results[0] as FreeSlotsSummary;
      eventsCount = results[1] as int;
      recommendation = results[2] as RecommendedTaskItem?;
    } on ApiException {
      calendarUnavailable = true;
    }

    RestartSummary? restart;
    final resumeCandidate =
        tasks.where((t) => t.isActive).cast<TaskItem?>().firstOrNull;
    if (resumeCandidate != null) {
      try {
        restart = await getTaskRestartContext(resumeCandidate.id);
      } on ApiException {
        restart = null;
      }
    }

    return HomeDashboardData(
      tasks: tasks,
      recommendation: recommendation,
      freeSlots: freeSlots,
      eventsTodayCount: eventsCount,
      restartSummary: restart,
      calendarUnavailable: calendarUnavailable,
    );
  }
}
