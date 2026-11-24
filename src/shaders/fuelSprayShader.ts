import * as THREE from 'three';

export interface FuelSprayRig {
  group: THREE.Group;
  update: (params: {
    time: number;
    pilotFrac: number;
    secondaryFrac: number;
    primingMist: number;
    combIntensity: number;
    phi: number;
    nozzleClog: boolean;
    enabled: boolean;
    cutWidthDeg: number;
    cutOffsetDeg: number;
    viewModeCutaway: boolean;
  }) => void;
  dispose: () => void;
}

const SPRAY_VERT = /* glsl */ `
varying vec2 vUv;
varying float vInstanceId;
void main() {
  vUv = uv;
  #ifdef USE_INSTANCING
    vInstanceId = float(gl_InstanceID);
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  #else
    vInstanceId = 0.0;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  #endif
  gl_Position = projectionMatrix * mvPos;
}
`;

const SPRAY_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vInstanceId;

uniform float uTime;
uniform float uIntensity;
uniform float uPriming;
uniform float uCombustion;
uniform float uPhi;
uniform float uNozzleClog;
uniform float uIsMain;

void main() {
  // Clogged fuel nozzles #6 and #7 stop spraying
  if (uNozzleClog > 0.5 && (abs(vInstanceId - 6.0) < 0.5 || abs(vInstanceId - 7.0) < 0.5)) {
    discard;
  }

  float ax = clamp(1.0 - vUv.y, 0.0, 1.0); // 0 at atomizer tip -> 1 downstream
  float speed = 14.0 + uIntensity * 12.0;
  float streakA = 0.5 + 0.5 * sin(vUv.x * 38.0 + ax * 18.0 - uTime * speed + vInstanceId * 1.7);
  float streakB = 0.5 + 0.5 * sin(vUv.x * 74.0 - ax * 26.0 - uTime * speed * 1.35 + vInstanceId * 3.1);
  float sheet = mix(streakA, streakB, 0.45);

  // Sharp dense atomization near nozzle tip, vaporizing downstream
  float tipMask = smoothstep(0.0, 0.08, ax) * smoothstep(1.0, 0.14, ax);
  float alpha = tipMask * (0.28 + 0.72 * sheet) * uIntensity * (uIsMain > 0.5 ? 0.65 : 0.82);

  if (alpha < 0.01) discard;

  // Pre-ignition cool silver-blue kerosene mist -> ignites into crisp electric cyan-blue root -> amber-gold vaporizing sheet
  vec3 coldMist = vec3(0.58, 0.82, 1.15);
  vec3 blueRoot = vec3(0.18, 0.72, 2.20);
  vec3 hotVapor = mix(vec3(1.55, 0.95, 0.34), vec3(1.95, 0.62, 0.14), clamp((uPhi - 0.85) / 0.5, 0.0, 1.0));

  vec3 ignitedCol = mix(blueRoot, hotVapor, smoothstep(0.22, 0.82, ax));
  vec3 col = mix(coldMist, ignitedCol, clamp(uCombustion * 1.15 - uPriming * 0.4, 0.0, 1.0));
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  col = clamp(col, vec3(0.0), vec3(6.0));

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

/**
 * Builds 24 instanced dual-cone pressurized kerosene spray sheets:
 * - Pilot 45-deg cone (always active above idle / during fuel prime)
 * - Main 72-deg hollow-cone sheet (stages open smoothly above 35% throttle via secondaryFuelFrac)
 */
export function createFuelSprayRig(): FuelSprayRig {
  const group = new THREE.Group();
  group.name = 'PressurizedFuelSprayCones';
  group.userData.excludeFromFit = true;

  const count = 24;
  // Cone tip sits at local X=0 and expands along +X
  const pilotGeo = new THREE.CylinderGeometry(0.004, 0.044, 0.115, 16, 1, true);
  pilotGeo.rotateZ(Math.PI / 2); // tip at -0.0575, base at +0.0575 -> shift so tip is at x=0
  pilotGeo.translate(0.0575, 0, 0);

  const mainGeo = new THREE.CylinderGeometry(0.007, 0.078, 0.155, 18, 1, true);
  mainGeo.rotateZ(Math.PI / 2);
  mainGeo.translate(0.0775, 0, 0);

  const makeMat = (isMain: boolean) =>
    new THREE.ShaderMaterial({
      vertexShader: SPRAY_VERT,
      fragmentShader: SPRAY_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.8 },
        uPriming: { value: 0.0 },
        uCombustion: { value: 0.85 },
        uPhi: { value: 1.0 },
        uNozzleClog: { value: 0.0 },
        uIsMain: { value: isMain ? 1.0 : 0.0 },
      },
    });

  const pilotMat = makeMat(false);
  const mainMat = makeMat(true);

  const pilotInst = new THREE.InstancedMesh(pilotGeo, pilotMat, count);
  const mainInst = new THREE.InstancedMesh(mainGeo, mainMat, count);
  pilotInst.renderOrder = 15;
  mainInst.renderOrder = 15;
  pilotInst.frustumCulled = false;
  mainInst.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = 0.344;
    dummy.position.set(0.752, Math.cos(a) * r, Math.sin(a) * r);
    dummy.rotation.set(a, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pilotInst.setMatrixAt(i, dummy.matrix);
    mainInst.setMatrixAt(i, dummy.matrix);
  }
  pilotInst.instanceMatrix.needsUpdate = true;
  mainInst.instanceMatrix.needsUpdate = true;

  group.add(pilotInst, mainInst);

  return {
    group,
    update(p) {
      const pilotLevel = Math.max(p.pilotFrac, p.primingMist);
      const show = p.enabled && (pilotLevel > 0.02 || p.secondaryFrac > 0.02);
      group.visible = show;
      if (!show) return;

      pilotInst.visible = pilotLevel > 0.02;
      mainInst.visible = p.secondaryFrac > 0.02;

      pilotMat.uniforms.uTime.value = p.time;
      pilotMat.uniforms.uIntensity.value = pilotLevel;
      pilotMat.uniforms.uPriming.value = p.primingMist;
      pilotMat.uniforms.uCombustion.value = p.combIntensity;
      pilotMat.uniforms.uPhi.value = p.phi;
      pilotMat.uniforms.uNozzleClog.value = p.nozzleClog ? 1.0 : 0.0;

      mainMat.uniforms.uTime.value = p.time;
      mainMat.uniforms.uIntensity.value = p.secondaryFrac;
      mainMat.uniforms.uPriming.value = p.primingMist * 0.5;
      mainMat.uniforms.uCombustion.value = p.combIntensity;
      mainMat.uniforms.uPhi.value = p.phi;
      mainMat.uniforms.uNozzleClog.value = p.nozzleClog ? 1.0 : 0.0;
    },
    dispose() {
      pilotGeo.dispose();
      mainGeo.dispose();
      pilotMat.dispose();
      mainMat.dispose();
    },
  };
}
