import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/focus_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/capture_api.dart';
import '../../core/services/focus_api.dart';
import '../../core/services/voice_recorder_service.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_input.dart';
import '../../core/widgets/unstuck_mic_button.dart';
import '../../core/widgets/unstuck_overlays.dart';
import '../../core/widgets/unstuck_speak_button.dart';
import '../../core/widgets/unstuck_wordmark.dart';

/// Screen 04 — Focus Session.
/// Source of truth: design/stitch/screens/04_focus_session/
///
/// Uses the backend as the single source of truth for session state and
/// active duration. Syncs on app resume via `WidgetsBindingObserver`.
class FocusSessionScreen extends StatefulWidget {
  const FocusSessionScreen({
    super.key,
    required this.focusApi,
    this.captureApi,
    this.voiceService,
    this.languageCode,
    this.spokenResponsesEnabled = true,
    this.initialSession,
    this.taskIdToStart,
    this.stepIdToStart,
    this.firstAction,
    this.plannedMinutes = 25,
    required this.onBack,
    required this.onSessionEnded,
  });

  final FocusApi focusApi;
  final CaptureApi? captureApi;
  final VoiceRecorderService? voiceService;
  final String? languageCode;
  final bool spokenResponsesEnabled;
  final FocusSessionItem? initialSession;
  final String? taskIdToStart;
  final String? stepIdToStart;
  final String? firstAction;
  final int plannedMinutes;
  final VoidCallback onBack;

  /// Called when the user pauses/interrupts/completes and wants to view Screen 05.
  final void Function(String? sessionId, String? taskId) onSessionEnded;

  @override
  State<FocusSessionScreen> createState() => _FocusSessionScreenState();
}

