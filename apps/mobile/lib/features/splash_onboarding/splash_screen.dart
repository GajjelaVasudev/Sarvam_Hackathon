import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';
import '../../app/theme/unstuck_motion.dart';
import '../../app/theme/unstuck_spacing.dart';
import '../../app/theme/unstuck_typography.dart';
import '../../core/widgets/unstuck_wordmark.dart';

/// Screen 08 — Animated Unstuck Splash (Light & Dark).
/// Source of truth: design/stitch/screens/08_splash_light_dark/
///
/// Six frosted glass productivity icons (calendar, mail, clock, checklist, book,
/// and focus target) gently float in and converge along curved arcs into the
/// 3-part geometric Unstuck emblem, revealing the lowercase `unstuck.` wordmark
/// and tagline: "Get unstuck. Get moving."
class SplashScreen extends StatefulWidget {
  const SplashScreen({
    super.key,
    required this.onFinished,
    required this.isDark,
    required this.onToggleTheme,
    this.autoAdvanceDelay,
    this.holdAfterComplete = const Duration(milliseconds: 650),
    this.showThemeToggle = true,
    this.showReplayButton = true,
  });

  final VoidCallback onFinished;
  final bool isDark;
  final VoidCallback onToggleTheme;

  /// Optional explicit delay override (used by fast deterministic widget tests).
  /// When null, advances smoothly after the animation completes + [holdAfterComplete].
  final Duration? autoAdvanceDelay;
  final Duration holdAfterComplete;
  final bool showThemeToggle;
  final bool showReplayButton;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _sequence = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 3000),
  );

  Timer? _startTimer;
  Timer? _advanceTimer;
  bool _didFinish = false;
  bool _reduceMotionActive = false;

  static const List<_FloatingTileSpec> _tiles = <_FloatingTileSpec>[
    // 1. Calendar (top-left)
    _FloatingTileSpec(
      icon: Icons.calendar_today_outlined,
      startOffset: Offset(-108, -108),
      midOffset: Offset(-82, -84),
      arcOffset: Offset(-24, -44),
      startAngle: -0.16,
      delay: 0.00,
    ),
    // 2. Mail (top-right)
    _FloatingTileSpec(
      icon: Icons.mail_outline_rounded,
      startOffset: Offset(108, -98),
      midOffset: Offset(82, -74),
      arcOffset: Offset(28, -38),
      startAngle: 0.14,
      delay: 0.04,
    ),
    // 3. Clock (mid-left)
    _FloatingTileSpec(
      icon: Icons.schedule_rounded,
      startOffset: Offset(-124, 6),
      midOffset: Offset(-94, 18),
      arcOffset: Offset(-44, 6),
      startAngle: -0.12,
      delay: 0.07,
    ),
    // 4. Checklist (mid-right)
    _FloatingTileSpec(
      icon: Icons.check_box_outlined,
      startOffset: Offset(122, 12),
      midOffset: Offset(92, -4),
      arcOffset: Offset(42, 10),
      startAngle: 0.12,
      delay: 0.10,
    ),
    // 5. Book (bottom-left)
    _FloatingTileSpec(
      icon: Icons.menu_book_outlined,
      startOffset: Offset(-92, 106),
      midOffset: Offset(-68, 82),
      arcOffset: Offset(-22, 42),
      startAngle: -0.10,
      delay: 0.13,
    ),
    // 6. Focus target (bottom-right)
    _FloatingTileSpec(
      icon: Icons.center_focus_strong_rounded,
      startOffset: Offset(94, 102),
      midOffset: Offset(70, 78),
      arcOffset: Offset(24, 40),
      startAngle: 0.15,
      delay: 0.16,
    ),
  ];

  @override
  void initState() {
    super.initState();
    _sequence.addStatusListener(_handleAnimationStatus);
    _startSequence(initialSettle: true);
  }

  void _handleAnimationStatus(AnimationStatus status) {
    if (status == AnimationStatus.completed &&
        widget.autoAdvanceDelay == null &&
        !_didFinish) {
      _scheduleAdvance(widget.holdAfterComplete);
    }
  }

  void _startSequence({bool initialSettle = false}) {
    _startTimer?.cancel();
    _advanceTimer?.cancel();
    _didFinish = false;

    if (widget.autoAdvanceDelay != null) {
      _scheduleAdvance(widget.autoAdvanceDelay!);
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
      _reduceMotionActive = reduceMotion;

      if (reduceMotion) {
        _sequence.value = 1.0;
        if (widget.autoAdvanceDelay == null) {
          _scheduleAdvance(const Duration(milliseconds: 1100));
        }
        return;
      }

      if (initialSettle && widget.autoAdvanceDelay == null) {
        // Brief settle lets Android finish cold-start rasterization so all 6
        // icons are clearly visible right from the beginning of the motion.
        _sequence.value = 0.0;
        _startTimer = Timer(const Duration(milliseconds: 120), () {
          if (mounted) _sequence.forward(from: 0);
        });
      } else {
        _sequence.forward(from: 0);
      }
    });
  }

  void _replay() {
    _startSequence(initialSettle: false);
  }

  void _scheduleAdvance(Duration delay) {
    _advanceTimer?.cancel();
    _advanceTimer = Timer(delay, _finish);
  }

  void _finish() {
    if (!mounted || _didFinish) return;
    _didFinish = true;
    widget.onFinished();
  }

  @override
  void dispose() {
    _startTimer?.cancel();
    _advanceTimer?.cancel();
    _sequence.removeStatusListener(_handleAnimationStatus);
    _sequence.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = widget.isDark;

    final haloColor = isDark
        ? UnstuckColors.electricCyan.withValues(alpha: 0.34)
        : UnstuckColors.electricCyan.withValues(alpha: 0.24);
    final wordmarkColor =
        isDark ? UnstuckColors.pureWhite : UnstuckColors.pureBlack;
    final taglineColor =
        isDark ? UnstuckColors.mutedBlueGrey : UnstuckColors.secondaryText;

    return Scaffold(
      body: Stack(
        fit: StackFit.expand,
        children: <Widget>[
          // Smooth Light/Dark background gradient crossfade
          AnimatedContainer(
            duration: const Duration(milliseconds: 420),
            curve: Curves.easeOutCubic,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                stops: const <double>[0.0, 0.45, 0.78, 1.0],
                colors: isDark
                    ? const <Color>[
                        Color(0xFF0E1A24),
                        Color(0xFF09131C),
                        Color(0xFF05080B),
                        Color(0xFF05080B),
                      ]
                    : const <Color>[
                        Color(0xFFFFFFFF),
                        Color(0xFFF3F9FD),
                        Color(0xFFE8F4FB),
                        Color(0xFFDEF0FA),
                      ],
              ),
            ),
          ),

          // Four layered translucent glass planes gently settling inward
          IgnorePointer(
            child: AnimatedBuilder(
              animation: _sequence,
              builder: (context, _) {
                final drift = _reduceMotionActive
                    ? 1.0
                    : Curves.easeOutCubic.transform(
                        _interval(_sequence.value, 0.0, 0.78),
                      );
                return _GlassPlanesBackdrop(isDark: isDark, drift: drift);
              },
            ),
          ),

          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: UnstuckSpacing.pageMargin,
                vertical: UnstuckSpacing.gutterMd,
              ),
              child: Column(
                children: <Widget>[
                  // Top-right Replay & Light/Dark controls matching Stitch 08
                  if (widget.showThemeToggle || widget.showReplayButton)
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: <Widget>[
                        if (widget.showReplayButton) ...<Widget>[
                          _SplashReplayButton(
                            isDark: isDark,
                            onTap: _replay,
                          ),
                          const SizedBox(width: UnstuckSpacing.gutterXs),
                        ],
                        if (widget.showThemeToggle)
                          _SplashThemeToggle(
                            isDark: isDark,
                            onTap: widget.onToggleTheme,
                          ),
                      ],
                    )
                  else
                    const SizedBox(height: 36),

                  // Center animation stage
                  Expanded(
                    child: Center(
                      child: AnimatedBuilder(
                        animation: _sequence,
                        builder: (context, _) {
                          final t = _sequence.value;
                          final reduceMotion = _reduceMotionActive ||
                              (MediaQuery.maybeDisableAnimationsOf(context) ??
                                  false);

                          // Emblem smoothly unfolds from 0.48 -> 0.88
                          final emblemT = reduceMotion
                              ? 1.0
                              : _interval(t, 0.48, 0.88);
                          final emblemCurve =
                              Curves.easeOutCubic.transform(emblemT);
                          final emblemScale = 0.78 + (0.22 * emblemCurve);

                          // Wordmark & tagline settle after emblem
                          final wordmarkT = reduceMotion
                              ? 1.0
                              : Curves.easeOutCubic
                                  .transform(_interval(t, 0.60, 0.88));
                          final taglineT = reduceMotion
                              ? 1.0
                              : Curves.easeOutCubic
                                  .transform(_interval(t, 0.72, 0.96));

                          return Column(
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              SizedBox(
                                width: 300,
                                height: 240,
                                child: Stack(
                                  alignment: Alignment.center,
                                  clipBehavior: Clip.none,
                                  children: <Widget>[
                                    // Subtle ambient radial halo (208x208)
                                    Opacity(
                                      opacity: 0.25 + (0.75 * emblemCurve),
                                      child: Container(
                                        width: 208,
                                        height: 208,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          gradient: RadialGradient(
                                            colors: <Color>[
                                              haloColor,
                                              haloColor.withValues(alpha: 0.0),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),

                                    // 6 floating glass productivity icons converging
                                    if (!reduceMotion)
                                      for (final tile in _tiles)
                                        _ConvergingGlassTile(
                                          spec: tile,
                                          progress: t,
                                          isDark: isDark,
                                        ),

                                    // Center 112x112 3D frosted emblem card
                                    Opacity(
                                      opacity: emblemCurve,
                                      child: Transform.scale(
                                        scale: emblemScale,
                                        child: Transform.translate(
                                          offset: Offset(
                                            0,
                                            10 * (1 - emblemCurve),
                                          ),
                                          child: _UnstuckEmblemCard(
                                            isDark: isDark,
                                            partsProgress: emblemCurve,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: UnstuckSpacing.gutterSm),

                              // Wordmark: unstuck.
                              Opacity(
                                opacity: wordmarkT,
                                child: Transform.translate(
                                  offset: Offset(0, 8 * (1 - wordmarkT)),
                                  child: UnstuckWordmark(
                                    fontSize: 36,
                                    dotSize: 8,
                                    color: wordmarkColor,
                                  ),
                                ),
                              ),
                              const SizedBox(height: UnstuckSpacing.gutterXs + 2),

                              // Tagline: Get unstuck. Get moving.
                              Opacity(
                                opacity: taglineT,
                                child: Transform.translate(
                                  offset: Offset(0, 6 * (1 - taglineT)),
                                  child: Text(
                                    'Get unstuck. Get moving.',
                                    textAlign: TextAlign.center,
                                    style: UnstuckTypography.bodyLg(
                                      color: taglineColor,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          );
                        },
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  double _interval(double value, double start, double end) {
    if (value <= start) return 0;
    if (value >= end) return 1;
    return (value - start) / (end - start);
  }
}

class _FloatingTileSpec {
  const _FloatingTileSpec({
    required this.icon,
    required this.startOffset,
    required this.midOffset,
    required this.arcOffset,
    required this.startAngle,
    required this.delay,
  });

  final IconData icon;
  final Offset startOffset;
  final Offset midOffset;
  final Offset arcOffset;
  final double startAngle;
  final double delay;
}

class _ConvergingGlassTile extends StatelessWidget {
  const _ConvergingGlassTile({
    required this.spec,
    required this.progress,
    required this.isDark,
  });

  final _FloatingTileSpec spec;
  final double progress;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    // Normalize per-tile window so icons stagger in smoothly, hover visibly,
    // then sweep inward on curved arcs into the emblem.
    final end = (0.74 + (spec.delay * 0.65)).clamp(0.74, 0.90);
    final raw = ((progress - spec.delay) / (end - spec.delay)).clamp(0.0, 1.0);

    if (raw <= 0 || raw >= 1) {
      return const SizedBox.shrink();
    }

    // Opacity: gentle fade in (0..0.16), hold crisp (0.16..0.74), merge (0.74..1.0)
    final double opacity;
    if (raw < 0.16) {
      opacity = raw / 0.16;
    } else if (raw < 0.74) {
      opacity = 1.0;
    } else {
      opacity = 1.0 - ((raw - 0.74) / 0.26);
    }

    // Position: 3-stage smooth curve (float in -> arc inward -> converge to emblem)
    final Offset offset;
    final double scale;
    if (raw < 0.44) {
      final k = Curves.easeOutCubic.transform(raw / 0.44);
      offset = Offset.lerp(spec.startOffset, spec.midOffset, k)!;
      scale = 0.70 + (0.34 * k);
    } else if (raw < 0.76) {
      final k = Curves.easeInOutCubic.transform((raw - 0.44) / 0.32);
      offset = Offset.lerp(spec.midOffset, spec.arcOffset, k)!;
      scale = 1.04 - (0.38 * k);
    } else {
      final k = Curves.easeInCubic.transform((raw - 0.76) / 0.24);
      offset = Offset.lerp(spec.arcOffset, Offset.zero, k)!;
      scale = 0.66 - (0.48 * k);
    }

    final angle =
        spec.startAngle * (1 - raw) + (math.sin(raw * math.pi) * 0.08);

    return Opacity(
      opacity: opacity.clamp(0.0, 1.0),
      child: Transform.translate(
        offset: offset,
        child: Transform.rotate(
          angle: angle,
          child: Transform.scale(
            scale: scale,
            child: Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(13),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: isDark
                      ? const <Color>[Color(0xF51C3144), Color(0xFA0C1620)]
                      : const <Color>[Color(0xFFFFFFFF), Color(0xF0E6F3FA)],
                ),
                border: Border.all(
                  color: isDark
                      ? UnstuckColors.electricCyan.withValues(alpha: 0.42)
                      : UnstuckColors.pureWhite,
                  width: 1.2,
                ),
                boxShadow: <BoxShadow>[
                  BoxShadow(
                    color: isDark
                        ? Colors.black.withValues(alpha: 0.58)
                        : UnstuckColors.deepSlate.withValues(alpha: 0.18),
                    blurRadius: 18,
                    offset: const Offset(0, 8),
                    spreadRadius: -6,
                  ),
                  BoxShadow(
                    color: UnstuckColors.electricCyan.withValues(
                      alpha: isDark ? 0.20 : 0.12,
                    ),
                    blurRadius: 10,
                    offset: const Offset(0, 3),
                  ),
                ],
              ),
              child: Icon(
                spec.icon,
                size: 19,
                color: isDark
                    ? UnstuckColors.electricCyan
                    : UnstuckColors.cyanDeep,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _UnstuckEmblemCard extends StatelessWidget {
  const _UnstuckEmblemCard({
    required this.isDark,
    required this.partsProgress,
  });

  final bool isDark;
  final double partsProgress;

  @override
  Widget build(BuildContext context) {
    final leftColor =
        isDark ? UnstuckColors.pureWhite : UnstuckColors.deepSlate;

    return Container(
      width: 112,
      height: 112,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(28),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          stops: const <double>[0.0, 0.62, 1.0],
          colors: isDark
              ? const <Color>[
                  Color(0xEB1C3042),
                  Color(0xF50E1A24),
                  Color(0xFA070E14),
                ]
              : const <Color>[
                  Color(0xFAFFFFFF),
                  Color(0xE6EAF5FB),
                  Color(0xE0D6EFFB),
                ],
        ),
        border: Border.all(
          color: isDark
              ? UnstuckColors.electricCyan.withValues(alpha: 0.36)
              : UnstuckColors.pureWhite,
        ),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: isDark
                ? Colors.black.withValues(alpha: 0.68)
                : UnstuckColors.deepSlate.withValues(alpha: 0.18),
            blurRadius: 34,
            offset: const Offset(0, 18),
            spreadRadius: -12,
          ),
          BoxShadow(
            color: UnstuckColors.electricCyan.withValues(
              alpha: isDark ? 0.24 : 0.14,
            ),
            blurRadius: 22,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Stack(
        children: <Widget>[
          // Subtle diagonal glass specular highlight
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(28),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.center,
                  colors: <Color>[
                    (isDark
                            ? UnstuckColors.ribbonCyanSoft
                            : UnstuckColors.pureWhite)
                        .withValues(alpha: isDark ? 0.16 : 0.50),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),

          // 3-part geometric Unstuck emblem matching Stitch 08
          Center(
            child: SizedBox(
              width: 56,
              height: 56,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.center,
                children: <Widget>[
                  // Left vertical pillar
                  Transform.translate(
                    offset:
                        Offset(-5 * (1 - partsProgress), 4 * (1 - partsProgress)),
                    child: Container(
                      width: 22,
                      height: 44,
                      decoration: BoxDecoration(
                        color: leftColor,
                        borderRadius: BorderRadius.circular(8),
                      ),
                    ),
                  ),
                  const SizedBox(width: 5),
                  // Right stacked square + small dot
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Transform.translate(
                        offset: Offset(
                          5 * (1 - partsProgress),
                          -4 * (1 - partsProgress),
                        ),
                        child: Container(
                          width: 22,
                          height: 26,
                          decoration: BoxDecoration(
                            color: UnstuckColors.electricCyan,
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                      ),
                      const SizedBox(height: 5),
                      Container(
                        width: 11,
                        height: 11,
                        decoration: BoxDecoration(
                          color: UnstuckColors.electricCyan,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _GlassPlanesBackdrop extends StatelessWidget {
  const _GlassPlanesBackdrop({
    required this.isDark,
    required this.drift,
  });

  final bool isDark;
  final double drift;

  @override
  Widget build(BuildContext context) {
    final shift = 16 * (1 - drift);
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth;
        final h = constraints.maxHeight;

        return Stack(
          children: <Widget>[
            Positioned(
              top: -h * 0.12 - shift,
              left: -w * 0.34 - shift,
              child: _buildPlane(320, 340, -0.42, 0.72),
            ),
            Positioned(
              top: -h * 0.08 - shift,
              right: -w * 0.36 - shift,
              child: _buildPlane(310, 360, 0.48, 0.86),
            ),
            Positioned(
              bottom: -h * 0.13 - shift,
              left: -w * 0.28 - shift,
              child: _buildPlane(340, 330, 0.38, 0.82),
            ),
            Positioned(
              bottom: -h * 0.10 - shift,
              right: -w * 0.32 - shift,
              child: _buildPlane(290, 300, -0.44, 0.92),
            ),
          ],
        );
      },
    );
  }

  Widget _buildPlane(double width, double height, double angle, double opacity) {
    return Opacity(
      opacity: opacity,
      child: Transform.rotate(
        angle: angle,
        child: Container(
          width: width,
          height: height,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(112),
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: isDark
                  ? <Color>[
                      const Color(0x751A2E40),
                      const Color(0x520E1A24),
                      UnstuckColors.electricCyan.withValues(alpha: 0.08),
                    ]
                  : <Color>[
                      const Color(0x9EFFFFFF),
                      const Color(0x57EAF5FB),
                      UnstuckColors.ribbonCyanSoft.withValues(alpha: 0.14),
                    ],
            ),
            border: Border.all(
              color: isDark
                  ? UnstuckColors.ribbonCyanSoft.withValues(alpha: 0.16)
                  : UnstuckColors.pureWhite.withValues(alpha: 0.85),
            ),
          ),
        ),
      ),
    );
  }
}

class _SplashReplayButton extends StatelessWidget {
  const _SplashReplayButton({
    required this.isDark,
    required this.onTap,
  });

  final bool isDark;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: 'Replay splash animation',
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 36),
          padding: const EdgeInsets.symmetric(
            horizontal: UnstuckSpacing.gutterSm + 2,
            vertical: 6,
          ),
          decoration: BoxDecoration(
            color: isDark
                ? Colors.white.withValues(alpha: 0.08)
                : Colors.white.withValues(alpha: 0.88),
            borderRadius: UnstuckRadii.fullRadius,
            border: Border.all(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.16)
                  : UnstuckColors.slateBorder,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(
                Icons.replay_rounded,
                size: 16,
                color: isDark
                    ? UnstuckColors.pureWhite
                    : UnstuckColors.deepSlate,
              ),
              const SizedBox(width: 4),
              Text(
                'Replay',
                style: UnstuckTypography.labelSm(
                  color: isDark
                      ? UnstuckColors.pureWhite
                      : UnstuckColors.deepSlate,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SplashThemeToggle extends StatelessWidget {
  const _SplashThemeToggle({
    required this.isDark,
    required this.onTap,
  });

  final bool isDark;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: isDark ? 'Switch to light theme' : 'Switch to dark theme',
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: UnstuckMotion.stateChange,
          curve: UnstuckMotion.stateChangeCurve,
          constraints: const BoxConstraints(minHeight: 36),
          padding: const EdgeInsets.symmetric(
            horizontal: UnstuckSpacing.gutterMd,
            vertical: 6,
          ),
          decoration: BoxDecoration(
            color: isDark
                ? Colors.white.withValues(alpha: 0.09)
                : UnstuckColors.deepSlate,
            borderRadius: UnstuckRadii.fullRadius,
            border: Border.all(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.18)
                  : UnstuckColors.deepSlate,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(
                isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
                size: 16,
                color: UnstuckColors.pureWhite,
              ),
              const SizedBox(width: 6),
              Text(
                isDark ? 'Light' : 'Dark',
                style: UnstuckTypography.labelSm(
                  color: UnstuckColors.pureWhite,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
