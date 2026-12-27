import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme/unstuck_colors.dart';

enum OrbState {
  idle,
  connecting,
  listening,
  thinking,
  speaking,
  error,
  disabled,
}

/// Canonical Screen 02 3D Fibonacci particle-sphere orb.
/// Reproduces `design/stitch/screens/02_voice_text_capture/code.html` with
/// 520 depth-sorted particles in Deep Slate, Electric Cyan, Soft Cyan, and
/// Pure Black forming curved diagonal bands across a 3D spherical surface.
///
/// Belongs exclusively to Screen 02: Voice & Text Capture.
class UnstuckOrb extends StatefulWidget {
  const UnstuckOrb({
    super.key,
    this.state = OrbState.idle,
    this.size = 236,
    this.audioLevel = 0.0,
  });

  final OrbState state;
  final double size;
  final double audioLevel;

  @override
  State<UnstuckOrb> createState() => _UnstuckOrbState();
}

class _UnstuckOrbState extends State<UnstuckOrb>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 60),
  );

  final ValueNotifier<double> _smoothedAudio = ValueNotifier<double>(0.0);

  // Precomputed once: 520 Fibonacci-sphere particles with slight diagonal band clustering.
  static final List<_SphereParticle> _particles = _generateParticles();

  static List<_SphereParticle> _generateParticles() {
    const count = 520;
    const goldenAngle = math.pi * (3.0 - 2.23606797749979); // pi * (3 - sqrt(5))
    final list = <_SphereParticle>[];

    for (var i = 0; i < count; i++) {
      final y = 1.0 - (i / (count - 1)) * 2.0;
      final r = math.sqrt(math.max(0.0, 1.0 - y * y));
      final theta = goldenAngle * i;
      final bx = math.cos(theta) * r;
      final bz = math.sin(theta) * r;

      // Subtle diagonal band phase so the cyan/slate particles read as curved ribbons
      final band = (bx * 0.65 + y * 0.75 + bz * 0.25);
      final bandTone = ((band * 2.2).sin() > 0.25) ? 1 : (i % 3);

      list.add(
        _SphereParticle(
          bx: bx,
          by: y,
          bz: bz,
          tone: bandTone,
        ),
      );
    }
    return list;
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduceMotion) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void didUpdateWidget(covariant UnstuckOrb oldWidget) {
    super.didUpdateWidget(oldWidget);
    final target = widget.audioLevel.clamp(0.0, 1.0);
    final alpha = target > _smoothedAudio.value ? 0.35 : 0.16;
    _smoothedAudio.value =
        (_smoothedAudio.value + (target - _smoothedAudio.value) * alpha)
            .clamp(0.0, 1.0);
  }

  @override
  void dispose() {
    _controller.dispose();
    _smoothedAudio.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final params = _OrbStateParams.forState(widget.state);

    return RepaintBoundary(
      child: SizedBox(
        width: widget.size,
        height: widget.size,
        child: CustomPaint(
          painter: _ParticleSpherePainter(
            particles: _particles,
            repaint: Listenable.merge(
              <Listenable>[_controller, _smoothedAudio],
            ),
            timeSource: () => 1.4 + (_controller.value * 60.0),
            audioSource: () => _smoothedAudio.value,
            state: widget.state,
            params: params,
            isDark: isDark,
          ),
        ),
      ),
    );
  }
}

extension on double {
  double sin() => math.sin(this);
}

class _SphereParticle {
  const _SphereParticle({
    required this.bx,
    required this.by,
    required this.bz,
    required this.tone,
  });

  final double bx;
  final double by;
  final double bz;
  final int tone; // 0: deep-slate/black, 1: electric-cyan, 2: soft-cyan / slate
}

class _OrbStateParams {
  const _OrbStateParams({
    required this.rotSpeed,
    required this.morphAmp,
    required this.rippleFreq,
    required this.opacity,
    required this.scale,
  });

  final double rotSpeed;
  final double morphAmp;
  final double rippleFreq;
  final double opacity;
  final double scale;

  static _OrbStateParams forState(OrbState state) => switch (state) {
        OrbState.idle => const _OrbStateParams(
            rotSpeed: 0.28,
            morphAmp: 0.06,
            rippleFreq: 2.2,
            opacity: 1.0,
            scale: 1.00,
          ),
        OrbState.connecting => const _OrbStateParams(
            rotSpeed: 0.48,
            morphAmp: 0.09,
            rippleFreq: 2.8,
            opacity: 0.96,
            scale: 0.98,
          ),
        OrbState.listening => const _OrbStateParams(
            rotSpeed: 0.55,
            morphAmp: 0.16,
            rippleFreq: 3.4,
            opacity: 1.0,
            scale: 1.05,
          ),
        OrbState.thinking => const _OrbStateParams(
            rotSpeed: 1.05,
            morphAmp: 0.10,
            rippleFreq: 4.2,
            opacity: 0.96,
            scale: 0.95,
          ),
        OrbState.speaking => const _OrbStateParams(
            rotSpeed: 0.68,
            morphAmp: 0.15,
            rippleFreq: 3.0,
            opacity: 1.0,
            scale: 1.03,
          ),
        OrbState.error => const _OrbStateParams(
            rotSpeed: 0.06,
            morphAmp: 0.03,
            rippleFreq: 1.5,
            opacity: 0.72,
            scale: 0.94,
          ),
        OrbState.disabled => const _OrbStateParams(
            rotSpeed: 0.0,
            morphAmp: 0.0,
            rippleFreq: 1.0,
            opacity: 0.36,
            scale: 0.90,
          ),
      };
}

