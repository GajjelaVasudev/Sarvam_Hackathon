import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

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
/// 520 depth-sorted particles forming curved diagonal bands.
///
/// Uses continuous phase accumulation + smooth per-frame parameter lerping so
/// state transitions never jump, flash, or abruptly reset rotation.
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
  Ticker? _ticker;
  Duration? _lastElapsed;
  final ValueNotifier<int> _frame = ValueNotifier<int>(0);

  // Continuous accumulated phase prevents rotation jumps when rotSpeed changes.
  double _rotY = 0.4;
  double _time = 1.4;
  double _audio = 0.0;

  // Smoothly interpolated visual parameters
  late double _rotSpeed = _OrbStateParams.forState(widget.state).rotSpeed;
  late double _morphAmp = _OrbStateParams.forState(widget.state).morphAmp;
  late double _rippleFreq = _OrbStateParams.forState(widget.state).rippleFreq;
  late double _opacity = _OrbStateParams.forState(widget.state).opacity;
  late double _scale = _OrbStateParams.forState(widget.state).scale;
  late double _muteMix =
      (widget.state == OrbState.error || widget.state == OrbState.disabled)
          ? 1.0
          : 0.0;

  static final List<_SphereParticle> _particles = _generateParticles();

  static List<_SphereParticle> _generateParticles() {
    const count = 520;
    const goldenAngle = math.pi * (3.0 - 2.23606797749979);
    final list = <_SphereParticle>[];

    for (var i = 0; i < count; i++) {
      final y = 1.0 - (i / (count - 1)) * 2.0;
      final r = math.sqrt(math.max(0.0, 1.0 - y * y));
      final theta = goldenAngle * i;
      final bx = math.cos(theta) * r;
      final bz = math.sin(theta) * r;

      final band = (bx * 0.65 + y * 0.75 + bz * 0.25);
      final bandTone = (math.sin(band * 2.2) > 0.25) ? 1 : (i % 3);

      list.add(_SphereParticle(bx: bx, by: y, bz: bz, tone: bandTone));
    }
    return list;
  }

  @override
  void initState() {
    super.initState();
    _ticker = createTicker(_onTick);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduceMotion) {
      _ticker?.stop();
      final target = _OrbStateParams.forState(widget.state);
      _rotSpeed = target.rotSpeed;
      _morphAmp = target.morphAmp;
      _rippleFreq = target.rippleFreq;
      _opacity = target.opacity;
      _scale = target.scale;
      _muteMix =
          (widget.state == OrbState.error || widget.state == OrbState.disabled)
              ? 1.0
              : 0.0;
      _frame.value += 1;
    } else if (_ticker != null && !_ticker!.isActive) {
      _lastElapsed = null;
      _ticker!.start();
    }
  }

  void _onTick(Duration elapsed) {
    final dt = _lastElapsed == null
        ? 0.016
        : ((elapsed - _lastElapsed!).inMicroseconds / 1e6).clamp(0.0, 0.05);
    _lastElapsed = elapsed;

    final target = _OrbStateParams.forState(widget.state);
    final k = (1.0 - math.exp(-dt * 4.5)).clamp(0.0, 1.0);

    _rotSpeed += (target.rotSpeed - _rotSpeed) * k;
    _morphAmp += (target.morphAmp - _morphAmp) * k;
    _rippleFreq += (target.rippleFreq - _rippleFreq) * k;
    _opacity += (target.opacity - _opacity) * k;
    _scale += (target.scale - _scale) * k;

    final muteTarget =
        (widget.state == OrbState.error || widget.state == OrbState.disabled)
            ? 1.0
            : 0.0;
    _muteMix += (muteTarget - _muteMix) * k;

    final audioTarget = widget.audioLevel.clamp(0.0, 1.0);
    final audioK = audioTarget > _audio
        ? (1.0 - math.exp(-dt * 12.0))
        : (1.0 - math.exp(-dt * 5.0));
    _audio += (audioTarget - _audio) * audioK;

    _time += dt;
    _rotY += dt * _rotSpeed;
    _frame.value += 1;
  }

  @override
  void dispose() {
    _ticker?.dispose();
    _frame.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return RepaintBoundary(
      child: SizedBox(
        width: widget.size,
        height: widget.size,
        child: CustomPaint(
          painter: _ParticleSpherePainter(
            particles: _particles,
            repaint: _frame,
            snapshot: () => _OrbFrameSnapshot(
              time: _time,
              rotY: _rotY,
              audio: _audio,
              morphAmp: _morphAmp,
              rippleFreq: _rippleFreq,
              opacity: _opacity,
              scale: _scale,
              muteMix: _muteMix,
            ),
            isDark: isDark,
          ),
        ),
      ),
    );
  }
}

class _OrbFrameSnapshot {
  const _OrbFrameSnapshot({
    required this.time,
    required this.rotY,
    required this.audio,
    required this.morphAmp,
    required this.rippleFreq,
    required this.opacity,
    required this.scale,
    required this.muteMix,
  });