class _FocusSessionScreenState extends State<FocusSessionScreen>
    with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  FocusSessionItem? _session;
  Timer? _tickTimer;
  bool _loading = true;
  bool _busy = false;
  bool _switchingTaskBlocked = false;
  ApiException? _error;

  late final AnimationController _haloController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 4400),
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _bootstrap();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncHaloAnimation();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !_busy) {
      _refreshActiveFromBackend();
    }
  }

  void _syncHaloAnimation() {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final isActive = _session?.status == FocusStatus.active;
    if (isActive && !reduceMotion) {
      if (!_haloController.isAnimating) _haloController.repeat(reverse: true);
    } else {
      _haloController.stop();
    }
  }

  Future<void> _bootstrap() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      FocusSessionItem? active = widget.initialSession;
      active ??= await widget.focusApi.getActiveSession();

      bool differentTaskActive = false;
      if (active == null && widget.taskIdToStart != null) {
        active = await widget.focusApi.startSession(
          taskId: widget.taskIdToStart!,
          stepId: widget.stepIdToStart,
          firstAction: widget.firstAction,
          plannedMinutes: widget.plannedMinutes,
        );
      } else if (active != null &&
          widget.taskIdToStart != null &&
          active.taskId != widget.taskIdToStart) {
        differentTaskActive = true;
      } else if (active != null &&
          active.status == FocusStatus.paused &&
          widget.taskIdToStart == active.taskId) {
        active = await widget.focusApi.resumeSession(active.id);
      }

      if (!mounted) return;
      setState(() {
        _session = active;
        _switchingTaskBlocked = differentTaskActive;
        _loading = false;
      });
      _startTickTimer();
      _syncHaloAnimation();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = const ApiException(
          code: 'NETWORK_ERROR',
          message: 'Could not sync your focus session.',
        );
        _loading = false;
      });
    }
  }

  Future<void> _refreshActiveFromBackend() async {
    try {
      final active = await widget.focusApi.getActiveSession();
      if (!mounted || active == null) return;
      setState(() => _session = active);
      _syncHaloAnimation();
    } catch (_) {
      // Keep current session view when transient refresh fails
    }
  }

  void _startTickTimer() {
    _tickTimer?.cancel();
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (_session?.status == FocusStatus.active) {
        setState(() {});
      }
    });
  }

  Future<void> _togglePauseResume() async {
    final session = _session;
    if (session == null || _busy) return;

    setState(() => _busy = true);
    try {
      final updated = session.status == FocusStatus.active
          ? await widget.focusApi.pauseSession(session.id)
          : await widget.focusApi.resumeSession(session.id);
      if (!mounted) return;
      setState(() {
        _session = updated;
        _busy = false;
      });
      _syncHaloAnimation();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
      );
    }
  }

  Future<void> _showEndSessionSheet() async {
    final session = _session;
    if (session == null || _busy) return;

    final result = await showModalBottomSheet<_EndSessionSheetResult>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _RecordProgressSheet(
        initialNextAction: session.nextAction ?? session.firstAction ?? '',
        canInterrupt: session.status != FocusStatus.interrupted,
        hasCurrentStep: session.stepId != null && session.stepId!.isNotEmpty,
        voiceService: widget.voiceService,
        languageCode: widget.languageCode,
      ),
    );

    if (result == null || !mounted) return;

    if (result.action == 'complete') {
      final confirm = await UnstuckOverlays.showConfirmationDialog(
        context,
        eyebrow: 'Confirmation dialog',
        title: result.markTaskDone
            ? 'Complete entire task?'
            : 'Complete this session?',
        message: result.markTaskDone
            ? 'Save your progress on ${session.title} and mark the entire task done.'
            : result.markStepDone
                ? 'Save your progress on ${session.title} and mark the current step complete. The task stays in progress.'
                : 'Save your progress on ${session.title}. The task will stay in progress so you can continue later.',
        cancelLabel: 'Keep going',
        confirmLabel: 'Save & finish',
      );
      if (!confirm || !mounted) return;
    }

    await _submitEndSession(
      session: session,
      action: result.action,
      summary: result.summary,
      nextAction: result.nextAction,
      markStepDone: result.markStepDone,
      markTaskDone: result.markTaskDone,
    );
  }

  Future<void> _showStuckSheet() async {
    final session = _session;
    if (session == null || _busy) return;

    // Pause cleanly so elapsed active time is preserved without resetting the timer.
    if (session.status == FocusStatus.active) {
      await _togglePauseResume();
    }
    if (!mounted) return;

    final current = _session;
    if (current == null) return;

    final shouldResume = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _StuckInterventionSheet(
        focusApi: widget.focusApi,
        captureApi: widget.captureApi,
        session: current,
        voiceService: widget.voiceService,
        languageCode: widget.languageCode,
        spokenResponsesEnabled: widget.spokenResponsesEnabled,
      ),
    );

    if (shouldResume == true && mounted && _session?.status == FocusStatus.paused) {
      await _togglePauseResume();
    }
  }

  Future<void> _submitEndSession({
    required FocusSessionItem session,
    required String action,
    required String summary,
    required String nextAction,
    required bool markStepDone,
    required bool markTaskDone,
  }) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      if (action == 'complete') {
        // Backend inserts the progress entry when summary is provided (no duplicate row)
        await widget.focusApi.completeSession(
          sessionId: session.id,
          summary: summary.isEmpty ? null : summary,
          nextAction: nextAction.isEmpty ? null : nextAction,
          completedStepId:
              (markStepDone && session.stepId != null) ? session.stepId : null,
          markTaskDone: markTaskDone,
        );
      } else {
        if (summary.isNotEmpty) {
          await widget.focusApi.recordProgress(
            sessionId: session.id,
            completed: summary,
            nextAction: nextAction.isEmpty ? null : nextAction,
            idempotencyKey:
                'prog_${session.id}_${DateTime.now().millisecondsSinceEpoch}',
          );
        }
        await widget.focusApi.interruptSession(
          sessionId: session.id,
          reason: 'Saved restart point',
          nextAction: nextAction.isEmpty ? null : nextAction,
        );
      }

      if (!mounted) return;
      setState(() => _busy = false);
      widget.onSessionEnded(session.id, session.taskId);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
        actionLabel: 'Retry',
        onAction: () => _submitEndSession(
          session: session,
          action: action,
          summary: summary,
          nextAction: nextAction,
          markStepDone: markStepDone,
          markTaskDone: markTaskDone,
        ),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
      UnstuckOverlays.showToast(
        context,
        message: 'Could not save your session right now. Please try again.',
        variant: UnstuckToastVariant.error,
        actionLabel: 'Retry',
        onAction: () => _submitEndSession(
          session: session,
          action: action,
          summary: summary,
          nextAction: nextAction,
          markStepDone: markStepDone,
          markTaskDone: markTaskDone,
        ),
      );
    }
  }

  String _formatClock(int totalSeconds) {
    final safe = totalSeconds < 0 ? 0 : totalSeconds;
    final m = (safe ~/ 60).toString().padLeft(2, '0');
    final s = (safe % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tickTimer?.cancel();
    _haloController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final session = _session;

    final plannedSec =
        ((session?.plannedMinutes ?? widget.plannedMinutes) * 60).clamp(60, 28800);
    final elapsedSec =
        session?.liveElapsedSeconds(DateTime.now().toUtc()) ?? 0;
    final remainingSec = math.max(0, plannedSec - elapsedSec);
    final progress = (elapsedSec / plannedSec).clamp(0.0, 1.0);
    final isActive = session?.status == FocusStatus.active;

    return UnstuckCanvas(
      safeAreaBottom: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          UnstuckSpacing.pageMargin,
          UnstuckSpacing.gutterMd,
          UnstuckSpacing.pageMargin,
          UnstuckSpacing.dockedBottomClearance,
        ),
        child: Column(
          children: <Widget>[
            // Top bar: Back | unstuck. | Close (-> Restart)
            Row(
              children: <Widget>[
                GlassSurface(
                  variant: GlassVariant.pill,
                  onTap: widget.onBack,
                  padding: const EdgeInsets.all(11),
                  child: Icon(
                    Icons.arrow_back_rounded,
                    size: 20,
                    color: palette.textPrimary,
                  ),
                ),
                const Spacer(),
                const UnstuckWordmark(),
                const Spacer(),
                GlassSurface(
                  variant: GlassVariant.pill,
                  onTap: () {
                    if (session != null) {
                      widget.onSessionEnded(session.id, session.taskId);
                    } else {
                      widget.onBack();
                    }
                  },
                  padding: const EdgeInsets.all(11),
                  child: Icon(
                    Icons.close_rounded,
                    size: 20,
                    color: palette.textPrimary,
                  ),
                ),
              ],
            ),

            Expanded(
              child: _loading
                  ? const Center(
                      child: CircularProgressIndicator(
                        color: UnstuckColors.electricCyan,
                      ),
                    )
                  : _error != null
                      ? Center(
                          child: GlassSurface(
                            variant: GlassVariant.light,
                            padding:
                                const EdgeInsets.all(UnstuckSpacing.gutterXl),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                Text(
                                  _error!.message,
                                  textAlign: TextAlign.center,
                                  style: UnstuckTypography.bodyMd(
                                    color: palette.textSecondary,
                                  ),
                                ),
                                const SizedBox(height: UnstuckSpacing.gutterLg),
                                UnstuckButton(
                                  label: 'Retry',
                                  compact: true,
                                  onPressed: _bootstrap,
                                ),
                              ],
                            ),
                          ),
                        )
                      : session == null
                          ? Center(
                              child: GlassSurface(
                                variant: GlassVariant.light,
                                padding: const EdgeInsets.all(
                                  UnstuckSpacing.gutterXl,
                                ),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: <Widget>[
                                    Icon(
                                      Icons.timer_outlined,
                                      size: 32,
                                      color: palette.accentText,
                                    ),
                                    const SizedBox(
                                      height: UnstuckSpacing.gutterMd,
                                    ),
                                    Text(
                                      'No active focus session',
                                      style: UnstuckTypography.headlineMd(
                                        color: palette.textPrimary,
                                      ),
                                    ),
                                    const SizedBox(
                                      height: UnstuckSpacing.gutterXs,
                                    ),
                                    Text(
                                      'Pick a task from Home or Tasks to begin.',
                                      textAlign: TextAlign.center,
                                      style: UnstuckTypography.bodyMd(
                                        color: palette.textSecondary,
                                      ),
                                    ),
                                    const SizedBox(
                                      height: UnstuckSpacing.gutterLg,
                                    ),
                                    UnstuckButton(
                                      label: 'Back to Home',
                                      compact: true,
                                      onPressed: widget.onBack,
                                    ),
                                  ],
                                ),
                              ),
                            )
                          : Column(
                              children: <Widget>[
                                Expanded(
                                  child: SingleChildScrollView(
                                    child: Column(
                                      children: <Widget>[
                                        const SizedBox(
                                          height: UnstuckSpacing.gutterLg,
                                        ),
                                  if (_switchingTaskBlocked) ...<Widget>[
                                    GlassSurface(
                                      variant: GlassVariant.quiet,
                                      padding: const EdgeInsets.all(
                                        UnstuckSpacing.gutterMd,
                                      ),
                                      child: Row(
                                        children: <Widget>[
                                          Icon(
                                            Icons.info_outline_rounded,
                                            size: 16,
                                            color: palette.accentText,
                                          ),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: Text(
                                              'Another focus session is active. Pause or finish it before starting a new task.',
                                              style: UnstuckTypography.labelSm(
                                                color: palette.textSecondary,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(
                                      height: UnstuckSpacing.gutterMd,
                                    ),
                                  ],
                                  Text(
                                    session.title,
                                    textAlign: TextAlign.center,
                                    style: UnstuckTypography.headlineLg(
                                      color: palette.textPrimary,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${session.plannedMinutes ?? widget.plannedMinutes} min focus session',
                                    style: UnstuckTypography.labelMd(
                                      color: palette.accentText,
                                      tabular: true,
                                    ),
                                  ),
                                  const SizedBox(
                                    height: UnstuckSpacing.section,
                                  ),

                                  // 264x264 Canonical Timer Dial with breathing halo
                                  SizedBox(
                                    width: 264,
                                    height: 264,
                                    child: Stack(
                                      alignment: Alignment.center,
                                      children: <Widget>[
                                        AnimatedBuilder(
                                          animation: _haloController,
                                          builder: (context, _) {
                                            final alpha = isActive
                                                ? 0.14 +
                                                    _haloController.value * 0.16
                                                : 0.08;
                                            return Container(
                                              width: 264,
                                              height: 264,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                gradient: RadialGradient(
                                                  colors: <Color>[
                                                    UnstuckColors.electricCyan
                                                        .withValues(
                                                      alpha: alpha,
                                                    ),
                                                    Colors.transparent,
                                                  ],
                                                ),
                                              ),
                                            );
                                          },
                                        ),
                                        Container(
                                          width: 248,
                                          height: 248,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: palette.isDark
                                                ? UnstuckColors.deepSlate
                                                : UnstuckColors.pureWhite
                                                    .withValues(alpha: 0.94),
                                            border: Border.all(
                                              color: palette.glassBorder,
                                            ),
                                            boxShadow: <BoxShadow>[
                                              BoxShadow(
                                                color: palette.shadowColor,
                                                blurRadius: 34,
                                                offset: const Offset(0, 18),
                                                spreadRadius: -12,
                                              ),
                                            ],
                                          ),
                                          child: CustomPaint(
                                            painter: _FocusDialPainter(
                                              progress: progress,
                                              trackColor: palette.surfaceInset,
                                              tickColor: palette.borderSubtle,
                                            ),
                                            child: Stack(
                                              children: <Widget>[
                                                Positioned(
                                                  top: 28,
                                                  left: 0,
                                                  right: 0,
                                                  child: Text(
                                                    '60',
                                                    textAlign: TextAlign.center,
                                                    style: UnstuckTypography
                                                        .labelSm(
                                                      color:
                                                          palette.textSecondary,
                                                      tabular: true,
                                                    ),
                                                  ),
                                                ),
                                                Positioned(
                                                  bottom: 28,
                                                  left: 0,
                                                  right: 0,
                                                  child: Text(
                                                    '30',
                                                    textAlign: TextAlign.center,
                                                    style: UnstuckTypography
                                                        .labelSm(
                                                      color:
                                                          palette.textSecondary,
                                                      tabular: true,
                                                    ),
                                                  ),
                                                ),
                                                Positioned(
                                                  right: 28,
                                                  top: 0,
                                                  bottom: 0,
                                                  child: Center(
                                                    child: Text(
                                                      '15',
                                                      style: UnstuckTypography
                                                          .labelSm(
                                                        color: palette
                                                            .textSecondary,
                                                        tabular: true,
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                                Positioned(
                                                  left: 28,
                                                  top: 0,
                                                  bottom: 0,
                                                  child: Center(
                                                    child: Text(
                                                      '45',
                                                      style: UnstuckTypography
                                                          .labelSm(
                                                        color: palette
                                                            .textSecondary,
                                                        tabular: true,
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                                Center(
                                                  child: Column(
                                                    mainAxisSize:
                                                        MainAxisSize.min,
                                                    children: <Widget>[
                                                      Row(
                                                        mainAxisSize:
                                                            MainAxisSize.min,
                                                        children: <Widget>[
                                                          Container(
                                                            width: 8,
                                                            height: 8,
                                                            decoration:
                                                                BoxDecoration(
                                                              color: isActive
                                                                  ? UnstuckColors
                                                                      .electricCyan
                                                                  : UnstuckColors
                                                                      .mutedBlueGrey,
                                                              shape: BoxShape
                                                                  .circle,
                                                            ),
                                                          ),
                                                          const SizedBox(
                                                            width: 6,
                                                          ),
                                                          Text(
                                                            isActive
                                                                ? 'Focusing'
                                                                : 'Paused',
                                                            style: UnstuckTypography
                                                                .labelSm(
                                                              color: palette
                                                                  .accentText,
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                      const SizedBox(height: 6),
                                                      Text(
                                                        _formatClock(
                                                          remainingSec,
                                                        ),
                                                        style: UnstuckTypography
                                                            .displayLg(
                                                          color: palette
                                                              .textPrimary,
                                                          tabular: true,
                                                        ),
                                                      ),
                                                      Text(
                                                        'remaining',
                                                        style: UnstuckTypography
                                                            .labelSm(
                                                          color: palette
                                                              .textSecondary,
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterLg,
                                  ),

                                  if (session.firstAction?.isNotEmpty == true)
                                    ConstrainedBox(
                                      constraints:
                                          const BoxConstraints(maxWidth: 310),
                                      child: Text(
                                        session.firstAction!,
                                        textAlign: TextAlign.center,
                                        style: UnstuckTypography.bodyMd(
                                          color: palette.textSecondary,
                                        ),
                                      ),
                                    ),
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterMd,
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: UnstuckSpacing.gutterSm),
                          // Pinned controls: always visible for Session 1, 2, 3+ regardless of text length
                          Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: <Widget>[
                              UnstuckButton(
                                label: isActive ? 'Pause' : 'Resume',
                                variant: UnstuckButtonVariant.secondary,
                                compact: true,
                                minHeight: 48,
                                leadingIcon: isActive
                                    ? Icons.pause_rounded
                                    : Icons.play_arrow_rounded,
                                isLoading: _busy,
                                onPressed: _togglePauseResume,
                              ),
                              const SizedBox(
                                width: UnstuckSpacing.gutterSm,
                              ),
                              UnstuckButton(
                                label: 'End session',
                                variant: UnstuckButtonVariant.subtle,
                                compact: true,
                                minHeight: 48,
                                onPressed:
                                    _busy ? null : _showEndSessionSheet,
                              ),
                            ],
                          ),
                          const SizedBox(height: UnstuckSpacing.gutterXs),
                          TextButton.icon(
                            onPressed: _busy ? null : _showStuckSheet,
                            icon: Icon(
                              Icons.support_rounded,
                              size: 16,
                              color: palette.accentText,
                            ),
                            label: Text(
                              "I'm stuck",
                              style: UnstuckTypography.labelMd(
                                color: palette.accentText,
                              ),
                            ),
                          ),
                        ],
                      ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FocusDialPainter extends CustomPainter {
  const _FocusDialPainter({
    required this.progress,
    required this.trackColor,
    required this.tickColor,
  });

  final double progress;
  final Color trackColor;
  final Color tickColor;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    const radius = 110.0;

    // Frosted base track
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 14
        ..color = trackColor,
    );

    // Subtle radial minute ticks
    final tickPaint = Paint()
      ..color = tickColor
      ..strokeWidth = 1.5
      ..strokeCap = StrokeCap.round;
    for (var i = 0; i < 60; i++) {
      final angle = -math.pi / 2 + (i * 2 * math.pi / 60);
      final outer = Offset(
        center.dx + math.cos(angle) * (radius + 4),
        center.dy + math.sin(angle) * (radius + 4),
      );
      final inner = Offset(
        center.dx + math.cos(angle) * (radius - (i % 5 == 0 ? 5 : 2)),
        center.dy + math.sin(angle) * (radius - (i % 5 == 0 ? 5 : 2)),
      );
      canvas.drawLine(inner, outer, tickPaint);
    }

    // Glowing cyan remaining arc
    final remaining = (1.0 - progress).clamp(0.0, 1.0);
    if (remaining > 0.002) {
      final arcPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 14
        ..strokeCap = StrokeCap.round
        ..color = UnstuckColors.electricCyan;
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        -math.pi / 2,
        math.pi * 2 * remaining,
        false,
        arcPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _FocusDialPainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.trackColor != trackColor ||
      oldDelegate.tickColor != tickColor;
}

class _EndSessionSheetResult {
  const _EndSessionSheetResult({
    required this.action,
    required this.summary,
    required this.nextAction,
    this.markStepDone = false,
    this.markTaskDone = false,
  });

  final String action; // 'interrupt' | 'complete'
  final String summary;
  final String nextAction;
  final bool markStepDone;
  final bool markTaskDone;
}

/// Owns and disposes its TextEditingControllers safely inside State.dispose()
/// so modal exit animations never access disposed controllers.
class _RecordProgressSheet extends StatefulWidget {
  const _RecordProgressSheet({
    required this.initialNextAction,
    required this.canInterrupt,
    required this.hasCurrentStep,
    this.voiceService,
    this.languageCode,
  });

  final String initialNextAction;
  final bool canInterrupt;
  final bool hasCurrentStep;
  final VoiceRecorderService? voiceService;
  final String? languageCode;

  @override
  State<_RecordProgressSheet> createState() => _RecordProgressSheetState();
}

class _RecordProgressSheetState extends State<_RecordProgressSheet> {
  final TextEditingController _completedController = TextEditingController();
  late final TextEditingController _nextActionController =
      TextEditingController(text: widget.initialNextAction);
  bool _markStepDone = false;
  bool _markTaskDone = false;

  @override
  void dispose() {
    _completedController.dispose();
    _nextActionController.dispose();
    super.dispose();
  }

  void _submit(String action) {
    Navigator.of(context).pop(
      _EndSessionSheetResult(
        action: action,
        summary: _completedController.text.trim(),
        nextAction: _nextActionController.text.trim(),
        markStepDone: action == 'complete' ? _markStepDone : false,
        markTaskDone: action == 'complete' ? _markTaskDone : false,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.only(
        left: UnstuckSpacing.gutterMd,
        right: UnstuckSpacing.gutterMd,
        bottom: bottomInset + UnstuckSpacing.gutterMd,
      ),
      child: GlassSurface(
        variant: GlassVariant.light,
        blurBackground: true,
        padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: palette.borderSubtle,
                  borderRadius: UnstuckRadii.fullRadius,
                ),
              ),
            ),
            const SizedBox(height: UnstuckSpacing.gutterMd),
            Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    'Record progress',
                    style: UnstuckTypography.headlineMd(
                      color: palette.textPrimary,
                    ),
                  ),
                ),
                Text(
                  'End session',
                  style: UnstuckTypography.labelSm(color: palette.accentText),
                ),
              ],
            ),
            const SizedBox(height: UnstuckSpacing.gutterMd),
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: <Widget>[
                Expanded(
                  child: UnstuckInput(
                    controller: _completedController,
                    hintText: 'What did you finish?',
                    maxLines: 2,
                  ),
                ),
                if (widget.voiceService != null) ...<Widget>[
                  const SizedBox(width: 8),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: UnstuckMicButton(
                      voiceService: widget.voiceService,
                      languageCode: widget.languageCode,
                      tooltip: 'Speak what you finished',
                      onTranscribed: (text, _) {
                        final prev = _completedController.text.trim();
                        _completedController.text =
                            prev.isEmpty ? text : '$prev $text';
                      },
                      onError: (msg) => UnstuckOverlays.showToast(
                        context,
                        message: msg,
                        variant: UnstuckToastVariant.error,
                      ),
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: UnstuckSpacing.gutterSm),
            UnstuckInput(
              controller: _nextActionController,
              hintText: 'Next small step to pick up later (optional)',
            ),
            const SizedBox(height: UnstuckSpacing.gutterSm),
            if (widget.hasCurrentStep)
              InkWell(
                onTap: () => setState(() => _markStepDone = !_markStepDone),
                borderRadius: UnstuckRadii.smRadius,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    children: <Widget>[
                      SizedBox(
                        width: 22,
                        height: 22,
                        child: Checkbox(
                          value: _markStepDone,
                          activeColor: UnstuckColors.electricCyan,
                          checkColor: UnstuckColors.pureBlack,
                          onChanged: (v) =>
                              setState(() => _markStepDone = v ?? false),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Mark current step complete',
                          style: UnstuckTypography.labelMd(
                            color: palette.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            InkWell(
              onTap: () => setState(() => _markTaskDone = !_markTaskDone),
              borderRadius: UnstuckRadii.smRadius,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  children: <Widget>[
                    SizedBox(
                      width: 22,
                      height: 22,
                      child: Checkbox(
                        value: _markTaskDone,
                        activeColor: UnstuckColors.electricCyan,
                        checkColor: UnstuckColors.pureBlack,
                        onChanged: (v) =>
                            setState(() => _markTaskDone = v ?? false),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Mark entire task complete',
                        style: UnstuckTypography.labelMd(
                          color: palette.textSecondary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: UnstuckSpacing.gutterMd),
            Row(
              children: <Widget>[
                if (widget.canInterrupt) ...<Widget>[
                  Expanded(
                    child: UnstuckButton(
                      label: 'Save & pause',
                      variant: UnstuckButtonVariant.secondary,
                      compact: true,
                      onPressed: () => _submit('interrupt'),
                    ),
                  ),
                  const SizedBox(width: UnstuckSpacing.gutterSm),
                ],
                Expanded(
                  child: UnstuckButton(
                    label: 'Complete',
                    compact: true,
                    onPressed: () => _submit('complete'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Blocker-aware "I'm stuck" modal sheet for active focus sessions.
/// Supports all 7 blocker categories, Sarvam tailoring with deterministic fallback,
/// blocker correction, outcome feedback (`tried` / `helped`), and resuming the SAME session.
class _StuckInterventionSheet extends StatefulWidget {
  const _StuckInterventionSheet({
    required this.focusApi,
    this.captureApi,
    required this.session,
    this.voiceService,
    this.languageCode,
    this.spokenResponsesEnabled = true,
  });

  final FocusApi focusApi;
  final CaptureApi? captureApi;
  final FocusSessionItem session;
  final VoiceRecorderService? voiceService;
  final String? languageCode;
  final bool spokenResponsesEnabled;

  @override
  State<_StuckInterventionSheet> createState() =>
      _StuckInterventionSheetState();
}

class _StuckInterventionSheetState extends State<_StuckInterventionSheet> {
  final TextEditingController _explanationController = TextEditingController();
  late String _selectedBlocker = widget.session.blocker ?? 'OVERWHELM';
  StuckInterventionItem? _intervention;
  bool _loading = false;
  bool? _helpedFeedback;
  String? _error;

  static const List<({String code, String label})> _blockers =
      <({String code, String label})>[
    (code: 'OVERWHELM', label: 'Overwhelmed'),
    (code: 'UNCERTAINTY', label: 'Unclear'),
    (code: 'FEAR_PERFECTIONISM', label: 'Perfectionism'),
    (code: 'DISTRACTION', label: 'Distracted'),
    (code: 'LOW_ENERGY', label: 'Low energy'),
    (code: 'BOREDOM', label: 'Bored'),
    (code: 'OTHER', label: 'Other'),
  ];

  @override
  void dispose() {
    _explanationController.dispose();
    super.dispose();
  }

  Future<void> _requestHelp({String? avoidStrategy}) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await widget.focusApi.requestStuckIntervention(
        sessionId: widget.session.id,
        blocker: _selectedBlocker,
        avoidStrategy: avoidStrategy,
        explanation: _explanationController.text.trim().isEmpty
            ? null
            : _explanationController.text.trim(),
      );
      if (!mounted) return;
      setState(() {
        _intervention = result;
        _helpedFeedback = null;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load a suggestion right now. Please try again.';
        _loading = false;
      });
    }
  }

  Future<void> _recordFeedback(bool helped) async {
    final item = _intervention;
    if (item == null) return;
    setState(() => _helpedFeedback = helped);
    try {
      await widget.focusApi.recordInterventionOutcome(
        sessionId: widget.session.id,
        interventionId: item.id,
        correctedBlocker:
            _selectedBlocker != item.detectedBlocker ? _selectedBlocker : null,
        tried: true,
        helped: helped,
      );
    } catch (_) {
      // Non-fatal; never block resuming focus.
    }
  }

  Future<void> _tryAndResume() async {
    final item = _intervention;
    if (item != null && _helpedFeedback == null) {
      try {
        await widget.focusApi.recordInterventionOutcome(
          sessionId: widget.session.id,
          interventionId: item.id,
          tried: true,
        );
      } catch (_) {}
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final item = _intervention;

    return Padding(
      padding: EdgeInsets.only(
        left: UnstuckSpacing.gutterMd,
        right: UnstuckSpacing.gutterMd,
        bottom: bottomInset + UnstuckSpacing.gutterMd,
      ),
      child: GlassSurface(
        variant: GlassVariant.light,
        blurBackground: true,
        padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: palette.borderSubtle,
                    borderRadius: UnstuckRadii.fullRadius,
                  ),
                ),
              ),
              const SizedBox(height: UnstuckSpacing.gutterMd),
              Text(
                item == null ? "What's getting in the way?" : 'Try this move',
                style: UnstuckTypography.headlineMd(color: palette.textPrimary),
              ),
              const SizedBox(height: UnstuckSpacing.gutterSm),
              if (item == null) ...<Widget>[
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: _blockers.map((b) {
                    final selected = _selectedBlocker == b.code;
                    return ChoiceChip(
                      label: Text(b.label),
                      selected: selected,
                      selectedColor: UnstuckColors.deepSlate,
                      labelStyle: UnstuckTypography.labelSm(
                        color: selected
                            ? UnstuckColors.pureWhite
                            : palette.textPrimary,
                      ),
                      onSelected: (_) =>
                          setState(() => _selectedBlocker = b.code),
                    );
                  }).toList(growable: false),
                ),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: <Widget>[
                    Expanded(
                      child: UnstuckInput(
                        controller: _explanationController,
                        hintText:
                            'Briefly describe where you got stuck (optional)',
                        maxLines: 2,
                      ),
                    ),
                    if (widget.voiceService != null) ...<Widget>[
                      const SizedBox(width: 8),
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: UnstuckMicButton(
                          voiceService: widget.voiceService,
                          languageCode: widget.languageCode,
                          tooltip: 'Explain blocker by voice',
                          onTranscribed: (text, _) {
                            final prev = _explanationController.text.trim();
                            _explanationController.text =
                                prev.isEmpty ? text : '$prev $text';
                          },
                          onError: (msg) => setState(() => _error = msg),
                        ),
                      ),
                    ],
                  ],
                ),
                if (_error != null) ...<Widget>[
                  const SizedBox(height: UnstuckSpacing.gutterSm),
                  Text(
                    _error!,
                    style: UnstuckTypography.labelSm(
                      color: palette.errorBorder,
                    ),
                  ),
                ],
                const SizedBox(height: UnstuckSpacing.gutterMd),
                UnstuckButton(
                  label: 'Get unstuck',
                  fullWidth: true,
                  isLoading: _loading,
                  onPressed: _loading ? null : _requestHelp,
                ),
              ] else ...<Widget>[
                Container(
                  padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
                  decoration: BoxDecoration(
                    color: palette.surfaceInset.withValues(alpha: 0.65),
                    borderRadius: UnstuckRadii.lgRadius,
                    border: Border.all(
                      color: UnstuckColors.electricCyan.withValues(alpha: 0.4),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        '${item.expectedMinutes} min reset',
                        style: UnstuckTypography.labelSm(
                          color: palette.accentText,
                          tabular: true,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        item.suggestedAction,
                        style: UnstuckTypography.bodyLg(
                          color: palette.textPrimary,
                        ),
                      ),
                      if (item.clarificationQuestion != null) ...<Widget>[
                        const SizedBox(height: 6),
                        Text(
                          item.clarificationQuestion!,
                          style: UnstuckTypography.bodyMd(
                            color: palette.textSecondary,
                          ),
                        ),
                      ],
                      if (item.selectionReason != null) ...<Widget>[
                        const SizedBox(height: 6),
                        Text(
                          item.selectionReason!,
                          style: UnstuckTypography.labelSm(
                            color: palette.textSecondary,
                          ),
                        ),
                      ],
                      if (widget.spokenResponsesEnabled &&
                          widget.captureApi != null) ...<Widget>[
                        const SizedBox(height: 6),
                        UnstuckSpeakButton(
                          captureApi: widget.captureApi,
                          text: item.suggestedAction,
                          enabled: widget.spokenResponsesEnabled,
                          languageCode: widget.languageCode,
                          label: 'Hear intervention',
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 4,
                  children: <Widget>[
                    Text(
                      'Did this help?',
                      style: UnstuckTypography.labelSm(
                        color: palette.textSecondary,
                      ),
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        TextButton(
                          onPressed: () => _recordFeedback(true),
                          child: Text(
                            'Yes',
                            style: UnstuckTypography.labelSm(
                              color: _helpedFeedback == true
                                  ? palette.accentText
                                  : palette.textSecondary,
                            ),
                          ),
                        ),
                        TextButton(
                          onPressed: () => _recordFeedback(false),
                          child: Text(
                            'Not really',
                            style: UnstuckTypography.labelSm(
                              color: _helpedFeedback == false
                                  ? palette.errorBorder
                                  : palette.textSecondary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: UnstuckButton(
                        label: 'Try another',
                        variant: UnstuckButtonVariant.secondary,
                        compact: true,
                        onPressed: () =>
                            _requestHelp(avoidStrategy: item.strategy),
                      ),
                    ),
                    const SizedBox(width: UnstuckSpacing.gutterSm),
                    Expanded(
                      child: UnstuckButton(
                        label: 'Resume focus',
                        compact: true,
                        onPressed: _tryAndResume,
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
