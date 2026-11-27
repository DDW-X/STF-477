import * as THREE from 'three';

export interface CombustorFireRig {
  mesh: THREE.Mesh;
  material: THREE.RawShaderMaterial;
  rebuildCutaway: (cutWidthDeg: number, cutOffsetDeg: number, xrayMode: boolean) => void;
  update: (params: {
    time: number;
    combIntensity: number;
    throttle: number;
    ignWave: number;
    phi: number;
    hotStartTorch: number;
    nozzleClog: boolean;
    cutWidthDeg: number;
    cutOffsetDeg: number;
    viewModeCutaway: boolean;
    xrayMode: boolean;
    camera: THREE.PerspectiveCamera;
    steps: number;
  }) => void;
  dispose: () => void;
}

/**
 * Analytical annulus radial bounds [rInner, rOuter] along the engine X axis:
 * - Combustor Liner (X = 0.72..1.18): R = 0.286..0.398 (strictly inside flameLinerTBC R=0.406!)
 * - 2-Stage HPT (X = 1.18..1.46): R = 0.286..0.448
 * - 5-Stage LPT (X = 1.46..2.06): R = 0.262->0.228 .. 0.452->0.568
 * - TRF & 16-Lobe Mixer (X = 2.06..2.48): R = 0.228->0.168 .. 0.568->0.454
 */
function sampleCoreAnnulus(x: number): [number, number] {
  if (x < 1.18) {
    return [0.286, 0.398];
  }
  if (x < 1.46) {
    const u = (x - 1.18) / 0.28;
    return [0.286, 0.422 + (0.448 - 0.422) * u];
  }
  if (x < 2.06) {
    const u = (x - 1.46) / 0.6;
    return [0.262 + (0.228 - 0.262) * u, 0.452 + (0.568 - 0.452) * u];
  }
  const u = Math.max(0, Math.min(1, (x - 2.06) / 0.42));
  return [0.228 + (0.168 - 0.228) * u, 0.568 + (0.454 - 0.568) * u];
}

/**
 * Builds a watertight conformal cutaway annular cavity shell along X = 0.72..2.48
 * spanning the open cutaway angular sector (or full 360 deg in Glass X-Ray mode).
 * Uses standard hardware depth testing (depthTest: true, depthWrite: false) with ZERO
 * depth-texture sampling and ZERO WebGL2 framebuffer feedback loops.
 */
