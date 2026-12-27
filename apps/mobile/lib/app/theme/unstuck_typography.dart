import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Typography contract approved for Unstuck:
/// - Sora for display & headlines (display-lg, display-lg-mobile, headline-lg, headline-md)
/// - Manrope for titles, body text, and labels (title-lg, title-md, body-*, label-*)
/// - Tabular numerals helper for timers, percentages, counts, and durations.
abstract final class UnstuckTypography {
  static const List<FontFeature> tabularNums = <FontFeature>[
    FontFeature.tabularFigures(),
  ];

  static TextStyle displayLg({Color? color, bool tabular = false}) =>
      GoogleFonts.sora(
        fontSize: 36,
        height: 42 / 36,
        letterSpacing: -0.8,
        fontWeight: FontWeight.w700,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle displayLgMobile({Color? color, bool tabular = false}) =>
      GoogleFonts.sora(
        fontSize: 26,
        height: 32 / 26,
        letterSpacing: -0.6,
        fontWeight: FontWeight.w700,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle headlineLg({Color? color, bool tabular = false}) =>
      GoogleFonts.sora(
        fontSize: 22,
        height: 28 / 22,
        letterSpacing: -0.45,
        fontWeight: FontWeight.w700,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle headlineMd({Color? color, bool tabular = false}) =>
      GoogleFonts.sora(
        fontSize: 18,
        height: 24 / 18,
        letterSpacing: -0.35,
        fontWeight: FontWeight.w700,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle titleLg({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 16,
        height: 22 / 16,
        letterSpacing: -0.2,
        fontWeight: FontWeight.w600,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle titleMd({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 15,
        height: 20 / 15,
        letterSpacing: -0.15,
        fontWeight: FontWeight.w600,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle bodyLg({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 15,
        height: 22 / 15,
        letterSpacing: 0,
        fontWeight: FontWeight.w500,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle bodyMd({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 13,
        height: 19 / 13,
        letterSpacing: 0,
        fontWeight: FontWeight.w500,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle labelLg({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 14,
        height: 18 / 14,
        letterSpacing: 0,
        fontWeight: FontWeight.w600,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle labelMd({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 12,
        height: 16 / 12,
        letterSpacing: 0.1,
        fontWeight: FontWeight.w600,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextStyle labelSm({Color? color, bool tabular = false}) =>
      GoogleFonts.manrope(
        fontSize: 12,
        height: 14 / 12,
        letterSpacing: 0.15,
        fontWeight: FontWeight.w500,
        color: color,
        fontFeatures: tabular ? tabularNums : null,
      );

  static TextTheme buildTextTheme(Color primary, Color secondary) {
    return TextTheme(
      displayLarge: displayLg(color: primary),
      displayMedium: displayLgMobile(color: primary),
      headlineLarge: headlineLg(color: primary),
      headlineMedium: headlineMd(color: primary),
      titleLarge: titleLg(color: primary),
      titleMedium: titleMd(color: primary),
      bodyLarge: bodyLg(color: primary),
      bodyMedium: bodyMd(color: secondary),
      labelLarge: labelLg(color: primary),
      labelMedium: labelMd(color: secondary),
      labelSmall: labelSm(color: secondary),
    );
  }
}
