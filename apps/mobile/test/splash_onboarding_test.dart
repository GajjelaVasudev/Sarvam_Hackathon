import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/models/unstuck_models.dart';
import 'package:unstuck_mobile/core/network/api_client.dart';
import 'package:unstuck_mobile/core/services/unstuck_api.dart';
import 'package:unstuck_mobile/core/storage/local_prefs.dart';
import 'package:unstuck_mobile/features/home/home_screen.dart';
import 'package:unstuck_mobile/features/splash_onboarding/onboarding_screen.dart';
import 'package:unstuck_mobile/features/splash_onboarding/splash_screen.dart';
import 'package:unstuck_mobile/main.dart';

class _FakeUnstuckApi extends UnstuckApi {
  _FakeUnstuckApi() : super(ApiClient());

  @override
  Future<HomeDashboardData> fetchHomeDashboard() async {
    return const HomeDashboardData(
      tasks: <TaskItem>[],
      calendarUnavailable: false,
      eventsTodayCount: 0,
      freeSlots: FreeSlotsSummary(
        date: '2026-12-27',
        timeZone: 'Asia/Kolkata',
        slotCount: 1,
        totalAvailableMinutes: 120,
        complete: true,
      ),
    );
  }
}

void main() {
  testWidgets('SplashScreen renders wordmark, tagline, Replay, and advances',
      (tester) async {
    var finished = false;
    var toggled = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: SplashScreen(
          isDark: false,
          onToggleTheme: () => toggled = true,
          onFinished: () => finished = true,
          autoAdvanceDelay: const Duration(milliseconds: 220),
        ),
      ),
    );

    expect(find.text('unstuck'), findsOneWidget);
    expect(find.text('Get unstuck. Get moving.'), findsOneWidget);
    expect(find.text('Replay'), findsOneWidget);
    expect(find.text('Dark'), findsOneWidget);

    await tester.tap(find.text('Dark'));
    expect(toggled, isTrue);

    await tester.pump(const Duration(milliseconds: 260));
    expect(finished, isTrue);
  });

  testWidgets('OnboardingScreen supports Next, Back, and Get Started',
      (tester) async {
    var completed = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: OnboardingScreen(onComplete: () => completed = true),
      ),
    );

    // Step 1
    expect(find.text('Too much on your mind?'), findsOneWidget);
    expect(find.text('Back'), findsNothing);

    // Step 1 -> Step 2
    await tester.tap(find.text('Next'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Find your first step.'), findsOneWidget);
    expect(find.text('Back'), findsOneWidget);

    // Step 2 -> Step 1 via Back
    await tester.tap(find.text('Back'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Too much on your mind?'), findsOneWidget);

    // Step 1 -> Step 2 -> Step 3
    await tester.tap(find.text('Next'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.text('Next'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Make progress. Pick up anytime.'), findsOneWidget);
    expect(find.text('Get Started'), findsOneWidget);

    // Finish onboarding
    await tester.tap(find.text('Get Started'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(completed, isTrue);
  });

  testWidgets('First launch goes Splash -> Onboarding -> Home and persists',
      (tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final prefs = await LocalPrefs.create();
    expect(prefs.onboardingCompleted, isFalse);

    await tester.pumpWidget(
      UnstuckApp(
        prefs: prefs,
        api: _FakeUnstuckApi(),
        splashAutoAdvanceDelay: const Duration(milliseconds: 120),
      ),
    );

    expect(find.byType(SplashScreen), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump(const Duration(milliseconds: 450));

    expect(find.byType(OnboardingScreen), findsOneWidget);
    await tester.tap(find.text('Skip'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 450));

    expect(prefs.onboardingCompleted, isTrue);
    expect(find.byType(HomeScreen), findsOneWidget);
  });

  testWidgets('Returning launch skips onboarding and opens Home',
      (tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{
      LocalPrefs.keyOnboardingCompleted: true,
    });
    final prefs = await LocalPrefs.create();

    await tester.pumpWidget(
      UnstuckApp(
        prefs: prefs,
        api: _FakeUnstuckApi(),
        splashAutoAdvanceDelay: const Duration(milliseconds: 120),
      ),
    );

    expect(find.byType(SplashScreen), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump(const Duration(milliseconds: 450));

    expect(find.byType(OnboardingScreen), findsNothing);
    expect(find.byType(HomeScreen), findsOneWidget);
  });
}
