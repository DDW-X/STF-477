import * as THREE from 'three';
import { getExactAnnularBounds, lerp } from '../physics/aerodynamics';

export interface CfdWindTunnelRig {
  smokeGroup: THREE.Group;
  schlierenGroup: THREE.Group;
  enabled: boolean;
  nasaPalette: boolean;
  schlierenEnabled: boolean;
  setEnabled: (v: boolean) => void;
  setNasaPalette: (v: boolean) => void;
  setSchlierenEnabled: (v: boolean) => void;
  update: (time: number, n1Pct: number, reverserAmt: number, irisOpen: number, m8: number, afterburnerAmt: number) => void;
  dispose: () => void;
}

const RIBBON_VERT = /* glsl */ `
attribute float aAxial;
attribute float aTemp;
varying float vAxial;
varying float vTemp;
varying vec2 vUv;
void main() {
  vAxial = aAxial;
  vTemp = aTemp;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RIBBON_FRAG = /* glsl */ `
precision highp float;
varying float vAxial;
varying float vTemp;
varying vec2 vUv;
uniform float uTime;
uniform float uSpeed;
uniform float uNasaPalette;
uniform float uOpacity;

vec3 thermalRamp(float t) {
  vec3 c0 = vec3(0.24, 0.62, 1.0);
  vec3 c1 = vec3(0.28, 0.90, 0.78);
  vec3 c2 = vec3(0.98, 0.72, 0.22);
  vec3 c3 = vec3(1.00, 0.34, 0.14);
  if (t < 0.33) return mix(c0, c1, t / 0.33);
  if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
  return mix(c2, c3, (t - 0.66) / 0.34);
}

