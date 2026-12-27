import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/models/capture_models.dart';
import 'package:unstuck_mobile/core/models/unstuck_models.dart';
import 'package:unstuck_mobile/core/network/api_client.dart';
import 'package:unstuck_mobile/core/network/api_exception.dart';
import 'package:unstuck_mobile/core/services/capture_api.dart';
import 'package:unstuck_mobile/features/capture/capture_screen.dart';
import 'package:unstuck_mobile/features/review/review_screen.dart';

class _FakeCaptureApi extends CaptureApi {
  _FakeCaptureApi({this.shouldFail = false}) : super(ApiClient());

  bool shouldFail;
  String? lastText;
  String? lastConfirmedTitle;
  String? lastConfirmedBlocker;
  int? lastConfirmedMinutes;
  TaskPriority? lastConfirmedPriority;
  String? lastUpdatedTaskId;
  String? lastUpdatedTitle;
  String? lastUpdatedDueAt;
  bool updateCalled = false;
  bool confirmCalled = false;

  @override
  Future<TaskUnderstandingResponse> understandText({
    required String text,
    String? timezone,
  }) async {
    lastText = text;
    if (shouldFail) {
      throw const ApiException(
        code: 'PROVIDER_ERROR',
        message: 'Sarvam AI unavailable',
      );
    }
    return const TaskUnderstandingResponse(
      source: 'text',
      draft: TaskDraftData(
        title: 'DBMS Assignment',
        description: 'Due Friday',
        estimatedMinutes: 25,
        priority: TaskPriority.high,
        blocker: 'OVERWHELM',
        firstAction: 'Open the assignment doc and write one heading.',
      ),
    );
  }

  @override
  Future<TaskItem> confirmTaskDraft({
    required String title,
    String? description,
    int? estimatedMinutes,
    required TaskPriority priority,
    String? dueAt,
    required String blocker,
    String? nextAction,
    required String idempotencyKey,
  }) async {
    confirmCalled = true;
    lastConfirmedTitle = title;
    lastConfirmedBlocker = blocker;
    lastConfirmedMinutes = estimatedMinutes;
    lastConfirmedPriority = priority;
    final now = DateTime(2026, 12, 27);
    return TaskItem(
      id: 'task_123',
      title: title,
      description: description,
      estimatedMinutes: estimatedMinutes,
      priority: priority,
      blocker: blocker,
      nextAction: nextAction,
      status: TaskStatus.todo,
      createdAt: now,
      updatedAt: now,
    );
  }

  @override
  Future<TaskItem> updateTask({
    required String taskId,
    required String title,
    String? description,
    int? estimatedMinutes,
    required TaskPriority priority,
    String? dueAt,
    required String blocker,
    String? nextAction,
  }) async {
    updateCalled = true;
    lastUpdatedTaskId = taskId;
    lastUpdatedTitle = title;
    lastUpdatedDueAt = dueAt;
    final now = DateTime(2026, 12, 27);
    return TaskItem(
      id: taskId,
      title: title,
      description: description,
      estimatedMinutes: estimatedMinutes,
      priority: priority,
      dueAt: dueAt != null ? DateTime.tryParse(dueAt) : null,
      blocker: blocker,
      nextAction: nextAction,
      status: TaskStatus.todo,
      createdAt: now,
      updatedAt: now,
    );
  }
}

