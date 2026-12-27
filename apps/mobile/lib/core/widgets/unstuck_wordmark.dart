import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_typography.dart';

/// Lowercase `unstuck` wordmark in Sora Bold with the geometric 6x6 Electric Cyan square full stop.
class UnstuckWordmark extends StatelessWidget {
  const UnstuckWordmark({
    super.key,
    this.fontSize = 18,
    this.dotSize = 6,
    this.color,
  });

  final double fontSize;
  final double dotSize;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);
    final textColor = color ?? palette.textPrimary;

    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: <Widget>[
        Text(
          'unstuck',
          style: UnstuckTypography.headlineMd(color: textColor).copyWith(
            fontSize: fontSize,
            letterSpacing: -0.35,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(width: 2),
        Container(
          width: dotSize,
          height: dotSize,
          color: UnstuckColors.electricCyan,
        ),
      ],
    );
  }
}