class _ProjectedParticle {
  _ProjectedParticle(this.sx, this.sy, this.depth, this.tone, this.radius);

  final double sx;
  final double sy;
  final double depth;
  final int tone;
  final double radius;
}

class _ParticleSpherePainter extends CustomPainter {
  _ParticleSpherePainter({
    required this.particles,
    required Listenable repaint,
    required this.timeSource,
    required this.audioSource,
    required this.state,
    required this.params,
    required this.isDark,
  }) : super(repaint: repaint);

  final List<_SphereParticle> particles;
  final double Function() timeSource;
  final double Function() audioSource;
  final OrbState state;
  final _OrbStateParams params;
  final bool isDark;

  final Paint _dotPaint = Paint()..style = PaintingStyle.fill;

  @override
  void paint(Canvas canvas, Size size) {
    final cx = size.width / 2;
    final cy = size.height / 2;
    final time = timeSource();
    final audio = audioSource();
    final ampBoost =
        (state == OrbState.listening || state == OrbState.speaking)
            ? audio * 0.12
            : 0.0;
    final baseR = (size.shortestSide * 0.355) * (params.scale + ampBoost * 0.25);

    // Subtle outer ambient halo (no dark backing box)
    final haloColor = state == OrbState.error
        ? UnstuckColors.secondaryText.withValues(alpha: 0.12)
        : UnstuckColors.electricCyan.withValues(alpha: isDark ? 0.18 : 0.14);
    final haloPaint = Paint()
      ..shader = RadialGradient(
        colors: <Color>[
          haloColor,
          haloColor.withValues(alpha: 0.0),
        ],
      ).createShader(
        Rect.fromCircle(center: Offset(cx, cy), radius: baseR * 1.32),
      );
    canvas.drawCircle(Offset(cx, cy), baseR * 1.32, haloPaint);

    final rotY = time * params.rotSpeed;
    final rotX = math.sin(time * 0.45) * 0.28;
    final cosY = math.cos(rotY);
    final sinY = math.sin(rotY);
    final cosX = math.cos(rotX);
    final sinX = math.sin(rotX);

    final morph = params.morphAmp + ampBoost;
    final projected = List<_ProjectedParticle>.empty(growable: true);

    for (var i = 0; i < particles.length; i++) {
      final pt = particles[i];
      final wave = math.sin(pt.bx * params.rippleFreq + time * 1.6) *
              math.cos(pt.by * params.rippleFreq - time * 1.2) *
              morph +
          math.sin(pt.bz * 3.0 + time * 1.9) * (morph * 0.45);

      final rad = baseR * (1.0 + wave);
      final px = pt.bx * rad;
      final py = pt.by * rad;
      final pz = pt.bz * rad;

      final x1 = px * cosY - pz * sinY;
      final z1 = pz * cosY + px * sinY;
      final y2 = py * cosX - z1 * sinX;
      final z2 = z1 * cosX + py * sinX;

      final perspective = 320.0 / (320.0 - z2);
      final sx = cx + x1 * perspective;
      final sy = cy + y2 * perspective;
      final depth = ((z2 + baseR) / (2.0 * baseR)).clamp(0.0, 1.0);
      final dotR = (1.15 + depth * 1.75) * perspective;

      projected.add(_ProjectedParticle(sx, sy, depth, pt.tone, dotR));
    }

    projected.sort((a, b) => a.depth.compareTo(b.depth));

    final isMutedState =
        state == OrbState.error || state == OrbState.disabled;

    for (var i = 0; i < projected.length; i++) {
      final q = projected[i];
      final alpha = ((0.20 + q.depth * 0.78) * params.opacity).clamp(0.0, 1.0);

      if (isMutedState) {
        _dotPaint.color = q.tone == 0
            ? (isDark ? UnstuckColors.pureWhite : UnstuckColors.deepSlate)
                .withValues(alpha: alpha * 0.65)
            : UnstuckColors.mutedBlueGrey.withValues(alpha: alpha);
      } else if (q.tone == 0) {
        _dotPaint.color =
            (isDark ? const Color(0xFFD6E6F2) : UnstuckColors.deepSlate)
                .withValues(alpha: alpha);
      } else if (q.tone == 1) {
        _dotPaint.color =
            UnstuckColors.electricCyan.withValues(alpha: alpha);
      } else {
        _dotPaint.color = q.depth > 0.68
            ? UnstuckColors.ribbonCyanSoft.withValues(alpha: alpha * 0.88)
            : (isDark ? const Color(0xFF4A718C) : UnstuckColors.pureBlack)
                .withValues(alpha: alpha * 0.92);
      }

      canvas.drawCircle(Offset(q.sx, q.sy), q.radius, _dotPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _ParticleSpherePainter oldDelegate) =>
      oldDelegate.state != state ||
      oldDelegate.isDark != isDark ||
      oldDelegate.params.rotSpeed != params.rotSpeed;
}
