import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import 'glass_surface.dart';

/// Calm shimmer placeholder bar matching Screen 10 (`Loading states`).
/// Automatically pauses animation under `MediaQuery.disableAnimations`.
class UnstuckShimmerBar extends StatefulWidget {
  const UnstuckShimmerBar({
    super.key,
    required this.height,
    this.width = double.infinity,
    this.borderRadius,
  });

  final double height;
  final double width;
  final BorderRadius? borderRadius;

  @override
  State<UnstuckShimmerBar> createState() => _UnstuckShimmerBarState();
}

class _UnstuckShimmerBarState extends State<UnstuckShimmerBar>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduceMotion) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final radius = widget.borderRadius ?? UnstuckRadii.lgRadius;

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final alpha = palette.isDark
            ? (0.28 + 0.14 * _controller.value)
            : (0.55 + 0.25 * _controller.value);
        return Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(
            color: palette.surfaceInset.withValues(alpha: alpha),
            borderRadius: radius,
          ),
        );
      },
    );
  }
}

/// Dark hero live progress card matching Screen 10.
class UnstuckHeroLoadingCard extends StatelessWidget {
  const UnstuckHeroLoadingCard({
    super.key,
    required this.eyebrow,
    required this.message,
    this.progress,
  });

  final String eyebrow;
  final String message;
  final double? progress;

  @override
  Widget build(BuildContext context) {
    final clamped = progress?.clamp(0.0, 1.0);
    return GlassSurface(
      variant: GlassVariant.darkHero,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 8,
                height: 8,
                decoration: const BoxDecoration(
                  color: UnstuckColors.electricCyan,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  eyebrow,
                  style: UnstuckTypography.labelSm(
                    color: UnstuckColors.electricCyan,
                  ),
                ),
              ),
              if (clamped != null)
                Text(
                  '${(clamped * 100).round()}%',
                  style: UnstuckTypography.labelSm(
                    color: UnstuckColors.iceBlue,
                    tabular: true,
                  ),
                ),
            ],
          ),
          const SizedBox(height: UnstuckSpacing.gutterSm),
          Text(
            message,
            style: UnstuckTypography.titleLg(color: UnstuckColors.pureWhite),
          ),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          ClipRRect(
            borderRadius: UnstuckRadii.fullRadius,
            child: LinearProgressIndicator(
              value: clamped,
              minHeight: 6,
              backgroundColor: Colors.white.withValues(alpha: 0.14),
              valueColor: const AlwaysStoppedAnimation<Color>(
                UnstuckColors.electricCyan,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Home dashboard skeleton card matching Screen 10.
class UnstuckDashboardSkeleton extends StatelessWidget {
  const UnstuckDashboardSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.light,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Text(
                'Loading your day',
                style: UnstuckTypography.labelSm(color: palette.textSecondary),
              ),
              const Spacer(),
              Text(
                'Syncing',
                style: UnstuckTypography.labelSm(color: palette.accentText),
              ),
            ],
          ),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          const UnstuckShimmerBar(height: 16, width: 160),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          const UnstuckShimmerBar(height: 112),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          const Row(
            children: <Widget>[
              Expanded(child: UnstuckShimmerBar(height: 52)),
              SizedBox(width: UnstuckSpacing.gutterSm),
              Expanded(child: UnstuckShimmerBar(height: 52)),
            ],
          ),
        ],
      ),
    );
  }
}

/// Contextual loading row matching Screen 10 (`AI`, `Voice`, `Calendar`, etc.).
class UnstuckLoadingRow extends StatelessWidget {
  const UnstuckLoadingRow({
    super.key,
    required this.icon,
    required this.message,
    required this.tag,
  });

  final IconData icon;
  final String message;
  final String tag;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.light,
      borderRadius: UnstuckRadii.lgRadius,
      padding: const EdgeInsets.symmetric(
        horizontal: UnstuckSpacing.gutterMd,
        vertical: UnstuckSpacing.gutterMd,
      ),
      child: Row(
        children: <Widget>[
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: palette.surfaceInset,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 18, color: palette.accentText),
          ),
          const SizedBox(width: UnstuckSpacing.gutterMd),
          Expanded(
            child: Text(
              message,
              style: UnstuckTypography.bodyMd(color: palette.textPrimary),
            ),
          ),
          Text(
            tag,
            style: UnstuckTypography.labelSm(color: palette.textSecondary),
          ),
        ],
      ),
    );
  }
}
