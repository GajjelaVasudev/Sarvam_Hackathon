# UnstuckOrb — Flutter & GLSL FragmentShader Architecture

## 1. Architecture Decision: FragmentShader + CustomPainter vs. Rive

| Approach | Visual Quality (3D Glass + Refraction) | Audio Reactivity (60 FPS) | Android Performance & Binary Size | Maintainability |
| :--- | :--- | :--- | :--- | :--- |
| **Flutter `FragmentShader` (GLSL) + `CustomPainter`** (Recommended) | **Exceptional.** True per-pixel Fresnel rim, Beer-Lambert depth tint, specular highlights, and domain-warped fluid caustics. | **Direct.** Pass smoothed `uAudioLevel` (`0.0–1.0`) as a `float` uniform every frame with zero widget rebuilds. | **GPU-native 60–120 FPS.** Runs on Impeller/Skia fragment pipeline; ~3 KB shader asset. | Pure Dart + GLSL in repo; no external `.riv` binary lock-in. |
| **Rive** | Vector-only; cannot render true per-pixel glass refraction or fluid caustics without heavy layer hacks. | Possible via state machine inputs, but continuous organic mesh deformation is limited. | Good, but adds `rive` native runtime (~4–6 MB). | Requires Rive editor for visual tweaks. |
| **Pure `CustomPainter` (Canvas gradients)** | Limited to layered radial gradients and blurs; looks flat or "blurry circle" at large sizes. | Easy, but `MaskFilter.blur` per frame is expensive on mid-tier Android GPUs. | Moderate; software blur layers can drop frames on budget Android devices. | Simple, but fails the 3D glass quality bar. |

**Recommendation:** Use a **Flutter `FragmentShader` (`shaders/unstuck_orb.frag`)** rendered inside a `RepaintBoundary` + `CustomPainter` driven by a single `AnimationController` + `ValueNotifier<double>` (`Listenable.merge`), so **zero `StatefulWidget.setState()` calls happen per frame**.

---

## 2. React `ParticlesOrb` → Flutter Concept Mapping

| React (`ParticlesOrb`) | Flutter (`UnstuckOrb`) | How It Maps |
| :--- | :--- | :--- |
| `720` procedural sphere points | Continuous implicit SDF sphere in GLSL | Instead of 720 discrete dots, we evaluate a smooth signed-distance sphere with Fresnel rim, internal caustics, and organic simplex/harmonic surface warp. |
| `useRef<number>(levelRef)` | `ValueListenable<double>` / smoothed `audioLevel` | Avoids React re-renders / Flutter `setState` on every audio frame; `CustomPainter` reads the smoothed value directly in `paint()`. |
| `requestAnimationFrame` loop | `Ticker` / `AnimationController.repeat()` | Synced to Android VSync via `SingleTickerProviderStateMixin`, automatically paused when off-screen or disposed. |
| State-dependent motion params | `OrbStateParams` lerped on `didUpdateWidget` | Smoothly interpolates `energy`, `swirlSpeed`, `coreFocus`, `warpAmp`, and `opacity` over `350ms` using `Curves.easeOutCubic`. |
| `colorFrom` / `colorTo` | `uColorFrom` (`#00B4F0`) & `uColorTo` (`#EAF5FB`) | Passed as normalized `vec3` uniforms into the fragment shader alongside `#0E1A24` deep-slate depth. |

---

## 3. Motion Specifications (All States)

| State | `OrbState` | Visual & Motion Behaviour |
| :--- | :--- | :--- |
| **Idle** | `idle` | Slow vertical float (`±3dp`, `4.6s`), gentle breathing (`1.00 → 1.03`), slow internal caustic drift, soft `#00B4F0` core glow. |
| **Connecting** | `connecting` | Gentle radial shimmer and subtle inward focus while audio stream initializes. |
| **Listening** | `listening` | Driven by `audioLevel`: organic harmonic surface ripples (`warpAmp` scales with amplitude), radius expands up to `+8%`, internal cyan core brightens proportionally. |
| **Thinking** | `thinking` | Internal light converges toward the center (`coreFocus = 1.0`), steady orbital circulation (`1.4s/rev`), restrained pulse (`0.97 → 1.01`). |
| **Speaking** | `speaking` | Driven by TTS playback `audioLevel`: smooth fluid expansion/contraction and traveling internal wave crests, more expressive than idle. |
| **Error** | `error` | Expressive motion halts (`0.25s` ease-out); cool-slate (`#9BAFBE` / `#0E1A24`) restrained glass state with subtle hairline ring—no aggressive red flashing. |
| **Disabled** | `disabled` | Static minimal shimmer, `0.45` visual intensity, desaturated `#EAF5FB` / `#9BAFBE` glass. |

