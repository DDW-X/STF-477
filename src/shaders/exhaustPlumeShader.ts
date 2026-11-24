import * as THREE from 'three';

export interface ExhaustPlumeRig {
  mesh: THREE.Mesh;
  material: THREE.RawShaderMaterial;
  update: (params: {
    time: number;
    combIntensity: number;
    throttle: number;
    m8: number;
    irisOpen: number;
    afterburnerAmt: number;
    afterburnerZone: number;
    hotStartTorch: number;
    phi: number;
    camera: THREE.PerspectiveCamera;
    steps: number;
  }) => void;
  dispose: () => void;
}

const VERT = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;
precision highp sampler3D;

uniform sampler3D uNoise3D;
uniform vec3 uCamPos;
uniform mat4 uInvModelMatrix;

uniform float uTime;
uniform float uCombIntensity;
uniform float uThrottle;
uniform float uM8;
uniform float uIrisOpen;
uniform float uAfterburnerAmt;
uniform float uHotStartTorch;
uniform float uPhi;
uniform float uSteps;

in vec3 vWorldPos;
out vec4 fragColor;

float getNozzleR(float x, float irisOpen) {
  float tilt = mix(-0.18, 0.14, clamp(irisOpen, 0.0, 1.0));
  return 0.468 + max(0.0, x - 2.48) * sin(tilt);
}

vec2 intersectCylinderX(vec3 ro, vec3 rd, float xMin, float xMax, float R) {
  float a = rd.y * rd.y + rd.z * rd.z;
  float b = 2.0 * (ro.y * rd.y + ro.z * rd.z);
  float c = ro.y * ro.y + ro.z * ro.z - R * R;
  float disc = b * b - 4.0 * a * c;
  if (disc < 0.0) return vec2(1e9, -1e9);
  float sq = sqrt(max(0.0, disc));
  float denomA = max(1e-5, 2.0 * a);
  float t0 = (-b - sq) / denomA;
  float t1 = (-b + sq) / denomA;
  float rdx = abs(rd.x) < 1e-5 ? (rd.x < 0.0 ? -1e-5 : 1e-5) : rd.x;
  float tx0 = (xMin - ro.x) / rdx;
  float tx1 = (xMax - ro.x) / rdx;
  return vec2(max(max(t0, min(tx0, tx1)), 0.0), min(t1, max(tx0, tx1)));
}

