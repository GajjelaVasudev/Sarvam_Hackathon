import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/models/unstuck_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/services/unstuck_api.dart';
import '../../core/widgets/glass_surface.dart';
import '../../core/widgets/unstuck_button.dart';
import '../../core/widgets/unstuck_canvas.dart';
import '../../core/widgets/unstuck_overlays.dart';
import '../../core/widgets/unstuck_wordmark.dart';

/// Screen 01 — Unstuck Home Dashboard.
/// Source of truth: design/stitch/screens/01_unstuck_home_dashboard/
class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    required this.api,
    required this.onOpenTasks,
    required this.onOpenCapture,
    required this.onStartFocus,
    required this.onOpenProfile,
  });

  final UnstuckApi api;
  final VoidCallback onOpenTasks;
  final VoidCallback onOpenCapture;
  final ValueChanged<TaskItem?> onStartFocus;
  final VoidCallback onOpenProfile;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  HomeDashboardData? _data;
  ApiException? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final result = await widget.api.fetchHomeDashboard();
      if (!mounted) return;
      setState(() {
        _data = result;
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
          message: 'Unable to load your dashboard right now.',
        );
        _loading = false;
      });
    }
  }

  String _greetingText() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning.';
    if (hour < 17) return 'Good afternoon.';
    return 'Good evening.';
  }

  String _formatMinutes(int totalMinutes) {
    if (totalMinutes <= 0) return '0m';
    final hours = totalMinutes ~/ 60;
    final mins = totalMinutes % 60;
    if (hours == 0) return '${mins}m';
    if (mins == 0) return '${hours}h';
    return '${hours}h ${mins}m';
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);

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
            // Top bar: wordmark, notifications bell, profile button
            Row(
              children: <Widget>[
                const UnstuckWordmark(),
                const Spacer(),
                GlassSurface(
                  variant: GlassVariant.pill,
                  onTap: () => UnstuckOverlays.showToast(
                    context,
                    message: 'Notifications are not available yet.',
                    variant: UnstuckToastVariant.offline,
                  ),
                  padding: const EdgeInsets.all(11),
                  child: Icon(
                    Icons.notifications_none_rounded,
                    size: 20,
                    color: palette.textPrimary,
                  ),
                ),
                const SizedBox(width: UnstuckSpacing.gutterSm),
                GlassSurface(
                  variant: GlassVariant.pill,
                  onTap: widget.onOpenProfile,
                  padding: const EdgeInsets.all(11),
                  child: Icon(
                    Icons.person_outline_rounded,
                    size: 20,
                    color: palette.textPrimary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: UnstuckSpacing.gutterLg),

            // Greeting
            Text(
              _greetingText(),
              style: UnstuckTypography.displayLgMobile(
                color: palette.textPrimary,
              ),
            ),
            const SizedBox(height: UnstuckSpacing.gutterXs),
            Text(
              "Let's turn your plans into progress.",
              style: UnstuckTypography.bodyMd(color: palette.textSecondary),
            ),
            const SizedBox(height: UnstuckSpacing.gutterLg),

            if (_loading)
              const _HomeLoadingSkeleton()
            else if (_error != null)
              _HomeErrorCard(
                message: _error!.message,
                onRetry: _load,
              )
            else ...<Widget>[
              _buildHeroCard(palette, _data!),
              const SizedBox(height: UnstuckSpacing.gutterLg),
              _buildDailyOverviewCard(palette, _data!),
              const SizedBox(height: UnstuckSpacing.gutterLg),
              _buildResumeSection(palette, _data!),
              const SizedBox(height: UnstuckSpacing.gutterLg),
              _buildQuickCaptureCapsule(palette),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildHeroCard(UnstuckPalette palette, HomeDashboardData data) {
    final rec = data.recommendation;
    final fallbackTask = data.tasks
        .where((t) => t.status != TaskStatus.done)
        .cast<TaskItem?>()
        .firstOrNull;
    final activeTask = rec?.task ?? fallbackTask;

    final title = activeTask?.title ?? 'Ready when you are';
    final subtitle = rec != null && rec.suggestedFirstAction.isNotEmpty
        ? rec.suggestedFirstAction
        : (activeTask?.nextAction?.isNotEmpty == true
            ? activeTask!.nextAction!
            : 'Add a task to get a calm, realistic next step.');
    final badgeMinutes = activeTask?.estimatedMinutes;

    return GlassSurface(
      variant: GlassVariant.darkHero,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterXl),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Wrap(
            spacing: UnstuckSpacing.gutterSm,
            runSpacing: UnstuckSpacing.gutterXs,
            children: <Widget>[
              _HeroPill(
                dotColor: UnstuckColors.electricCyan,
                label: rec != null ? 'Your next best step' : 'Up next',
              ),
              if (badgeMinutes != null)
                _HeroPill(
                  icon: Icons.timer_outlined,
                  label: '$badgeMinutes min focus',
                ),
            ],
          ),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          Text(
            title,
            style: UnstuckTypography.headlineLg(
              color: UnstuckColors.pureWhite,
            ),
          ),
          const SizedBox(height: UnstuckSpacing.gutterXs + 2),
          Text(
            subtitle,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: UnstuckTypography.bodyMd(color: UnstuckColors.iceBlue),
          ),
          const SizedBox(height: UnstuckSpacing.gutterLg),
          Row(
            children: <Widget>[
              Expanded(
                child: UnstuckButton(
                  label: activeTask != null ? 'Start Focus' : 'Add a task',
                  compact: true,
                  minHeight: 48,
                  leadingIcon: activeTask != null
                      ? Icons.play_arrow_rounded
                      : Icons.add_rounded,
                  onPressed: activeTask != null
                      ? () => widget.onStartFocus(activeTask)
                      : widget.onOpenCapture,
                ),
              ),
              const SizedBox(width: UnstuckSpacing.gutterSm),
              Semantics(
                button: true,
                label: 'Review tasks',
                child: GestureDetector(
                  onTap: widget.onOpenTasks,
                  child: Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.10),
                      borderRadius: UnstuckRadii.mdRadius,
                      border: Border.all(
                        color: Colors.white.withValues(alpha: 0.16),
                      ),
                    ),
                    child: const Icon(
                      Icons.tune_rounded,
                      size: 20,
                      color: UnstuckColors.pureWhite,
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

  Widget _buildDailyOverviewCard(
    UnstuckPalette palette,
    HomeDashboardData data,
  ) {
    final freeMinutes = data.freeSlots?.totalAvailableMinutes;
    final eventsToday = data.eventsTodayCount;
    final inProgress = data.inProgressCount;
    final ratio = freeMinutes == null
        ? 0.0
        : (freeMinutes / 720.0).clamp(0.0, 1.0); // 12h default working window

    return GlassSurface(
      variant: GlassVariant.light,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
      child: Row(
        children: <Widget>[
          // Left 112x112 free-time ring
          SizedBox(
            width: 112,
            height: 112,
            child: CustomPaint(
              painter: _FreeTimeRingPainter(
                progress: ratio,
                trackColor: palette.surfaceInset,
                arcColor: UnstuckColors.electricCyan,
              ),
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      freeMinutes != null ? _formatMinutes(freeMinutes) : '—',
                      style: UnstuckTypography.titleLg(
                        color: palette.textPrimary,
                        tabular: true,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Free time',
                      style: UnstuckTypography.labelSm(
                        color: palette.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(width: UnstuckSpacing.gutterLg),
          Container(
            width: 1,
            height: 82,
            color: palette.borderSubtle,
          ),
          const SizedBox(width: UnstuckSpacing.gutterLg),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                _OverviewRow(
                  icon: Icons.calendar_today_outlined,
                  count: eventsToday != null ? '$eventsToday' : '—',
                  label: data.calendarUnavailable
                      ? 'Calendar offline'
                      : 'Events today',
                ),
                const SizedBox(height: UnstuckSpacing.gutterMd),
                _OverviewRow(
                  icon: Icons.bolt_rounded,
                  count: '$inProgress',
                  label: 'In progress',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildResumeSection(UnstuckPalette palette, HomeDashboardData data) {
    final activeTask =
        data.tasks.where((t) => t.isActive).cast<TaskItem?>().firstOrNull;
    final restart = data.restartSummary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: Text(
                'Pick up where you left off',
                style: UnstuckTypography.titleLg(color: palette.textPrimary),
              ),
            ),
            if (activeTask != null && restart != null)
              Text(
                '${restart.completedEntriesCount} logged',
                style: UnstuckTypography.labelMd(
                  color: palette.accentText,
                  tabular: true,
                ),
              ),
          ],
        ),
        const SizedBox(height: UnstuckSpacing.gutterSm),
        if (activeTask == null)
          GlassSurface(
            variant: GlassVariant.quiet,
            onTap: widget.onOpenTasks,
            padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
            child: Row(
              children: <Widget>[
                Icon(
                  Icons.history_rounded,
                  size: 20,
                  color: palette.textSecondary,
                ),
                const SizedBox(width: UnstuckSpacing.gutterMd),
                Expanded(
                  child: Text(
                    'No active task to resume yet. View your tasks to begin.',
                    style: UnstuckTypography.bodyMd(
                      color: palette.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          )
        else
          GlassSurface(
            variant: GlassVariant.light,
            borderRadius: UnstuckRadii.lgRadius,
            onTap: () => widget.onStartFocus(activeTask),
            padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
            child: Row(
              children: <Widget>[
                Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: UnstuckColors.deepSlate,
                    borderRadius: UnstuckRadii.baseRadius,
                  ),
                  child: const Icon(
                    Icons.description_outlined,
                    size: 20,
                    color: UnstuckColors.pureWhite,
                  ),
                ),
                const SizedBox(width: UnstuckSpacing.gutterMd),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        activeTask.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: UnstuckTypography.titleMd(
                          color: palette.textPrimary,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        restart?.suggestedNextAction ??
                            activeTask.nextAction ??
                            'Tap to pick up your saved step',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: UnstuckTypography.bodyMd(
                          color: palette.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: UnstuckSpacing.gutterSm),
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: palette.surfaceInset,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.play_arrow_rounded,
                    size: 20,
                    color: palette.accentText,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _buildQuickCaptureCapsule(UnstuckPalette palette) {
    return GlassSurface(
      variant: GlassVariant.pill,
      onTap: widget.onOpenCapture,
      padding: const EdgeInsets.fromLTRB(8, 6, 14, 6),
      child: Row(
        children: <Widget>[
          Container(
            width: 36,
            height: 36,
            decoration: const BoxDecoration(
              color: UnstuckColors.deepSlate,
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.mic_none_rounded,
              size: 18,
              color: UnstuckColors.electricCyan,
            ),
          ),
          const SizedBox(width: UnstuckSpacing.gutterMd),
          Expanded(
            child: Text(
              'Tell Unstuck what you want to do...',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: UnstuckTypography.bodyMd(color: palette.textSecondary),
            ),
          ),
          Icon(
            Icons.graphic_eq_rounded,
            size: 20,
            color: palette.accentText,
          ),
        ],
      ),
    );
  }
}

class _HeroPill extends StatelessWidget {
  const _HeroPill({
    this.dotColor,
    this.icon,
    required this.label,
  });

  final Color? dotColor;
  final IconData? icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.10),
        borderRadius: UnstuckRadii.fullRadius,
        border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (dotColor != null) ...<Widget>[
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(
                color: dotColor,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 6),
          ] else if (icon != null) ...<Widget>[
            Icon(icon, size: 13, color: UnstuckColors.electricCyan),
            const SizedBox(width: 5),
          ],
          Text(
            label,
            style: UnstuckTypography.labelSm(
              color: UnstuckColors.pureWhite,
              tabular: true,
            ),
          ),
        ],
      ),
    );
  }
}

class _OverviewRow extends StatelessWidget {
  const _OverviewRow({
    required this.icon,
    required this.count,
    required this.label,
  });

  final IconData icon;
  final String count;
  final String label;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Row(
      children: <Widget>[
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: palette.surfaceInset,
            borderRadius: UnstuckRadii.baseRadius,
          ),
          child: Icon(icon, size: 18, color: palette.accentText),
        ),
        const SizedBox(width: UnstuckSpacing.gutterMd),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                count,
                style: UnstuckTypography.titleLg(
                  color: palette.textPrimary,
                  tabular: true,
                ),
              ),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: UnstuckTypography.labelSm(color: palette.textSecondary),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _FreeTimeRingPainter extends CustomPainter {
  const _FreeTimeRingPainter({
    required this.progress,
    required this.trackColor,
    required this.arcColor,
  });

  final double progress;
  final Color trackColor;
  final Color arcColor;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = (math.min(size.width, size.height) - 10) / 2;

    final trackPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 8
      ..color = trackColor;
    canvas.drawCircle(center, radius, trackPaint);

    if (progress > 0) {
      final arcPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 8
        ..strokeCap = StrokeCap.round
        ..color = arcColor;
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        -math.pi / 2,
        math.pi * 2 * progress,
        false,
        arcPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _FreeTimeRingPainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.trackColor != trackColor ||
      oldDelegate.arcColor != arcColor;
}

class _HomeLoadingSkeleton extends StatelessWidget {
  const _HomeLoadingSkeleton();

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return Column(
      children: <Widget>[
        _SkeletonBox(height: 172, color: palette.surfaceInset),
        const SizedBox(height: UnstuckSpacing.gutterLg),
        _SkeletonBox(height: 140, color: palette.surfaceInset),
        const SizedBox(height: UnstuckSpacing.gutterLg),
        _SkeletonBox(height: 78, color: palette.surfaceInset),
      ],
    );
  }
}

class _SkeletonBox extends StatelessWidget {
  const _SkeletonBox({required this.height, required this.color});

  final double height;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: height,
      decoration: BoxDecoration(
        color: color,
        borderRadius: UnstuckRadii.xlRadius,
      ),
    );
  }
}

class _HomeErrorCard extends StatelessWidget {
  const _HomeErrorCard({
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
            Icons.cloud_off_rounded,
            size: 28,
            color: palette.accentText,
          ),
          const SizedBox(height: UnstuckSpacing.gutterSm),
          Text(
            'Could not reach Unstuck',
            style: UnstuckTypography.titleLg(color: palette.textPrimary),
          ),
          const SizedBox(height: UnstuckSpacing.gutterXs),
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
