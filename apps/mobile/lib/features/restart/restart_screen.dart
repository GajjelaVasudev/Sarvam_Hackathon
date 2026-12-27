import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/focus_models.dart';
import '../../core/models/unstuck_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/capture_api.dart';
import '../../core/services/focus_api.dart';
import '../../core/services/voice_recorder_service.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_mic_button.dart';
import '../../core/widgets/unstuck_speak_button.dart';
import '../../core/widgets/unstuck_wordmark.dart';

/// Screen 05 — Progress & Restart.
/// Source of truth: design/stitch/screens/05_progress_restart/
///
/// Renders only real persisted backend progress, active focus duration,
/// blocker-aware intervention guidance, and next concrete action.
class RestartScreen extends StatefulWidget {
  const RestartScreen({
    super.key,
    required this.focusApi,
    this.captureApi,
    this.voiceService,
    this.languageCode,
    this.spokenResponsesEnabled = true,
    this.sessionId,
    this.taskId,
    required this.onBack,
    required this.onOpenTasks,
    required this.onContinueWorking,
    required this.onAdjustPlan,
  });

  final FocusApi focusApi;
  final CaptureApi? captureApi;
  final VoiceRecorderService? voiceService;
  final String? languageCode;
  final bool spokenResponsesEnabled;
  final String? sessionId;
  final String? taskId;
  final VoidCallback onBack;
  final VoidCallback onOpenTasks;
  final ValueChanged<RestartContextDetail> onContinueWorking;
  final ValueChanged<RestartContextDetail> onAdjustPlan;

  @override
  State<RestartScreen> createState() => _RestartScreenState();
}