function buildConformalFireCavityGeo(
  cutWidthDeg: number,
  cutOffsetDeg: number,
  full360: boolean,
): THREE.BufferGeometry {
  const xStations = [0.72, 0.86, 1.02, 1.175, 1.185, 1.32, 1.455, 1.465, 1.76, 2.055, 2.065, 2.28, 2.48];
  const nX = xStations.length;

  const wDeg = full360 ? 360 : Math.max(8, Math.min(355, cutWidthDeg));
  const centerDeg = (72.5 + cutOffsetDeg) % 360;
  const startRad = full360 ? 0 : THREE.MathUtils.degToRad(centerDeg - wDeg * 0.5);
  const spanRad = THREE.MathUtils.degToRad(wDeg);
  const arcSegs = full360 ? 48 : Math.max(12, Math.round((wDeg / 360) * 48));

  const positions: number[] = [];
  const indices: number[] = [];

  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    const base = positions.length / 3;
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    indices.push(base, base + 1, base + 2);
  };

  const pushQuad = (
    p00: [number, number, number],
    p10: [number, number, number],
    p11: [number, number, number],
    p01: [number, number, number],
  ) => {
    const base = positions.length / 3;
    positions.push(
      p00[0], p00[1], p00[2],
      p10[0], p10[1], p10[2],
      p11[0], p11[1], p11[2],
      p01[0], p01[1], p01[2],
    );
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const pt = (x: number, r: number, a: number): [number, number, number] => [x, Math.cos(a) * r, Math.sin(a) * r];

  // 1. Outer curved surface (outward normal +r) & Inner curved surface (outward normal -r)
  for (let ix = 0; ix < nX - 1; ix++) {
    const x0 = xStations[ix];
    const x1 = xStations[ix + 1];
    const [rIn0, rOut0] = sampleCoreAnnulus(x0);
    const [rIn1, rOut1] = sampleCoreAnnulus(x1);

    for (let ia = 0; ia < arcSegs; ia++) {
      const a0 = startRad + (ia / arcSegs) * spanRad;
      const a1 = startRad + ((ia + 1) / arcSegs) * spanRad;

      // Outer shell (facing outward +r)
      pushQuad(pt(x0, rOut0, a0), pt(x0, rOut0, a1), pt(x1, rOut1, a1), pt(x1, rOut1, a0));
      // Inner shell (facing inward -r)
      pushQuad(pt(x0, rIn0, a0), pt(x1, rIn1, a0), pt(x1, rIn1, a1), pt(x0, rIn0, a1));
    }
  }

  // 2. Front cap (X = 0.72, facing -X) & Rear cap (X = 2.48, facing +X)
  const [rInF, rOutF] = sampleCoreAnnulus(xStations[0]);
  const [rInR, rOutR] = sampleCoreAnnulus(xStations[nX - 1]);
  for (let ia = 0; ia < arcSegs; ia++) {
    const a0 = startRad + (ia / arcSegs) * spanRad;
    const a1 = startRad + ((ia + 1) / arcSegs) * spanRad;
    pushQuad(pt(xStations[0], rInF, a0), pt(xStations[0], rInF, a1), pt(xStations[0], rOutF, a1), pt(xStations[0], rOutF, a0));
    pushQuad(
      pt(xStations[nX - 1], rInR, a0),
      pt(xStations[nX - 1], rOutR, a0),
      pt(xStations[nX - 1], rOutR, a1),
      pt(xStations[nX - 1], rInR, a1),
    );
  }

  // 3. Radial cutaway end-caps sealing both angular sides when not full 360
  if (!full360) {
    const aStart = startRad;
    const aEnd = startRad + spanRad;
    for (let ix = 0; ix < nX - 1; ix++) {
      const x0 = xStations[ix];
      const x1 = xStations[ix + 1];
      const [rIn0, rOut0] = sampleCoreAnnulus(x0);
      const [rIn1, rOut1] = sampleCoreAnnulus(x1);

      // Start radial face (normal pointing -theta)
      pushQuad(pt(x0, rIn0, aStart), pt(x0, rOut0, aStart), pt(x1, rOut1, aStart), pt(x1, rIn1, aStart));
      // End radial face (normal pointing +theta)
      pushQuad(pt(x0, rIn0, aEnd), pt(x1, rIn1, aEnd), pt(x1, rOut1, aEnd), pt(x0, rOut0, aEnd));
    }
  }

  void pushTri;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const VERT = /* glsl */ `
precision highp float;
in vec3 position;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vLocalPos;
out vec3 vWorldPos;

void main() {
  vLocalPos = position;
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
uniform float uIgnWave;
uniform float uPhi;
uniform float uHotStartTorch;
uniform float uNozzleClog;
uniform float uCutWidthDeg;
uniform float uCutOffsetDeg;
uniform float uCutawayActive;
uniform float uSteps;
uniform float uCameraInside;

in vec3 vLocalPos;
in vec3 vWorldPos;
out vec4 fragColor;

const float PI = 3.14159265359;

// Analytical annulus bounds from Combustor (0.72) through HPT, LPT, and 16-Lobe Mixer (2.48)
vec2 getCoreAnnulus(float x) {
  if (x < 1.18) {
    return vec2(0.286, 0.398);
  } else if (x < 1.46) {
    float u = (x - 1.18) / 0.28;
    return vec2(0.286, mix(0.422, 0.448, u));
  } else if (x < 2.06) {
    float u = (x - 1.46) / 0.60;
    return vec2(mix(0.262, 0.228, u), mix(0.452, 0.568, u));
  } else {
    float u = clamp((x - 2.06) / 0.42, 0.0, 1.0);
    return vec2(mix(0.228, 0.168, u), mix(0.568, 0.454, u));
  }
}

float angDiffDeg(float a, float b) {
  float d = mod(a - b + 540.0, 360.0) - 180.0;
  return abs(d);
}

// Physically inspired combustion plasma color ramp modulated by equivalence ratio phi
vec3 firePalette(float temp, float blueZone, float phi) {
  float leanAmt = clamp((1.0 - phi) / 0.25, 0.0, 1.0);
  float richAmt = clamp((phi - 1.0) / 0.35, 0.0, 1.0);

  vec3 bluePlasma = mix(vec3(0.22, 0.62, 2.55), vec3(0.32, 0.98, 2.85), leanAmt);
  vec3 emberRed = vec3(1.45, 0.22, 0.03);
  vec3 moltenOrange = vec3(2.45, 0.72, 0.08);
  vec3 goldWhite = vec3(2.85, 1.92, 0.68);

  vec3 baseCol;
  if (temp < 0.36) {
    baseCol = mix(emberRed * 0.55, emberRed, clamp(temp / 0.36, 0.0, 1.0));
  } else if (temp < 0.72) {
    baseCol = mix(emberRed, moltenOrange, clamp((temp - 0.36) / 0.36, 0.0, 1.0));
  } else {
    baseCol = mix(moltenOrange, goldWhite, clamp((temp - 0.72) / 0.28, 0.0, 1.0));
  }

  baseCol = mix(baseCol, baseCol * vec3(0.84, 0.98, 1.32), leanAmt * 0.6);
  baseCol = mix(baseCol, baseCol * vec3(1.18, 0.74, 0.38), richAmt * 0.75);
  return mix(baseCol, bluePlasma, clamp(blueZone, 0.0, 0.94));
}

void main() {
  if (uCombIntensity < 0.015) discard;

  vec3 camLocal = (uInvModelMatrix * vec4(uCamPos, 1.0)).xyz;
  vec3 rayVec = vLocalPos - camLocal;
  float distToFrag = length(rayVec);
  if (distToFrag < 1e-4) discard;
  vec3 rd = rayVec / distToFrag;

  // When camera is outside the cavity (FrontSide), start at the hardware-depth-tested entry face vLocalPos
  // and march forward through the annular cavity. When inside (BackSide borescope), march from camera to back face.
  vec3 startPos = uCameraInside > 0.5 ? camLocal : vLocalPos;
  float maxMarch = uCameraInside > 0.5 ? min(distToFrag, 0.82) : 0.78;

  int steps = int(clamp(uSteps, 18.0, 48.0));
  float stepLen = maxMarch / float(steps);
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float t = stepLen * dither;

  vec3 accumCol = vec3(0.0);
  float transmittance = 1.0;

  float cutCenter = mod(72.5 + uCutOffsetDeg, 360.0);
  float cutHalf = uCutWidthDeg * 0.5;
  float richSoot = clamp((uPhi - 1.05) / 0.30, 0.0, 1.0);

  for (int i = 0; i < 48; i++) {
    if (i >= steps || transmittance < 0.03) break;
    vec3 p = startPos + rd * t;
    float x = p.x;
    if (x < 0.715 || x > 2.485) {
      t += stepLen;
      continue;
    }

    float r = length(p.yz);
    vec2 bounds = getCoreAnnulus(x);
    if (r > bounds.x && r < bounds.y) {
      float angRad = atan(p.z, p.y + 1e-6);
      float angDeg = mod(degrees(angRad) + 360.0, 360.0);

      float visMask = 1.0;
      if (uCutawayActive > 0.5) {
        float dCut = angDiffDeg(angDeg, cutCenter);
        visMask = 1.0 - smoothstep(max(0.0, cutHalf - 3.0), cutHalf + 1.5, dCut);
      }

      float rMid = 0.5 * (bounds.x + bounds.y);
      float rHalf = max(0.02, 0.5 * (bounds.y - bounds.x));
      float rNorm = abs(r - rMid) / rHalf;
      float radialEnv = smoothstep(1.0, 0.12, rNorm);

      // Circumferential ignition wave spreading from Hero Spark Plug #1 at 136 deg
      float distFromPlug = angDiffDeg(angDeg, 136.0) / 180.0;
      float ignMask = smoothstep(distFromPlug - 0.08, distFromPlug + 0.04, uIgnWave * 1.12);

      // Failure Lab: Clogged Fuel Nozzles #6 (90 deg) and #7 (105 deg) create a cold dark streak
      float clogMask = 1.0;
      if (uNozzleClog > 0.5) {
        float dClog = angDiffDeg(angDeg, 97.5);
        float streakFade = smoothstep(2.25, 1.15, x);
        clogMask = 1.0 - (1.0 - smoothstep(8.0, 19.0, dClog)) * 0.90 * streakFade;
      }

      if (visMask > 0.01 && radialEnv > 0.01 && ignMask > 0.01) {
        if (x < 1.18) {
          // ZONE 1: 24 BLUE-VIOLET SWIRL CONES + ROARING GOLD-ORANGE SECONDARY PLASMA (X=0.72..1.18)
          float axU = clamp((x - 0.72) / 0.46, 0.0, 1.0);
          float cellPhase = abs(sin(angRad * 12.0));
          float swirlCore = pow(max(0.0, 1.0 - cellPhase), 2.2);

          float swirlAngle = angRad + axU * 2.15 - uTime * 3.6;
          vec3 nCoord = vec3(
            x * 3.8 - uTime * (4.8 + uThrottle * 3.6),
            cos(swirlAngle) * r * 4.8,
            sin(swirlAngle) * r * 4.8
          );
          vec4 nSample = texture(uNoise3D, nCoord);
          float turbRaw = clamp(nSample.a * 0.65 + nSample.g * 0.35, 0.0, 1.0);
          float turb = pow(max(0.0, turbRaw), 1.30);

          // 24 Cooling dilution-air jets punching radially inward at X = 0.94
          float dxDil = (x - 0.94) / 0.036;
          float dilAx = exp(-dxDil * dxDil);
          float dilAz = pow(max(0.0, abs(cos(angRad * 12.0))), 6.0);
          float dilRadial = smoothstep(0.32, 0.398, r);
          float dilutionCut = 1.0 - 0.62 * dilAx * dilAz * dilRadial;

          float blueZone = smoothstep(0.36, 0.02, axU) * (0.58 + 0.42 * swirlCore);
          float flameLen = smoothstep(0.0, 0.06, axU) * (0.78 + 0.22 * uCombIntensity);
          float density = radialEnv * flameLen * dilutionCut * (0.38 + 1.18 * turb + 0.78 * swirlCore * (1.0 - axU * 0.75));
          density *= uCombIntensity * ignMask * clogMask * visMask;

          float temp = clamp(0.42 + 0.62 * turb + 0.24 * (1.0 - axU) + uHotStartTorch * 0.22, 0.0, 1.0);
          vec3 col = firePalette(temp, blueZone, uPhi);

          float soot = richSoot * smoothstep(0.35, 0.95, axU) * nSample.b * 0.58;
          col *= (1.0 - soot);

          float dAlpha = 1.0 - exp(-max(0.0, density) * stepLen * 13.5);
          accumCol += transmittance * col * dAlpha * 1.12;
          transmittance *= (1.0 - dAlpha * (0.68 + soot * 0.50));
        } else {
          // ZONE 2: SWIRLING INCANDESCENT ORANGE-GOLD FLAME TONGUES PULLED THROUGH HPT -> LPT -> MIXER (X=1.18..2.48)
          float z2U = clamp((x - 1.18) / 1.30, 0.0, 1.0);
          float stageWave = sin((x - 1.18) * 26.0);
          float helicalAng = angRad + (x - 1.18) * (4.1 + 1.05 * stageWave) - uTime * (7.2 + uThrottle * 5.8);

          vec3 nCoord2 = vec3(
            x * 2.8 - uTime * (9.2 + uThrottle * 7.4),
            cos(helicalAng) * r * 3.8,
            sin(helicalAng) * r * 3.8
          );
          vec4 n2 = texture(uNoise3D, nCoord2);

          float tongue = pow(clamp(n2.a * 0.72 + n2.b * 0.48, 0.0, 1.0), 1.42);
          float reach = mix(0.55, 1.0, clamp(uThrottle + uHotStartTorch * 0.7, 0.0, 1.0));
          float axialFade = mix(1.0, 0.36 + 0.38 * reach + 0.45 * uHotStartTorch, pow(max(0.0, z2U), 0.72));

          float bladeWake = 0.76 + 0.24 * sin(angRad * 28.0 + uTime * 22.0 * (stageWave >= 0.0 ? 1.0 : -1.0));
          float density2 = radialEnv * (0.18 + 0.95 * tongue) * axialFade * bladeWake * uCombIntensity * ignMask * clogMask * visMask;

          float temp2 = clamp(mix(0.84, 0.32 + 0.28 * reach + 0.30 * uHotStartTorch, z2U) * (0.72 + 0.44 * n2.g), 0.0, 1.0);
          vec3 col2 = firePalette(temp2, 0.0, uPhi);

          float soot2 = richSoot * n2.b * 0.46;
          col2 *= (1.0 - soot2);

          float dAlpha2 = 1.0 - exp(-max(0.0, density2) * stepLen * 10.2);
          accumCol += transmittance * col2 * dAlpha2 * 1.05;
          transmittance *= (1.0 - dAlpha2 * 0.52);
        }
      }
    }
    t += stepLen;
  }

  float finalAlpha = clamp(1.0 - transmittance, 0.0, 0.96);
  if (finalAlpha < 0.008) discard;
  if (any(isnan(accumCol)) || any(isinf(accumCol))) discard;
  accumCol = clamp(accumCol, vec3(0.0), vec3(5.2));
  fragColor = vec4(accumCol, finalAlpha);
}
`;

export function createCombustorFireRig(noise3D: THREE.Data3DTexture): CombustorFireRig {
  let geo = buildConformalFireCavityGeo(115, 0, false);

  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.FrontSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uNoise3D: { value: noise3D },
      uCamPos: { value: new THREE.Vector3() },
      uInvModelMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uCombIntensity: { value: 0.85 },
      uThrottle: { value: 0.78 },
      uIgnWave: { value: 1.0 },
      uPhi: { value: 1.0 },
      uHotStartTorch: { value: 0.0 },
      uNozzleClog: { value: 0.0 },
      uCutWidthDeg: { value: 115.0 },
      uCutOffsetDeg: { value: 0.0 },
      uCutawayActive: { value: 1.0 },
      uSteps: { value: 38.0 },
      uCameraInside: { value: 0.0 },
    },
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'ContinuousCombustorTurbineFire';
  mesh.renderOrder = 14;
  mesh.frustumCulled = false;
  mesh.userData.excludeFromFit = true;

  const invMat = new THREE.Matrix4();
  const camLocal = new THREE.Vector3();
  let lastWidth = 115;
  let lastOffset = 0;
  let lastXray = false;

  const rebuildCutaway = (cutWidthDeg: number, cutOffsetDeg: number, xrayMode: boolean) => {
    if (
      Math.abs(cutWidthDeg - lastWidth) < 0.5 &&
      Math.abs(cutOffsetDeg - lastOffset) < 0.5 &&
      xrayMode === lastXray
    ) {
      return;
    }
    lastWidth = cutWidthDeg;
    lastOffset = cutOffsetDeg;
    lastXray = xrayMode;
    const nextGeo = buildConformalFireCavityGeo(cutWidthDeg, cutOffsetDeg, xrayMode);
    mesh.geometry.dispose();
    mesh.geometry = nextGeo;
    geo = nextGeo;
  };

  return {
    mesh,
    material,
    rebuildCutaway,
    update(p) {
      const visible = p.combIntensity > 0.015 && (p.viewModeCutaway || p.xrayMode);
      mesh.visible = visible;
      if (!visible) return;

      rebuildCutaway(p.cutWidthDeg, p.cutOffsetDeg, p.xrayMode);

      mesh.updateMatrixWorld();
      invMat.copy(mesh.matrixWorld).invert();
      camLocal.copy(p.camera.position).applyMatrix4(invMat);
      const camR = Math.hypot(camLocal.y, camLocal.z);
      const isInside = camLocal.x >= 0.7 && camLocal.x <= 2.5 && camR >= 0.16 && camR <= 0.59;
      material.side = isInside ? THREE.BackSide : THREE.FrontSide;

      const u = material.uniforms;
      u.uTime.value = p.time;
      u.uCombIntensity.value = p.combIntensity;
      u.uThrottle.value = p.throttle;
      u.uIgnWave.value = p.ignWave;
      u.uPhi.value = p.phi;
      u.uHotStartTorch.value = p.hotStartTorch;
      u.uNozzleClog.value = p.nozzleClog ? 1.0 : 0.0;
      u.uCutWidthDeg.value = p.cutWidthDeg;
      u.uCutOffsetDeg.value = p.cutOffsetDeg;
      u.uCutawayActive.value = p.viewModeCutaway && !p.xrayMode ? 1.0 : 0.0;
      u.uCamPos.value.copy(p.camera.position);
      u.uInvModelMatrix.value.copy(invMat);
      u.uSteps.value = p.steps;
      u.uCameraInside.value = isInside ? 1.0 : 0.0;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
