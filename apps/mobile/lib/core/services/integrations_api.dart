import '../models/focus_models.dart';
import '../models/integration_models.dart';
import '../models/unstuck_models.dart';
import '../network/api_client.dart';
import '../network/api_exception.dart';

/// Thin typed wrapper over verified backend OAuth & profile stat endpoints.
/// Never stores or exposes OAuth tokens or client secrets in Flutter.
class IntegrationsApi {
  IntegrationsApi(this._client);

  final ApiClient _client;

  Future<IntegrationConnectionStatus> getGmailStatus() {
    return _client.get<IntegrationConnectionStatus>(
      '/api/gmail/status',
      parser: (data) => IntegrationConnectionStatus.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<String> getGmailAuthUrl() {
    return _client.get<String>(
      '/api/gmail/auth/url',
      parser: (data) => data is Map<String, dynamic>
          ? (data['url'] as String?) ?? ''
          : '',
    );
  }

  Future<IntegrationConnectionStatus> disconnectGmail() {
    return _client.post<IntegrationConnectionStatus>(
      '/api/gmail/disconnect',
      parser: (data) => IntegrationConnectionStatus.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<IntegrationConnectionStatus> getCalendarStatus() {
    return _client.get<IntegrationConnectionStatus>(
      '/api/calendar/status',
      parser: (data) => IntegrationConnectionStatus.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<String> getCalendarAuthUrl() {
    return _client.get<String>(
      '/api/calendar/auth/url',
      parser: (data) => data is Map<String, dynamic>
          ? (data['url'] as String?) ?? ''
          : '',
    );
  }

  Future<IntegrationConnectionStatus> disconnectCalendar() {
    return _client.post<IntegrationConnectionStatus>(
      '/api/calendar/disconnect',
      parser: (data) => IntegrationConnectionStatus.fromJson(
        data is Map<String, dynamic> ? data : <String, dynamic>{},
      ),
    );
  }

  Future<ProfileSummaryData> fetchProfileSummary() async {
    IntegrationConnectionStatus? calendar;
    IntegrationConnectionStatus? gmail;
    String? calendarError;
    String? gmailError;
    int weeklySeconds = 0;
    int completedCount = 0;

    try {
      calendar = await getCalendarStatus();
    } on ApiException catch (e) {
      calendarError = e.message;
    }

    try {
      gmail = await getGmailStatus();
    } on ApiException catch (e) {
      gmailError = e.message;
    }

    try {
      final weekAgo = DateTime.now().toUtc().subtract(const Duration(days: 7));
      final history = await _client.get<List<FocusSessionItem>>(
        '/api/sessions/history',
        parser: (data) {
          if (data is! List) return <FocusSessionItem>[];
          return data
              .whereType<Map<String, dynamic>>()
              .map(FocusSessionItem.fromJson)
              .toList(growable: false);
        },
      );
      for (final s in history) {
        if (s.startedAt.isAfter(weekAgo)) {
          weeklySeconds += s.activeSeconds;
        }
      }
    } on ApiException {
      // Keep zero safely when history is unreachable
    }

    try {
      final tasks = await _client.get<List<TaskItem>>(
        '/api/tasks',
        parser: (data) {
          if (data is! List) return <TaskItem>[];
          return data
              .whereType<Map<String, dynamic>>()
              .map(TaskItem.fromJson)
              .toList(growable: false);
        },
      );
      completedCount = tasks.where((t) => t.status == TaskStatus.done).length;
    } on ApiException {
      // Keep zero safely when tasks are unreachable
    }

    return ProfileSummaryData(
      calendarStatus: calendar,
      gmailStatus: gmail,
      weeklyFocusSeconds: weeklySeconds,
      completedTasksCount: completedCount,
      calendarError: calendarError,
      gmailError: gmailError,
    );
  }
}