  final double time;
  final double rotY;
  final double audio;
  final double morphAmp;
  final double rippleFreq;
  final double opacity;
  final double scale;
  final double muteMix;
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
  final int tone;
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
            rotSpeed: 0.24,
            morphAmp: 0.055,
            rippleFreq: 2.2,
            opacity: 1.0,
            scale: 1.00,
          ),
        OrbState.connecting => const _OrbStateParams(
            rotSpeed: 0.44,
            morphAmp: 0.08,
            rippleFreq: 2.6,
            opacity: 0.96,
            scale: 0.98,
          ),
        OrbState.listening => const _OrbStateParams(
            rotSpeed: 0.50,
            morphAmp: 0.14,
            rippleFreq: 3.2,
            opacity: 1.0,
            scale: 1.05,
          ),
        OrbState.thinking => const _OrbStateParams(
            rotSpeed: 0.92,
            morphAmp: 0.09,
            rippleFreq: 3.8,
            opacity: 0.96,
            scale: 0.96,
          ),
        OrbState.speaking => const _OrbStateParams(
            rotSpeed: 0.62,
            morphAmp: 0.13,
            rippleFreq: 2.9,
            opacity: 1.0,
            scale: 1.03,
          ),
        OrbState.error => const _OrbStateParams(
            rotSpeed: 0.06,
            morphAmp: 0.025,
            rippleFreq: 1.5,
            opacity: 0.72,
            scale: 0.94,
          ),
        OrbState.disabled => const _OrbStateParams(
            rotSpeed: 0.0,
            morphAmp: 0.0,
            rippleFreq: 1.0,
            opacity: 0.40,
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
    required this.snapshot,
    required this.isDark,
  }) : super(repaint: repaint);

  final List<_SphereParticle> particles;
  final _OrbFrameSnapshot Function() snapshot;
  final bool isDark;

  final Paint _dotPaint = Paint()..style = PaintingStyle.fill;

  @override
  void paint(Canvas canvas, Size size) {
    final s = snapshot();
    final cx = size.width / 2;
    final cy = size.height / 2;
    final ampBoost = s.audio * 0.11;
    final baseR = (size.shortestSide * 0.355) * (s.scale + ampBoost * 0.22);

    // Subtle atmospheric radial halo
    final haloColor = Color.lerp(
      UnstuckColors.electricCyan.withValues(alpha: isDark ? 0.18 : 0.14),
      UnstuckColors.secondaryText.withValues(alpha: 0.10),
      s.muteMix,
    )!;
    final haloPaint = Paint()
      ..shader = RadialGradient(
        colors: <Color>[haloColor, haloColor.withValues(alpha: 0.0)],
      ).createShader(
        Rect.fromCircle(center: Offset(cx, cy), radius: baseR * 1.36),
      );
    canvas.drawCircle(Offset(cx, cy), baseR * 1.36, haloPaint);

    final rotX = math.sin(s.time * 0.38) * 0.26;
    final cosY = math.cos(s.rotY);
    final sinY = math.sin(s.rotY);
    final cosX = math.cos(rotX);
    final sinX = math.sin(rotX);

    final morph = s.morphAmp + ampBoost;
    final projected = <_ProjectedParticle>[];

    for (var i = 0; i < particles.length; i++) {
      final pt = particles[i];
      final wave = math.sin(pt.bx * s.rippleFreq + s.time * 1.4) *
              math.cos(pt.by * s.rippleFreq - s.time * 1.05) *
              morph +
          math.sin(pt.bz * 3.0 + s.time * 1.7) * (morph * 0.42);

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
      final dotR = (1.12 + depth * 1.72) * perspective;

      projected.add(_ProjectedParticle(sx, sy, depth, pt.tone, dotR));
    }

    projected.sort((a, b) => a.depth.compareTo(b.depth));

    for (var i = 0; i < projected.length; i++) {
      final q = projected[i];
      final alpha = ((0.20 + q.depth * 0.78) * s.opacity).clamp(0.0, 1.0);

      Color activeColor;
      if (q.tone == 0) {
        activeColor =
            (isDark ? const Color(0xFFD6E6F2) : UnstuckColors.deepSlate);
      } else if (q.tone == 1) {
        activeColor = UnstuckColors.electricCyan;
      } else {
        activeColor = q.depth > 0.68
            ? UnstuckColors.ribbonCyanSoft
            : (isDark ? const Color(0xFF4A718C) : UnstuckColors.pureBlack);
      }

      final mutedColor = q.tone == 0
          ? (isDark ? UnstuckColors.pureWhite : UnstuckColors.deepSlate)
          : UnstuckColors.mutedBlueGrey;

      _dotPaint.color = Color.lerp(activeColor, mutedColor, s.muteMix)!
          .withValues(alpha: alpha);
      canvas.drawCircle(Offset(q.sx, q.sy), q.radius, _dotPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _ParticleSpherePainter oldDelegate) =>
      oldDelegate.isDark != isDark;
}
