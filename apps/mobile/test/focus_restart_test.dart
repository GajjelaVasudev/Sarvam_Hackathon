import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/models/focus_models.dart';
import 'package:unstuck_mobile/core/network/api_client.dart';
import 'package:unstuck_mobile/core/services/focus_api.dart';
import 'package:unstuck_mobile/features/capture/unstuck_orb.dart';
import 'package:unstuck_mobile/features/focus/focus_session_screen.dart';
import 'package:unstuck_mobile/features/restart/restart_screen.dart';

class _FakeFocusApi extends FocusApi {
  _FakeFocusApi() : super(ApiClient());

  FocusSessionItem? session;
  bool paused = false;
  bool completed = false;
  bool interrupted = false;
  bool? lastMarkTaskDone;
  String? lastCompletedStepId;
  String? lastCompletedNextAction;
  String? lastProgress;
  String? lastStuckBlocker;
  bool? lastInterventionHelped;

  @override
  Future<FocusSessionItem?> getActiveSession() async => session;

  @override
  Future<FocusSessionItem> startSession({
    required String taskId,
    String? stepId,
    String? firstAction,
    int? plannedMinutes,
  }) async {
    session = FocusSessionItem(
      id: 'sess_1',
      taskId: taskId,
      stepId: stepId ?? 'step_1',
      title: 'DBMS Assignment',
      status: FocusStatus.active,
      firstAction: firstAction ?? 'Write one normalization example.',
      plannedMinutes: plannedMinutes ?? 25,
      startedAt: DateTime.now().toUtc(),
      lastResumedAt: DateTime.now().toUtc(),
      activeSeconds: 0,
    );
    return session!;
  }

  @override
  Future<FocusSessionItem> pauseSession(String sessionId) async {
    paused = true;
    session = FocusSessionItem(
      id: session!.id,
      taskId: session!.taskId,
      title: session!.title,
      status: FocusStatus.paused,
      firstAction: session!.firstAction,
      plannedMinutes: session!.plannedMinutes,
      startedAt: session!.startedAt,
      activeSeconds: 120,
    );
    return session!;
  }

  @override
  Future<FocusSessionItem> resumeSession(String sessionId) async {
    paused = false;
    session = FocusSessionItem(
      id: session!.id,
      taskId: session!.taskId,
      title: session!.title,
      status: FocusStatus.active,
      firstAction: session!.firstAction,
      plannedMinutes: session!.plannedMinutes,
      startedAt: session!.startedAt,
      lastResumedAt: DateTime.now().toUtc(),
      activeSeconds: 120,
    );
    return session!;
  }

  @override
  Future<void> recordProgress({
    required String sessionId,
    required String completed,
    String? remaining,
    String? nextAction,
    String? idempotencyKey,
  }) async {
    lastProgress = completed;
  }

  @override
  Future<void> completeSession({
    required String sessionId,
    String? summary,
    String? remaining,
    String? nextAction,
    String? completedStepId,
    bool markTaskDone = false,
  }) async {
    completed = true;
    lastMarkTaskDone = markTaskDone;
    lastCompletedStepId = completedStepId;
    lastCompletedNextAction = nextAction;
  }

  @override
  Future<StuckInterventionItem> requestStuckIntervention({
    required String sessionId,
    String? explanation,
    String? blocker,
    String? avoidStrategy,
    bool useAi = true,
  }) async {
    lastStuckBlocker = blocker;
    return StuckInterventionItem(
      id: 'int_1',
      sessionId: sessionId,
      taskId: 'task_1',
      stepId: 'step_1',
      detectedBlocker: blocker ?? 'OVERWHELM',
      strategy: avoidStrategy == 'TWO_MINUTE_SLICE'
          ? 'SINGLE_CHECKLIST_ITEM'
          : 'TWO_MINUTE_SLICE',
      suggestedAction: 'Write just the heading for 2 minutes.',
      expectedMinutes: 2,
      source: 'deterministic',
    );
  }

  @override
  Future<StuckInterventionItem> recordInterventionOutcome({
    required String sessionId,
    required String interventionId,
    String? correctedBlocker,
    bool? tried,
    bool? helped,
    String? outcomeNotes,
  }) async {
    lastInterventionHelped = helped;
    return StuckInterventionItem(
      id: interventionId,
      sessionId: sessionId,
      detectedBlocker: correctedBlocker ?? lastStuckBlocker ?? 'OVERWHELM',
      strategy: 'TWO_MINUTE_SLICE',
      suggestedAction: 'Write just the heading for 2 minutes.',
      expectedMinutes: 2,
      source: 'deterministic',
      tried: tried,
      helped: helped,
    );
  }