void main() {
  float dash = 0.5 + 0.5 * sin(vAxial * 22.0 - uTime * uSpeed);
  float streak = smoothstep(0.12, 0.85, dash);
  float edgeFade = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
  float endsFade = smoothstep(0.0, 0.06, vAxial) * smoothstep(1.0, 0.88, vAxial);

  vec3 nasaSmoke = mix(vec3(0.84, 0.90, 0.98), vec3(1.0, 0.78, 0.55), clamp(vTemp, 0.0, 1.0) * 0.45);
  vec3 col = clamp(mix(thermalRamp(clamp(vTemp, 0.0, 1.0)), nasaSmoke, uNasaPalette), vec3(0.0), vec3(3.0));
  float alpha = clamp(streak * edgeFade * endsFade * uOpacity, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

const SCHLIEREN_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal + vec3(1e-6));
  vViewDir = normalize(-mv.xyz + vec3(1e-6));
  gl_Position = projectionMatrix * mv;
}
`;

const SCHLIEREN_FRAG = /* glsl */ `
precision highp float;
varying vec3 vNormal;
varying vec3 vViewDir;
uniform float uStrength;
uniform float uTime;
void main() {
  float ndv = abs(dot(normalize(vNormal + vec3(1e-6)), normalize(vViewDir + vec3(1e-6))));
  float fresnel = pow(max(0.0, 1.0 - clamp(ndv, 0.0, 1.0)), 2.4);
  float shimmer = 0.85 + 0.15 * sin(uTime * 28.0);
  float a = clamp(fresnel * uStrength * shimmer, 0.0, 0.55);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.76, 0.88, 1.0), a);
}
`;

/**
 * Wall-contained 96-ribbon NASA Smoke / CFD Thermal Streamline Wind Tunnel
 * with dirty-flagged geometry rebuilds (reverser deflection 45 deg forward & iris tracking)
 * plus Optical Schlieren Mach shock cones.
 */
export function createCfdWindTunnel(): CfdWindTunnelRig {
  const smokeGroup = new THREE.Group();
  smokeGroup.name = 'CfdWindTunnelSmoke';
  smokeGroup.visible = false;
  smokeGroup.userData.excludeFromFit = true;

  const schlierenGroup = new THREE.Group();
  schlierenGroup.name = 'OpticalSchlierenShocks';
  schlierenGroup.visible = false;
  schlierenGroup.userData.excludeFromFit = true;

  const ribbonMat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 14.0 },
      uNasaPalette: { value: 1.0 },
      uOpacity: { value: 0.48 },
    },
  });

  const ribbonCount = 96;
  const segs = 46;
  const xMin = -3.6;
  const xMax = 5.4;

  // Single merged BufferGeometry for all 96 ribbons => 1 draw call!
  const vertsPerRibbon = (segs + 1) * 2;
  const totalVerts = ribbonCount * vertsPerRibbon;
  const totalIndices = ribbonCount * segs * 6;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const axials = new Float32Array(totalVerts);
  const temps = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIndices);

  let iPtr = 0;
  for (let r = 0; r < ribbonCount; r++) {
    const base = r * vertsPerRibbon;
    for (let s = 0; s < segs; s++) {
      const a = base + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices[iPtr++] = a;
      indices[iPtr++] = c;
      indices[iPtr++] = b;
      indices[iPtr++] = b;
      indices[iPtr++] = c;
      indices[iPtr++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aAxial', new THREE.BufferAttribute(axials, 1));
  geo.setAttribute('aTemp', new THREE.BufferAttribute(temps, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mesh = new THREE.Mesh(geo, ribbonMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  smokeGroup.add(mesh);

  const rebuildRibbons = (reverserAmt: number, irisOpen: number) => {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    const axAttr = geo.attributes.aAxial as THREE.BufferAttribute;
    const tmpAttr = geo.attributes.aTemp as THREE.BufferAttribute;

    let vIdx = 0;
    for (let r = 0; r < ribbonCount; r++) {
      const isCore = r < 40;
      const ringFrac = isCore ? r / 40 : (r - 40) / 56;
      const baseAngle = ringFrac * Math.PI * 2 + (isCore ? 0.08 : 0.04);
      const radialBias = 0.22 + ((r * 37) % 100) / 170; // stays cleanly inside annulus walls
      const width = isCore ? 0.011 : 0.016;

      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        let x = lerp(xMin, xMax, u);
        let [rIn, rOut] = getExactAnnularBounds(x, isCore, irisOpen);
        let rad = lerp(rIn + 0.012, rOut - 0.012, radialBias);

        // Helical swirl in core through compressor & turbine
        let ang = baseAngle;
        if (isCore && x > -1.4 && x < 2.6) {
          ang += Math.sin((x + 1.4) * 1.4) * 0.42;
        }

        // Bypass reverser cascade deflection 45 deg forward when reverser deployed
        if (!isCore && reverserAmt > 0.05 && x > 0.32) {
          const over = x - 0.32;
          x = lerp(x, 0.36 - over * 0.58, reverserAmt);
          rad = lerp(rad, 1.06 + over * 0.58, reverserAmt);
        }

        const cy = Math.cos(ang);
        const cz = Math.sin(ang);
        const y = cy * rad;
        const z = cz * rad;
        // Ribbon tangent width perpendicular to radius
        const ty = -cz * width;
        const tz = cy * width;

        // Temperature normalization along engine stations
        let tNorm = 0.08;
        if (isCore) {
          if (x < -0.4) tNorm = 0.12;
          else if (x < 0.7) tNorm = lerp(0.14, 0.44, (x + 0.4) / 1.1);
          else if (x < 1.2) tNorm = lerp(0.5, 1.0, (x - 0.7) / 0.5);
          else tNorm = lerp(0.95, 0.52, Math.min(1, (x - 1.2) / 4.2));
        }

        posAttr.setXYZ(vIdx, x, y - ty, z - tz);
        uvAttr.setXY(vIdx, u, 0);
        axAttr.setX(vIdx, u);
        tmpAttr.setX(vIdx, tNorm);
        vIdx++;

        posAttr.setXYZ(vIdx, x, y + ty, z + tz);
        uvAttr.setXY(vIdx, u, 1);
        axAttr.setX(vIdx, u);
        tmpAttr.setX(vIdx, tNorm);
        vIdx++;
      }
    }
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    axAttr.needsUpdate = true;
    tmpAttr.needsUpdate = true;
  };

  rebuildRibbons(0, 0.35);

  // Optical Schlieren supersonic Mach shockwave shells behind exhaust nozzle
  const schMat = new THREE.ShaderMaterial({
    vertexShader: SCHLIEREN_VERT,
    fragmentShader: SCHLIEREN_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uStrength: { value: 0.45 },
      uTime: { value: 0 },
    },
  });

  const shockCones: THREE.Mesh[] = [];
  const coneGeo = new THREE.ConeGeometry(0.46, 0.52, 32, 1, true);
  coneGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(coneGeo, schMat);
    m.position.x = 3.05 + i * 0.42;
    const sc = 1.0 - i * 0.08;
    m.scale.set(sc, sc, sc);
    schlierenGroup.add(m);
    shockCones.push(m);
  }

  let lastRev = 0;
  let lastIris = 0.35;
  let enabled = false;
  let nasaPalette = true;
  let schlierenEnabled = false;

  return {
    smokeGroup,
    schlierenGroup,
    get enabled() {
      return enabled;
    },
    get nasaPalette() {
      return nasaPalette;
    },
    get schlierenEnabled() {
      return schlierenEnabled;
    },
    setEnabled(v: boolean) {
      enabled = v;
      smokeGroup.visible = v;
    },
    setNasaPalette(v: boolean) {
      nasaPalette = v;
      ribbonMat.uniforms.uNasaPalette.value = v ? 1.0 : 0.0;
    },
    setSchlierenEnabled(v: boolean) {
      schlierenEnabled = v;
      schlierenGroup.visible = v;
    },
    update(time, n1Pct, reverserAmt, irisOpen, m8, afterburnerAmt) {
      if (enabled) {
        if (Math.abs(reverserAmt - lastRev) > 0.015 || Math.abs(irisOpen - lastIris) > 0.025) {
          rebuildRibbons(reverserAmt, irisOpen);
          lastRev = reverserAmt;
          lastIris = irisOpen;
        }
        ribbonMat.uniforms.uTime.value = time;
        ribbonMat.uniforms.uSpeed.value = 5.0 + (n1Pct / 100) * 18.0;
        ribbonMat.uniforms.uOpacity.value = 0.25 + (n1Pct / 100) * 0.35;
      }

      if (schlierenEnabled) {
        schMat.uniforms.uTime.value = time;
        const machFactor = Math.max(0.08, Math.min(1.0, (m8 - 0.55) * 1.1 + afterburnerAmt * 0.65));
        schMat.uniforms.uStrength.value = machFactor * 0.58;
        for (let i = 0; i < shockCones.length; i++) {
          shockCones[i].position.x = 3.02 + i * (0.36 + afterburnerAmt * 0.08);
        }
      }
    },
    dispose() {
      geo.dispose();
      ribbonMat.dispose();
      coneGeo.dispose();
      schMat.dispose();
    },
  };
}
