import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/capture_models.dart';
import '../../core/models/unstuck_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/capture_api.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_overlays.dart';
import '../../core/widgets/unstuck_wordmark.dart';

/// Screen 03 — Task Understanding & Review.
/// Source of truth: design/stitch/screens/03_task_understanding_review/
///
/// Users review and edit Sarvam 105B's extracted task draft before explicitly
/// confirming persistence via `POST /api/tasks/confirm` (idempotent).
class ReviewScreen extends StatefulWidget {
  const ReviewScreen({
    super.key,
    required this.captureApi,
    required this.draft,
    this.existingTaskId,
    this.transcript,
    required this.onBack,
    required this.onClose,
    required this.onSavedToTasks,
    required this.onConfirmAndFocus,
  });

  final CaptureApi captureApi;
  final TaskDraftData draft;

  /// When non-null, saving updates this existing task (`PATCH /api/tasks/:id`)
  /// instead of creating a duplicate via `POST /api/tasks/confirm`.
  final String? existingTaskId;
  final String? transcript;
  final VoidCallback onBack;
  final VoidCallback onClose;
  final ValueChanged<TaskItem> onSavedToTasks;
  final void Function(TaskItem task, int plannedMinutes) onConfirmAndFocus;

  @override
  State<ReviewScreen> createState() => _ReviewScreenState();
}

class _ReviewScreenState extends State<ReviewScreen> {
  late final TextEditingController _titleController =
      TextEditingController(text: widget.draft.title);
  late final TextEditingController _descController =
      TextEditingController(text: widget.draft.description ?? '');
  late final TextEditingController _firstActionController =
      TextEditingController(text: widget.draft.firstAction ?? '');

  late String _blocker = widget.draft.blocker;
  late TaskPriority _priority = widget.draft.priority;
  late int _minutes = _nearestPreset(widget.draft.estimatedMinutes);
  late String? _dueAt = widget.draft.dueAt;
  late final String _idempotencyKey =
      'mobile_${DateTime.now().microsecondsSinceEpoch}';

  bool _showMoreBlockers = false;
  bool _submitting = false;
  String? _validationError;

  static const List<({String code, String label})> _primaryBlockers =
      <({String code, String label})>[
    (code: 'OVERWHELM', label: 'Feeling overwhelmed'),
    (code: 'UNCERTAINTY', label: 'Unclear start'),
    (code: 'LOW_ENERGY', label: 'Low energy'),
    (code: 'FEAR_PERFECTIONISM', label: 'Perfectionism'),
  ];

  static const List<({String code, String label})> _extraBlockers =
      <({String code, String label})>[
    (code: 'BOREDOM', label: 'Boredom'),
    (code: 'DISTRACTION', label: 'Distracted'),
    (code: 'OTHER', label: 'Other'),
  ];

  String _formatDueDateLabel(String? iso) {
    if (iso == null || iso.isEmpty) return 'No date set';
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return 'No date set';
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final target = DateTime(dt.year, dt.month, dt.day);
    final diff = target.difference(today).inDays;
    if (diff == 0) return 'Today';
    if (diff == 1) return 'Tomorrow';
    return '${dt.day}/${dt.month}/${dt.year}';
  }

  int _nearestPreset(int? minutes) {
    if (minutes == null) return 25;
    if (minutes <= 18) return 15;
    if (minutes >= 35) return 45;
    return 25;
  }

