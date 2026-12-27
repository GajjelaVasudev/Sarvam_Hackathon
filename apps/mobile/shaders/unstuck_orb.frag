#include <flutter/runtime_effect.glsl>

uniform vec2 uSize;        // Widget size in logical pixels
uniform float uTime;       // Elapsed seconds
uniform float uAudio;      // Smoothed audio amplitude [0.0, 1.0]
uniform float uStateMode;  // 0:idle, 1:connect, 2:listen, 3:think, 4:speak, 5:error, 6:disabled
uniform float uIntensity;  // 1.0 normal, 0.45 disabled
uniform vec3 uColorFrom;   // Electric Cyan (#00B4F0)
uniform vec3 uColorTo;     // Ice Blue (#EAF5FB)

out vec4 fragColor;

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

  float breathe = 0.012 * sin(uTime * 1.4);
  float ripple = 0.0;
  if (uStateMode > 1.5 && uStateMode < 2.5) {
    ripple = (0.012 + 0.042 * uAudio) * sin(angle * 3.0 + uTime * 3.6)
           + (0.008 + 0.025 * uAudio) * cos(angle * 5.0 - uTime * 2.4);
  } else if (uStateMode > 3.5 && uStateMode < 4.5) {
    ripple = (0.010 + 0.036 * uAudio) * sin(angle * 2.0 - uTime * 3.0);
  }

  float radius = baseRadius + breathe + (uAudio * 0.028) + ripple;
  float dist = length(uv);

  float aura = smoothstep(radius + 0.14, radius - 0.02, dist);
  vec3 bgTint = uColorFrom * aura * (0.14 + 0.16 * uAudio) * uIntensity;

  if (dist > radius) {
    fragColor = vec4(bgTint, aura * 0.38 * uIntensity);
    return;
  }

  vec2 p = uv / radius;
  float z = sqrt(max(0.0, 1.0 - dot(p, p)));
  vec3 normal = normalize(vec3(p, z));
  float fresnel = pow(1.0 - z, 2.4);

  float swirl = (uStateMode > 2.5 && uStateMode < 3.5) ? uTime * 1.6 : uTime * 0.45;
  vec2 flowUv = p * 2.1 + vec2(cos(swirl), sin(swirl)) * 0.55;
  float fluid = fbm(flowUv + fbm(flowUv + uTime * 0.25));

  float coreTightness = (uStateMode > 2.5 && uStateMode < 3.5) ? 2.6 : 1.35;
  float coreGlow = exp(-dot(p, p) * coreTightness) * (0.55 + 0.45 * uAudio);

  vec3 deepSlate = vec3(0.055, 0.102, 0.141);
  vec3 pureWhite = vec3(1.0);

  vec3 glassColor = mix(uColorTo, uColorFrom, clamp(fluid * 0.85 + 0.15, 0.0, 1.0));
  glassColor = mix(glassColor, deepSlate, (1.0 - z) * 0.42);

  if (uStateMode > 4.5 && uStateMode < 5.5) {
    glassColor = mix(uColorTo, vec3(0.608, 0.686, 0.745), 0.72);
    coreGlow *= 0.25;
  }

  glassColor += uColorFrom * coreGlow * 0.65;
  vec3 lightDir = normalize(vec3(-0.45, -0.55, 0.70));
  float spec = pow(max(dot(normal, lightDir), 0.0), 26.0);
  glassColor += pureWhite * spec * 0.85;
  glassColor = mix(glassColor, pureWhite, fresnel * 0.55);

  float edgeAA = smoothstep(radius, radius - 0.008, dist);
  fragColor = vec4(glassColor, edgeAA * (0.94 * uIntensity));
}
