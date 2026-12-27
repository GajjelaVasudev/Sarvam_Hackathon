import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import 'glass_surface.dart';
import 'unstuck_button.dart';

enum UnstuckToastVariant { success, offline, error }

/// Reusable dialogs, bottom sheets, and toast banners matching Screen 11 (`Overlays & feedback`).
abstract final class UnstuckOverlays {
  static Future<bool> showConfirmationDialog(
    BuildContext context, {
    required String eyebrow,
    required String title,
    required String message,
    String cancelLabel = 'Cancel',
    String confirmLabel = 'Confirm',
    IconData icon = Icons.task_alt_rounded,
  }) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        final palette = UnstuckPalette.of(dialogContext);
        return Dialog(
          backgroundColor: Colors.transparent,
          insetPadding: const EdgeInsets.symmetric(
            horizontal: UnstuckSpacing.pageMargin,
          ),
          child: GlassSurface(
            variant: GlassVariant.light,
            blurBackground: true,
            padding: const EdgeInsets.all(UnstuckSpacing.gutterLg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: palette.surfaceInset,
                        shape: BoxShape.circle,
                      ),
                      child: Icon(icon, size: 20, color: palette.accentText),
                    ),
                    const SizedBox(width: UnstuckSpacing.gutterMd),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            eyebrow,
                            style: UnstuckTypography.labelSm(
                              color: palette.accentText,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            title,
                            style: UnstuckTypography.headlineMd(
                              color: palette.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            message,
                            style: UnstuckTypography.bodyMd(
                              color: palette.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: UnstuckSpacing.gutterLg),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: UnstuckButton(
                        label: cancelLabel,
                        variant: UnstuckButtonVariant.subtle,
                        compact: true,
                        onPressed: () => Navigator.of(dialogContext).pop(false),
                      ),
                    ),
                    const SizedBox(width: UnstuckSpacing.gutterSm),
                    Expanded(
                      child: UnstuckButton(
                        label: confirmLabel,
                        variant: UnstuckButtonVariant.primary,
                        compact: true,
                        onPressed: () => Navigator.of(dialogContext).pop(true),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
    return result ?? false;
  }

  static Future<T?> showBottomSheet<T>(
    BuildContext context, {
    required String title,
    String? badge,
    required Widget child,
  }) {
    return showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) {
        final palette = UnstuckPalette.of(sheetContext);
        final bottomInset = MediaQuery.of(sheetContext).viewInsets.bottom;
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
              crossAxisAlignment: CrossAxisAlignment.start,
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
                        title,
                        style: UnstuckTypography.headlineMd(
                          color: palette.textPrimary,
                        ),
                      ),
                    ),
                    if (badge != null)
                      Text(
                        badge,
                        style: UnstuckTypography.labelSm(
                          color: palette.accentText,
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: UnstuckSpacing.gutterMd),
                child,
              ],
            ),
          ),
        );
      },
    );
  }

  static void showToast(
    BuildContext context, {
    required String message,
    UnstuckToastVariant variant = UnstuckToastVariant.success,
    String? actionLabel,
    VoidCallback? onAction,
  }) {
    final messenger = ScaffoldMessenger.maybeOf(context);
    if (messenger == null) return;

    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          backgroundColor: Colors.transparent,
          elevation: 0,
          padding: EdgeInsets.zero,
          content: UnstuckToastBanner(
            message: message,
            variant: variant,
            actionLabel: actionLabel,
            onAction: () {
              messenger.hideCurrentSnackBar();
              onAction?.call();
            },
          ),
        ),
      );
  }
}

/// Standalone toast banner widget usable inside SnackBars or inline previews.
class UnstuckToastBanner extends StatelessWidget {
  const UnstuckToastBanner({
    super.key,
    required this.message,
    this.variant = UnstuckToastVariant.success,
    this.actionLabel,
    this.onAction,
  });

  final String message;
  final UnstuckToastVariant variant;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, icon, iconColor, borderColor) = switch (variant) {
      UnstuckToastVariant.success => (
          UnstuckColors.deepSlate,
          UnstuckColors.pureWhite,
          Icons.check_circle_outline_rounded,
          UnstuckColors.electricCyan,
          const Color(0x26FFFFFF),
        ),
      UnstuckToastVariant.offline => (
          UnstuckColors.iceBlue,
          UnstuckColors.pureBlack,
          Icons.cloud_off_rounded,
          UnstuckColors.cyanDeep,
          UnstuckColors.pureWhite,
        ),
      UnstuckToastVariant.error => (
          UnstuckColors.pureBlack,
          UnstuckColors.pureWhite,
          Icons.error_outline_rounded,
          UnstuckColors.electricCyan,
          const Color(0x26FFFFFF),
        ),
    };

    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: UnstuckSpacing.gutterMd,
        vertical: UnstuckSpacing.gutterSm + 2,
      ),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: UnstuckRadii.xlRadius,
        border: Border.all(color: borderColor),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: UnstuckColors.pureBlack.withValues(alpha: 0.18),
            blurRadius: 18,
            offset: const Offset(0, 6),
            spreadRadius: -6,
          ),
        ],
      ),
      child: Row(
        children: <Widget>[
          Icon(icon, size: 18, color: iconColor),
          const SizedBox(width: UnstuckSpacing.gutterSm),
          Expanded(
            child: Text(
              message,
              style: UnstuckTypography.bodyMd(color: fg),
            ),
          ),
          if (actionLabel != null && onAction != null) ...<Widget>[
            const SizedBox(width: UnstuckSpacing.gutterSm),
            variant == UnstuckToastVariant.error
                ? GestureDetector(
                    onTap: onAction,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: UnstuckColors.electricCyan,
                        borderRadius: UnstuckRadii.mdRadius,
                      ),
                      child: Text(
                        actionLabel!,
                        style: UnstuckTypography.labelMd(
                          color: UnstuckColors.pureBlack,
                        ),
                      ),
                    ),
                  )
                : GestureDetector(
                    onTap: onAction,
                    child: Text(
                      actionLabel!,
                      style: UnstuckTypography.labelMd(
                        color: UnstuckColors.electricCyan,
                      ),
                    ),
                  ),
          ],
        ],
      ),
    );
  }
}
