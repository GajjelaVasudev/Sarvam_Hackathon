import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';

/// Full-bleed app canvas matching the Stitch gradient + sculpted translucent ribbon backdrop.
/// Uses real SafeArea by default and adapts seamlessly to Light & Dark themes.
class UnstuckCanvas extends StatelessWidget {
  const UnstuckCanvas({
    super.key,
    required this.child,
    this.useSafeArea = true,
    this.safeAreaBottom = false,
    this.showRibbons = true,
  });

  final Widget child;
  final bool useSafeArea;
  final bool safeAreaBottom;
  final bool showRibbons;

  @override
  Widget build(BuildContext context) {
    final palette = UnstuckPalette.of(context);

    final Widget content = useSafeArea
        ? SafeArea(bottom: safeAreaBottom, child: child)
        : child;

    return DecoratedBox(
      decoration: BoxDecoration(
        color: palette.canvasBase,
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          stops: const <double>[0.0, 0.55, 1.0],
          colors: <Color>[
            palette.canvasTop,
            palette.canvasMid,
            palette.canvasBottom,
          ],
        ),
      ),
      child: Stack(
        fit: StackFit.expand,
        children: <Widget>[
          if (showRibbons)
            IgnorePointer(
              child: RepaintBoundary(
                child: CustomPaint(
                  painter: _RibbonBackdropPainter(isDark: palette.isDark),
                ),
              ),
            ),
          content,
        ],
      ),
    );
  }
}

class _RibbonBackdropPainter extends CustomPainter {
  const _RibbonBackdropPainter({required this.isDark});

  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    final sx = size.width / 390.0;
    final sy = size.height / 844.0;

    if (isDark) {
      final glowPaint = Paint()
        ..shader = RadialGradient(
          colors: <Color>[
            UnstuckColors.electricCyan.withValues(alpha: 0.14),
            UnstuckColors.electricCyan.withValues(alpha: 0.0),
          ],
        ).createShader(
          Rect.fromCircle(
            center: Offset(size.width * 0.85, size.height * 0.18),
            radius: size.width * 0.72,
          ),
        );
      canvas.drawRect(Offset.zero & size, glowPaint);

      final lowerGlow = Paint()
        ..shader = RadialGradient(
          colors: <Color>[
            UnstuckColors.electricCyan.withValues(alpha: 0.09),
            UnstuckColors.electricCyan.withValues(alpha: 0.0),
          ],
        ).createShader(
          Rect.fromCircle(
            center: Offset(size.width * 0.25, size.height * 0.92),
            radius: size.width * 0.68,
          ),
        );
      canvas.drawRect(Offset.zero & size, lowerGlow);
      return;
    }

    // Ribbon 1: Upper-right curved cyan translucent sweep
    final ribbon1 = Path()
      ..moveTo(410 * sx, 68 * sy)
      ..cubicTo(300 * sx, 118 * sy, 180 * sx, 225 * sy, 155 * sx, 385 * sy)
      ..lineTo(395 * sx, 385 * sy)
      ..lineTo(410 * sx, 68 * sy)
      ..close();

    canvas.drawPath(
      ribbon1,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: <Color>[
            UnstuckColors.electricCyan.withValues(alpha: 0.22),
            UnstuckColors.ribbonCyanSoft.withValues(alpha: 0.12),
            UnstuckColors.iceBlue.withValues(alpha: 0.04),
          ],
        ).createShader(Offset.zero & size),
    );
    canvas.drawPath(
      ribbon1,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.0
        ..color = UnstuckColors.pureWhite.withValues(alpha: 0.65),
    );

    // Ribbon 2: Left mid soft ice-blue arc
    final ribbon2 = Path()
      ..moveTo(-20 * sx, 250 * sy)
      ..cubicTo(95 * sx, 300 * sy, 130 * sx, 430 * sy, 20 * sx, 560 * sy)
      ..lineTo(-20 * sx, 560 * sy)
      ..close();

    canvas.drawPath(
      ribbon2,
      Paint()
        ..color = UnstuckColors.iceBlue.withValues(alpha: 0.72),
    );
    canvas.drawPath(
      ribbon2,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.0
        ..color = UnstuckColors.pureWhite.withValues(alpha: 0.60),
    );

    // Ribbon 3: Bottom diagonal cyan wave behind the dock
    final ribbon3 = Path()
      ..moveTo(-10 * sx, 770 * sy)
      ..cubicTo(110 * sx, 690 * sy, 250 * sx, 650 * sy, 410 * sx, 610 * sy)
      ..lineTo(410 * sx, 860 * sy)
      ..lineTo(-10 * sx, 860 * sy)
      ..close();

    canvas.drawPath(
      ribbon3,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.bottomLeft,
          end: Alignment.topRight,
          colors: <Color>[
            UnstuckColors.ribbonCyanSoft.withValues(alpha: 0.16),
            UnstuckColors.electricCyan.withValues(alpha: 0.24),
          ],
        ).createShader(Offset.zero & size),
    );
    canvas.drawPath(
      ribbon3,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.0
        ..color = UnstuckColors.pureWhite.withValues(alpha: 0.68),
    );
  }

  @override
  bool shouldRepaint(covariant _RibbonBackdropPainter oldDelegate) =>
      oldDelegate.isDark != isDark;
}
