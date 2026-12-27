import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';

enum UnstuckButtonVariant { primary, secondary, subtle }

/// Approved Unstuck button primitive:
/// - Primary forward actions: Electric Cyan (`#00B4F0`) with Pure Black text.
/// - Secondary actions: Deep Slate (`#0E1A24`) with Pure White text.
/// - Full-width buttons: pill-shaped (`rounded-full`).
/// - Compact buttons: rounded-rectangle (`rounded-md`, 14px).
class UnstuckButton extends StatefulWidget {
  const UnstuckButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = UnstuckButtonVariant.primary,
    this.fullWidth = false,
    this.compact = false,
    this.isLoading = false,
    this.leadingIcon,
    this.minHeight,
  });

  final String label;
  final VoidCallback? onPressed;
  final UnstuckButtonVariant variant;
  final bool fullWidth;
  final bool compact;
  final bool isLoading;
  final IconData? leadingIcon;
  final double? minHeight;

  bool get _isEnabled => onPressed != null && !isLoading;

  @override
  State<UnstuckButton> createState() => _UnstuckButtonState();
}

class _UnstuckButtonState extends State<UnstuckButton> {
  bool _pressed = false;
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final isPill = widget.fullWidth && !widget.compact;
    final radius = isPill ? UnstuckRadii.fullRadius : UnstuckRadii.mdRadius;
    final height = widget.minHeight ?? (widget.compact ? 44 : 52);

    final (bgColor, fgColor, border) = _resolveColors(palette);

    final content = Row(
      mainAxisSize: widget.fullWidth ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: <Widget>[
        if (widget.isLoading) ...<Widget>[
          const _LoadingCyanDot(),
          const SizedBox(width: UnstuckSpacing.gutterSm),
        ] else if (widget.leadingIcon != null) ...<Widget>[
          Icon(widget.leadingIcon, size: 18, color: fgColor),
          const SizedBox(width: UnstuckSpacing.gutterSm),
        ],
        Flexible(
          child: Text(
            widget.label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: UnstuckTypography.labelLg(color: fgColor),
          ),
        ),
      ],
    );

    final buttonCore = AnimatedScale(
      scale: _pressed && widget._isEnabled ? 0.97 : 1.0,
      duration: UnstuckMotion.stateChange,
      curve: UnstuckMotion.stateChangeCurve,
      child: AnimatedContainer(
        duration: UnstuckMotion.stateChange,
        curve: UnstuckMotion.stateChangeCurve,
        constraints: BoxConstraints(
          minHeight: height,
          minWidth: widget.fullWidth ? double.infinity : 0,
        ),
        padding: EdgeInsets.symmetric(
          horizontal: widget.compact
              ? UnstuckSpacing.gutterLg
              : UnstuckSpacing.gutterXl,
          vertical: UnstuckSpacing.gutterMd,
        ),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: radius,
          border: border,
          boxShadow: _resolveShadow(palette),
        ),
        child: content,
      ),
    );

    return FocusableActionDetector(
      enabled: widget._isEnabled,
      onShowFocusHighlight: (value) => setState(() => _focused = value),
      child: Semantics(
        button: true,
        enabled: widget._isEnabled,
        label: widget.label,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: widget._isEnabled
              ? (_) => setState(() => _pressed = true)
              : null,
          onTapCancel: widget._isEnabled
              ? () => setState(() => _pressed = false)
              : null,
          onTapUp: widget._isEnabled
              ? (_) => setState(() => _pressed = false)
              : null,
          onTap: widget._isEnabled ? widget.onPressed : null,
          child: widget.fullWidth
              ? SizedBox(width: double.infinity, child: buttonCore)
              : buttonCore,
        ),
      ),
    );
  }

  (Color, Color, BoxBorder?) _resolveColors(UnstuckPalette palette) {
    if (widget.isLoading) {
      return (
        UnstuckColors.deepSlate,
        UnstuckColors.pureWhite,
        _focused
            ? Border.all(
                color: UnstuckColors.electricCyan.withValues(alpha: 0.7),
                width: 2,
              )
            : null,
      );
    }

    if (widget.onPressed == null) {
      return (
        palette.isDark
            ? UnstuckColors.deepSlate.withValues(alpha: 0.55)
            : UnstuckColors.iceBlue.withValues(alpha: 0.75),
        palette.textSecondary.withValues(alpha: 0.65),
        null,
      );
    }

    final focusBorder = _focused
        ? Border.all(
            color: UnstuckColors.electricCyan.withValues(alpha: 0.55),
            width: 2,
          )
        : null;

    return switch (widget.variant) {
      UnstuckButtonVariant.primary => (
          _pressed
              ? UnstuckColors.electricCyan.withValues(alpha: 0.90)
              : UnstuckColors.electricCyan,
          UnstuckColors.pureBlack,
          focusBorder,
        ),
      UnstuckButtonVariant.secondary => (
          _pressed
              ? UnstuckColors.deepSlate.withValues(alpha: 0.90)
              : UnstuckColors.deepSlate,
          UnstuckColors.pureWhite,
          focusBorder ??
              (palette.isDark
                  ? Border.all(color: const Color(0x2EFFFFFF))
                  : null),
        ),
      UnstuckButtonVariant.subtle => (
          palette.isDark
              ? const Color(0xCC132230)
              : UnstuckColors.iceBlue,
          palette.isDark ? UnstuckColors.pureWhite : UnstuckColors.deepSlate,
          focusBorder ?? Border.all(color: palette.glassBorder),
        ),
    };
  }

  List<BoxShadow>? _resolveShadow(UnstuckPalette palette) {
    if (widget.onPressed == null || widget.variant == UnstuckButtonVariant.subtle) {
      return null;
    }

    return <BoxShadow>[
      if (widget.variant == UnstuckButtonVariant.primary && !widget.isLoading)
        BoxShadow(
          color: UnstuckColors.electricCyan.withValues(alpha: 0.24),
          blurRadius: 16,
          offset: const Offset(0, 6),
          spreadRadius: -6,
        )
      else
        BoxShadow(
          color: palette.shadowColor,
          blurRadius: 14,
          offset: const Offset(0, 6),
          spreadRadius: -6,
        ),
    ];
  }
}

class _LoadingCyanDot extends StatefulWidget {
  const _LoadingCyanDot();

  @override
  State<_LoadingCyanDot> createState() => _LoadingCyanDotState();
}

class _LoadingCyanDotState extends State<_LoadingCyanDot>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween<double>(begin: 0.45, end: 1.0).animate(_controller),
      child: Container(
        width: 8,
        height: 8,
        decoration: const BoxDecoration(
          color: UnstuckColors.electricCyan,
          shape: BoxShape.circle,
        ),
      ),
    );
  }
}
