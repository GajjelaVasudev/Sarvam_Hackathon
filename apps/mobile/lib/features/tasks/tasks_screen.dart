import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/unstuck_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/unstuck_api.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_input.dart';
import '../../core/widgets/unstuck_overlays.dart';

enum TaskFilterTab { all, today, inProgress, upcoming, completed }

extension _TaskFilterTabX on TaskFilterTab {
  String get label => switch (this) {
        TaskFilterTab.all => 'All',
        TaskFilterTab.today => 'Today',
        TaskFilterTab.inProgress => 'In progress',
        TaskFilterTab.upcoming => 'Upcoming',
        TaskFilterTab.completed => 'Completed',
      };
}

/// Screen 06 — Task Management.
/// Source of truth: design/stitch/screens/06_task_management/
/// Uses approved filter tabs (`All`, `Today`, `In progress`, `Upcoming`, `Completed`).
class TasksScreen extends StatefulWidget {
  const TasksScreen({
    super.key,
    required this.api,
    required this.onAddTask,
    required this.onSelectTask,
  });

  final UnstuckApi api;
  final VoidCallback onAddTask;
  final ValueChanged<TaskItem> onSelectTask;

  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  final TextEditingController _searchController = TextEditingController();

  List<TaskItem> _tasks = <TaskItem>[];
  TaskFilterTab _filter = TaskFilterTab.all;
  String _query = '';
  bool _loading = true;
  ApiException? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final tasks = await widget.api.listTasks();
      if (!mounted) return;
      setState(() {
        _tasks = tasks;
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
          message: 'Unable to load tasks right now.',
        );
        _loading = false;
      });
    }
  }

  Future<void> _markTaskDone(TaskItem task) async {
    try {
      await widget.api.updateTaskStatus(task.id, TaskStatus.done);
      await _load();
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: 'Marked "${task.title}" done.',
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      UnstuckOverlays.showToast(
        context,
        message: e.message,
        variant: UnstuckToastVariant.error,
        actionLabel: 'Retry',
        onAction: () => _markTaskDone(task),
      );
    }
  }

  List<TaskItem> _filteredTasks() {
    final q = _query.trim().toLowerCase();
    return _tasks.where((task) {
      final matchesTab = switch (_filter) {
        TaskFilterTab.all => true,
        TaskFilterTab.today => task.isDueToday || task.isActive,
        TaskFilterTab.inProgress => task.isActive,
        TaskFilterTab.upcoming => task.status == TaskStatus.todo,
        TaskFilterTab.completed => task.status == TaskStatus.done,
      };
      if (!matchesTab) return false;
      if (q.isEmpty) return true;
      final blocker = formatBlockerLabel(task.blocker).toLowerCase();
      return task.title.toLowerCase().contains(q) ||
          (task.description?.toLowerCase().contains(q) ?? false) ||
          blocker.contains(q);
    }).toList(growable: false);
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final activeCount = _tasks.where((t) => t.status != TaskStatus.done).length;
    final filtered = _filteredTasks();

    final inProgress = filtered.where((t) => t.isActive).toList();
    final upcoming =
        filtered.where((t) => t.status == TaskStatus.todo).toList();
    final completed =
        filtered.where((t) => t.status == TaskStatus.done).toList();

    return UnstuckCanvas(
      child: RefreshIndicator(
        color: UnstuckColors.electricCyan,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.gutterMd,
            UnstuckSpacing.pageMargin,
            UnstuckSpacing.dockedBottomClearance,
          ),
          children: <Widget>[
            // Header: Tasks + active count + Add task button
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    children: <Widget>[
                      Text(
                        'Tasks',
                        style: UnstuckTypography.headlineLg(
                          color: palette.textPrimary,
                        ),
                      ),
                      const SizedBox(width: UnstuckSpacing.gutterSm),
                      Text(
                        '$activeCount active',
                        style: UnstuckTypography.labelSm(
                          color: palette.accentText,
                          tabular: true,
                        ),
                      ),
                    ],
                  ),
                ),
                UnstuckButton(
                  label: 'Add task',
                  compact: true,
                  leadingIcon: Icons.add_rounded,
                  onPressed: widget.onAddTask,
                ),
              ],
            ),
            const SizedBox(height: UnstuckSpacing.gutterLg),

            // Search bar
            UnstuckInput(
              controller: _searchController,
              hintText: 'Search tasks or blockers...',
              prefixIcon: Icons.search_rounded,
              onChanged: (value) => setState(() => _query = value),
            ),
            const SizedBox(height: UnstuckSpacing.gutterMd),

            // Filter tabs
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: TaskFilterTab.values.map((tab) {
                  final active = tab == _filter;
                  return Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: _FilterChipPill(
                      label: tab.label,
                      isActive: active,
                      onTap: () => setState(() => _filter = tab),
                    ),
                  );
                }).toList(growable: false),
              ),
            ),
            const SizedBox(height: UnstuckSpacing.gutterLg),

            if (_loading)
              Column(
                children: <Widget>[
                  _TaskSkeleton(color: palette.surfaceInset),
                  const SizedBox(height: UnstuckSpacing.gutterMd),
                  _TaskSkeleton(color: palette.surfaceInset),
                ],
              )
            else if (_error != null)
              _TasksErrorCard(message: _error!.message, onRetry: _load)
            else if (_tasks.isEmpty)
              _TasksEmptyCard(
                title: 'No tasks yet',
                subtitle: 'Capture what is on your mind to get a first step.',
                actionLabel: 'Add task',
                onAction: widget.onAddTask,
              )
            else if (filtered.isEmpty)
              _TasksEmptyCard(
                title: 'No matching tasks found.',
                subtitle: 'Try a different filter or search phrase.',
                actionLabel: 'Show all',
                onAction: () => setState(() {
                  _filter = TaskFilterTab.all;
                  _query = '';
                  _searchController.clear();
                }),
              )
            else ...<Widget>[
              if (inProgress.isNotEmpty) ...<Widget>[
                _SectionHeader(
                  title: 'In progress',
                  trailing: 'Tap to resume',
                  accent: true,
                ),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                for (final task in inProgress) ...<Widget>[
                  _InProgressTaskCard(
                    task: task,
                    onTap: () => widget.onSelectTask(task),
                    onMarkDone: () => _markTaskDone(task),
                  ),
                  const SizedBox(height: UnstuckSpacing.gutterMd),
                ],
                const SizedBox(height: UnstuckSpacing.gutterXs),
              ],
              if (upcoming.isNotEmpty) ...<Widget>[
                _SectionHeader(
                  title: 'Upcoming',
                  trailing: '${upcoming.length} queued',
                ),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                for (final task in upcoming) ...<Widget>[
                  _UpcomingTaskCard(
                    task: task,
                    onTap: () => widget.onSelectTask(task),
                  ),
                  const SizedBox(height: UnstuckSpacing.gutterSm),
                ],
                const SizedBox(height: UnstuckSpacing.gutterMd),
              ],
              if (completed.isNotEmpty) ...<Widget>[
                const _SectionHeader(title: 'Completed'),
                const SizedBox(height: UnstuckSpacing.gutterSm),
                for (final task in completed) ...<Widget>[
                  _CompletedTaskCard(task: task),
                  const SizedBox(height: UnstuckSpacing.gutterSm),
                ],
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _FilterChipPill extends StatelessWidget {
  const _FilterChipPill({
    required this.label,
    required this.isActive,
    required this.onTap,
  });

  final String label;
  final bool isActive;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Semantics(
      button: true,
      selected: isActive,
      label: label,
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: UnstuckMotion.stateChange,
          curve: UnstuckMotion.stateChangeCurve,
          constraints: const BoxConstraints(minHeight: 36),
          padding: const EdgeInsets.symmetric(
            horizontal: UnstuckSpacing.gutterMd,
            vertical: 8,
          ),
          decoration: BoxDecoration(
            color: isActive
                ? UnstuckColors.deepSlate
                : (palette.isDark
                    ? const Color(0xCC132230)
                    : UnstuckColors.pureWhite.withValues(alpha: 0.90)),
            borderRadius: UnstuckRadii.fullRadius,
            border: Border.all(
              color: isActive
                  ? UnstuckColors.deepSlate
                  : palette.glassBorder,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              if (isActive) ...<Widget>[
                Container(
                  width: 6,
                  height: 6,
                  decoration: const BoxDecoration(
                    color: UnstuckColors.electricCyan,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                style: UnstuckTypography.labelMd(
                  color: isActive
                      ? UnstuckColors.pureWhite
                      : palette.textPrimary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({
    required this.title,
    this.trailing,
    this.accent = false,
  });

  final String title;
  final String? trailing;
  final bool accent;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Row(
      children: <Widget>[
        Text(
          title,
          style: UnstuckTypography.labelMd(color: palette.textSecondary),
        ),
        const Spacer(),
        if (trailing != null)
          Text(
            trailing!,
            style: UnstuckTypography.labelSm(
              color: accent ? palette.accentText : palette.textSecondary,
              tabular: true,
            ),
          ),
      ],
    );
  }
}

class _InProgressTaskCard extends StatelessWidget {
  const _InProgressTaskCard({
    required this.task,
    required this.onTap,
    required this.onMarkDone,
  });

  final TaskItem task;
  final VoidCallback onTap;
  final VoidCallback onMarkDone;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final blockerLabel = formatBlockerLabel(task.blocker);
    final meta = <String>[
      if (task.isDueToday) 'Today',
      if (task.estimatedMinutes != null) '${task.estimatedMinutes}m',
    ].join(' · ');

    return GlassSurface(
      variant: GlassVariant.light,
      onTap: onTap,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  task.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: UnstuckTypography.titleLg(color: palette.textPrimary),
                ),
              ),
              if (meta.isNotEmpty) ...<Widget>[
                const SizedBox(width: UnstuckSpacing.gutterSm),
                Text(
                  meta,
                  style: UnstuckTypography.labelSm(
                    color: palette.accentText,
                    tabular: true,
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: UnstuckSpacing.gutterSm),
          Row(
            children: <Widget>[
              if (blockerLabel.isNotEmpty) ...<Widget>[
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: UnstuckSpacing.gutterSm + 2,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: palette.surfaceInset,
                    borderRadius: UnstuckRadii.fullRadius,
                  ),
                  child: Text(
                    blockerLabel,
                    style: UnstuckTypography.labelSm(
                      color: palette.isDark
                          ? UnstuckColors.pureWhite
                          : UnstuckColors.deepSlate,
                    ),
                  ),
                ),
                const SizedBox(width: UnstuckSpacing.gutterSm),
              ],
              Expanded(
                child: Text(
                  task.priority.displayLabel,
                  style: UnstuckTypography.labelSm(
                    color: palette.textSecondary,
                  ),
                ),
              ),
              Semantics(
                button: true,
                label: 'Mark ${task.title} done',
                child: GestureDetector(
                  onTap: onMarkDone,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 4,
                      vertical: 2,
                    ),
                    child: Icon(
                      Icons.check_circle_outline_rounded,
                      size: 20,
                      color: palette.accentText,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _UpcomingTaskCard extends StatelessWidget {
  const _UpcomingTaskCard({
    required this.task,
    required this.onTap,
  });

  final TaskItem task;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final blockerLabel = formatBlockerLabel(task.blocker);
    final subtitleParts = <String>[
      if (task.estimatedMinutes != null) '${task.estimatedMinutes}m',
      if (blockerLabel.isNotEmpty) blockerLabel,
      if (task.nextAction != null && task.nextAction!.isNotEmpty)
        task.nextAction!,
    ];

    return GlassSurface(
      variant: GlassVariant.light,
      borderRadius: UnstuckRadii.lgRadius,
      onTap: onTap,
      padding: const EdgeInsets.symmetric(
        horizontal: UnstuckSpacing.gutterLg,
        vertical: UnstuckSpacing.gutterMd,
      ),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  task.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: UnstuckTypography.titleMd(color: palette.textPrimary),
                ),
                if (subtitleParts.isNotEmpty) ...<Widget>[
                  const SizedBox(height: 2),
                  Text(
                    subtitleParts.join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: UnstuckTypography.bodyMd(
                      color: palette.textSecondary,
                      tabular: true,
                    ),
                  ),
                ],
              ],
            ),
          ),
          Icon(
            Icons.chevron_right_rounded,
            size: 20,
            color: palette.textSecondary,
          ),
        ],
      ),
    );
  }
}

class _CompletedTaskCard extends StatelessWidget {
  const _CompletedTaskCard({required this.task});

  final TaskItem task;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.quiet,
      padding: const EdgeInsets.symmetric(
        horizontal: UnstuckSpacing.gutterLg,
        vertical: UnstuckSpacing.gutterSm + 2,
      ),
      child: Row(
        children: <Widget>[
          Icon(
            Icons.check_circle_outline_rounded,
            size: 18,
            color: palette.accentText,
          ),
          const SizedBox(width: UnstuckSpacing.gutterSm),
          Expanded(
            child: Text(
              task.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: UnstuckTypography.bodyMd(color: palette.textSecondary)
                  .copyWith(decoration: TextDecoration.lineThrough),
            ),
          ),
          if (task.estimatedMinutes != null)
            Text(
              '${task.estimatedMinutes}m',
              style: UnstuckTypography.labelSm(
                color: palette.textSecondary,
                tabular: true,
              ),
            ),
        ],
      ),
    );
  }
}

class _TaskSkeleton extends StatelessWidget {
  const _TaskSkeleton({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: 82,
      decoration: BoxDecoration(
        color: color,
        borderRadius: UnstuckRadii.xlRadius,
      ),
    );
  }
}

class _TasksEmptyCard extends StatelessWidget {
  const _TasksEmptyCard({
    required this.title,
    required this.subtitle,
    required this.actionLabel,
    required this.onAction,
  });

  final String title;
  final String subtitle;
  final String actionLabel;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.light,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterXl),
      child: Column(
        children: <Widget>[
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              color: palette.surfaceInset,
              shape: BoxShape.circle,
            ),
            child: Icon(
              Icons.check_box_outlined,
              size: 24,
              color: palette.accentText,
            ),
          ),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          Text(
            title,
            style: UnstuckTypography.titleLg(color: palette.textPrimary),
          ),
          const SizedBox(height: UnstuckSpacing.gutterXs),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: UnstuckTypography.bodyMd(color: palette.textSecondary),
          ),
          const SizedBox(height: UnstuckSpacing.gutterLg),
          UnstuckButton(
            label: actionLabel,
            compact: true,
            onPressed: onAction,
          ),
        ],
      ),
    );
  }
}

class _TasksErrorCard extends StatelessWidget {
  const _TasksErrorCard({
    required this.message,
    required this.onRetry,
  });

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.light,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterXl),
      child: Column(
        children: <Widget>[
          Icon(
            Icons.error_outline_rounded,
            size: 28,
            color: palette.accentText,
          ),
          const SizedBox(height: UnstuckSpacing.gutterSm),
          Text(
            message,
            textAlign: TextAlign.center,
            style: UnstuckTypography.bodyMd(color: palette.textSecondary),
          ),
          const SizedBox(height: UnstuckSpacing.gutterLg),
          UnstuckButton(
            label: 'Retry',
            compact: true,
            onPressed: onRetry,
          ),
        ],
      ),
    );
  }
}
