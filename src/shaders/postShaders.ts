import * as THREE from 'three';

/**
 * Mandatory NaN / Infinity Sanitizer executed strictly BEFORE UnrealBloomPass.
 * Prevents even a single corrupted HalfFloat pixel from cascading across the bloom mip pyramid into #FFFFFF.
 */
export const SanitizeNaNShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(6.0)), 1.0);
    }
  `,
};

/**
 * Exhaust thermal refractive heat-haze shimmer pass.
 */
export const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uStrength: { value: 0.0025 },
    uPlumeScreenPos: { value: new THREE.Vector2(0.72, 0.5) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uStrength;
    uniform vec2 uPlumeScreenPos;
    varying vec2 vUv;

    void main() {
      vec2 d = (vUv - uPlumeScreenPos) * vec2(1.0, 2.2);
      float mask = exp(-dot(d, d) * 14.0);
      float w1 = sin(vUv.y * 55.0 - uTime * 18.0 + vUv.x * 24.0);
      float w2 = cos(vUv.x * 42.0 - uTime * 24.0);
      vec2 offset = vec2(w1, w2) * clamp(uStrength, 0.0, 0.015) * mask;
      vec3 c = texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).rgb;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(6.0)), 1.0);
    }
  `,
};

/**
 * Safe Radial/Focal Bokeh Depth-of-Field post pass (no feedback-loop depth sampling required;
 * disabled by default and softly blurs outer frame when toggled ON by the user).
 */
export const BokehDofShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1440, 900) },
    uFocusDist: { value: 5.4 },
    uAperture: { value: 2.8 },
    uEnabled: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uFocusDist;
    uniform float uAperture;
    uniform float uEnabled;
    varying vec2 vUv;

    void main() {
      vec3 baseRgb = texture2D(tDiffuse, vUv).rgb;
      if (any(isnan(baseRgb)) || any(isinf(baseRgb))) baseRgb = vec3(0.0);
      baseRgb = clamp(baseRgb, vec3(0.0), vec3(6.0));
      if (uEnabled < 0.5) {
        gl_FragColor = vec4(baseRgb, 1.0);
        return;
      }

      vec2 centered = (vUv - 0.5) * vec2(1.15, 1.55);
      float edgeDist = length(centered);
      float fStop = max(1.2, uAperture);
      float coc = smoothstep(0.24, 0.85, edgeDist) * (4.2 / fStop);
      float radius = clamp(coc * 6.5, 0.0, 8.0);
      if (radius < 0.35) {
        gl_FragColor = vec4(baseRgb, 1.0);
        return;
      }

      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 acc = baseRgb;
      float weightSum = 1.0;

      const float GOLDEN = 2.39996323;
      for (int i = 1; i <= 12; i++) {
        float fi = float(i);
        float r = sqrt(max(0.0, fi / 12.0)) * radius;
        float theta = fi * GOLDEN;
        vec2 off = vec2(cos(theta), sin(theta)) * r * texel;
        vec3 s = texture2D(tDiffuse, clamp(vUv + off, 0.001, 0.999)).rgb;
        if (any(isnan(s)) || any(isinf(s))) s = baseRgb;
        s = clamp(s, vec3(0.0), vec3(6.0));
        float w = 1.0 + dot(s, vec3(0.2126, 0.7152, 0.0722)) * 0.25;
        acc += s * w;
        weightSum += w;
      }

      vec3 outCol = acc / max(1e-5, weightSum);
      if (any(isnan(outCol)) || any(isinf(outCol))) outCol = baseRgb;
      gl_FragColor = vec4(clamp(outCol, vec3(0.0), vec3(6.0)), 1.0);
    }
  `,
};

/**
 * FLIR Ironbow LWIR 8-14um Thermal Imaging post-processing pass.
 */
export const FlirThermalShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uEnabled: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uEnabled;
    varying vec2 vUv;

    vec3 ironbow(float t) {
      float tc = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.03, 0.02, 0.14);
      vec3 c1 = vec3(0.32, 0.05, 0.48);
      vec3 c2 = vec3(0.76, 0.14, 0.34);
      vec3 c3 = vec3(0.96, 0.52, 0.08);
      vec3 c4 = vec3(1.00, 0.96, 0.78);
      if (tc < 0.25) return mix(c0, c1, tc / 0.25);
      if (tc < 0.50) return mix(c1, c2, (tc - 0.25) / 0.25);
      if (tc < 0.75) return mix(c2, c3, (tc - 0.50) / 0.25);
      return mix(c3, c4, (tc - 0.75) / 0.25);
    }

    void main() {
      vec3 src = texture2D(tDiffuse, vUv).rgb;
      if (any(isnan(src)) || any(isinf(src))) src = vec3(0.0);
      src = clamp(src, vec3(0.0), vec3(6.0));
      if (uEnabled < 0.5) {
        gl_FragColor = vec4(src, 1.0);
        return;
      }
      float lum = clamp(dot(src, vec3(0.45, 0.42, 0.13)), 0.0, 1.0);
      float heat = pow(max(0.0, lum), 0.78);
      float scan = 0.97 + 0.03 * sin(vUv.y * 540.0);
      gl_FragColor = vec4(ironbow(heat) * scan, 1.0);
    }
  `,
};

/**
 * Subtle IMAX cinematic filmic grade + gentle vignette (always outputs opaque alpha = 1.0).
 */
export const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVignette: { value: 0.20 },
    uContrast: { value: 1.03 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      vec3 col = (c - 0.5) * uContrast + 0.5;
      vec2 d = vUv - 0.5;
      float vig = clamp(1.0 - dot(d, d) * uVignette * 2.1, 0.25, 1.0);
      col = clamp(max(col * vig, vec3(0.0)), vec3(0.0), vec3(6.0));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
