import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'unstuck_colors.dart';
import 'unstuck_typography.dart';

abstract final class UnstuckTheme {
  static ThemeData light() {
    const palette = UnstuckPalette.light;
    final textTheme = UnstuckTypography.buildTextTheme(
      palette.textPrimary,
      palette.textSecondary,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: palette.canvasBase,
      colorScheme: const ColorScheme.light(
        primary: UnstuckColors.electricCyan,
        onPrimary: UnstuckColors.pureBlack,
        secondary: UnstuckColors.deepSlate,
        onSecondary: UnstuckColors.pureWhite,
        surface: UnstuckColors.coolWhite,
        onSurface: UnstuckColors.pureBlack,
        onSurfaceVariant: UnstuckColors.secondaryText,
        outline: UnstuckColors.slateBorder,
      ),
      textTheme: textTheme,
      dividerColor: UnstuckColors.slateBorder,
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        systemOverlayStyle: SystemUiOverlayStyle.dark,
      ),
      extensions: const <ThemeExtension<dynamic>>[palette],
    );
  }

  static ThemeData dark() {
    const palette = UnstuckPalette.dark;
    final textTheme = UnstuckTypography.buildTextTheme(
      palette.textPrimary,
      palette.textSecondary,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      scaffoldBackgroundColor: palette.canvasBase,
      colorScheme: const ColorScheme.dark(
        primary: UnstuckColors.electricCyan,
        onPrimary: UnstuckColors.pureBlack,
        secondary: UnstuckColors.deepSlate,
        onSecondary: UnstuckColors.pureWhite,
        surface: UnstuckColors.pureBlack,
        onSurface: UnstuckColors.pureWhite,
        onSurfaceVariant: UnstuckColors.mutedBlueGrey,
        outline: Color(0x2EFFFFFF),
      ),
      textTheme: textTheme,
      dividerColor: const Color(0x24FFFFFF),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        systemOverlayStyle: SystemUiOverlayStyle.light,
      ),
      extensions: const <ThemeExtension<dynamic>>[palette],
    );
  }
}
