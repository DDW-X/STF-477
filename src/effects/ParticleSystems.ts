import * as THREE from 'three';
import { getExactAnnularBounds, lerp } from '../physics/aerodynamics';

export interface EngineParticleSystems {
  group: THREE.Group;
  update: (params: {
    dt: number;
    time: number;
    n1Pct: number;
    n2Pct: number;
    combIntensity: number;
    throttle: number;
    pilotFuelFrac: number;
    secondaryFuelFrac: number;
    primingMist: number;
    waterMeth: boolean;
    afterburnerAmt: number;
    hotStartTorch: number;
    phi: number;
    nozzleClog: boolean;
    fuelSprayDetail: boolean;
    irisOpen: number;
    altitudeM?: number;
  }) => void;
  dispose: () => void;
}

const FUEL_DROPLET_VERT = /* glsl */ `
attribute float aNozzleIdx;
attribute float aSeed;
attribute float aIsMain;

uniform float uTime;
uniform float uPilot;
uniform float uMain;
uniform float uPriming;
uniform float uCombustion;
uniform float uNozzleClog;

varying float vLife;
varying float vHide;
varying float vComb;

void main() {
  vHide = 0.0;
  if (uNozzleClog > 0.5 && (abs(aNozzleIdx - 6.0) < 0.5 || abs(aNozzleIdx - 7.0) < 0.5)) {
    vHide = 1.0;
  }
  float flowAmt = aIsMain > 0.5 ? uMain : max(uPilot, uPriming);
  if (flowAmt < 0.03) vHide = 1.0;

  float speed = (1.8 + flowAmt * 2.6);
  float life = fract(aSeed + uTime * speed);
  vLife = life;
  vComb = uCombustion;

  float baseAng = (aNozzleIdx / 24.0) * 6.2831853;
  float rCenter = 0.344;
  float spreadAng = (aIsMain > 0.5 ? 0.62 : 0.36);
  float azLocal = fract(aSeed * 19.7) * 6.2831853 + life * 4.2;
  float dist = life * (aIsMain > 0.5 ? 0.165 : 0.125);
  float coneR = dist * tan(spreadAng) * (0.45 + 0.55 * fract(aSeed * 7.3));

  vec3 pos = vec3(
    0.752 + dist,
    cos(baseAng) * rCenter + cos(azLocal) * coneR,
    sin(baseAng) * rCenter + sin(azLocal) * coneR
  );

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float baseSz = mix(11.0, 22.0, life) * (1.0 - life * 0.45);
  gl_PointSize = clamp(baseSz / max(0.35, -mv.z), 1.5, 22.0);
}
`;

const FUEL_DROPLET_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSprite;
uniform float uPhi;
varying float vLife;
varying float vHide;
varying float vComb;

