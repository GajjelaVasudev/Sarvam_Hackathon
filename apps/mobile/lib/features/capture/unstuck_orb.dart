import 'dart:ui' as ui;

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

/// GPU-native GLSL FragmentShader orb matching
/// `design/stitch/references/unstuckorb_flutter_glsl_architecture.md`.
/// Uses `RepaintBoundary` + `CustomPainter` with zero `setState()` per frame.
class UnstuckOrb extends StatefulWidget {
  const UnstuckOrb({
    super.key,
    this.state = OrbState.idle,
    this.size = 220,
    this.colorFrom = UnstuckColors.electricCyan,
    this.colorTo = UnstuckColors.iceBlue,
    this.audioLevel = 0.0,
  });

  final OrbState state;
  final double size;
  final Color colorFrom;
  final Color colorTo;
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

  ui.FragmentShader? _shader;
  final ValueNotifier<double> _smoothedAudio = ValueNotifier<double>(0.0);
  bool _shaderFailed = false;

  @override
  void initState() {
    super.initState();
    _loadShader();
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

  Future<void> _loadShader() async {
    try {
      final program =
          await ui.FragmentProgram.fromAsset('shaders/unstuck_orb.frag');
      if (!mounted) return;
      setState(() => _shader = program.fragmentShader());
    } catch (_) {
      if (mounted) setState(() => _shaderFailed = true);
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
    _shader?.dispose();
    super.dispose();
  }

  double _modeIndex(OrbState state) => switch (state) {
        OrbState.idle => 0.0,
        OrbState.connecting => 1.0,
        OrbState.listening => 2.0,
        OrbState.thinking => 3.0,
        OrbState.speaking => 4.0,
        OrbState.error => 5.0,
        OrbState.disabled => 6.0,
      };

  @override
  Widget build(BuildContext context) {
    final shader = _shader;
    final intensity = widget.state == OrbState.disabled ? 0.45 : 1.0;

    return RepaintBoundary(
      child: SizedBox(
        width: widget.size,
        height: widget.size,
        child: shader != null && !_shaderFailed
            ? CustomPaint(
                painter: _OrbShaderPainter(
                  shader: shader,
                  repaint: Listenable.merge(
                    <Listenable>[_controller, _smoothedAudio],
                  ),
                  timeSource: () => _controller.value * 60.0,
                  audioSource: () => _smoothedAudio.value,
                  stateMode: _modeIndex(widget.state),
                  intensity: intensity,
                  colorFrom: widget.colorFrom,
                  colorTo: widget.colorTo,
                ),
              )
            : _FallbackOrbPaint(
                state: widget.state,
                colorFrom: widget.colorFrom,
                colorTo: widget.colorTo,
                intensity: intensity,
              ),
      ),
    );
  }
}

class _OrbShaderPainter extends CustomPainter {
  _OrbShaderPainter({
    required this.shader,
    required Listenable repaint,
    required this.timeSource,
    required this.audioSource,
    required this.stateMode,
    required this.intensity,
    required this.colorFrom,
    required this.colorTo,
  }) : super(repaint: repaint);

  final ui.FragmentShader shader;
  final double Function() timeSource;
  final double Function() audioSource;
  final double stateMode;
  final double intensity;
  final Color colorFrom;
  final Color colorTo;

  @override
  void paint(Canvas canvas, Size size) {
    shader
      ..setFloat(0, size.width)
      ..setFloat(1, size.height)
      ..setFloat(2, timeSource())
      ..setFloat(3, audioSource())
      ..setFloat(4, stateMode)
      ..setFloat(5, intensity)
      ..setFloat(6, colorFrom.r)
      ..setFloat(7, colorFrom.g)
      ..setFloat(8, colorFrom.b)
      ..setFloat(9, colorTo.r)
      ..setFloat(10, colorTo.g)
      ..setFloat(11, colorTo.b);

    canvas.drawRect(
      Offset.zero & size,
      Paint()..shader = shader,
    );
  }

  @override
  bool shouldRepaint(covariant _OrbShaderPainter oldDelegate) =>
      oldDelegate.stateMode != stateMode ||
      oldDelegate.intensity != intensity ||
      oldDelegate.colorFrom != colorFrom ||
      oldDelegate.colorTo != colorTo;
}

class _FallbackOrbPaint extends StatelessWidget {
  const _FallbackOrbPaint({
    required this.state,
    required this.colorFrom,
    required this.colorTo,
    required this.intensity,
  });

  final OrbState state;
  final Color colorFrom;
  final Color colorTo;
  final double intensity;

  @override
  Widget build(BuildContext context) {
    final baseColor =
        state == OrbState.error ? UnstuckColors.mutedBlueGrey : colorFrom;

    return Center(
      child: Opacity(
        opacity: intensity,
        child: Container(
          width: 158,
          height: 158,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: RadialGradient(
              center: const Alignment(-0.3, -0.35),
              colors: <Color>[
                UnstuckColors.pureWhite,
                colorTo,
                baseColor.withValues(alpha: 0.85),
                UnstuckColors.deepSlate.withValues(alpha: 0.55),
              ],
            ),
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: baseColor.withValues(alpha: 0.28),
                blurRadius: 32,
                spreadRadius: 4,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
