import 'package:flutter/material.dart';

import 'app/theme/unstuck_motion.dart';
import 'app/theme/unstuck_theme.dart';
import 'core/models/capture_models.dart';
import 'core/models/unstuck_models.dart';
import 'core/network/api_client.dart';
import 'core/services/capture_api.dart';
import 'core/services/focus_api.dart';
import 'core/services/integrations_api.dart';
import 'core/services/unstuck_api.dart';
import 'core/services/voice_recorder_service.dart';
import 'core/storage/local_prefs.dart';
import 'core/widgets/unstuck_bottom_dock.dart';
import 'core/widgets/unstuck_overlays.dart';
import 'features/capture/capture_screen.dart';
import 'features/focus/focus_session_screen.dart';
import 'features/home/home_screen.dart';
import 'features/profile/profile_screen.dart';
import 'features/restart/restart_screen.dart';
import 'features/review/review_screen.dart';
import 'features/splash_onboarding/onboarding_screen.dart';
import 'features/splash_onboarding/splash_screen.dart';
import 'features/tasks/tasks_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await LocalPrefs.create();
  runApp(UnstuckApp(prefs: prefs));
}

enum _LaunchStage { splash, onboarding, mainShell }

/// Root Unstuck app wiring Light/Dark themes and Phases 1–5 flows:
/// - First launch: Splash → Onboarding (persists completion) → Main Shell
/// - Returning launch: Splash → Main Shell (Home / Tasks / Focus / Capture → Review / Restart)
class UnstuckApp extends StatefulWidget {
  const UnstuckApp({
    super.key,
    this.prefs,
    this.api,
    this.captureApi,
    this.focusApi,
    this.integrationsApi,
    this.splashAutoAdvanceDelay,
  });

  final LocalPrefs? prefs;
  final UnstuckApi? api;
  final CaptureApi? captureApi;
  final FocusApi? focusApi;
  final IntegrationsApi? integrationsApi;
  final Duration? splashAutoAdvanceDelay;

  @override
  State<UnstuckApp> createState() => _UnstuckAppState();
}

class _UnstuckAppState extends State<UnstuckApp> {
  late final ApiClient _client = ApiClient();
  late final UnstuckApi _api = widget.api ?? UnstuckApi(_client);
  late final CaptureApi _captureApi = widget.captureApi ?? CaptureApi(_client);
  late final FocusApi _focusApi = widget.focusApi ?? FocusApi(_client);
  late final IntegrationsApi _integrationsApi =
      widget.integrationsApi ?? IntegrationsApi(_client);
  late ThemeMode _themeMode = widget.prefs?.themeMode == ThemeMode.system
      ? ThemeMode.light
      : (widget.prefs?.themeMode ?? ThemeMode.light);

  _LaunchStage _stage = _LaunchStage.splash;

  void _toggleTheme() {
    final next = _themeMode == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark;
    setState(() => _themeMode = next);
    widget.prefs?.setThemeMode(next);
  }

  void _handleSplashFinished() {
    final completed = widget.prefs?.onboardingCompleted ?? false;
    setState(() {
      _stage = completed ? _LaunchStage.mainShell : _LaunchStage.onboarding;
    });
  }

  Future<void> _handleOnboardingComplete() async {
    await widget.prefs?.setOnboardingCompleted(true);
    if (!mounted) return;
    setState(() => _stage = _LaunchStage.mainShell);
  }

  @override
  Widget build(BuildContext context) {
    final isDark = _themeMode == ThemeMode.dark;

    return MaterialApp(
      title: 'unstuck.',
      debugShowCheckedModeBanner: false,
      theme: UnstuckTheme.light(),
      darkTheme: UnstuckTheme.dark(),
      themeMode: _themeMode,
      home: AnimatedSwitcher(
        duration: const Duration(milliseconds: 320),
        switchInCurve: UnstuckMotion.surfaceEnterCurve,
        switchOutCurve: UnstuckMotion.surfaceExitCurve,
        child: switch (_stage) {
          _LaunchStage.splash => SplashScreen(
              key: const ValueKey<String>('splash'),
              isDark: isDark,
              onFinished: _handleSplashFinished,
              autoAdvanceDelay: widget.splashAutoAdvanceDelay,
            ),
          _LaunchStage.onboarding => OnboardingScreen(
              key: const ValueKey<String>('onboarding'),
              onComplete: _handleOnboardingComplete,
            ),
          _LaunchStage.mainShell => _MainAppShell(
              key: const ValueKey<String>('mainShell'),
              api: _api,
              captureApi: _captureApi,
              focusApi: _focusApi,
              integrationsApi: _integrationsApi,
              prefs: widget.prefs,
              isDark: isDark,
              onToggleTheme: _toggleTheme,
            ),
        },
      ),
    );
  }
}