void main() {
  if (vHide > 0.5) discard;
  float s = texture2D(uSprite, gl_PointCoord).a;
  if (s < 0.02) discard;

  vec3 coldMist = vec3(0.65, 0.85, 1.0);
  vec3 blueRoot = vec3(0.38, 0.76, 1.95);
  vec3 hotVapor = mix(vec3(2.2, 1.45, 0.55), vec3(2.4, 0.72, 0.18), clamp((uPhi - 0.85) / 0.5, 0.0, 1.0));
  vec3 ignited = mix(blueRoot, hotVapor, smoothstep(0.15, 0.75, vLife));
  vec3 col = clamp(mix(coldMist, ignited, clamp(vComb * 1.1, 0.0, 1.0)), vec3(0.0), vec3(4.5));

  float fade = smoothstep(0.0, 0.1, vLife) * smoothstep(1.0, 0.25, vLife);
  gl_FragColor = vec4(col, clamp(s * fade * 0.72, 0.0, 1.0));
}
`;

/**
 * Unified object-pooled particle systems:
 * 1. 480 GPU-animated vaporizing pressurized kerosene fuel micro-droplets
 * 2. 320 Core-to-Turbine-to-Exhaust helical spark/flame-ribbon streaks
 * 3. 180 Inlet vapor mist particles
 * 4. 140 Water/Methanol boost injection spray particles
 * 5. 64 AGB oil sump mist droplets
 */
export function createParticleSystems(softSprite: THREE.Texture): EngineParticleSystems {
  const group = new THREE.Group();
  group.name = 'EngineParticleSystems';
  group.userData.excludeFromFit = true;

  // ---------------------------------------------------------------------------
  // 1. 480 GPU-Animated Vaporizing Fuel Micro-Droplets (20 per atomizer x 24)
  // ---------------------------------------------------------------------------
  const fuelCount = 480;
  const fuelPos = new Float32Array(fuelCount * 3);
  const fuelNoz = new Float32Array(fuelCount);
  const fuelSeed = new Float32Array(fuelCount);
  const fuelMain = new Float32Array(fuelCount);

  for (let i = 0; i < fuelCount; i++) {
    fuelNoz[i] = i % 24;
    fuelSeed[i] = ((i * 2654435761) >>> 0) / 4294967295;
    fuelMain[i] = i >= 240 ? 1.0 : 0.0;
  }

  const fuelGeo = new THREE.BufferGeometry();
  fuelGeo.setAttribute('position', new THREE.BufferAttribute(fuelPos, 3));
  fuelGeo.setAttribute('aNozzleIdx', new THREE.BufferAttribute(fuelNoz, 1));
  fuelGeo.setAttribute('aSeed', new THREE.BufferAttribute(fuelSeed, 1));
  fuelGeo.setAttribute('aIsMain', new THREE.BufferAttribute(fuelMain, 1));

  const fuelMat = new THREE.ShaderMaterial({
    vertexShader: FUEL_DROPLET_VERT,
    fragmentShader: FUEL_DROPLET_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSprite: { value: softSprite },
      uTime: { value: 0 },
      uPilot: { value: 0.8 },
      uMain: { value: 0.6 },
      uPriming: { value: 0.0 },
      uCombustion: { value: 0.85 },
      uNozzleClog: { value: 0.0 },
      uPhi: { value: 1.0 },
    },
  });
  const fuelPoints = new THREE.Points(fuelGeo, fuelMat);
  fuelPoints.frustumCulled = false;
  fuelPoints.renderOrder = 16;
  group.add(fuelPoints);

  // ---------------------------------------------------------------------------
  // 2. 320 Core-to-Turbine-to-Exhaust Helical Spark / Flame-Ribbon Streaks
  // ---------------------------------------------------------------------------
  const streakCount = 320;
  const streakPositions = new Float32Array(streakCount * 2 * 3); // LineSegments (head + tail)
  const streakColors = new Float32Array(streakCount * 2 * 3);
  const streakX = new Float32Array(streakCount);
  const streakAng = new Float32Array(streakCount);
  const streakRF = new Float32Array(streakCount);
  const streakSpd = new Float32Array(streakCount);

  for (let i = 0; i < streakCount; i++) {
    const u = i / streakCount;
    streakX[i] = 0.74 + u * 4.1;
    streakAng[i] = ((i * 1.6180339) % 1) * Math.PI * 2;
    streakRF[i] = 0.2 + ((i * 53) % 100) / 160;
    streakSpd[i] = 4.6 + ((i * 29) % 100) / 28;
  }

  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
  streakGeo.setAttribute('color', new THREE.BufferAttribute(streakColors, 3));
  const streakMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const streakLines = new THREE.LineSegments(streakGeo, streakMat);
  streakLines.frustumCulled = false;
  streakLines.renderOrder = 16;
  group.add(streakLines);

  // ---------------------------------------------------------------------------
  // 3. Subtle Translucent Radial-Gradient Intake Condensation Mist Cone
  //    (ZERO hard white snow-dots! Visible ONLY when N1 > 82% and altitude < 2000m, opacity <= 0.14)
  // ---------------------------------------------------------------------------
  const mistConeGeo = new THREE.CylinderGeometry(0.98, 0.34, 0.92, 36, 1, true);
  mistConeGeo.rotateZ(Math.PI / 2);
  mistConeGeo.translate(-1.82, 0, 0);
  const mistConeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float axialFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);
        float streak = 0.82 + 0.18 * sin(vUv.x * 37.699 + vUv.y * 10.0 - uTime * 9.0);
        float alpha = clamp(axialFade * fresnel * streak * uOpacity, 0.0, 0.14);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(0.80, 0.89, 0.98, alpha);
      }
    `,
  });
  const inletMistCone = new THREE.Mesh(mistConeGeo, mistConeMat);
  inletMistCone.visible = false;
  inletMistCone.frustumCulled = false;
  inletMistCone.userData.excludeFromFit = true;
  inletMistCone.userData.excludeFromInspect = true;
  group.add(inletMistCone);

  // ---------------------------------------------------------------------------
  // 4. 140 Water/Methanol Boost Injection Spray Particles
  // ---------------------------------------------------------------------------
  const wmCount = 140;
  const wmPos = new Float32Array(wmCount * 3);
  const wmAng = new Float32Array(wmCount);
  const wmRF = new Float32Array(wmCount);
  for (let i = 0; i < wmCount; i++) {
    wmPos[i * 3] = -1.6 + (i / wmCount) * 1.4;
    wmAng[i] = ((i * 1.91) % (Math.PI * 2));
    wmRF[i] = 0.25 + ((i * 43) % 100) / 180;
  }
  const wmGeo = new THREE.BufferGeometry();
  wmGeo.setAttribute('position', new THREE.BufferAttribute(wmPos, 3));
  const wmMat = new THREE.PointsMaterial({
    map: softSprite,
    color: 0x7fd4ff,
    size: 0.11,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const wmPoints = new THREE.Points(wmGeo, wmMat);
  wmPoints.visible = false;
  wmPoints.frustumCulled = false;
  group.add(wmPoints);

  // ---------------------------------------------------------------------------
  // 5. 64 AGB Oil Sump Mist Droplets
  // ---------------------------------------------------------------------------
  const oilCount = 64;
  const oilPos = new Float32Array(oilCount * 3);
  const oilPhase = new Float32Array(oilCount);
  for (let i = 0; i < oilCount; i++) {
    oilPhase[i] = (i / oilCount) * Math.PI * 2;
    oilPos[i * 3] = -0.78 + ((i * 17) % 38) * 0.008;
    oilPos[i * 3 + 1] = -0.92 + Math.sin(oilPhase[i]) * 0.08;
    oilPos[i * 3 + 2] = Math.cos(oilPhase[i]) * 0.16;
  }
  const oilGeo = new THREE.BufferGeometry();
  oilGeo.setAttribute('position', new THREE.BufferAttribute(oilPos, 3));
  const oilMat = new THREE.PointsMaterial({
    map: softSprite,
    color: 0xe6a235,
    size: 0.04,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const oilPoints = new THREE.Points(oilGeo, oilMat);
  oilPoints.frustumCulled = false;
  group.add(oilPoints);

  return {
    group,
    update(p) {
      const dt = Math.min(0.05, Math.max(0, p.dt));

      // 1. Update GPU fuel micro-droplet shader uniforms
      fuelPoints.visible = p.fuelSprayDetail && (p.pilotFuelFrac > 0.02 || p.primingMist > 0.02);
      if (fuelPoints.visible) {
        fuelMat.uniforms.uTime.value = p.time;
        fuelMat.uniforms.uPilot.value = p.pilotFuelFrac;
        fuelMat.uniforms.uMain.value = p.secondaryFuelFrac;
        fuelMat.uniforms.uPriming.value = p.primingMist;
        fuelMat.uniforms.uCombustion.value = p.combIntensity;
        fuelMat.uniforms.uNozzleClog.value = p.nozzleClog ? 1.0 : 0.0;
        fuelMat.uniforms.uPhi.value = p.phi;
      }

      // 2. Update 320 Core-to-Turbine-to-Exhaust helical spark/flame streaks
      const showStreaks = p.fuelSprayDetail && (p.combIntensity > 0.06 || p.afterburnerAmt > 0.05);
      streakLines.visible = showStreaks;
      if (showStreaks) {
        const maxX = 2.95 + p.throttle * 1.45 + p.afterburnerAmt * 1.8 + p.hotStartTorch * 1.2;
        const speedMult = 0.65 + p.throttle * 1.45 + p.afterburnerAmt * 0.9;
        const pAttr = streakGeo.attributes.position as THREE.BufferAttribute;
        const cAttr = streakGeo.attributes.color as THREE.BufferAttribute;

        for (let i = 0; i < streakCount; i++) {
          let x = streakX[i] + streakSpd[i] * speedMult * dt;
          if (x > maxX) {
            x = 0.74 + (x - maxX) % 0.4;
          }
          streakX[i] = x;

          // Alternating swirl direction through HPT/LPT rows
          const swirlRate = x < 1.18 ? 3.2 : x < 2.48 ? 5.8 * Math.sin(x * 14.0) : 1.2;
          streakAng[i] += swirlRate * dt;
          const a = streakAng[i];

          const [rIn, rOut] = getExactAnnularBounds(x, true, p.irisOpen);
          const r = lerp(rIn + 0.015, rOut - 0.015, streakRF[i]);
          const tailLen = 0.08 + 0.14 * speedMult * (x > 2.48 ? 1.4 : 0.7);
          const xTail = Math.max(0.73, x - tailLen);
          const aTail = a - swirlRate * 0.03;

          const idx2 = i * 2;
          pAttr.setXYZ(idx2, x, Math.cos(a) * r, Math.sin(a) * r);
          pAttr.setXYZ(idx2 + 1, xTail, Math.cos(aTail) * r, Math.sin(aTail) * r);

          // Hot gold in combustor -> bright orange through HPT/LPT -> violet/gold in afterburner
          const u = Math.max(0, Math.min(1, (x - 0.74) / Math.max(0.5, maxX - 0.74)));
          const bright = (1 - u * 0.65) * Math.min(1.2, p.combIntensity + p.afterburnerAmt * 0.6);
          const isAb = p.afterburnerAmt > 0.1 && x > 2.38;
          const cr = (isAb ? 1.0 : 1.0) * bright;
          const cg = (isAb ? 0.68 : lerp(0.88, 0.34, u)) * bright;
          const cb = (isAb ? 0.95 * p.afterburnerAmt : lerp(0.32, 0.05, u)) * bright;

          cAttr.setXYZ(idx2, cr, cg, cb);
          cAttr.setXYZ(idx2 + 1, cr * 0.25, cg * 0.18, cb * 0.12);
        }
        pAttr.needsUpdate = true;
        cAttr.needsUpdate = true;
      }

      // 3. Subtle translucent intake condensation mist cone (ONLY when N1 > 82% & altitude < 2000m, opacity <= 0.14)
      const alt = p.altitudeM ?? 0;
      const showInlet = p.n1Pct > 82 && alt < 2000;
      inletMistCone.visible = showInlet;
      if (showInlet) {
        const n1Norm = Math.min(1, (p.n1Pct - 82) / 22);
        const altNorm = Math.max(0, 1 - alt / 2000);
        mistConeMat.uniforms.uOpacity.value = Math.min(0.14, n1Norm * altNorm * 0.13);
        mistConeMat.uniforms.uTime.value = p.time;
      }

      // 4. Water / Methanol boost spray
      wmPoints.visible = p.waterMeth && p.n1Pct > 18;
      if (wmPoints.visible) {
        const attr = wmGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < wmCount; i++) {
          let x = attr.getX(i) + 4.8 * dt;
          if (x > -0.1) x = -1.7;
          wmAng[i] += 2.2 * dt;
          const [rIn, rOut] = getExactAnnularBounds(x, true, p.irisOpen);
          const r = lerp(rIn + 0.01, rOut - 0.01, wmRF[i]);
          attr.setXYZ(i, x, Math.cos(wmAng[i]) * r, Math.sin(wmAng[i]) * r);
        }
        attr.needsUpdate = true;
      }

      // 5. AGB oil mist
      oilPoints.visible = p.n2Pct > 12;
      if (oilPoints.visible) {
        const attr = oilGeo.attributes.position as THREE.BufferAttribute;
        const spin = (p.n2Pct / 100) * 8.0;
        for (let i = 0; i < oilCount; i++) {
          oilPhase[i] += spin * dt;
          attr.setY(i, -0.92 + Math.sin(oilPhase[i]) * 0.075);
          attr.setZ(i, Math.cos(oilPhase[i]) * 0.14);
        }
        attr.needsUpdate = true;
      }
    },
    dispose() {
      fuelGeo.dispose();
      fuelMat.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      mistConeGeo.dispose();
      mistConeMat.dispose();
      wmGeo.dispose();
      wmMat.dispose();
      oilGeo.dispose();
      oilMat.dispose();
    },
  };
}
