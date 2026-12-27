import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';

/// Standard Unstuck text input field matching Screen 13 interaction states:
/// - Default: 1px slate-border
/// - Focused: 2px electric-cyan border + subtle outer glow
/// - Error: 2px errorBorder (pure-black on light, cyan on dark) + label-sm helper text
class UnstuckInput extends StatefulWidget {
  const UnstuckInput({
    super.key,
    this.controller,
    this.hintText,
    this.errorText,
    this.prefixIcon,
    this.maxLines = 1,
    this.onChanged,
    this.keyboardType,
    this.textInputAction,
    this.enabled = true,
  });

  final TextEditingController? controller;
  final String? hintText;
  final String? errorText;
  final IconData? prefixIcon;
  final int maxLines;
  final ValueChanged<String>? onChanged;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final bool enabled;

  @override
  State<UnstuckInput> createState() => _UnstuckInputState();
}

class _UnstuckInputState extends State<UnstuckInput> {
  final FocusNode _focusNode = FocusNode();
  bool _focused = false;

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(_onFocusChange);
  }

  void _onFocusChange() {
    if (mounted) {
      setState(() => _focused = _focusNode.hasFocus);
    }
  }

  @override
  void dispose() {
    _focusNode.removeListener(_onFocusChange);
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final hasError = widget.errorText != null && widget.errorText!.isNotEmpty;

    final BorderSide side = hasError
        ? BorderSide(color: palette.errorBorder, width: 2)
        : _focused
            ? const BorderSide(color: UnstuckColors.electricCyan, width: 2)
            : BorderSide(color: palette.borderSubtle);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Container(
          decoration: BoxDecoration(
            color: palette.isDark
                ? const Color(0xFF0A141C)
                : UnstuckColors.pureWhite,
            borderRadius: UnstuckRadii.lgRadius,
            border: Border.fromBorderSide(side),
            boxShadow: _focused && !hasError
                ? <BoxShadow>[
                    BoxShadow(
                      color: UnstuckColors.electricCyan.withValues(alpha: 0.20),
                      blurRadius: 0,
                      spreadRadius: 2,
                    ),
                  ]
                : null,
          ),
          child: TextField(
            controller: widget.controller,
            focusNode: _focusNode,
            enabled: widget.enabled,
            maxLines: widget.maxLines,
            onChanged: widget.onChanged,
            keyboardType: widget.keyboardType,
            textInputAction: widget.textInputAction,
            style: UnstuckTypography.bodyMd(color: palette.textPrimary),
            decoration: InputDecoration(
              isDense: true,
              hintText: widget.hintText,
              hintStyle:
                  UnstuckTypography.bodyMd(color: palette.textSecondary),
              border: InputBorder.none,
              contentPadding: const EdgeInsets.symmetric(
                horizontal: UnstuckSpacing.gutterMd,
                vertical: UnstuckSpacing.gutterMd,
              ),
              prefixIcon: widget.prefixIcon != null
                  ? Icon(
                      widget.prefixIcon,
                      size: 18,
                      color: _focused
                          ? palette.accentText
                          : palette.textSecondary,
                    )
                  : null,
            ),
          ),
        ),
        if (hasError) ...<Widget>[
          const SizedBox(height: UnstuckSpacing.gutterXs),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 4),
            child: Text(
              widget.errorText!,
              style: UnstuckTypography.labelSm(color: palette.textPrimary),
            ),
          ),
        ],
      ],
    );
  }
}
