import 'dart:ui';

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_spacing.dart';

enum GlassVariant { light, darkHero, pill, quiet }

/// Android-safe frosted glass surface.
///
/// Per the approved design decisions, text-heavy cards stay crisp by avoiding
/// `BackdropFilter` directly over text. When [blurBackground] is true (e.g.
/// isolated hero sheets/docks), the blur is placed strictly on a background-only
/// layer inside a `Stack`.
class GlassSurface extends StatelessWidget {
  const GlassSurface({
    super.key,
    required this.child,
    this.variant = GlassVariant.light,
    this.borderRadius,
    this.padding,
    this.blurBackground = false,
    this.blurSigma = 14,
    this.onTap,
  });

  final Widget child;
  final GlassVariant variant;
  final BorderRadius? borderRadius;
  final EdgeInsetsGeometry? padding;
  final bool blurBackground;
  final double blurSigma;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final effectiveRadius = borderRadius ?? _defaultRadius(variant);
    final decoration = _buildDecoration(palette, effectiveRadius);

    final Widget padded = padding != null
        ? Padding(padding: padding!, child: child)
        : child;

    final Widget body = blurBackground
        ? ClipRRect(
            borderRadius: effectiveRadius,
            child: Stack(
              fit: StackFit.passthrough,
              children: <Widget>[
                Positioned.fill(
                  child: BackdropFilter(
                    filter: ImageFilter.blur(
                      sigmaX: blurSigma,
                      sigmaY: blurSigma,
                    ),
                    child: const SizedBox.expand(),
                  ),
                ),
                DecoratedBox(
                  decoration: decoration.copyWith(boxShadow: const <BoxShadow>[]),
                  child: padded,
                ),
              ],
            ),
          )
        : DecoratedBox(decoration: decoration, child: padded);

    final Widget wrapped = blurBackground
        ? DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: effectiveRadius,
              boxShadow: decoration.boxShadow,
            ),
            child: body,
          )
        : body;

    if (onTap == null) return wrapped;

    return Material(
      color: Colors.transparent,
      borderRadius: effectiveRadius,
      child: InkWell(
        borderRadius: effectiveRadius,
        onTap: onTap,
        child: wrapped,
      ),
    );
  }

  BorderRadius _defaultRadius(GlassVariant v) {
    return switch (v) {
      GlassVariant.light => UnstuckRadii.xlRadius,
      GlassVariant.darkHero => UnstuckRadii.xlRadius,
      GlassVariant.pill => UnstuckRadii.fullRadius,
      GlassVariant.quiet => UnstuckRadii.lgRadius,
    };
  }

  BoxDecoration _buildDecoration(
    UnstuckPalette palette,
    BorderRadius radius,
  ) {
    return switch (variant) {
      GlassVariant.darkHero => BoxDecoration(
          borderRadius: radius,
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: <Color>[
              palette.surfaceHeroStart,
              palette.surfaceHeroEnd,
            ],
          ),
          border: Border.all(
            color: palette.isDark
                ? const Color(0x3D00B4F0)
                : const Color(0x38FFFFFF),
          ),
          boxShadow: <BoxShadow>[
            BoxShadow(
              color: UnstuckColors.pureBlack.withValues(alpha: 0.36),
              blurRadius: 34,
              offset: const Offset(0, 18),
              spreadRadius: -10,
            ),
            BoxShadow(
              color: UnstuckColors.electricCyan.withValues(alpha: 0.16),
              blurRadius: 20,
              offset: const Offset(0, 6),
              spreadRadius: -8,
            ),
          ],
        ),
      GlassVariant.pill => BoxDecoration(
          borderRadius: radius,
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: palette.isDark
                ? <Color>[
                    const Color(0xE8132230),
                    const Color(0xE00E1A24),
                  ]
                : <Color>[
                    const Color(0xF5FFFFFF),
                    const Color(0xE0EAF5FB),
                  ],
          ),
          border: Border.all(color: palette.glassBorder),
          boxShadow: <BoxShadow>[
            BoxShadow(
              color: palette.shadowColor,
              blurRadius: 14,
              offset: const Offset(0, 4),
              spreadRadius: -6,
            ),
          ],
        ),
      GlassVariant.quiet => BoxDecoration(
          borderRadius: radius,
          color: palette.isDark
              ? const Color(0xB80E1A24)
              : const Color(0xB8F7FAFC),
          border: Border.all(
            color: palette.borderSubtle.withValues(alpha: 0.7),
          ),
        ),
      GlassVariant.light => BoxDecoration(
          borderRadius: radius,
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: <Color>[
              palette.surfaceCard,
              palette.surfaceCardSecondary,
            ],
          ),
          border: Border.all(color: palette.glassBorder),
          boxShadow: <BoxShadow>[
            BoxShadow(
              color: palette.shadowColor,
              blurRadius: 26,
              offset: const Offset(0, 10),
              spreadRadius: -10,
            ),
            if (!palette.isDark)
              BoxShadow(
                color: UnstuckColors.electricCyan.withValues(alpha: 0.06),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
          ],
        ),
    };
  }
}
