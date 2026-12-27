import 'package:flutter/material.dart';

import 'app/theme/unstuck_colors.dart';
import 'app/theme/unstuck_motion.dart';
import 'app/theme/unstuck_spacing.dart';
import 'app/theme/unstuck_theme.dart';
import 'app/theme/unstuck_typography.dart';
import 'core/models/capture_models.dart';
import 'core/network/api_client.dart';
import 'core/services/capture_api.dart';
import 'core/services/unstuck_api.dart';
import 'core/storage/local_prefs.dart';
import 'core/widgets/glass_surface.dart';
import 'core/widgets/unstuck_bottom_dock.dart';
import 'core/widgets/unstuck_canvas.dart';
import 'core/widgets/unstuck_overlays.dart';
import 'core/widgets/unstuck_wordmark.dart';
import 'features/capture/capture_screen.dart';
import 'features/home/home_screen.dart';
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

/// Root Unstuck app wiring Light/Dark themes and Phases 1–4 flows:
/// - First launch: Splash → Onboarding (persists completion) → Main Shell
/// - Returning launch: Splash → Main Shell (Home / Tasks / Capture → Review)
class UnstuckApp extends StatefulWidget {
  const UnstuckApp({
    super.key,
    this.prefs,
    this.api,
    this.captureApi,
    this.splashAutoAdvanceDelay,
  });

  final LocalPrefs? prefs;
  final UnstuckApi? api;
  final CaptureApi? captureApi;
  final Duration? splashAutoAdvanceDelay;

  @override
  State<UnstuckApp> createState() => _UnstuckAppState();
}

class _UnstuckAppState extends State<UnstuckApp> {
  late final ApiClient _client = ApiClient();
  late final UnstuckApi _api = widget.api ?? UnstuckApi(_client);
  late final CaptureApi _captureApi = widget.captureApi ?? CaptureApi(_client);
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
    required this.isDark,
    required this.onToggleTheme,
  });

  final UnstuckApi api;
  final CaptureApi captureApi;
  final bool isDark;
  final VoidCallback onToggleTheme;

  @override
  State<_MainAppShell> createState() => _MainAppShellState();
}

class _MainAppShellState extends State<_MainAppShell> {
  UnstuckDockTab _activeTab = UnstuckDockTab.home;
  int _refreshSeed = 0;

  void _bumpRefresh() {
    setState(() => _refreshSeed += 1);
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
                    setState(() => _activeTab = UnstuckDockTab.focus);
                    UnstuckOverlays.showToast(
                      context,
                      message:
                          'Saved "${saved.title}" (${plannedMinutes}m). Focus timer starts in Phase 5.',
                      variant: UnstuckToastVariant.offline,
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

  void _openEditTaskReview(TaskDraftData draft) {
    Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (reviewContext) => ReviewScreen(
          captureApi: widget.captureApi,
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
            setState(() => _activeTab = UnstuckDockTab.focus);
            UnstuckOverlays.showToast(
              context,
              message:
                  'Saved "${saved.title}" (${plannedMinutes}m). Focus timer starts in Phase 5.',
              variant: UnstuckToastVariant.offline,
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
            setState(() => _activeTab = UnstuckDockTab.focus);
            if (task != null) {
              UnstuckOverlays.showToast(
                context,
                message: 'Focus timer for "${task.title}" starts in Phase 5.',
                variant: UnstuckToastVariant.offline,
              );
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
            _openEditTaskReview(
              TaskDraftData(
                title: task.title,
                description: task.description,
                dueAt: task.dueAt?.toIso8601String(),
                estimatedMinutes: task.estimatedMinutes,
                priority: task.priority,
                blocker: task.blocker ?? 'OTHER',
                firstAction: task.nextAction,
              ),
            );
          },
        ),
      UnstuckDockTab.focus => const _UpcomingPhasePlaceholder(
          icon: Icons.timer_outlined,
          title: 'Focus Session',
          subtitle: 'Planned for Phase 5.',
        ),
      UnstuckDockTab.profile => _ProfilePlaceholder(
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

class _UpcomingPhasePlaceholder extends StatelessWidget {
  const _UpcomingPhasePlaceholder({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return UnstuckCanvas(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(UnstuckSpacing.pageMargin),
          child: GlassSurface(
            variant: GlassVariant.light,
            padding: const EdgeInsets.all(UnstuckSpacing.gutterXl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(icon, size: 32, color: palette.accentText),
                const SizedBox(height: UnstuckSpacing.gutterMd),
                Text(
                  title,
                  style: UnstuckTypography.headlineMd(
                    color: palette.textPrimary,
                  ),
                ),
                const SizedBox(height: UnstuckSpacing.gutterXs),
                Text(
                  subtitle,
                  style: UnstuckTypography.bodyMd(
                    color: palette.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ProfilePlaceholder extends StatelessWidget {
  const _ProfilePlaceholder({
    required this.isDark,
    required this.onToggleTheme,
  });

  final bool isDark;
  final VoidCallback onToggleTheme;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return UnstuckCanvas(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(
          UnstuckSpacing.pageMargin,
          UnstuckSpacing.gutterMd,
          UnstuckSpacing.pageMargin,
          UnstuckSpacing.dockedBottomClearance,
        ),
        children: <Widget>[
          const UnstuckWordmark(),
          const SizedBox(height: UnstuckSpacing.section),
          GlassSurface(
            variant: GlassVariant.light,
            padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
            onTap: onToggleTheme,
            child: Row(
              children: <Widget>[
                Icon(
                  isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
                  size: 20,
                  color: palette.accentText,
                ),
                const SizedBox(width: UnstuckSpacing.gutterMd),
                Expanded(
                  child: Text(
                    isDark ? 'Switch to light mode' : 'Switch to dark mode',
                    style: UnstuckTypography.titleMd(
                      color: palette.textPrimary,
                    ),
                  ),
                ),
                Icon(
                  Icons.chevron_right_rounded,
                  color: palette.textSecondary,
                ),
              ],
            ),
          ),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          GlassSurface(
            variant: GlassVariant.quiet,
            padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
            child: Text(
              'Calendar, Gmail, and full Profile preferences arrive in Phase 6.',
              style: UnstuckTypography.bodyMd(color: palette.textSecondary),
            ),
          ),
        ],
      ),
    );
  }
}
