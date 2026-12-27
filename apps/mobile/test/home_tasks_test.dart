import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unstuck_mobile/app/theme/unstuck_theme.dart';
import 'package:unstuck_mobile/core/models/unstuck_models.dart';
import 'package:unstuck_mobile/core/network/api_client.dart';
import 'package:unstuck_mobile/core/network/api_exception.dart';
import 'package:unstuck_mobile/core/services/unstuck_api.dart';
import 'package:unstuck_mobile/features/home/home_screen.dart';
import 'package:unstuck_mobile/features/tasks/tasks_screen.dart';

class _StubApi extends UnstuckApi {
  _StubApi({
    this.tasks = const <TaskItem>[],
    this.shouldFail = false,
  }) : super(ApiClient());

  List<TaskItem> tasks;
  bool shouldFail;
  String? lastUpdatedId;
  TaskStatus? lastUpdatedStatus;

  @override
  Future<List<TaskItem>> listTasks() async {
    if (shouldFail) {
      throw const ApiException(
        code: 'NETWORK_ERROR',
        message: 'Backend unreachable',
      );
    }
    return tasks;
  }

  @override
  Future<TaskItem> updateTaskStatus(String id, TaskStatus status) async {
    lastUpdatedId = id;
    lastUpdatedStatus = status;
    final idx = tasks.indexWhere((t) => t.id == id);
    final old = tasks[idx];
    final updated = TaskItem(
      id: old.id,
      title: old.title,
      priority: old.priority,
      status: status,
      estimatedMinutes: old.estimatedMinutes,
      blocker: old.blocker,
      nextAction: old.nextAction,
      createdAt: old.createdAt,
      updatedAt: old.updatedAt,
    );
    tasks = List<TaskItem>.of(tasks)..[idx] = updated;
    return updated;
  }

  @override
  Future<HomeDashboardData> fetchHomeDashboard() async {
    if (shouldFail) {
      throw const ApiException(
        code: 'NETWORK_ERROR',
        message: 'Backend unreachable',
      );
    }
    final active = tasks.where((t) => t.isActive).cast<TaskItem?>().firstOrNull;
    return HomeDashboardData(
      tasks: tasks,
      eventsTodayCount: 2,
      freeSlots: const FreeSlotsSummary(
        date: '2026-12-27',
        timeZone: 'Asia/Kolkata',
        slotCount: 2,
        totalAvailableMinutes: 220,
        complete: true,
      ),
      recommendation: active == null
          ? null
          : RecommendedTaskItem(
              task: active,
              durationMinutes: 45,
              explanation: 'Fits your next slot.',
              suggestedFirstAction: 'Write opening outline.',
            ),
      restartSummary: active == null
          ? null
          : RestartSummary(
              taskId: active.id,
              taskTitle: active.title,
              completedEntriesCount: 2,
              suggestedNextAction: 'Continue with section 2.',
              totalActiveSeconds: 1800,
              restartMessage: 'Pick up at section 2.',
            ),
    );
  }
}

final _now = DateTime(2026, 12, 27, 10, 0);

TaskItem _sampleTask({
  required String id,
  required String title,
  required TaskStatus status,
  String? blocker,
  int? minutes,
}) {
  return TaskItem(
    id: id,
    title: title,
    priority: TaskPriority.high,
    status: status,
    blocker: blocker,
    estimatedMinutes: minutes,
    createdAt: _now,
    updatedAt: _now,
  );
}

void main() {
  testWidgets('HomeScreen renders real dashboard data and retry error state',
      (tester) async {
    final api = _StubApi(
      tasks: <TaskItem>[
        _sampleTask(
          id: 't1',
          title: 'DBMS Assignment',
          status: TaskStatus.inProgress,
          blocker: 'OVERWHELM',
          minutes: 25,
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: HomeScreen(
            api: api,
            onOpenTasks: () {},
            onOpenCapture: () {},
            onStartFocus: (_) {},
            onOpenProfile: () {},
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('DBMS Assignment'), findsNWidgets(2));
    expect(find.text('Write opening outline.'), findsOneWidget);
    expect(find.text('3h 40m'), findsOneWidget);
    expect(find.text('Events today'), findsOneWidget);
    expect(find.text('2 logged'), findsOneWidget);

    // Error state (new key forces a fresh state load)
    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: HomeScreen(
            key: const ValueKey<String>('home-error'),
            api: _StubApi(shouldFail: true),
            onOpenTasks: () {},
            onOpenCapture: () {},
            onStartFocus: (_) {},
            onOpenProfile: () {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Could not reach Unstuck'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);
  });

  testWidgets('TasksScreen filters by tab, search, and marks task done',
      (tester) async {
    final api = _StubApi(
      tasks: <TaskItem>[
        _sampleTask(
          id: 't1',
          title: 'DBMS Assignment',
          status: TaskStatus.inProgress,
          blocker: 'OVERWHELM',
          minutes: 25,
        ),
        _sampleTask(
          id: 't2',
          title: 'Linear Algebra Quiz',
          status: TaskStatus.todo,
          blocker: 'FEAR_PERFECTIONISM',
          minutes: 15,
        ),
        _sampleTask(
          id: 't3',
          title: 'Networks Lab Setup',
          status: TaskStatus.done,
          minutes: 15,
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: TasksScreen(
            api: api,
            onAddTask: () {},
            onSelectTask: (_) {},
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('2 active'), findsOneWidget);
    expect(find.text('DBMS Assignment'), findsOneWidget);
    expect(find.text('Linear Algebra Quiz'), findsOneWidget);
    expect(find.text('Networks Lab Setup'), findsOneWidget);

    // Filter: Completed
    await tester.tap(find.text('Completed').first);
    await tester.pumpAndSettle();
    expect(find.text('DBMS Assignment'), findsNothing);
    expect(find.text('Networks Lab Setup'), findsOneWidget);

    // Filter: In progress + mark done
    await tester.tap(find.text('In progress').first);
    await tester.pumpAndSettle();
    expect(find.text('DBMS Assignment'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Mark DBMS Assignment done'));
    await tester.pumpAndSettle();
    expect(api.lastUpdatedId, 't1');
    expect(api.lastUpdatedStatus, TaskStatus.done);
  });

  testWidgets('TasksScreen renders empty state when no tasks exist',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: UnstuckTheme.light(),
        home: Scaffold(
          body: TasksScreen(
            api: _StubApi(tasks: const <TaskItem>[]),
            onAddTask: () {},
            onSelectTask: (_) {},
          ),
        ),
      ),
    );

    await tester.pumpAndSettle();
    expect(find.text('No tasks yet'), findsOneWidget);
  });
}
