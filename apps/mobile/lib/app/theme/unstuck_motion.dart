import 'package:flutter/animation.dart';

/// Motion tokens from the Unstuck Cyan design system.
abstract final class UnstuckMotion {
  static const Duration stateChange = Duration(milliseconds: 140);
  static const Duration surfaceEnter = Duration(milliseconds: 220);
  static const Duration surfaceExit = Duration(milliseconds: 140);

  static const Curve stateChangeCurve = Cubic(0.2, 0.0, 0.0, 1.0);
  static const Curve surfaceEnterCurve = Cubic(0.16, 1.0, 0.3, 1.0);
  static const Curve surfaceExitCurve = Cubic(0.4, 0.0, 1.0, 1.0);
}