  @override
  void initState() {
    super.initState();
    if (_extraBlockers.any((b) => b.code == _blocker)) {
      _showMoreBlockers = true;
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _descController.dispose();
    _firstActionController.dispose();
    super.dispose();
  }

  Future<void> _confirm({required bool startFocus}) async {
    final title = _titleController.text.trim();
    if (title.isEmpty) {
      setState(() => _validationError = 'Please enter a task title.');
      return;
    }

    setState(() {
      _submitting = true;
      _validationError = null;
    });

    try {
      final saved = widget.existingTaskId != null
          ? await widget.captureApi.updateTask(
              taskId: widget.existingTaskId!,
              title: title,
              description: _descController.text.trim(),
              estimatedMinutes: _minutes,
              priority: _priority,
              dueAt: _dueAt,
              blocker: _blocker,
              nextAction: _firstActionController.text.trim(),
            )
          : await widget.captureApi.confirmTaskDraft(
              title: title,
              description: _descController.text.trim(),
              estimatedMinutes: _minutes,
              priority: _priority,
              dueAt: _dueAt,
              blocker: _blocker,
              nextAction: _firstActionController.text.trim(),
              idempotencyKey: _idempotencyKey,
            );
      if (!mounted) return;
      if (startFocus) {
        widget.onConfirmAndFocus(saved, _minutes);
      } else {
        widget.onSavedToTasks(saved);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
        actionLabel: 'Retry',
        onAction: () => _confirm(startFocus: startFocus),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _submitting = false);
      UnstuckOverlays.showToast(
        context,
        message: 'Could not save task. Please try again.',
        variant: UnstuckToastVariant.error,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final blockerList = <({String code, String label})>[
      ..._primaryBlockers,
      if (_showMoreBlockers) ..._extraBlockers,
    ];

    return Scaffold(
      body: UnstuckCanvas(
        safeAreaBottom: true,
        child: Column(
          children: <Widget>[
            // Top bar: Back | unstuck. | Close
            Padding(
              padding: const EdgeInsets.fromLTRB(
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterMd,
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterSm,
              ),
              child: Row(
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
                    onTap: widget.onClose,
                    padding: const EdgeInsets.all(11),
                    child: Icon(
                      Icons.close_rounded,
                      size: 20,
                      color: palette.textPrimary,
                    ),
                  ),
                ],
              ),
            ),

            // Scrollable editable draft form
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(
                  UnstuckSpacing.pageMargin,
                  UnstuckSpacing.gutterSm,
                  UnstuckSpacing.pageMargin,
                  UnstuckSpacing.gutterLg,
                ),
                children: <Widget>[
                  // Editable task details card
                  GlassSurface(
                    variant: GlassVariant.light,
                    padding: const EdgeInsets.all(UnstuckSpacing.gutterXl),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        TextField(
                          controller: _titleController,
                          style: UnstuckTypography.displayLgMobile(
                            color: palette.textPrimary,
                          ),
                          decoration: InputDecoration(
                            isDense: true,
                            hintText: 'Task title',
                            hintStyle: UnstuckTypography.displayLgMobile(
                              color: palette.textSecondary,
                            ),
                            border: InputBorder.none,
                            focusedBorder: const UnderlineInputBorder(
                              borderSide: BorderSide(
                                color: UnstuckColors.electricCyan,
                                width: 2,
                              ),
                            ),
                          ),
                          onChanged: (_) {
                            if (_validationError != null) {
                              setState(() => _validationError = null);
                            }
                          },
                        ),
                        if (_validationError != null) ...<Widget>[
                          const SizedBox(height: 4),
                          Text(
                            _validationError!,
                            style: UnstuckTypography.labelSm(
                              color: palette.errorBorder,
                            ),
                          ),
                        ],
                        const SizedBox(height: UnstuckSpacing.gutterXs),
                        TextField(
                          controller: _descController,
                          style: UnstuckTypography.bodyMd(
                            color: palette.textSecondary,
                          ),
                          decoration: InputDecoration(
                            isDense: true,
                            hintText: 'Add context or deadline (optional)',
                            hintStyle: UnstuckTypography.bodyMd(
                              color: palette.textSecondary,
                            ),
                            border: InputBorder.none,
                          ),
                        ),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        Divider(color: palette.borderSubtle, height: 1),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        Text(
                          'First step',
                          style: UnstuckTypography.labelSm(
                            color: palette.accentText,
                          ),
                        ),
                        const SizedBox(height: 4),
                        TextField(
                          controller: _firstActionController,
                          maxLines: 3,
                          minLines: 2,
                          style: UnstuckTypography.bodyLg(
                            color: palette.textPrimary,
                          ),
                          decoration: InputDecoration(
                            isDense: true,
                            hintText: 'One small concrete step to begin...',
                            hintStyle: UnstuckTypography.bodyLg(
                              color: palette.textSecondary,
                            ),
                            border: InputBorder.none,
                          ),
                        ),
                      ],
                    ),
                  ),

                  if (widget.draft.uncertainties.isNotEmpty) ...<Widget>[
                    const SizedBox(height: UnstuckSpacing.gutterMd),
                    GlassSurface(
                      variant: GlassVariant.quiet,
                      padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Icon(
                            Icons.info_outline_rounded,
                            size: 16,
                            color: palette.accentText,
                          ),
                          const SizedBox(width: UnstuckSpacing.gutterSm),
                          Expanded(
                            child: Text(
                              widget.draft.uncertainties.join(' · '),
                              style: UnstuckTypography.labelSm(
                                color: palette.textSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  const SizedBox(height: UnstuckSpacing.gutterLg),

                  // Blocker chips
                  Text(
                    "What's getting in the way",
                    style: UnstuckTypography.titleMd(
                      color: palette.textPrimary,
                    ),
                  ),
                  const SizedBox(height: UnstuckSpacing.gutterSm),
                  Wrap(
                    spacing: UnstuckSpacing.gutterSm,
                    runSpacing: UnstuckSpacing.gutterSm,
                    children: <Widget>[
                      for (final b in blockerList)
                        _BlockerChip(
                          label: b.label,
                          selected: _blocker == b.code,
                          onTap: () => setState(() => _blocker = b.code),
                        ),
                      if (!_showMoreBlockers)
                        _BlockerChip(
                          label: 'More...',
                          selected: false,
                          onTap: () =>
                              setState(() => _showMoreBlockers = true),
                        ),
                    ],
                  ),
                  const SizedBox(height: UnstuckSpacing.gutterLg),

                  // Priority & Duration card
                  GlassSurface(
                    variant: GlassVariant.light,
                    padding: const EdgeInsets.symmetric(
                      horizontal: UnstuckSpacing.gutterLg,
                      vertical: UnstuckSpacing.gutterMd,
                    ),
                    child: Column(
                      children: <Widget>[
                        Row(
                          children: <Widget>[
                            Text(
                              'Priority',
                              style: UnstuckTypography.bodyMd(
                                color: palette.textSecondary,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Align(
                                alignment: Alignment.centerRight,
                                child: FittedBox(
                                  fit: BoxFit.scaleDown,
                                  alignment: Alignment.centerRight,
                                  child: _SegmentedControl<TaskPriority>(
                                    options: <({
                                      TaskPriority value,
                                      String label
                                    })>[
                                      if (_priority == TaskPriority.critical)
                                        (
                                          value: TaskPriority.critical,
                                          label: 'Crit'
                                        ),
                                      (value: TaskPriority.high, label: 'High'),
                                      (
                                        value: TaskPriority.medium,
                                        label: 'Medium'
                                      ),
                                      (value: TaskPriority.low, label: 'Low'),
                                    ],
                                    selected: _priority,
                                    activeColor: UnstuckColors.deepSlate,
                                    activeTextColor: UnstuckColors.pureWhite,
                                    onChanged: (v) =>
                                        setState(() => _priority = v),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        Divider(color: palette.borderSubtle, height: 1),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        Row(
                          children: <Widget>[
                            Text(
                              'Focus session',
                              style: UnstuckTypography.bodyMd(
                                color: palette.textSecondary,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Align(
                                alignment: Alignment.centerRight,
                                child: FittedBox(
                                  fit: BoxFit.scaleDown,
                                  alignment: Alignment.centerRight,
                                  child: _SegmentedControl<int>(
                                    options: const <({
                                      int value,
                                      String label
                                    })>[
                                      (value: 15, label: '15m'),
                                      (value: 25, label: '25m'),
                                      (value: 45, label: '45m'),
                                    ],
                                    selected: _minutes,
                                    activeColor: UnstuckColors.electricCyan,
                                    activeTextColor: UnstuckColors.pureBlack,
                                    onChanged: (v) =>
                                        setState(() => _minutes = v),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        Divider(color: palette.borderSubtle, height: 1),
                        const SizedBox(height: UnstuckSpacing.gutterMd),
                        // Optional date row (never forces an exact clock time)
                        Row(
                          children: <Widget>[
                            Text(
                              'Target date',
                              style: UnstuckTypography.bodyMd(
                                color: palette.textSecondary,
                              ),
                            ),
                            const Spacer(),
                            GestureDetector(
                              onTap: () async {
                                final now = DateTime.now();
                                final initial = _dueAt != null
                                    ? (DateTime.tryParse(_dueAt!)?.toLocal() ??
                                        now)
                                    : now;
                                final picked = await showDatePicker(
                                  context: context,
                                  initialDate: initial.isBefore(now)
                                      ? now
                                      : initial,
                                  firstDate: now.subtract(
                                    const Duration(days: 1),
                                  ),
                                  lastDate: now.add(
                                    const Duration(days: 365),
                                  ),
                                );
                                if (picked != null && mounted) {
                                  setState(() {
                                    _dueAt = DateTime.utc(
                                      picked.year,
                                      picked.month,
                                      picked.day,
                                      18,
                                    ).toIso8601String();
                                  });
                                }
                              },
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: palette.surfaceInset,
                                  borderRadius: UnstuckRadii.fullRadius,
                                ),
                                child: Text(
                                  _formatDueDateLabel(_dueAt),
                                  style: UnstuckTypography.labelSm(
                                    color: palette.accentText,
                                    tabular: true,
                                  ),
                                ),
                              ),
                            ),
                            if (_dueAt != null) ...<Widget>[
                              const SizedBox(width: 4),
                              GestureDetector(
                                onTap: () => setState(() => _dueAt = null),
                                child: Icon(
                                  Icons.close_rounded,
                                  size: 16,
                                  color: palette.textSecondary,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Bottom CTAs: Primary Cyan + Secondary Deep Slate
            Padding(
              padding: const EdgeInsets.fromLTRB(
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterSm,
                UnstuckSpacing.pageMargin,
                UnstuckSpacing.gutterLg,
              ),
              child: Column(
                children: <Widget>[
                  UnstuckButton(
                    label: 'Confirm & Start Focus',
                    fullWidth: true,
                    isLoading: _submitting,
                    leadingIcon: Icons.arrow_forward_rounded,
                    onPressed: _submitting
                        ? null
                        : () => _confirm(startFocus: true),
                  ),
                  const SizedBox(height: UnstuckSpacing.gutterSm),
                  UnstuckButton(
                    label: 'Save to Tasks',
                    variant: UnstuckButtonVariant.secondary,
                    fullWidth: true,
                    minHeight: 46,
                    onPressed: _submitting
                        ? null
                        : () => _confirm(startFocus: false),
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

class _BlockerChip extends StatelessWidget {
  const _BlockerChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: UnstuckMotion.stateChange,
        curve: UnstuckMotion.stateChangeCurve,
        padding: const EdgeInsets.symmetric(
          horizontal: UnstuckSpacing.gutterMd + 2,
          vertical: UnstuckSpacing.gutterSm + 1,
        ),
        decoration: BoxDecoration(
          color: selected
              ? UnstuckColors.deepSlate
              : (palette.isDark
                  ? const Color(0xCC132230)
                  : UnstuckColors.pureWhite.withValues(alpha: 0.90)),
          borderRadius: UnstuckRadii.fullRadius,
          border: Border.all(
            color: selected ? UnstuckColors.deepSlate : palette.glassBorder,
          ),
        ),
        child: Text(
          label,
          style: UnstuckTypography.labelMd(
            color: selected ? UnstuckColors.pureWhite : palette.textPrimary,
          ),
        ),
      ),
    );
  }
}

class _SegmentedControl<T> extends StatelessWidget {
  const _SegmentedControl({
    required this.options,
    required this.selected,
    required this.activeColor,
    required this.activeTextColor,
    required this.onChanged,
  });

  final List<({T value, String label})> options;
  final T selected;
  final Color activeColor;
  final Color activeTextColor;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: palette.surfaceInset,
        borderRadius: UnstuckRadii.fullRadius,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: options.map((opt) {
          final isActive = opt.value == selected;
          return GestureDetector(
            onTap: () => onChanged(opt.value),
            child: AnimatedContainer(
              duration: UnstuckMotion.stateChange,
              curve: UnstuckMotion.stateChangeCurve,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: isActive ? activeColor : Colors.transparent,
                borderRadius: UnstuckRadii.fullRadius,
              ),
              child: Text(
                opt.label,
                style: UnstuckTypography.labelSm(
                  color: isActive ? activeTextColor : palette.textSecondary,
                  tabular: true,
                ).copyWith(
                  fontWeight: isActive ? FontWeight.w600 : FontWeight.w500,
                ),
              ),
            ),
          );
        }).toList(growable: false),
      ),
    );
  }
}