void main() {
  float power = clamp(uCombIntensity * (0.35 + 0.65 * uThrottle) + uAfterburnerAmt * 0.95 + uHotStartTorch * 0.8, 0.0, 2.2);
  if (power < 0.03) discard;

  vec3 ro = (uInvModelMatrix * vec4(uCamPos, 1.0)).xyz;
  vec3 rdW = normalize(vWorldPos - uCamPos + vec3(1e-6));
  vec3 rd = normalize((uInvModelMatrix * vec4(rdW, 0.0)).xyz + vec3(1e-6));

  // Spans inside augmentor spraybar/V-gutter zone (X=2.32) seamlessly out through supersonic plume (X=7.2)
  vec2 hit = intersectCylinderX(ro, rd, 2.32, 7.20, 0.68);
  if (hit.y <= hit.x) discard;

  int steps = int(clamp(uSteps, 24.0, 56.0));
  float stepLen = (hit.y - hit.x) / float(steps);
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float t = hit.x + stepLen * dither;

  vec3 accum = vec3(0.0);
  float trans = 1.0;

  float ab = clamp(uAfterburnerAmt, 0.0, 1.0);
  float plumeLen = mix(1.45, 3.85, clamp(uThrottle * 0.65 + ab * 0.65 + uHotStartTorch * 0.45, 0.0, 1.0));
  float richFactor = clamp((uPhi - 1.0) / 0.35, 0.0, 1.0);
  float leanFactor = clamp((1.0 - uPhi) / 0.25, 0.0, 1.0);

  for (int i = 0; i < 56; i++) {
    if (i >= steps || trans < 0.025) break;
    vec3 p = ro + rd * t;
    float x = p.x;
    float r = length(p.yz);
    float ang = atan(p.z, p.y);

    // Conformal boundary: inside nozzle respects iris petals + center acoustic plug; outside expands smoothly
    float rOut;
    float rIn = 0.0;
    if (x < 2.86) {
      rOut = getNozzleR(x, uIrisOpen) - 0.015;
      rIn = max(0.0, mix(0.18, 0.0, clamp((x - 2.32) / 0.56, 0.0, 1.0)));
    } else {
      float dx = x - 2.86;
      float exitR = getNozzleR(2.86, uIrisOpen) - 0.015;
      // Supersonic shear expansion + slight compression at shock nodes
      rOut = exitR * (1.0 - 0.14 * clamp(dx / plumeLen, 0.0, 1.0) + 0.05 * sin(dx * 11.5) * (0.25 + 0.75 * ab));
    }

    if (r >= rIn && r < rOut) {
      float rNorm = r / max(0.05, rOut);
      float radialEnv = smoothstep(1.0, 0.12, rNorm);

      vec3 nUv = vec3(x * 1.45 - uTime * (12.5 + 10.0 * uThrottle + 8.0 * ab), p.y * 2.8, p.z * 2.8);
      vec4 nS = texture(uNoise3D, nUv);

      if (x < 2.86) {
        // ============================================================
        // AUGMENTOR ZONE (X = 2.32..2.86): 12 Spraybars + Dual V-Gutter Rings
        // + Seamless bridge from 16-Lobe Mixer (X=2.48)
        // ============================================================
        float axA = clamp((x - 2.32) / 0.54, 0.0, 1.0);
        // 12 radial spraybar flameholder streaks
        float sprayStreak = pow(max(0.0, 0.5 + 0.5 * cos(ang * 12.0)), 3.0);
        // Dual concentric V-gutter flameholder rings at R=0.26 and R=0.38
        float dG1 = (r - 0.25) / 0.055;
        float dG2 = (r - 0.37) / 0.055;
        float vGutter = exp(-(dG1 * dG1)) + exp(-(dG2 * dG2));

        float baseCoreBridge = smoothstep(0.0, 0.25, axA) * uCombIntensity * (0.22 + 0.38 * uThrottle + 0.65 * uHotStartTorch);
        float abFire = ab * (0.45 + 0.65 * vGutter + 0.55 * sprayStreak) * smoothstep(0.02, 0.20, axA);

        float dens = radialEnv * (baseCoreBridge + abFire) * (0.55 + 0.75 * nS.a);
        vec3 abBlue = vec3(0.35, 0.68, 2.35);
        vec3 abGold = vec3(2.85, 1.72, 0.52);
        vec3 dryOrange = vec3(1.85, 0.58, 0.12);

        vec3 colA = mix(dryOrange, mix(abBlue, abGold, smoothstep(0.12, 0.85, axA)), clamp(ab * 1.2, 0.0, 1.0));
        colA = mix(colA, vec3(2.35, 0.55, 0.08), uHotStartTorch * 0.65);

        float dA = 1.0 - exp(-max(0.0, dens) * stepLen * 5.8);
        accum += trans * colA * dA * (1.25 + 0.85 * ab);
        trans *= (1.0 - dA * 0.35);
      } else {
        // ============================================================
        // EXTERNAL SUPERSONIC EXHAUST PLUME + 8 STANDING MACH DIAMONDS
        // ============================================================
        float dx = x - 2.86;
        float axialU = clamp(dx / max(0.1, plumeLen), 0.0, 1.0);
        float axEnv = pow(max(0.0, 1.0 - axialU), 1.35);

        // 8 standing Prandtl-Meyer Mach shock diamonds
        float machStrength = smoothstep(0.75, 1.25, uM8 + ab * 0.55) * (0.35 + 0.65 * ab);
        float cellSpacing = max(0.1, mix(0.32, 0.42, ab));
        float diamondPhase = max(0.0, cos((dx / cellSpacing) * 6.2831853));
        float diamondCore = pow(max(0.0, diamondPhase), 7.0) * smoothstep(0.58, 0.0, rNorm) * (1.0 - axialU * 0.78);
        float shockDisc = diamondCore * machStrength * 2.8;

        // Turbulent outer shear jet
        float shearJet = radialEnv * axEnv * (0.38 + 0.82 * nS.a) * (0.28 + 0.52 * uThrottle + 0.95 * ab + 0.95 * uHotStartTorch);
        float dens = max(0.0, shearJet + shockDisc);

        // Color spectrum: Mach shock nodes glow violet-white; jet core transitions blue -> gold -> amber-orange
        vec3 shockCol = vec3(1.55, 1.72, 2.95);
        vec3 coreBlue = mix(vec3(0.38, 0.62, 1.95), vec3(0.42, 0.95, 2.35), leanFactor);
        vec3 hotGold = vec3(2.55, 1.38, 0.36);
        vec3 tailOrange = vec3(1.85, 0.46, 0.08);

        vec3 jetCol = mix(mix(coreBlue, hotGold, smoothstep(0.04, 0.45, axialU)), tailOrange, smoothstep(0.45, 0.95, axialU));
        // Dry turbofan (no afterburner) is warmer orange-amber unless lean
        jetCol = mix(mix(tailOrange * 1.15, hotGold, 1.0 - axialU), jetCol, clamp(ab * 1.1 + leanFactor * 0.4, 0.0, 1.0));
        jetCol = mix(jetCol, jetCol * vec3(1.22, 0.72, 0.38), richFactor * 0.65 + uHotStartTorch * 0.55);

        vec3 finalCol = jetCol * shearJet + shockCol * shockDisc;
        float dA = 1.0 - exp(-dens * stepLen * 4.2);
        accum += trans * (finalCol / max(0.05, dens)) * dA * (1.15 + 0.9 * ab);
        trans *= (1.0 - dA * 0.28);
      }
    }
    t += stepLen;
  }

  float alpha = clamp(1.0 - trans, 0.0, 0.95);
  if (alpha < 0.005) discard;
  if (any(isnan(accum)) || any(isinf(accum))) accum = vec3(0.0);
  accum = clamp(accum, vec3(0.0), vec3(6.0));
  fragColor = vec4(accum, alpha);
}
`;

export function createExhaustPlumeRig(noise3D: THREE.Data3DTexture): ExhaustPlumeRig {
  const len = 7.2 - 2.32;
  const geo = new THREE.CylinderGeometry(0.68, 0.68, len, 40, 1, false);
  geo.rotateZ(-Math.PI / 2);
  geo.translate(2.32 + len * 0.5, 0, 0);

  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uNoise3D: { value: noise3D },
      uCamPos: { value: new THREE.Vector3() },
      uInvModelMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uCombIntensity: { value: 0.8 },
      uThrottle: { value: 0.78 },
      uM8: { value: 0.95 },
      uIrisOpen: { value: 0.35 },
      uAfterburnerAmt: { value: 0.0 },
      uHotStartTorch: { value: 0.0 },
      uPhi: { value: 1.0 },
      uSteps: { value: 48.0 },
    },
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'NozzleConformalExhaustPlume';
  mesh.renderOrder = 16;
  mesh.frustumCulled = false;
  mesh.userData.excludeFromFit = true;

  const invMat = new THREE.Matrix4();

  return {
    mesh,
    material,
    update(p) {
      const active = p.combIntensity > 0.04 || p.afterburnerAmt > 0.02 || p.hotStartTorch > 0.04;
      mesh.visible = active;
      if (!active) return;

      mesh.updateMatrixWorld();
      invMat.copy(mesh.matrixWorld).invert();

      const u = material.uniforms;
      u.uTime.value = p.time;
      u.uCombIntensity.value = p.combIntensity;
      u.uThrottle.value = p.throttle;
      u.uM8.value = p.m8;
      u.uIrisOpen.value = p.irisOpen;
      u.uAfterburnerAmt.value = p.afterburnerAmt;
      u.uHotStartTorch.value = p.hotStartTorch;
      u.uPhi.value = p.phi;
      u.uCamPos.value.copy(p.camera.position);
      u.uInvModelMatrix.value.copy(invMat);
      u.uSteps.value = p.steps;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
