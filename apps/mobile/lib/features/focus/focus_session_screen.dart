import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/focus_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/focus_api.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_input.dart';
import '../../core/widgets/unstuck_overlays.dart';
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
    this.initialSession,
    this.taskIdToStart,
    this.firstAction,
    this.plannedMinutes = 25,
    required this.onBack,
    required this.onSessionEnded,
  });

  final FocusApi focusApi;
  final FocusSessionItem? initialSession;
  final String? taskIdToStart;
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
      markTaskDone: result.markTaskDone,
    );
  }

  Future<void> _submitEndSession({
    required FocusSessionItem session,
    required String action,
    required String summary,
    required String nextAction,
    required bool markTaskDone,
  }) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      if (action == 'complete') {
        // Backend inserts the progress entry when summary/nextAction is provided (no duplicate row)
        await widget.focusApi.completeSession(
          sessionId: session.id,
          summary: summary.isEmpty ? null : summary,
          nextAction: nextAction.isEmpty ? null : nextAction,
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
                          : SingleChildScrollView(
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
                                    height: UnstuckSpacing.section,
                                  ),

                                  // Controls: Pause / Resume + End session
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
                                        onPressed: _busy
                                            ? null
                                            : _showEndSessionSheet,
                                      ),
                                    ],
                                  ),
                                ],
                              ),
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
    this.markTaskDone = false,
  });

  final String action; // 'interrupt' | 'complete'
  final String summary;
  final String nextAction;
  final bool markTaskDone;
}

/// Owns and disposes its TextEditingControllers safely inside State.dispose()
/// so modal exit animations never access disposed controllers.
class _RecordProgressSheet extends StatefulWidget {
  const _RecordProgressSheet({
    required this.initialNextAction,
    required this.canInterrupt,
  });

  final String initialNextAction;
  final bool canInterrupt;

  @override
  State<_RecordProgressSheet> createState() => _RecordProgressSheetState();
}

class _RecordProgressSheetState extends State<_RecordProgressSheet> {
  final TextEditingController _completedController = TextEditingController();
  late final TextEditingController _nextActionController =
      TextEditingController(text: widget.initialNextAction);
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
            UnstuckInput(
              controller: _completedController,
              hintText: 'What did you finish?',
              maxLines: 2,
            ),
            const SizedBox(height: UnstuckSpacing.gutterSm),
            UnstuckInput(
              controller: _nextActionController,
              hintText: 'Next small step to pick up later (optional)',
            ),
            const SizedBox(height: UnstuckSpacing.gutterSm),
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