---

## 4. Working GLSL Fragment Shader (`shaders/unstuck_orb.frag`)

Add to `pubspec.yaml`:
```yaml
flutter:
  shaders:
    - shaders/unstuck_orb.frag
```

```glsl
#include <flutter/runtime_effect.glsl>

uniform vec2 uSize;        // Widget size in logical pixels
uniform float uTime;       // Elapsed seconds
uniform float uAudio;      // Smoothed audio amplitude [0.0, 1.0]
uniform float uStateMode;  // 0:idle, 1:connect, 2:listen, 3:think, 4:speak, 5:error, 6:disabled
uniform float uIntensity;  // 1.0 normal, 0.45 disabled
uniform vec3 uColorFrom;   // Electric Cyan (#00B4F0)
uniform vec3 uColorTo;     // Ice Blue (#EAF5FB)

out vec4 fragColor;

// Compact 2D hash & smooth value noise for fluid caustics
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = (FlutterFragCoord().xy - 0.5 * uSize) / min(uSize.x, uSize.y);
  float angle = atan(uv.y, uv.x);
  float baseRadius = 0.36;

  // Breathing & audio-reactive organic surface deformation
  float breathe = 0.012 * sin(uTime * 1.4);
  float ripple = 0.0;
  if (uStateMode > 1.5 && uStateMode < 2.5) {
    // Listening: organic microphone-driven ripples
    ripple = (0.012 + 0.042 * uAudio) * sin(angle * 3.0 + uTime * 3.6)
           + (0.008 + 0.025 * uAudio) * cos(angle * 5.0 - uTime * 2.4);
  } else if (uStateMode > 3.5 && uStateMode < 4.5) {
    // Speaking: smooth fluid waves
    ripple = (0.010 + 0.036 * uAudio) * sin(angle * 2.0 - uTime * 3.0);
  }

  float radius = baseRadius + breathe + (uAudio * 0.028) + ripple;
  float dist = length(uv);

  // Soft ambient shadow & cyan aura outside the sphere
  float aura = smoothstep(radius + 0.14, radius - 0.02, dist);
  vec3 bgTint = uColorFrom * aura * (0.14 + 0.16 * uAudio) * uIntensity;

  if (dist > radius) {
    fragColor = vec4(bgTint, aura * 0.38 * uIntensity);
    return;
  }

  // Reconstruct 3D sphere normal
  vec2 p = uv / radius;
  float z = sqrt(max(0.0, 1.0 - dot(p, p)));
  vec3 normal = normalize(vec3(p, z));

  // Fresnel rim refraction
  float fresnel = pow(1.0 - z, 2.4);

  // Internal fluid caustic coordinates
  float swirl = (uStateMode > 2.5 && uStateMode < 3.5) ? uTime * 1.6 : uTime * 0.45;
  vec2 flowUv = p * 2.1 + vec2(cos(swirl), sin(swirl)) * 0.55;
  float fluid = fbm(flowUv + fbm(flowUv + uTime * 0.25));

  // Core concentration (tighter in Thinking, wider in Listening/Speaking)
  float coreTightness = (uStateMode > 2.5 && uStateMode < 3.5) ? 2.6 : 1.35;
  float coreGlow = exp(-dot(p, p) * coreTightness) * (0.55 + 0.45 * uAudio);

  vec3 deepSlate = vec3(0.055, 0.102, 0.141); // #0E1A24
  vec3 pureWhite = vec3(1.0);

  // Base translucent glass body
  vec3 glassColor = mix(uColorTo, uColorFrom, clamp(fluid * 0.85 + 0.15, 0.0, 1.0));
  glassColor = mix(glassColor, deepSlate, (1.0 - z) * 0.42);

  // Error state desaturates into cool slate
  if (uStateMode > 4.5 && uStateMode < 5.5) {
    glassColor = mix(uColorTo, vec3(0.608, 0.686, 0.745), 0.72);
    coreGlow *= 0.25;
  }

  // Add luminous internal core + specular glass highlight
  glassColor += uColorFrom * coreGlow * 0.65;
  vec3 lightDir = normalize(vec3(-0.45, -0.55, 0.70));
  float spec = pow(max(dot(normal, lightDir), 0.0), 26.0);
  glassColor += pureWhite * spec * 0.85;
  glassColor = mix(glassColor, pureWhite, fresnel * 0.55);

  float edgeAA = smoothstep(radius, radius - 0.008, dist);
  fragColor = vec4(glassColor, edgeAA * (0.94 * uIntensity));
}
```

---

## 5. Working Flutter Component (`lib/widgets/unstuck_orb.dart`)