void main() {
  testWidgets('CaptureScreen validates text input and understands task',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeCaptureApi();
    TaskDraftData? receivedDraft;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: CaptureScreen(
          captureApi: api,
          initialTextMode: true,
          onClose: () {},
          onDraftReady: (draft, _) => receivedDraft = draft,
        ),
      ),
    );

    // Too short validation
    await tester.tap(find.text('Find my first step'));
    await tester.pump();
    expect(find.text('Write at least a few words about your task.'),
        findsOneWidget);

    // Valid text understanding
    await tester.enterText(
      find.byType(TextField),
      'I keep postponing my DBMS assignment because it feels huge',
    );
    await tester.tap(find.text('Find my first step'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(api.lastText, contains('DBMS assignment'));
    await tester.ensureVisible(find.text('Review my starting plan'));
    await tester.pump();
    expect(find.text('Review my starting plan'), findsOneWidget);

    await tester.tap(find.text('Review my starting plan'));
    await tester.pump();
    expect(receivedDraft?.title, 'DBMS Assignment');
  });

  testWidgets('CaptureScreen surfaces backend errors gracefully',
      (tester) async {
    final api = _FakeCaptureApi(shouldFail: true);

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: CaptureScreen(
          captureApi: api,
          initialTextMode: true,
          onClose: () {},
          onDraftReady: (_, __) {},
        ),
      ),
    );

    await tester.enterText(find.byType(TextField), 'Study operating systems');
    await tester.tap(find.text('Find my first step'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text("Couldn't catch that"), findsOneWidget);
    expect(find.text('Sarvam AI unavailable'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
    // Ensure technical internal labels are never shown
    expect(find.text('Idle'), findsNothing);
    expect(find.text('Listening'), findsNothing);
    expect(find.text('Thinking'), findsNothing);
    expect(find.text('Speaking'), findsNothing);
    expect(find.text('Disabled'), findsNothing);
  });

  testWidgets('ReviewScreen edits draft and confirms task via backend',
      (tester) async {
    final api = _FakeCaptureApi();
    TaskItem? confirmedTask;
    int? confirmedMinutes;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: ReviewScreen(
          captureApi: api,
          draft: const TaskDraftData(
            title: 'DBMS Assignment',
            description: 'Due Friday',
            estimatedMinutes: 25,
            priority: TaskPriority.high,
            blocker: 'OVERWHELM',
            firstAction: 'Write one heading.',
          ),
          onBack: () {},
          onClose: () {},
          onSavedToTasks: (_) {},
          onConfirmAndFocus: (task, minutes) {
            confirmedTask = task;
            confirmedMinutes = minutes;
          },
        ),
      ),
    );

    // Change blocker and focus duration
    await tester.tap(find.text('Unclear start'));
    await tester.ensureVisible(find.text('45m'));
    await tester.pump();
    await tester.tap(find.text('45m'));
    await tester.pump();

    await tester.tap(find.text('Confirm & Start Focus'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(api.lastConfirmedTitle, 'DBMS Assignment');
    expect(api.lastConfirmedBlocker, 'UNCERTAINTY');
    expect(api.lastConfirmedMinutes, 45);
    expect(confirmedTask?.id, 'task_123');
    expect(confirmedMinutes, 45);
  });

  test('TaskUnderstandingResponse parses top-level transcript & languageCode',
      () {
    final parsed = TaskUnderstandingResponse.fromJson(<String, dynamic>{
      'source': 'voice',
      'transcript': 'Finish my DBMS assignment tomorrow',
      'languageCode': 'hi-IN',
      'draft': <String, dynamic>{
        'title': 'Finish DBMS assignment',
        'blocker': 'OVERWHELM',
        'priority': 'HIGH',
        'dueAt': '2026-12-28T18:00:00Z',
        'uncertainties': <String>['no exact time specified'],
      },
    });

    expect(parsed.source, 'voice');
    expect(parsed.transcript, 'Finish my DBMS assignment tomorrow');
    expect(parsed.detectedLanguageCode, 'hi-IN');
    expect(parsed.draft.uncertainties, contains('no exact time specified'));
  });

  testWidgets('ReviewScreen updates existing task instead of duplicating',
      (tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _FakeCaptureApi();
    TaskItem? savedTask;

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: ReviewScreen(
          captureApi: api,
          existingTaskId: 'task_existing',
          draft: const TaskDraftData(
            title: 'Old Title',
            estimatedMinutes: 25,
            priority: TaskPriority.medium,
            blocker: 'OVERWHELM',
            dueAt: '2026-12-28T18:00:00Z',
            firstAction: 'Open notes.',
          ),
          onBack: () {},
          onClose: () {},
          onSavedToTasks: (task) => savedTask = task,
          onConfirmAndFocus: (_, __) {},
        ),
      ),
    );

    // Ensure only one Target date row is rendered
    expect(find.text('Target date'), findsOneWidget);

    await tester.enterText(find.byType(TextField).first, 'Updated Title');
    await tester.tap(find.text('Save to Tasks'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(api.updateCalled, isTrue);
    expect(api.confirmCalled, isFalse);
    expect(api.lastUpdatedTaskId, 'task_existing');
    expect(api.lastUpdatedTitle, 'Updated Title');
    expect(api.lastUpdatedDueAt, '2026-12-28T18:00:00Z');
    expect(savedTask?.id, 'task_existing');
  });
}
