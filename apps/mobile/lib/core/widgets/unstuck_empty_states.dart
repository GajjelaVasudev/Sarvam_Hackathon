import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import 'glass_surface.dart';
import 'unstuck_button.dart';

/// Primary empty-state hero card matching Screen 12 (`No tasks yet`).
class UnstuckEmptyHeroCard extends StatelessWidget {
  const UnstuckEmptyHeroCard({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    required this.actionLabel,
    required this.onAction,
    this.actionIcon,
  });

  final IconData icon;
  final String title;
  final String message;
  final String actionLabel;
  final VoidCallback onAction;
  final IconData? actionIcon;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.light,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterXl),
      child: Column(
        children: <Widget>[
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: palette.surfaceInset,
              shape: BoxShape.circle,
            ),
            child: Center(
              child: Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: palette.isDark
                      ? UnstuckColors.deepSlate
                      : UnstuckColors.pureWhite,
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, size: 22, color: palette.accentText),
              ),
            ),
          ),
          const SizedBox(height: UnstuckSpacing.gutterMd),
          Text(
            title,
            textAlign: TextAlign.center,
            style: UnstuckTypography.headlineMd(color: palette.textPrimary),
          ),
          const SizedBox(height: UnstuckSpacing.gutterXs),
          Text(
            message,
            textAlign: TextAlign.center,
            style: UnstuckTypography.bodyMd(color: palette.textSecondary),
          ),
          const SizedBox(height: UnstuckSpacing.gutterLg),
          UnstuckButton(
            label: actionLabel,
            fullWidth: true,
            leadingIcon: actionIcon,
            onPressed: onAction,
          ),
        ],
      ),
    );
  }
}

/// Compact recovery card matching Screen 12 (`Calendar not connected`, `No internet`, etc.).
class UnstuckRecoveryCard extends StatelessWidget {
  const UnstuckRecoveryCard({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    required this.actionLabel,
    required this.onAction,
    this.buttonVariant = UnstuckButtonVariant.subtle,
  });

  final IconData icon;
  final String title;
  final String message;
  final String actionLabel;
  final VoidCallback onAction;
  final UnstuckButtonVariant buttonVariant;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    return GlassSurface(
      variant: GlassVariant.light,
      borderRadius: UnstuckRadii.lgRadius,
      padding: const EdgeInsets.all(UnstuckSpacing.gutterMd),
      child: Row(
        children: <Widget>[
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: palette.surfaceInset,
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 19, color: palette.accentText),
          ),
          const SizedBox(width: UnstuckSpacing.gutterMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  title,
                  style: UnstuckTypography.titleMd(color: palette.textPrimary),
                ),
                Text(
                  message,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: UnstuckTypography.bodyMd(
                    color: palette.textSecondary,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: UnstuckSpacing.gutterSm),
          UnstuckButton(
            label: actionLabel,
            variant: buttonVariant,
            compact: true,
            minHeight: 40,
            onPressed: onAction,
          ),
        ],
      ),
    );
  }
}