class _RestartScreenState extends State<RestartScreen>
    with SingleTickerProviderStateMixin {
  RestartContextDetail? _context;
  bool _loading = true;
  bool _generatingNext = false;
  String? _clarificationQuestion;
  String? _generationError;
  final TextEditingController _replyController = TextEditingController();
  ApiException? _error;

  late final AnimationController _pulseController = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 3400),
  );

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduceMotion) {
      _pulseController.stop();
    } else if (!_pulseController.isAnimating) {
      _pulseController.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _pulseController.dispose();
    _replyController.dispose();
    super.dispose();
  }

  Future<void> _generateNextStep({String? clarificationAnswer}) async {
    final detail = _context;
    final taskId = detail?.taskId;
    if (detail == null || taskId == null || _generatingNext) return;

    setState(() {
      _generatingNext = true;
      _generationError = null;
    });

    final keySuffix = clarificationAnswer != null && clarificationAnswer.isNotEmpty
        ? clarificationAnswer.toLowerCase().hashCode.toRadixString(16)
        : 'base';
    try {
      final result = await widget.focusApi.generateNextStep(
        taskId: taskId,
        sessionId: detail.sessionId,
        workSummary: detail.completedWork.isNotEmpty
            ? detail.completedWork.last.summary
            : null,
        clarificationAnswer: clarificationAnswer,
        idempotencyKey: 'nxt_${taskId}_${detail.sessionId ?? "none"}_$keySuffix',
      );
      if (!mounted) return;
      if (result.needsClarification) {
        setState(() {
          _clarificationQuestion = result.clarificationQuestion;
          _generatingNext = false;
        });
        return;
      }
      _replyController.clear();
      setState(() {
        _clarificationQuestion = null;
        _generatingNext = false;
      });
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _generationError = e.message;
        _generatingNext = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _generationError =
            'Could not suggest the next step right now. You can enter one manually or retry.';
        _generatingNext = false;
      });
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      RestartContextDetail detail;
      if (widget.sessionId != null) {
        detail = await widget.focusApi.getSessionRestartContext(widget.sessionId!);
      } else if (widget.taskId != null) {
        detail = await widget.focusApi.getTaskRestartContext(widget.taskId!);
      } else {
        throw const ApiException(
          code: 'MISSING_CONTEXT',
          message: 'No task or session selected.',
        );
      }
      if (!mounted) return;
      setState(() {
        _context = detail;
        _loading = false;
      });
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
          message: 'Could not load restart context.',
        );
        _loading = false;
      });
    }
  }

  String _formatLogged(int totalSeconds) {
    if (totalSeconds <= 0) return '0m logged';
    final minutes = totalSeconds ~/ 60;
    if (minutes < 1) return '${totalSeconds}s logged';
    if (minutes < 60) return '${minutes}m logged';
    final h = minutes ~/ 60;
    final m = minutes % 60;
    return m == 0 ? '${h}h logged' : '${h}h ${m}m logged';
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final detail = _context;

    return Scaffold(
      body: UnstuckCanvas(
        safeAreaBottom: true,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.gutterMd,
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.gutterLg,
          ),
          child: Column(
            children: <Widget>[
              // Header: Back | unstuck. | Tasks checklist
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
                    onTap: widget.onOpenTasks,
                    padding: const EdgeInsets.all(11),
                    child: Icon(
                      Icons.checklist_rounded,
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
                              padding: const EdgeInsets.all(
                                UnstuckSpacing.gutterXl,
                              ),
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
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterLg,
                                  ),
                                  UnstuckButton(
                                    label: 'Retry',
                                    compact: true,
                                    onPressed: _load,
                                  ),
                                ],
                              ),
                            ),
                          )
                        : detail == null
                            ? const SizedBox.shrink()
                            : ListView(
                                padding: const EdgeInsets.only(
                                  top: UnstuckSpacing.gutterMd,
                                  bottom: UnstuckSpacing.gutterLg,
                                ),
                                children: <Widget>[
                                  // Status line + logged time
                                  Row(
                                    children: <Widget>[
                                      Text(
                                        detail.lastSessionStatus == 'COMPLETED'
                                            ? 'Session completed'
                                            : 'Saved restart point',
                                        style: UnstuckTypography.labelSm(
                                          color: palette.accentText,
                                        ),
                                      ),
                                      const Spacer(),
                                      Text(
                                        _formatLogged(
                                          detail.totalActiveSeconds,
                                        ),
                                        style: UnstuckTypography.labelSm(
                                          color: palette.textSecondary,
                                          tabular: true,
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterXs,
                                  ),
                                  Row(
                                    children: <Widget>[
                                      Expanded(
                                        child: Text(
                                          detail.taskTitle,
                                          style: UnstuckTypography
                                              .displayLgMobile(
                                            color: palette.textPrimary,
                                          ),
                                        ),
                                      ),
                                      if (formatBlockerLabel(detail.lastBlocker)
                                          .isNotEmpty) ...<Widget>[
                                        const SizedBox(
                                          width: UnstuckSpacing.gutterSm,
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 10,
                                            vertical: 5,
                                          ),
                                          decoration: BoxDecoration(
                                            color: palette.surfaceInset,
                                            borderRadius:
                                                UnstuckRadii.fullRadius,
                                          ),
                                          child: Text(
                                            formatBlockerLabel(
                                              detail.lastBlocker,
                                            ),
                                            style: UnstuckTypography.labelSm(
                                              color: palette.isDark
                                                  ? UnstuckColors.pureWhite
                                                  : UnstuckColors.deepSlate,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterMd,
                                  ),

                                  // Segmented visual bar grounded in real counts
                                  Row(
                                    children: <Widget>[
                                      Expanded(
                                        child: _SegmentBar(
                                          filled: detail
                                              .completedWork.isNotEmpty,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      Expanded(
                                        child: _SegmentBar(
                                          filled: detail.suggestedNextAction !=
                                              null,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      Expanded(
                                        child: _SegmentBar(
                                          filled: detail.lastSessionStatus ==
                                              'COMPLETED',
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    '${detail.completedWork.length} progress note${detail.completedWork.length == 1 ? '' : 's'} recorded',
                                    style: UnstuckTypography.labelSm(
                                      color: palette.textSecondary,
                                      tabular: true,
                                    ),
                                  ),
                                  const SizedBox(
                                    height: UnstuckSpacing.gutterLg,
                                  ),

                                  // Continuity Timeline Card
                                  GlassSurface(
                                    variant: GlassVariant.light,
                                    padding: const EdgeInsets.all(
                                      UnstuckSpacing.gutterXl,
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: <Widget>[
                                        if (detail.steps
                                            .any((s) => s.isCompleted))
                                          for (final step in detail.steps
                                              .where((s) => s.isCompleted)) ...<Widget>[
                                            _TimelineRow(
                                              node: const _DoneNode(),
                                              label: 'Step done',
                                              text: step.title,
                                              showConnectorBelow: true,
                                            ),
                                            const SizedBox(
                                              height: UnstuckSpacing.gutterSm,
                                            ),
                                          ]
                                        else if (detail.completedWork.isNotEmpty)
                                          _TimelineRow(
                                            node: const _DoneNode(),
                                            label: 'Completed',
                                            text: detail
                                                .completedWork.last.summary,
                                            showConnectorBelow: true,
                                          )
                                        else
                                          const _TimelineRow(
                                            node: _RemainingNode(),
                                            label: 'Completed',
                                            text:
                                                'No completed notes recorded yet.',
                                            showConnectorBelow: true,
                                          ),
                                        const SizedBox(
                                          height: UnstuckSpacing.gutterMd,
                                        ),
                                        Container(
                                          padding: const EdgeInsets.all(
                                            UnstuckSpacing.gutterMd,
                                          ),
                                          decoration: BoxDecoration(
                                            color: palette.surfaceInset
                                                .withValues(alpha: 0.55),
                                            borderRadius:
                                                UnstuckRadii.lgRadius,
                                            border: Border.all(
                                              color: UnstuckColors.electricCyan
                                                  .withValues(alpha: 0.35),
                                            ),
                                          ),
                                          child: _TimelineRow(
                                            node: _ActivePulseNode(
                                              controller: _pulseController,
                                            ),
                                            label: detail.nextUnfinishedStep !=
                                                    null
                                                ? 'Next up'
                                                : 'Pick up here',
                                            labelColor: palette.accentText,
                                            text: detail.nextUnfinishedStep
                                                    ?.actionDescription ??
                                                detail.nextUnfinishedStep
                                                    ?.title ??
                                                detail.suggestedNextAction ??
                                                detail.restartMessage,
                                            boldText: true,
                                            showConnectorBelow: false,
                                          ),
                                        ),
                                        if (widget.spokenResponsesEnabled &&
                                            widget.captureApi != null &&
                                            (detail.nextUnfinishedStep
                                                        ?.actionDescription ??
                                                    detail.nextUnfinishedStep
                                                        ?.title ??
                                                    detail.suggestedNextAction) !=
                                                null) ...<Widget>[
                                          const SizedBox(height: 6),
                                          UnstuckSpeakButton(
                                            captureApi: widget.captureApi,
                                            text: detail.nextUnfinishedStep
                                                    ?.actionDescription ??
                                                detail.nextUnfinishedStep
                                                    ?.title ??
                                                detail.suggestedNextAction ??
                                                '',
                                            enabled:
                                                widget.spokenResponsesEnabled,
                                            languageCode: widget.languageCode,
                                            label: 'Hear next step',
                                          ),
                                        ],
                                        if (detail.remainingWork?.isNotEmpty ==
                                            true) ...<Widget>[
                                          const SizedBox(
                                            height: UnstuckSpacing.gutterMd,
                                          ),
                                          _TimelineRow(
                                            node: const _RemainingNode(),
                                            label: 'Remaining',
                                            text: detail.remainingWork!,
                                            showConnectorBelow: false,
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                  if (detail.interventionSuggestion
                                          ?.isNotEmpty ==
                                      true) ...<Widget>[
                                    const SizedBox(
                                      height: UnstuckSpacing.gutterMd,
                                    ),
                                    GlassSurface(
                                      variant: GlassVariant.quiet,
                                      padding: const EdgeInsets.all(
                                        UnstuckSpacing.gutterMd,
                                      ),
                                      child: Text(
                                        detail.interventionSuggestion!,
                                        style: UnstuckTypography.bodyMd(
                                          color: palette.textSecondary,
                                        ),
                                      ),
                                    ),
                                  ],
                                  if (detail.taskStatus != 'DONE' &&
                                      detail.taskId != null &&
                                      detail.nextUnfinishedStep ==
                                          null) ...<Widget>[
                                    const SizedBox(
                                      height: UnstuckSpacing.gutterMd,
                                    ),
                                    GlassSurface(
                                      variant: GlassVariant.quiet,
                                      padding: const EdgeInsets.all(
                                        UnstuckSpacing.gutterMd,
                                      ),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.stretch,
                                        children: <Widget>[
                                          if (_clarificationQuestion !=
                                              null) ...<Widget>[
                                            Text(
                                              _clarificationQuestion!,
                                              style: UnstuckTypography.bodyMd(
                                                color: palette.textPrimary,
                                              ),
                                            ),
                                            const SizedBox(
                                              height: UnstuckSpacing.gutterSm,
                                            ),
                                            Row(
                                              children: <Widget>[
                                                Expanded(
                                                  child: TextField(
                                                    controller: _replyController,
                                                    style: UnstuckTypography
                                                        .bodyMd(
                                                      color:
                                                          palette.textPrimary,
                                                    ),
                                                    decoration: InputDecoration(
                                                      hintText:
                                                          'Share what you finished or want next...',
                                                      hintStyle:
                                                          UnstuckTypography
                                                              .bodyMd(
                                                        color: palette
                                                            .textSecondary,
                                                      ),
                                                      isDense: true,
                                                      border:
                                                          const OutlineInputBorder(),
                                                    ),
                                                  ),
                                                ),
                                                if (widget.voiceService !=
                                                    null) ...<Widget>[
                                                  const SizedBox(width: 8),
                                                  UnstuckMicButton(
                                                    voiceService:
                                                        widget.voiceService,
                                                    languageCode:
                                                        widget.languageCode,
                                                    tooltip: 'Answer by voice',
                                                    onTranscribed: (text, _) {
                                                      final prev =
                                                          _replyController.text
                                                              .trim();
                                                      _replyController.text =
                                                          prev.isEmpty
                                                              ? text
                                                              : '$prev $text';
                                                    },
                                                    onError: (msg) => setState(
                                                      () => _generationError =
                                                          msg,
                                                    ),
                                                  ),
                                                ],
                                              ],
                                            ),
                                            const SizedBox(
                                              height: UnstuckSpacing.gutterSm,
                                            ),
                                          ],
                                          if (_generationError !=
                                              null) ...<Widget>[
                                            Text(
                                              _generationError!,
                                              style: UnstuckTypography.labelSm(
                                                color: palette.errorBorder,
                                              ),
                                            ),
                                            const SizedBox(
                                              height: UnstuckSpacing.gutterSm,
                                            ),
                                          ],
                                          UnstuckButton(
                                            label:
                                                _clarificationQuestion != null
                                                    ? 'Update next step'
                                                    : 'Suggest next step',
                                            variant:
                                                UnstuckButtonVariant.secondary,
                                            compact: true,
                                            isLoading: _generatingNext,
                                            onPressed: _generatingNext
                                                ? null
                                                : () => _generateNextStep(
                                                      clarificationAnswer:
                                                          _replyController.text
                                                                  .trim()
                                                                  .isEmpty
                                                              ? null
                                                              : _replyController
                                                                  .text
                                                                  .trim(),
                                                    ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ],
                              ),
              ),

              if (detail != null && detail.taskStatus != 'DONE') ...<Widget>[
                UnstuckButton(
                  label: detail.lastSessionStatus == 'COMPLETED'
                      ? 'Start next session'
                      : 'Continue working',
                  fullWidth: true,
                  leadingIcon: Icons.play_arrow_rounded,
                  onPressed: () => widget.onContinueWorking(detail),
                ),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                UnstuckButton(
                  label: 'Adjust plan or blocker',
                  variant: UnstuckButtonVariant.secondary,
                  fullWidth: true,
                  minHeight: 46,
                  onPressed: () => widget.onAdjustPlan(detail),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _SegmentBar extends StatelessWidget {
  const _SegmentBar({required this.filled});

  final bool filled;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Container(
      height: 8,
      decoration: BoxDecoration(
        color: filled ? UnstuckColors.electricCyan : palette.surfaceInset,
        borderRadius: UnstuckRadii.fullRadius,
      ),
    );
  }
}

class _TimelineRow extends StatelessWidget {
  const _TimelineRow({
    required this.node,
    required this.label,
    this.labelColor,
    required this.text,
    this.boldText = false,
    required this.showConnectorBelow,
  });

  final Widget node;
  final String label;
  final Color? labelColor;
  final String text;
  final bool boldText;
  final bool showConnectorBelow;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Column(
          children: <Widget>[
            node,
            if (showConnectorBelow)
              Container(
                width: 2,
                height: 28,
                color: UnstuckColors.electricCyan.withValues(alpha: 0.35),
              ),
          ],
        ),
        const SizedBox(width: UnstuckSpacing.gutterMd),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                label,
                style: UnstuckTypography.labelSm(
                  color: labelColor ?? palette.textSecondary,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                text,
                style: boldText
                    ? UnstuckTypography.titleMd(color: palette.textPrimary)
                    : UnstuckTypography.bodyMd(color: palette.textSecondary),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _DoneNode extends StatelessWidget {
  const _DoneNode();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 24,
      height: 24,
      decoration: const BoxDecoration(
        color: UnstuckColors.electricCyan,
        shape: BoxShape.circle,
      ),
      child: const Icon(
        Icons.check_rounded,
        size: 14,
        color: UnstuckColors.pureBlack,
      ),
    );
  }
}

class _ActivePulseNode extends StatelessWidget {
  const _ActivePulseNode({required this.controller});

  final AnimationController controller;

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        final glow = 0.16 + controller.value * 0.20;
        return Container(
          width: 24,
          height: 24,
          decoration: BoxDecoration(
            color: UnstuckColors.pureWhite,
            shape: BoxShape.circle,
            border: Border.all(
              color: UnstuckColors.electricCyan,
              width: 2,
            ),
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: UnstuckColors.electricCyan.withValues(alpha: glow),
                blurRadius: 10,
                spreadRadius: 2,
              ),
            ],
          ),
          child: Center(
            child: Container(
              width: 8,
              height: 8,
              decoration: const BoxDecoration(
                color: UnstuckColors.electricCyan,
                shape: BoxShape.circle,
              ),
            ),
          ),
        );
      },
    );
  }
}

class _RemainingNode extends StatelessWidget {
  const _RemainingNode();

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Container(
      width: 24,
      height: 24,
      decoration: BoxDecoration(
        color: palette.surfaceInset,
        shape: BoxShape.circle,
        border: Border.all(color: palette.borderSubtle),
      ),
      child: Center(
        child: Container(
          width: 6,
          height: 6,
          decoration: const BoxDecoration(
            color: UnstuckColors.mutedBlueGrey,
            shape: BoxShape.circle,
          ),
        ),
      ),
    );
  }
}
