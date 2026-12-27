/// Models for backend OAuth status & Profile stats:
/// - `GET /api/gmail/status`
/// - `GET /api/calendar/status`
/// - `GET /api/sessions/history`
library;

class IntegrationConnectionStatus {
  const IntegrationConnectionStatus({
    required this.configured,
    required this.connected,
    required this.status,
    this.email,
    this.scopes = const <String>[],
  });

  final bool configured;
  final bool connected;
  final String status;
  final String? email;
  final List<String> scopes;

  factory IntegrationConnectionStatus.fromJson(Map<String, dynamic> json) {
    final rawScopes = json['scopes'];
    return IntegrationConnectionStatus(
      configured: (json['configured'] as bool?) ?? false,
      connected: (json['connected'] as bool?) ?? false,
      status: (json['status'] as String?) ?? 'disconnected',
      email: json['email'] as String?,
      scopes: rawScopes is List
          ? rawScopes.whereType<String>().toList(growable: false)
          : const <String>[],
    );
  }
}

class ProfileSummaryData {
  const ProfileSummaryData({
    this.calendarStatus,
    this.gmailStatus,
    required this.weeklyFocusSeconds,
    required this.completedTasksCount,
    this.calendarError,
    this.gmailError,
  });

  final IntegrationConnectionStatus? calendarStatus;
  final IntegrationConnectionStatus? gmailStatus;
  final int weeklyFocusSeconds;
  final int completedTasksCount;
  final String? calendarError;
  final String? gmailError;
}
