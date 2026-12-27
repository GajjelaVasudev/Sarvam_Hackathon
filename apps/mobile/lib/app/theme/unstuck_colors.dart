import 'package:flutter/material.dart';

/// Approved Unstuck Cyan brand & semantic color tokens.
/// Source of truth: design/stitch/references/unstuck_cyan_design_system.md
abstract final class UnstuckColors {
  static const Color pureBlack = Color(0xFF05080B);
  static const Color deepSlate = Color(0xFF0E1A24);
  static const Color electricCyan = Color(0xFF00B4F0);
  static const Color cyanDeep = Color(0xFF006689);
  static const Color pureWhite = Color(0xFFFFFFFF);
  static const Color coolWhite = Color(0xFFF7FAFC);
  static const Color iceBlue = Color(0xFFEAF5FB);
  static const Color mutedBlueGrey = Color(0xFF9BAFBE);
  static const Color secondaryText = Color(0xFF526574);
  static const Color slateBorder = Color(0xFFD8E5EE);

  // Canvas gradient stops (Light)
  static const Color lightCanvasTop = Color(0xFFF9FCFE);
  static const Color lightCanvasMid = Color(0xFFEFF7FC);
  static const Color lightCanvasBottom = Color(0xFFE6F4FB);

  // Ribbon accent (Light)
  static const Color ribbonCyanSoft = Color(0xFF7ADBFD);

  // Dock gradient stops (Light)
  static const Color lightDockStart = Color(0xDBEAF5FB); // ~0.86 alpha
  static const Color lightDockEnd = Color(0xC7DAF2FD); // ~0.78 alpha

  // Dock gradient stops (Dark)
  static const Color darkDockStart = Color(0xE00E1A24); // ~0.88 alpha
  static const Color darkDockEnd = Color(0xEB05080B); // ~0.92 alpha
}

/// Theme-adaptive surface, border, and accent tokens for Light & Dark modes.
@immutable
class UnstuckPalette extends ThemeExtension<UnstuckPalette> {
  const UnstuckPalette({
    required this.brightness,
    required this.canvasBase,
    required this.canvasTop,
    required this.canvasMid,
    required this.canvasBottom,
    required this.surfaceCard,
    required this.surfaceCardSecondary,
    required this.surfaceInset,
    required this.surfaceHeroStart,
    required this.surfaceHeroEnd,
    required this.textPrimary,
    required this.textSecondary,
    required this.accentPrimary,
    required this.accentOnPrimary,
    required this.accentText,
    required this.borderSubtle,
    required this.glassBorder,
    required this.glassHighlight,
    required this.dockStart,
    required this.dockEnd,
    required this.dockBorder,
    required this.shadowColor,
    required this.errorBorder,
  });

  final Brightness brightness;
  final Color canvasBase;
  final Color canvasTop;
  final Color canvasMid;
  final Color canvasBottom;
  final Color surfaceCard;
  final Color surfaceCardSecondary;
  final Color surfaceInset;
  final Color surfaceHeroStart;
  final Color surfaceHeroEnd;
  final Color textPrimary;
  final Color textSecondary;
  final Color accentPrimary;
  final Color accentOnPrimary;
  final Color accentText;
  final Color borderSubtle;
  final Color glassBorder;
  final Color glassHighlight;
  final Color dockStart;
  final Color dockEnd;
  final Color dockBorder;
  final Color shadowColor;
  final Color errorBorder;

  bool get isDark => brightness == Brightness.dark;

  static const UnstuckPalette light = UnstuckPalette(
    brightness: Brightness.light,
    canvasBase: UnstuckColors.coolWhite,
    canvasTop: UnstuckColors.lightCanvasTop,
    canvasMid: UnstuckColors.lightCanvasMid,
    canvasBottom: UnstuckColors.lightCanvasBottom,
    surfaceCard: Color(0xF0FFFFFF), // ~0.94 alpha
    surfaceCardSecondary: Color(0xE0F7FAFC), // ~0.88 alpha
    surfaceInset: Color(0xA6EAF5FB), // ~0.65 alpha
    surfaceHeroStart: Color(0xF50E1A24), // ~0.96 alpha
    surfaceHeroEnd: Color(0xFC05080B), // ~0.99 alpha
    textPrimary: UnstuckColors.pureBlack,
    textSecondary: UnstuckColors.secondaryText,
    accentPrimary: UnstuckColors.electricCyan,
    accentOnPrimary: UnstuckColors.pureBlack,
    accentText: UnstuckColors.cyanDeep,
    borderSubtle: UnstuckColors.slateBorder,
    glassBorder: Color(0xF5FFFFFF), // ~0.96 alpha
    glassHighlight: UnstuckColors.pureWhite,
    dockStart: UnstuckColors.lightDockStart,
    dockEnd: UnstuckColors.lightDockEnd,
    dockBorder: Color(0xEBFFFFFF), // ~0.92 alpha
    shadowColor: Color(0x1F0E1A24), // ~0.12 alpha
    errorBorder: UnstuckColors.pureBlack,
  );

