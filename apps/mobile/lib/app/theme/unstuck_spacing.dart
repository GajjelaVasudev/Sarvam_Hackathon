import 'package:flutter/material.dart';

/// Spacing and corner radius tokens from the Unstuck Cyan design system.
abstract final class UnstuckSpacing {
  static const double gutterXs = 4;
  static const double gutterSm = 8;
  static const double gutterMd = 12;
  static const double gutterLg = 16;
  static const double gutterXl = 20;
  static const double section = 24;
  static const double pageMargin = 20;

  /// Bottom scroll clearance on screens displaying the floating dock.
  static const double dockedBottomClearance = 112;

  /// Minimum touch target size for interactive elements.
  static const double minTouchTarget = 44;

  /// Unified blur sigma for the floating bottom navigation dock (approved: 14px).
  static const double dockBlurSigma = 14;
}

abstract final class UnstuckRadii {
  static const double sm = 6;
  static const double base = 10;
  static const double md = 14;
  static const double lg = 18;
  static const double xl = 22;
  static const double full = 9999;

  static final BorderRadius smRadius = BorderRadius.circular(sm);
  static final BorderRadius baseRadius = BorderRadius.circular(base);
  static final BorderRadius mdRadius = BorderRadius.circular(md);
  static final BorderRadius lgRadius = BorderRadius.circular(lg);
  static final BorderRadius xlRadius = BorderRadius.circular(xl);
  static final BorderRadius fullRadius = BorderRadius.circular(full);
}