  @override
  Future<FocusSessionItem> interruptSession({
    required String sessionId,
    String? reason,
    String? remaining,
    String? nextAction,
  }) async {
    interrupted = true;
    return session!;
  }

  @override
  Future<RestartContextDetail> getSessionRestartContext(
      String sessionId) async {
    return RestartContextDetail(
      sessionId: sessionId,
      taskId: 'task_1',
      taskTitle: 'DBMS Assignment',
      lastSessionStatus: 'INTERRUPTED',
      lastBlocker: 'OVERWHELM',
      completedWork: <FocusProgressItem>[
        FocusProgressItem(
          summary: 'Finished 1NF and 2NF notes.',
          recordedAt: DateTime(2026, 12, 27, 15, 0),
        ),
      ],
      remainingWork: 'Complete 3NF example.',
      suggestedNextAction: 'Write one 3NF table example.',
      totalActiveSeconds: 1500,
      restartMessage: 'Pick up with one 3NF example.',
      interventionSuggestion: 'Shrink your next step to 5 minutes.',
    );
  }
}

void main() {
  testWidgets('UnstuckOrb particle sphere renders cleanly in light and dark',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: const Scaffold(
          body: Center(child: UnstuckOrb(state: OrbState.idle)),
        ),
      ),
    );
    expect(find.byType(UnstuckOrb), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.dark(),
        home: const Scaffold(
          body: Center(child: UnstuckOrb(state: OrbState.listening, audioLevel: 0.6)),
        ),
      ),
    );
    expect(find.byType(UnstuckOrb), findsOneWidget);
  });

  testWidgets('FocusSessionScreen starts, pauses, resumes, and hides orb',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeFocusApi();

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: FocusSessionScreen(
            focusApi: api,
            taskIdToStart: 'task_1',
            plannedMinutes: 25,
            onBack: () {},
            onSessionEnded: (_, __) {},
          ),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text('DBMS Assignment'), findsOneWidget);
    expect(find.text('Focusing'), findsOneWidget);
    expect(find.byType(UnstuckOrb), findsNothing);

    await tester.tap(find.text('Pause'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(api.paused, isTrue);
    expect(find.text('Paused'), findsOneWidget);

    await tester.tap(find.text('Resume'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(api.paused, isFalse);
    expect(find.text('Focusing'), findsOneWidget);
  });

  testWidgets('RestartScreen renders persisted progress and triggers actions',
      (tester) async {
    final api = _FakeFocusApi();
    var continued = false;
    var adjusted = false;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: RestartScreen(
          focusApi: api,
          sessionId: 'sess_1',
          onBack: () {},
          onOpenTasks: () {},
          onContinueWorking: (_) => continued = true,
          onAdjustPlan: (_) => adjusted = true,
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text('DBMS Assignment'), findsOneWidget);
    expect(find.text('25m logged'), findsOneWidget);
    expect(find.text('Overwhelmed'), findsOneWidget);
    expect(find.text('Finished 1NF and 2NF notes.'), findsOneWidget);
    expect(find.text('Write one 3NF table example.'), findsOneWidget);
    expect(find.text('Complete 3NF example.'), findsOneWidget);
    expect(find.byType(UnstuckOrb), findsNothing);

    await tester.tap(find.text('Continue working'));
    expect(continued, isTrue);

    await tester.tap(find.text('Adjust plan or blocker'));
    expect(adjusted, isTrue);
  });

  testWidgets(
      'End session completes cleanly without disposed controller or duplicate progress',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeFocusApi();
    String? endedSessionId;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: FocusSessionScreen(
            focusApi: api,
            taskIdToStart: 'task_1',
            plannedMinutes: 25,
            onBack: () {},
            onSessionEnded: (sid, _) => endedSessionId = sid,
          ),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    // Open Record progress sheet
    await tester.tap(find.text('End session'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Record progress'), findsOneWidget);

    await tester.enterText(
      find.byType(TextField).first,
      'Completed normalization notes.',
    );
    await tester.tap(find.text('Complete'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    // Confirm completion dialog
    expect(find.text('Complete this session?'), findsOneWidget);
    await tester.tap(find.text('Save & finish'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(api.completed, isTrue);
    expect(api.lastMarkTaskDone, isFalse); // Session end MUST NOT auto-complete parent task
    expect(api.lastProgress, isNull); // No duplicate recordProgress before completeSession
    expect(endedSessionId, 'sess_1');
  });

  testWidgets('End session Save & pause records progress and interrupts',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeFocusApi();
    String? endedSessionId;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: FocusSessionScreen(
            focusApi: api,
            taskIdToStart: 'task_1',
            plannedMinutes: 25,
            onBack: () {},
            onSessionEnded: (sid, _) => endedSessionId = sid,
          ),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.text('End session'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.enterText(
      find.byType(TextField).first,
      'Sketched 1NF table.',
    );
    await tester.tap(find.text('Save & pause'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(api.lastProgress, 'Sketched 1NF table.');
    expect(api.interrupted, isTrue);
    expect(endedSessionId, 'sess_1');
  });

  testWidgets('FocusSessionScreen warns when another task session is active',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeFocusApi();
    api.session = FocusSessionItem(
      id: 'sess_old',
      taskId: 'task_old',
      title: 'Existing Active Task',
      status: FocusStatus.active,
      firstAction: 'Finish existing step.',
      plannedMinutes: 25,
      startedAt: DateTime.now().toUtc(),
      lastResumedAt: DateTime.now().toUtc(),
      activeSeconds: 60,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: FocusSessionScreen(
            focusApi: api,
            taskIdToStart: 'task_new',
            plannedMinutes: 25,
            onBack: () {},
            onSessionEnded: (_, __) {},
          ),
        ),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(
      find.text(
        'Another focus session is active. Pause or finish it before starting a new task.',
      ),
      findsOneWidget,
    );
    expect(find.text('Existing Active Task'), findsOneWidget);
  });

  testWidgets(
      'End session marks current step complete independently of parent task',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeFocusApi();
    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: FocusSessionScreen(
            focusApi: api,
            taskIdToStart: 'task_1',
            stepIdToStart: 'step_1',
            plannedMinutes: 25,
            onBack: () {},
            onSessionEnded: (_, __) {},
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.text('End session'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(find.text('Mark current step complete'), findsOneWidget);
    expect(find.text('Mark entire task complete'), findsOneWidget);
    await tester.tap(find.text('Mark current step complete'));
    await tester.pump();

    await tester.tap(find.text('Complete'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    await tester.tap(find.text('Save & finish'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(api.completed, isTrue);
    expect(api.lastCompletedStepId, 'step_1');
    expect(api.lastMarkTaskDone, isFalse);
  });

  testWidgets('FocusSessionScreen I am stuck flow offers intervention and resumes',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeFocusApi();
    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: FocusSessionScreen(
            focusApi: api,
            taskIdToStart: 'task_1',
            plannedMinutes: 25,
            onBack: () {},
            onSessionEnded: (_, __) {},
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.text("I'm stuck"));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(api.paused, isTrue);
    expect(find.text('Overwhelmed'), findsOneWidget);
    expect(find.text('Unclear'), findsOneWidget);
    await tester.tap(find.text('Unclear'));
    await tester.pump();
    await tester.tap(find.text('Get unstuck'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));

    expect(api.lastStuckBlocker, 'UNCERTAINTY');
    expect(find.text('Write just the heading for 2 minutes.'), findsOneWidget);

    await tester.tap(find.text('Yes'));
    await tester.pump();
    expect(api.lastInterventionHelped, isTrue);

    await tester.tap(find.text('Resume focus'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.paused, isFalse);
  });

  testWidgets(
      'I am stuck button stays visible above dock across Sessions 1, 2, and 3 even with long step text',
      (tester) async {
    tester.view.physicalSize = const Size(412, 820);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final longActions = <String>[
      'List five important DBMS topics.',
      'For the second topic (ER model), write a concise one-page summary covering entities, attributes, relationships (one-to-one, one-to-many, many-to-many), and cardinality/participation notation with a small example diagram.',
      'Now review normalization from 1NF through BCNF and convert one unnormalized student-course table step by step into normalized tables with primary and foreign keys clearly annotated.',
    ];

    for (var i = 0; i < longActions.length; i++) {
      final api = _FakeFocusApi();
      await tester.pumpWidget(
        MaterialApp(
          theme: UnstuckTheme.light(),
          home: Scaffold(
            body: FocusSessionScreen(
              key: ValueKey<String>('session_${i + 1}'),
              focusApi: api,
              taskIdToStart: 'task_1',
              stepIdToStart: 'step_${i + 1}',
              firstAction: longActions[i],
              plannedMinutes: 25,
              onBack: () {},
              onSessionEnded: (_, __) {},
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 200));

      final stuckFinder = find.text("I'm stuck");
      expect(stuckFinder, findsOneWidget);
      // Verify button is pinned inside visible viewport (NOT pushed below the fold)
      final rect = tester.getRect(stuckFinder);
      expect(rect.bottom, lessThanOrEqualTo(820));
    }
  });
}
