import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/models/integration_models.dart';
import 'package:unstuck_mobile/core/network/api_client.dart';
import 'package:unstuck_mobile/core/services/integrations_api.dart';
import 'package:unstuck_mobile/core/storage/local_prefs.dart';
import 'package:unstuck_mobile/features/profile/profile_screen.dart';

class _FakeIntegrationsApi extends IntegrationsApi {
  _FakeIntegrationsApi({
    this.calendarConnected = true,
    this.gmailConnected = false,
  }) : super(ApiClient());

  bool calendarConnected;
  bool gmailConnected;

  @override
  Future<ProfileSummaryData> fetchProfileSummary() async {
    return ProfileSummaryData(
      calendarStatus: IntegrationConnectionStatus(
        configured: true,
        connected: calendarConnected,
        status: calendarConnected ? 'connected' : 'disconnected',
        email: calendarConnected ? 'student@example.edu' : null,
      ),
      gmailStatus: IntegrationConnectionStatus(
        configured: true,
        connected: gmailConnected,
        status: gmailConnected ? 'connected' : 'disconnected',
        email: gmailConnected ? 'student@example.edu' : null,
      ),
      weeklyFocusSeconds: 5400,
      completedTasksCount: 3,
    );
  }

  @override
  Future<String> getGmailAuthUrl() async => 'https://accounts.google.com/o/oauth2/auth';

  @override
  Future<IntegrationConnectionStatus> disconnectCalendar() async {
    calendarConnected = false;
    return const IntegrationConnectionStatus(
      configured: true,
      connected: false,
      status: 'disconnected',
    );
  }
}

void main() {
  testWidgets('ProfileScreen renders live integration statuses and stats',
      (tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final prefs = await LocalPrefs.create();
    final api = _FakeIntegrationsApi(
      calendarConnected: true,
      gmailConnected: false,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: ProfileScreen(
            integrationsApi: api,
            prefs: prefs,
            isDark: false,
            onToggleTheme: () {},
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('Profile'), findsOneWidget);
    expect(find.text('student@example.edu'), findsOneWidget);
    expect(find.text('1h 30m'), findsOneWidget);
    expect(find.text('3 tasks'), findsOneWidget);
    expect(find.text('Connected'), findsOneWidget);
    expect(find.text('Connect'), findsOneWidget);
  });

  testWidgets('ProfileScreen launches Gmail OAuth URL and persists preferences',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    SharedPreferences.setMockInitialValues(<String, Object>{});
    final prefs = await LocalPrefs.create();
    final api = _FakeIntegrationsApi(
      calendarConnected: false,
      gmailConnected: false,
    );
    Uri? launchedUri;
    var themeToggled = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: ProfileScreen(
            integrationsApi: api,
            prefs: prefs,
            isDark: false,
            onToggleTheme: () => themeToggled = true,
            authUrlLauncher: (uri) async {
              launchedUri = uri;
              return true;
            },
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Tap Gmail row -> confirmation -> Continue -> launches OAuth URL
    await tester.tap(find.text('Gmail'));
    await tester.pumpAndSettle();
    expect(find.text('Connect Gmail'), findsOneWidget);
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(launchedUri.toString(), contains('accounts.google.com'));

    // Language preference persistence
    await tester.ensureVisible(find.text('Language'));
    await tester.tap(find.text('Language'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('हिन्दी (Hindi)'));
    await tester.pumpAndSettle();
    expect(prefs.languageCode, 'hi-IN');

    // Theme callback
    await tester.ensureVisible(find.text('Appearance'));
    await tester.tap(find.text('Appearance'));
    expect(themeToggled, isTrue);
  });
}