class _MainAppShell extends StatefulWidget {
  const _MainAppShell({
    super.key,
    required this.api,
    required this.captureApi,
    required this.focusApi,
    required this.integrationsApi,
    required this.prefs,
    required this.isDark,
    required this.onToggleTheme,
  });

  final UnstuckApi api;
  final CaptureApi captureApi;
  final FocusApi focusApi;
  final IntegrationsApi integrationsApi;
  final LocalPrefs? prefs;
  final bool isDark;
  final VoidCallback onToggleTheme;

  @override
  State<_MainAppShell> createState() => _MainAppShellState();
}

class _MainAppShellState extends State<_MainAppShell> {
  UnstuckDockTab _activeTab = UnstuckDockTab.home;
  int _refreshSeed = 0;

  late final VoiceRecorderService _voiceService =
      VoiceRecorderService(widget.captureApi);
  String? _focusTaskId;
  String? _focusStepId;
  String? _focusFirstAction;
  late int _focusMinutes = widget.prefs?.defaultFocusMinutes ?? 25;

  @override
  void dispose() {
    _voiceService.dispose();
    super.dispose();
  }

  void _bumpRefresh() {
    setState(() => _refreshSeed += 1);
  }

  void _openFocusForTask({
    required String taskId,
    String? stepId,
    String? firstAction,
    int? plannedMinutes,
  }) {
    setState(() {
      _focusTaskId = taskId;
      _focusStepId = stepId;
      _focusFirstAction = firstAction;
      _focusMinutes =
          plannedMinutes ?? widget.prefs?.defaultFocusMinutes ?? 25;
      _activeTab = UnstuckDockTab.focus;
    });
  }