  static const UnstuckPalette dark = UnstuckPalette(
    brightness: Brightness.dark,
    canvasBase: UnstuckColors.pureBlack,
    canvasTop: UnstuckColors.pureBlack,
    canvasMid: Color(0xFF091219),
    canvasBottom: UnstuckColors.deepSlate,
    surfaceCard: Color(0xED0E1A24), // ~0.93 alpha
    surfaceCardSecondary: Color(0xE00A131B),
    surfaceInset: Color(0x521B2E3D),
    surfaceHeroStart: Color(0xFA122331),
    surfaceHeroEnd: Color(0xFF05080B),
    textPrimary: UnstuckColors.pureWhite,
    textSecondary: UnstuckColors.mutedBlueGrey,
    accentPrimary: UnstuckColors.electricCyan,
    accentOnPrimary: UnstuckColors.pureBlack,
    accentText: UnstuckColors.electricCyan,
    borderSubtle: Color(0x2EFFFFFF),
    glassBorder: Color(0x24FFFFFF), // 0.14 alpha
    glassHighlight: Color(0x3800B4F0), // subtle cyan rim
    dockStart: UnstuckColors.darkDockStart,
    dockEnd: UnstuckColors.darkDockEnd,
    dockBorder: Color(0x24FFFFFF), // 0.14 alpha
    shadowColor: Color(0x66000000),
    errorBorder: UnstuckColors.electricCyan,
  );

  static UnstuckPalette of(BuildContext context) {
    final ext = Theme.of(context).extension<UnstuckPalette>();
    assert(ext != null, 'UnstuckPalette is missing from ThemeData.extensions');
    return ext ?? light;
  }

  @override
  UnstuckPalette copyWith({
    Brightness? brightness,
    Color? canvasBase,
    Color? canvasTop,
    Color? canvasMid,
    Color? canvasBottom,
    Color? surfaceCard,
    Color? surfaceCardSecondary,
    Color? surfaceInset,
    Color? surfaceHeroStart,
    Color? surfaceHeroEnd,
    Color? textPrimary,
    Color? textSecondary,
    Color? accentPrimary,
    Color? accentOnPrimary,
    Color? accentText,
    Color? borderSubtle,
    Color? glassBorder,
    Color? glassHighlight,
    Color? dockStart,
    Color? dockEnd,
    Color? dockBorder,
    Color? shadowColor,
    Color? errorBorder,
  }) {
    return UnstuckPalette(
      brightness: brightness ?? this.brightness,
      canvasBase: canvasBase ?? this.canvasBase,
      canvasTop: canvasTop ?? this.canvasTop,
      canvasMid: canvasMid ?? this.canvasMid,
      canvasBottom: canvasBottom ?? this.canvasBottom,
      surfaceCard: surfaceCard ?? this.surfaceCard,
      surfaceCardSecondary: surfaceCardSecondary ?? this.surfaceCardSecondary,
      surfaceInset: surfaceInset ?? this.surfaceInset,
      surfaceHeroStart: surfaceHeroStart ?? this.surfaceHeroStart,
      surfaceHeroEnd: surfaceHeroEnd ?? this.surfaceHeroEnd,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      accentPrimary: accentPrimary ?? this.accentPrimary,
      accentOnPrimary: accentOnPrimary ?? this.accentOnPrimary,
      accentText: accentText ?? this.accentText,
      borderSubtle: borderSubtle ?? this.borderSubtle,
      glassBorder: glassBorder ?? this.glassBorder,
      glassHighlight: glassHighlight ?? this.glassHighlight,
      dockStart: dockStart ?? this.dockStart,
      dockEnd: dockEnd ?? this.dockEnd,
      dockBorder: dockBorder ?? this.dockBorder,
      shadowColor: shadowColor ?? this.shadowColor,
      errorBorder: errorBorder ?? this.errorBorder,
    );
  }

  @override
  UnstuckPalette lerp(ThemeExtension<UnstuckPalette>? other, double t) {
    if (other is! UnstuckPalette) return this;
    return UnstuckPalette(
      brightness: t < 0.5 ? brightness : other.brightness,
      canvasBase: Color.lerp(canvasBase, other.canvasBase, t)!,
      canvasTop: Color.lerp(canvasTop, other.canvasTop, t)!,
      canvasMid: Color.lerp(canvasMid, other.canvasMid, t)!,
      canvasBottom: Color.lerp(canvasBottom, other.canvasBottom, t)!,
      surfaceCard: Color.lerp(surfaceCard, other.surfaceCard, t)!,
      surfaceCardSecondary:
          Color.lerp(surfaceCardSecondary, other.surfaceCardSecondary, t)!,
      surfaceInset: Color.lerp(surfaceInset, other.surfaceInset, t)!,
      surfaceHeroStart:
          Color.lerp(surfaceHeroStart, other.surfaceHeroStart, t)!,
      surfaceHeroEnd: Color.lerp(surfaceHeroEnd, other.surfaceHeroEnd, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      accentPrimary: Color.lerp(accentPrimary, other.accentPrimary, t)!,
      accentOnPrimary: Color.lerp(accentOnPrimary, other.accentOnPrimary, t)!,
      accentText: Color.lerp(accentText, other.accentText, t)!,
      borderSubtle: Color.lerp(borderSubtle, other.borderSubtle, t)!,
      glassBorder: Color.lerp(glassBorder, other.glassBorder, t)!,
      glassHighlight: Color.lerp(glassHighlight, other.glassHighlight, t)!,
      dockStart: Color.lerp(dockStart, other.dockStart, t)!,
      dockEnd: Color.lerp(dockEnd, other.dockEnd, t)!,
      dockBorder: Color.lerp(dockBorder, other.dockBorder, t)!,
      shadowColor: Color.lerp(shadowColor, other.shadowColor, t)!,
      errorBorder: Color.lerp(errorBorder, other.errorBorder, t)!,
    );
  }
}