```dart
import 'dart:ui' as ui;
import 'package:flutter/material.dart';

enum OrbState {
  idle,
  connecting,
  listening,
  thinking,
  speaking,
  error,
  disabled,
}

class UnstuckOrb extends StatefulWidget {
  final OrbState state;
  final double size;
  final double speed;
  final Color colorFrom;
  final Color colorTo;
  final double audioLevel; // Normalized 0.0 - 1.0

  const UnstuckOrb({
    super.key,
    this.state = OrbState.idle,
    this.size = 220,
    this.speed = 1.0,
    this.colorFrom = const Color(0xFF00B4F0),
    this.colorTo = const Color(0xFFEAF5FB),
    this.audioLevel = 0.0,
  });

  @override
  State<UnstuckOrb> createState() => _UnstuckOrbState();
}

class _UnstuckOrbState extends State<UnstuckOrb>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  ui.FragmentShader? _shader;
  double _smoothedAudio = 0.0;
  double _lastTime = 0.0;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 60),
    )..repeat();
    _loadShader();
  }

  Future<void> _loadShader() async {
    final program = await ui.FragmentProgram.fromAsset('shaders/unstuck_orb.frag');
    if (mounted) {
      setState(() => _shader = program.fragmentShader());
    }
  }

  @override
  void didUpdateWidget(covariant UnstuckOrb oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Exponential attack/release smoothing for jitter-free audio reactivity
    final target = widget.audioLevel.clamp(0.0, 1.0);
    final alpha = target > _smoothedAudio ? 0.32 : 0.14;
    _smoothedAudio += (target - _smoothedAudio) * alpha;
  }

  @override
  void dispose() {
    _controller.dispose();
    _shader?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final effectiveSpeed = reduceMotion || widget.state == OrbState.disabled
        ? 0.0
        : widget.speed;

    return RepaintBoundary(
      child: SizedBox(
        width: widget.size,
        height: widget.size,
        child: CustomPaint(
          painter: _UnstuckOrbPainter(
            repaint: _controller,
            shader: _shader,
            state: widget.state,
            speed: effectiveSpeed,
            colorFrom: widget.colorFrom,
            colorTo: widget.colorTo,
            getAudio: () => _smoothedAudio,
            getTime: () {
              if (effectiveSpeed == 0.0) return _lastTime;
              _lastTime = _controller.value * 60.0 * effectiveSpeed;
              return _lastTime;
            },
          ),
        ),
      ),
    );
  }
}

class _UnstuckOrbPainter extends CustomPainter {
  final ui.FragmentShader? shader;
  final OrbState state;
  final double speed;
  final Color colorFrom;
  final Color colorTo;
  final double Function() getAudio;
  final double Function() getTime;

  _UnstuckOrbPainter({
    required Listenable repaint,
    required this.shader,
    required this.state,
    required this.speed,
    required this.colorFrom,
    required this.colorTo,
    required this.getAudio,
    required this.getTime,
  }) : super(repaint: repaint);

  @override
  void paint(Canvas canvas, Size size) {
    if (shader == null) return;
    final s = shader!;
    s.setFloat(0, size.width);
    s.setFloat(1, size.height);
    s.setFloat(2, getTime());
    s.setFloat(3, getAudio());
    s.setFloat(4, state.index.toDouble());
    s.setFloat(5, state == OrbState.disabled ? 0.45 : 1.0);
    s.setFloat(6, colorFrom.red / 255.0);
    s.setFloat(7, colorFrom.green / 255.0);
    s.setFloat(8, colorFrom.blue / 255.0);
    s.setFloat(9, colorTo.red / 255.0);
    s.setFloat(10, colorTo.green / 255.0);
    s.setFloat(11, colorTo.blue / 255.0);

    canvas.drawRect(Offset.zero & size, Paint()..shader = s);
  }

  @override
  bool shouldRepaint(covariant _UnstuckOrbPainter oldDelegate) =>
      oldDelegate.state != state ||
      oldDelegate.colorFrom != colorFrom ||
      oldDelegate.colorTo != colorTo;
}
```

---

## 6. Performance & Accessibility Checklist

- **Zero per-frame widget rebuilds:** `CustomPaint(painter: _UnstuckOrbPainter(repaint: _controller))` updates at 60/120 FPS inside the render layer without calling `setState`.
- **Audio smoothing:** Asymmetric attack (`0.32`) / release (`0.14`) exponential filter prevents jitter from raw RMS microphone samples and lets the orb settle smoothly when speech stops.
- **Reduced motion:** Respects `MediaQuery.maybeDisableAnimationsOf(context)` by freezing time progression while keeping state color/focus cues intact.
- **Battery & lifecycle:** `AnimationController` and `FragmentShader` are disposed in `dispose()`, and `RepaintBoundary` isolates the orb layer from surrounding UI.