  void _openRestart({String? sessionId, String? taskId}) {
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (restartContext) => RestartScreen(
          focusApi: widget.focusApi,
          captureApi: widget.captureApi,
          voiceService: _voiceService,
          languageCode: widget.prefs?.languageCode,
          spokenResponsesEnabled:
              widget.prefs?.spokenResponsesEnabled ?? true,
          sessionId: sessionId,
          taskId: taskId,
          onBack: () {
            Navigator.of(restartContext).pop();
            _bumpRefresh();
            setState(() => _activeTab = UnstuckDockTab.home);
          },
          onOpenTasks: () {
            Navigator.of(restartContext).pop();
            _bumpRefresh();
            setState(() => _activeTab = UnstuckDockTab.tasks);
          },
          onContinueWorking: (detail) {
            Navigator.of(restartContext).pop();
            if (detail.taskId != null) {
              final nextStep = detail.nextUnfinishedStep;
              _openFocusForTask(
                taskId: detail.taskId!,
                stepId: nextStep?.id,
                firstAction: nextStep?.actionDescription ??
                    nextStep?.title ??
                    detail.suggestedNextAction,
                plannedMinutes: nextStep?.suggestedMinutes ?? 25,
              );
            }
          },
          onAdjustPlan: (detail) {
            Navigator.of(restartContext).pop();
            _openEditTaskReview(
              existingTaskId: detail.taskId,
              draft: TaskDraftData(
                title: detail.taskTitle,
                description: detail.taskDescription,
                priority: TaskPriority.medium,
                blocker: detail.lastBlocker ?? 'OTHER',
                firstAction: detail.suggestedNextAction,
              ),
            );
          },
        ),
      ),
    );
  }

  Future<void> _openCaptureFlow({bool initialTextMode = false}) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (captureContext) => CaptureScreen(
          captureApi: widget.captureApi,
          initialTextMode: initialTextMode,
          onClose: () => Navigator.of(captureContext).pop(),
          onDraftReady: (draft, transcript) {
            Navigator.of(captureContext).push<void>(
              MaterialPageRoute<void>(
                builder: (reviewContext) => ReviewScreen(
                  captureApi: widget.captureApi,
                  draft: draft,
                  transcript: transcript,
                  onBack: () => Navigator.of(reviewContext).pop(),
                  onClose: () => Navigator.of(reviewContext)
                    ..pop()
                    ..pop(),
                  onSavedToTasks: (saved) {
                    Navigator.of(reviewContext)
                      ..pop()
                      ..pop();
                    _bumpRefresh();
                    setState(() => _activeTab = UnstuckDockTab.tasks);
                    UnstuckOverlays.showToast(
                      context,
                      message: 'Saved "${saved.title}" to Tasks.',
                    );
                  },
                  onConfirmAndFocus: (saved, plannedMinutes) {
                    Navigator.of(reviewContext)
                      ..pop()
                      ..pop();
                    _bumpRefresh();
                    _openFocusForTask(
                      taskId: saved.id,
                      firstAction: saved.nextAction,
                      plannedMinutes: plannedMinutes,
                    );
                  },
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  void _openEditTaskReview({
    String? existingTaskId,
    required TaskDraftData draft,
  }) {
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (reviewContext) => ReviewScreen(
          captureApi: widget.captureApi,
          existingTaskId: existingTaskId,
          draft: draft,
          onBack: () => Navigator.of(reviewContext).pop(),
          onClose: () => Navigator.of(reviewContext).pop(),
          onSavedToTasks: (saved) {
            Navigator.of(reviewContext).pop();
            _bumpRefresh();
            UnstuckOverlays.showToast(
              context,
              message: 'Saved "${saved.title}".',
            );
          },
          onConfirmAndFocus: (saved, plannedMinutes) {
            Navigator.of(reviewContext).pop();
            _bumpRefresh();
            _openFocusForTask(
              taskId: saved.id,
              firstAction: saved.nextAction,
              plannedMinutes: plannedMinutes,
            );
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final Widget body = switch (_activeTab) {
      UnstuckDockTab.home => HomeScreen(
          key: ValueKey<String>('home_$_refreshSeed'),
          api: widget.api,
          onOpenTasks: () => setState(() => _activeTab = UnstuckDockTab.tasks),
          onOpenCapture: _openCaptureFlow,
          onStartFocus: (task) {
            if (task != null) {
              _openFocusForTask(
                taskId: task.id,
                firstAction: task.nextAction,
                plannedMinutes: task.estimatedMinutes ?? 25,
              );
            } else {
              setState(() => _activeTab = UnstuckDockTab.focus);
            }
          },
          onOpenProfile: () =>
              setState(() => _activeTab = UnstuckDockTab.profile),
        ),
      UnstuckDockTab.tasks => TasksScreen(
          key: ValueKey<String>('tasks_$_refreshSeed'),
          api: widget.api,
          onAddTask: _openCaptureFlow,
          onSelectTask: (task) {
            if (task.isActive) {
              _openRestart(taskId: task.id);
            } else {
              _openEditTaskReview(
                existingTaskId: task.id,
                draft: TaskDraftData(
                  title: task.title,
                  description: task.description,
                  dueAt: task.dueAt?.toIso8601String(),
                  estimatedMinutes: task.estimatedMinutes,
                  priority: task.priority,
                  blocker: task.blocker ?? 'OTHER',
                  firstAction: task.nextAction,
                ),
              );
            }
          },
        ),
      UnstuckDockTab.focus => FocusSessionScreen(
          key: ValueKey<String>(
              'focus_${_focusTaskId ?? 'active'}_${_focusStepId ?? 'auto'}_$_refreshSeed'),
          focusApi: widget.focusApi,
          captureApi: widget.captureApi,
          voiceService: _voiceService,
          languageCode: widget.prefs?.languageCode,
          spokenResponsesEnabled:
              widget.prefs?.spokenResponsesEnabled ?? true,
          taskIdToStart: _focusTaskId,
          stepIdToStart: _focusStepId,
          firstAction: _focusFirstAction,
          plannedMinutes: _focusMinutes,
          onBack: () {
            _bumpRefresh();
            setState(() => _activeTab = UnstuckDockTab.home);
          },
          onSessionEnded: (sessionId, taskId) {
            _focusTaskId = null;
            _focusStepId = null;
            _bumpRefresh();
            _openRestart(sessionId: sessionId, taskId: taskId);
          },
        ),
      UnstuckDockTab.profile => ProfileScreen(
          key: ValueKey<String>('profile_$_refreshSeed'),
          integrationsApi: widget.integrationsApi,
          prefs: widget.prefs,
          isDark: widget.isDark,
          onToggleTheme: widget.onToggleTheme,
        ),
    };

    return Scaffold(
      extendBody: true,
      body: body,
      bottomNavigationBar: UnstuckBottomDock(
        activeTab: _activeTab,
        onTabSelected: (tab) => setState(() => _activeTab = tab),
        onCapturePressed: _openCaptureFlow,
      ),
    );
  }
}
