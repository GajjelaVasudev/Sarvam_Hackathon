import 'dart:ui';

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';

enum UnstuckDockTab { home, tasks, focus, profile }

/// Floating frosted-glass bottom navigation dock with 5 columns:
/// Home | Tasks | Center 52x52 Capture FAB | Focus | Profile
///
/// Unified approved blur: 14px (`UnstuckSpacing.dockBlurSigma`).
class UnstuckBottomDock extends StatelessWidget {
  const UnstuckBottomDock({
    super.key,
    required this.activeTab,
    required this.onTabSelected,
    required this.onCapturePressed,
  });

  /// Nullable so screens like 05 · Restart can render the dock with no active highlight.
  final UnstuckDockTab? activeTab;
  final ValueChanged<UnstuckDockTab> onTabSelected;
  final VoidCallback onCapturePressed;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          UnstuckSpacing.pageMargin,
          UnstuckSpacing.gutterXs,
          UnstuckSpacing.pageMargin,
          UnstuckSpacing.gutterMd,
        ),
        child: Center(
          heightFactor: 1,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 390),
            child: Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.center,
              children: <Widget>[
                DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: UnstuckRadii.fullRadius,
                    boxShadow: <BoxShadow>[
                      BoxShadow(
                        color: UnstuckColors.deepSlate.withValues(
                          alpha: palette.isDark ? 0.55 : 0.16,
                        ),
                        blurRadius: 26,
                        offset: const Offset(0, 10),
                        spreadRadius: -10,
                      ),
                    ],
                  ),
                  child: ClipRRect(
                    borderRadius: UnstuckRadii.fullRadius,
                    child: BackdropFilter(
                      filter: ImageFilter.blur(
                        sigmaX: UnstuckSpacing.dockBlurSigma,
                        sigmaY: UnstuckSpacing.dockBlurSigma,
                      ),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          borderRadius: UnstuckRadii.fullRadius,
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: <Color>[
                              palette.dockStart,
                              palette.dockEnd,
                            ],
                          ),
                          border: Border.all(color: palette.dockBorder),
                        ),
                        child: Row(
                          children: <Widget>[
                            Expanded(
                              child: _DockItem(
                                label: 'Home',
                                icon: Icons.home_outlined,
                                activeIcon: Icons.home_rounded,
                                isActive: activeTab == UnstuckDockTab.home,
                                onTap: () => onTabSelected(UnstuckDockTab.home),
                              ),
                            ),
                            Expanded(
                              child: _DockItem(
                                label: 'Tasks',
                                icon: Icons.check_box_outlined,
                                activeIcon: Icons.check_box_rounded,
                                isActive: activeTab == UnstuckDockTab.tasks,
                                onTap: () => onTabSelected(UnstuckDockTab.tasks),
                              ),
                            ),
                            const SizedBox(width: 60),
                            Expanded(
                              child: _DockItem(
                                label: 'Focus',
                                icon: Icons.timer_outlined,
                                activeIcon: Icons.timer_rounded,
                                isActive: activeTab == UnstuckDockTab.focus,
                                onTap: () => onTabSelected(UnstuckDockTab.focus),
                              ),
                            ),
                            Expanded(
                              child: _DockItem(
                                label: 'Profile',
                                icon: Icons.person_outline_rounded,
                                activeIcon: Icons.person_rounded,
                                isActive: activeTab == UnstuckDockTab.profile,
                                onTap: () =>
                                    onTabSelected(UnstuckDockTab.profile),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                _CenterCaptureFab(onPressed: onCapturePressed),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _DockItem extends StatelessWidget {
  const _DockItem({
    required this.label,
    required this.icon,
    required this.activeIcon,
    required this.isActive,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final IconData activeIcon;
  final bool isActive;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final inactiveColor = palette.isDark
        ? UnstuckColors.mutedBlueGrey
        : UnstuckColors.deepSlate;
    final fgColor = isActive ? palette.accentText : inactiveColor;

    return Semantics(
      button: true,
      selected: isActive,
      label: label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: AnimatedContainer(
          duration: UnstuckMotion.stateChange,
          curve: UnstuckMotion.stateChangeCurve,
          padding: const EdgeInsets.symmetric(vertical: 6),
          constraints: const BoxConstraints(
            minHeight: UnstuckSpacing.minTouchTarget,
          ),
          decoration: BoxDecoration(
            color: isActive
                ? UnstuckColors.electricCyan.withValues(alpha: 0.20)
                : Colors.transparent,
            borderRadius: UnstuckRadii.fullRadius,
            border: isActive
                ? Border.all(
                    color: UnstuckColors.electricCyan.withValues(alpha: 0.30),
                  )
                : null,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(isActive ? activeIcon : icon, size: 20, color: fgColor),
              const SizedBox(height: 2),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: UnstuckTypography.labelSm(color: fgColor).copyWith(
                  fontSize: 11,
                  fontWeight: isActive ? FontWeight.w600 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CenterCaptureFab extends StatelessWidget {
  const _CenterCaptureFab({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: 'Capture task',
      child: GestureDetector(
        onTap: onPressed,
        child: Container(
          width: 52,
          height: 52,
          decoration: BoxDecoration(
            color: UnstuckColors.pureBlack,
            shape: BoxShape.circle,
            border: Border.all(
              color: UnstuckColors.electricCyan,
              width: 2,
            ),
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: UnstuckColors.pureBlack.withValues(alpha: 0.30),
                blurRadius: 12,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: const Icon(
            Icons.add_rounded,
            size: 26,
            color: UnstuckColors.electricCyan,
          ),
        ),
      ),
    );
  }
}
