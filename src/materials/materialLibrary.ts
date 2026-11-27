import * as THREE from 'three';
import type { ProceduralTexturePack } from './proceduralTextures';

export interface BlackbodyUniforms {
  uHeat: { value: number };
  uTime: { value: number };
  uGlowBoost: { value: number };
}

export interface FuelXrayUniforms {
  uTime: { value: number };
  uActive: { value: number };
  uFlowRate: { value: number };
  uPressure: { value: number };
}

export interface EngineMaterialLibrary {
  // Cold Section & Structures
  alPolished: THREE.MeshPhysicalMaterial;
  alMachined: THREE.MeshPhysicalMaterial;
  tiBlade: THREE.MeshPhysicalMaterial;
  tiCasing: THREE.MeshPhysicalMaterial;
  tiIntercase: THREE.MeshPhysicalMaterial;
  carbonFan: THREE.MeshPhysicalMaterial;
  tiLeadingEdge: THREE.MeshPhysicalMaterial;
  spinnerMat: THREE.MeshPhysicalMaterial;
  acousticLiner: THREE.MeshStandardMaterial;
  nacelleWhite: THREE.MeshPhysicalMaterial;
  pylonDark: THREE.MeshStandardMaterial;
  cutCapMat: THREE.MeshStandardMaterial;
  xrayGlass: THREE.MeshPhysicalMaterial;

  // Shafts, Bearings, Gears, AGB
  steelShaft: THREE.MeshPhysicalMaterial;
  hardenedGear: THREE.MeshPhysicalMaterial;
  bronzeCage: THREE.MeshPhysicalMaterial;
  mgGearbox: THREE.MeshStandardMaterial;
  agbUnitDark: THREE.MeshStandardMaterial;
  oilAmberGlass: THREE.MeshPhysicalMaterial;
  torqueStripePaint: THREE.MeshStandardMaterial;

  // Dressings, Pipes & Fuel System
  fuelManifoldMat: THREE.MeshPhysicalMaterial;
  fuelTubeXrayMat: THREE.MeshPhysicalMaterial;
  oilLineGold: THREE.MeshPhysicalMaterial;
  bleedDuctSilver: THREE.MeshPhysicalMaterial;
  braidedHose: THREE.MeshStandardMaterial;
  ignLeadOrange: THREE.MeshStandardMaterial;
  ceramicInsulator: THREE.MeshPhysicalMaterial;
  dataPlateMat: THREE.MeshStandardMaterial;
  exciterBoxMat: THREE.MeshStandardMaterial;
  anodizedRed: THREE.MeshPhysicalMaterial;
  anodizedBlue: THREE.MeshPhysicalMaterial;
  anodizedGold: THREE.MeshPhysicalMaterial;
  honeycombSeal: THREE.MeshStandardMaterial;
  kevlarBand: THREE.MeshStandardMaterial;

  // Hot Section (Blackbody thermal shader injected, NO MeshPhysicalMaterial.anisotropy)
  hpcInconelBright: THREE.MeshPhysicalMaterial;
  inconelHot: THREE.MeshPhysicalMaterial;
  flameLinerTbc: THREE.MeshPhysicalMaterial;
  hptBladeMat: THREE.MeshPhysicalMaterial;
  hptSerpentineMat: THREE.MeshStandardMaterial;
  lptBladeMat: THREE.MeshPhysicalMaterial;
  exhaustIridescent: THREE.MeshPhysicalMaterial;
  dimpledBlanket: THREE.MeshStandardMaterial;
  afterburnerLiner: THREE.MeshPhysicalMaterial;

  // Shared Dynamic Uniforms
  combHeatUniforms: BlackbodyUniforms;
  hptHeatUniforms: BlackbodyUniforms;
  lptHeatUniforms: BlackbodyUniforms;
  nozzleHeatUniforms: BlackbodyUniforms;
  fuelXrayUniforms: FuelXrayUniforms;

  setCutCapStyle: (style: 'crimson' | 'silver') => void;
  updateThermalUniforms: (
    timeSec: number,
    combHeat: number,
    hptHeat: number,
    lptHeat: number,
    nozzleHeat: number,
    afterburnerAmt: number,
    fuelXrayOn: boolean,
    fuelFlowRate: number,
    fuelPressureNorm: number,
  ) => void;
  dispose: () => void;
}

/**
 * Injects physically inspired Planck blackbody thermal incandescence into hot-section PBR materials.
 */
function injectBlackbodyIncandescence(
  mat: THREE.MeshPhysicalMaterial,
  uniforms: BlackbodyUniforms,
  peakTint: THREE.Color,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeat = uniforms.uHeat;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uGlowBoost = uniforms.uGlowBoost;
    shader.uniforms.uPeakTint = { value: peakTint };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBbLocalPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBbLocalPos = position;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uHeat;
        uniform float uTime;
        uniform float uGlowBoost;
        uniform vec3 uPeakTint;
        varying vec3 vBbLocalPos;
        vec3 blackbodyRamp(float h) {
          vec3 c0 = vec3(0.0);
          vec3 c1 = vec3(0.26, 0.022, 0.003);
          vec3 c2 = vec3(0.58, 0.12, 0.012);
          vec3 c3 = vec3(0.92, 0.34, 0.055);
          if (h < 0.38) return mix(c0, c1, smoothstep(0.12, 0.38, h));
          if (h < 0.76) return mix(c1, c2, (h - 0.38) / 0.38);
          return mix(c2, c3, clamp((h - 0.76) / 0.24, 0.0, 1.0));
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uHeat > 0.002) {
          float shimmer = 0.94 + 0.06 * sin(uTime * 11.0 + vBbLocalPos.x * 16.0 + vBbLocalPos.y * 12.0);
          float hClamped = clamp(uHeat * shimmer, 0.0, 1.25);
          vec3 bbOut = clamp(blackbodyRamp(hClamped) * uPeakTint * uGlowBoost, vec3(0.0), vec3(1.4));
          totalEmissiveRadiance += bbOut;
        }`,
      );
  };
  mat.customProgramCacheKey = () => `bb_${peakTint.getHexString()}`;
}

/**
 * Injects traveling pressurized fuel-pulse veins when Fuel Flow X-Ray is enabled.
 */
function injectFuelFlowPulse(mat: THREE.MeshPhysicalMaterial, uniforms: FuelXrayUniforms): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uActive = uniforms.uActive;
    shader.uniforms.uFlowRate = uniforms.uFlowRate;
    shader.uniforms.uPressure = uniforms.uPressure;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFuelWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vFuelWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uActive;
        uniform float uFlowRate;
        uniform float uPressure;
        varying vec3 vFuelWorldPos;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uActive > 0.01) {
          float speed = 3.5 + uFlowRate * 11.0;
          float wave = 0.5 + 0.5 * sin(vFuelWorldPos.x * 36.0 + atan(vFuelWorldPos.y, vFuelWorldPos.z + 1e-5) * 6.0 - uTime * speed);
          float pulse = pow(max(0.0, wave), 3.0);
          vec3 fuelGlow = mix(vec3(0.18, 0.72, 1.15), vec3(0.45, 0.96, 1.45), clamp(uPressure, 0.0, 1.0));
          totalEmissiveRadiance += clamp(fuelGlow * (0.35 + 1.35 * pulse) * uActive, vec3(0.0), vec3(4.5));
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'fuel_xray_pulse';
}

/**
 * Builds the complete PBR aerospace material library.
 * Strictly ZERO `anisotropy` property on MeshPhysicalMaterial to eliminate NaN specular spikes under bloom.
 */
export function createMaterialLibrary(tex: ProceduralTexturePack): EngineMaterialLibrary {
  const allMats: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    allMats.push(m);
    return m;
  };

  const combHeatUniforms: BlackbodyUniforms = { uHeat: { value: 0.75 }, uTime: { value: 0 }, uGlowBoost: { value: 0.42 } };
  const hptHeatUniforms: BlackbodyUniforms = { uHeat: { value: 0.65 }, uTime: { value: 0 }, uGlowBoost: { value: 0.46 } };
  const lptHeatUniforms: BlackbodyUniforms = { uHeat: { value: 0.35 }, uTime: { value: 0 }, uGlowBoost: { value: 0.24 } };
  const nozzleHeatUniforms: BlackbodyUniforms = { uHeat: { value: 0.3 }, uTime: { value: 0 }, uGlowBoost: { value: 0.32 } };
  const fuelXrayUniforms: FuelXrayUniforms = {
    uTime: { value: 0 },
    uActive: { value: 0 },
    uFlowRate: { value: 0.5 },
    uPressure: { value: 0.6 },
  };

  // Cold Section & Structural Metals (envMapIntensity strictly <= 0.72, ZERO anisotropy)
  const alPolished = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xdbe2ec,
      metalness: 0.94,
      roughness: 0.17,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.72,
    }),
  );

  const alMachined = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xbac3d0,
      map: tex.brushedAlbedo,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: tex.brushedRough,
      metalness: 0.88,
      roughness: 0.32,
      envMapIntensity: 0.72,
    }),
  );

  const tiBlade = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xa6b0be,
      map: tex.brushedAlbedo,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      metalness: 0.84,
      roughness: 0.28,
      iridescence: 0.16,
      iridescenceIOR: 1.45,
      envMapIntensity: 0.72,
    }),
  );

  const tiCasing = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x6f7987,
      map: tex.brushedAlbedo,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalness: 0.82,
      roughness: 0.4,
      envMapIntensity: 0.68,
    }),
  );

  const tiIntercase = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x7b8390,
      normalMap: tex.castGrainNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      metalness: 0.78,
      roughness: 0.46,
      envMapIntensity: 0.65,
    }),
  );

  const carbonFan = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x2c3442,
      map: tex.carbonTwillAlbedo,
      normalMap: tex.carbonTwillNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      metalness: 0.24,
      roughness: 0.28,
      clearcoat: 0.65,
      clearcoatRoughness: 0.20,
      envMapIntensity: 0.72,
    }),
  );

  const tiLeadingEdge = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xc8d2de,
      metalness: 0.94,
      roughness: 0.16,
      envMapIntensity: 0.72,
    }),
  );

  const spinnerMat = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.spinnerSpiralAlbedo,
      metalness: 0.18,
      roughness: 0.36,
      clearcoat: 0.45,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.65,
    }),
  );

  const acousticLiner = reg(
    new THREE.MeshStandardMaterial({
      color: 0x86909e,
      map: tex.acousticHoneycombAlbedo,
      normalMap: tex.acousticHoneycombNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      metalness: 0.42,
      roughness: 0.62,
      envMapIntensity: 0.55,
    }),
  );

  const nacelleWhite = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xdce2eb,
      map: tex.nacellePanelAlbedo,
      normalMap: tex.nacellePanelNormal,
      normalScale: new THREE.Vector2(0.3, 0.3),
      metalness: 0.12,
      roughness: 0.28,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.72,
    }),
  );

  const pylonDark = reg(
    new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.3, 0.3),
      metalness: 0.68,
      roughness: 0.44,
      envMapIntensity: 0.62,
    }),
  );

  const cutCapMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x9e2323,
      roughness: 0.48,
      metalness: 0.22,
      envMapIntensity: 0.48,
      side: THREE.DoubleSide,
    }),
  );

  const xrayGlass = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x9ec5e8,
      metalness: 0.08,
      roughness: 0.12,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      envMapIntensity: 0.65,
      side: THREE.DoubleSide,
    }),
  );

  // Shafts, Gears & Bearings
  const steelShaft = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x8c97a6,
      map: tex.brushedAlbedo,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      metalness: 0.94,
      roughness: 0.24,
      envMapIntensity: 0.72,
    }),
  );

  const hardenedGear = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x9ca5b0,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      metalness: 0.92,
      roughness: 0.28,
      envMapIntensity: 0.72,
    }),
  );

  const bronzeCage = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xc29354,
      metalness: 0.88,
      roughness: 0.3,
      envMapIntensity: 0.72,
    }),
  );

  const mgGearbox = reg(
    new THREE.MeshStandardMaterial({
      color: 0x454d58,
      normalMap: tex.castGrainNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      metalness: 0.64,
      roughness: 0.54,
      envMapIntensity: 0.58,
    }),
  );

  const agbUnitDark = reg(
    new THREE.MeshStandardMaterial({
      color: 0x2a313b,
      normalMap: tex.castGrainNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalness: 0.56,
      roughness: 0.48,
      envMapIntensity: 0.58,
    }),
  );

  const oilAmberGlass = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd98a1c,
      emissive: 0x422004,
      emissiveIntensity: 0.45,
      metalness: 0.05,
      roughness: 0.14,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 0.72,
    }),
  );

  const torqueStripePaint = reg(
    new THREE.MeshStandardMaterial({
      color: 0xe6b822,
      roughness: 0.52,
      metalness: 0.05,
    }),
  );

  // Piping, Dressings & Fuel System
  const fuelManifoldMat = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xc8a464,
      metalness: 0.88,
      roughness: 0.28,
      envMapIntensity: 0.72,
    }),
  );
  injectFuelFlowPulse(fuelManifoldMat, fuelXrayUniforms);

  const fuelTubeXrayMat = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xb8c3d0,
      metalness: 0.9,
      roughness: 0.24,
      envMapIntensity: 0.72,
    }),
  );
  injectFuelFlowPulse(fuelTubeXrayMat, fuelXrayUniforms);

  const oilLineGold = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xc7993c,
      metalness: 0.86,
      roughness: 0.3,
      envMapIntensity: 0.7,
    }),
  );

  const bleedDuctSilver = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xb6c0cc,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      metalness: 0.9,
      roughness: 0.28,
      envMapIntensity: 0.72,
    }),
  );

  const braidedHose = reg(
    new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      map: tex.braidedSteelAlbedo,
      normalMap: tex.braidedSteelNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      metalness: 0.76,
      roughness: 0.42,
      envMapIntensity: 0.65,
    }),
  );

  const ignLeadOrange = reg(
    new THREE.MeshStandardMaterial({
      color: 0xc95424,
      roughness: 0.44,
      metalness: 0.25,
      envMapIntensity: 0.52,
    }),
  );

  const ceramicInsulator = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xeae5dc,
      metalness: 0.04,
      roughness: 0.22,
      clearcoat: 0.4,
      envMapIntensity: 0.6,
    }),
  );

  const dataPlateMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.dataPlateAlbedo,
      metalness: 0.45,
      roughness: 0.4,
      envMapIntensity: 0.6,
    }),
  );

  const exciterBoxMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.exciterStencilAlbedo,
      metalness: 0.38,
      roughness: 0.44,
      envMapIntensity: 0.56,
    }),
  );

  const anodizedRed = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xb52424,
      metalness: 0.76,
      roughness: 0.26,
      clearcoat: 0.42,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.7,
    }),
  );

  const anodizedBlue = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x2068a8,
      metalness: 0.76,
      roughness: 0.26,
      clearcoat: 0.42,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.7,
    }),
  );

  const anodizedGold = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4a438,
      metalness: 0.86,
      roughness: 0.24,
      clearcoat: 0.36,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.72,
    }),
  );

  const honeycombSeal = reg(
    new THREE.MeshStandardMaterial({
      color: 0x2b3038,
      map: tex.acousticHoneycombAlbedo,
      normalMap: tex.acousticHoneycombNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      metalness: 0.62,
      roughness: 0.64,
      envMapIntensity: 0.5,
    }),
  );

  const kevlarBand = reg(
    new THREE.MeshStandardMaterial({
      color: 0xc8a94e,
      map: tex.braidedSteelAlbedo,
      normalMap: tex.braidedSteelNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      metalness: 0.14,
      roughness: 0.68,
      envMapIntensity: 0.45,
    }),
  );

  // Hot Section Materials (Heat-oxidation iridescence + Planck Blackbody on liners/blades)
  const hpcInconelBright = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x9e8c76,
      map: tex.brushedAlbedo,
      normalMap: tex.brushedNormal,
      normalScale: new THREE.Vector2(0.36, 0.36),
      metalness: 0.82,
      roughness: 0.30,
      iridescence: 0.55,
      iridescenceIOR: 1.58,
      envMapIntensity: 0.72,
    }),
  );

  const inconelHot = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x8a7e74,
      map: tex.inconelAlbedo,
      normalMap: tex.inconelNormal,
      normalScale: new THREE.Vector2(0.46, 0.46),
      metalness: 0.85,
      roughness: 0.32,
      iridescence: 0.42,
      iridescenceIOR: 1.6,
      envMapIntensity: 0.72,
    }),
  );

  const flameLinerTbc = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xb2a696,
      map: tex.flameLinerTbcAlbedo,
      normalMap: tex.flameLinerTbcNormal,
      normalScale: new THREE.Vector2(0.82, 0.82),
      metalness: 0.34,
      roughness: 0.58,
      envMapIntensity: 0.56,
    }),
  );
  injectBlackbodyIncandescence(flameLinerTbc, combHeatUniforms, new THREE.Color(1.0, 0.86, 0.72));

  const hptBladeMat = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xa69888,
      map: tex.filmCooledAlbedo,
      normalMap: tex.filmCooledNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      metalness: 0.82,
      roughness: 0.34,
      iridescence: 0.32,
      iridescenceIOR: 1.55,
      envMapIntensity: 0.7,
    }),
  );
  injectBlackbodyIncandescence(hptBladeMat, hptHeatUniforms, new THREE.Color(1.0, 0.88, 0.76));

  const hptSerpentineMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x3b86b8,
      emissive: 0x164a72,
      emissiveIntensity: 0.85,
      roughness: 0.36,
      metalness: 0.35,
    }),
  );

  const lptBladeMat = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x86817f,
      map: tex.inconelAlbedo,
      normalMap: tex.inconelNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalness: 0.86,
      roughness: 0.36,
      iridescence: 0.28,
      iridescenceIOR: 1.5,
      envMapIntensity: 0.7,
    }),
  );
  injectBlackbodyIncandescence(lptBladeMat, lptHeatUniforms, new THREE.Color(1.0, 0.8, 0.65));

  const exhaustIridescent = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x767882,
      map: tex.inconelAlbedo,
      normalMap: tex.inconelNormal,
      normalScale: new THREE.Vector2(0.48, 0.48),
      metalness: 0.88,
      roughness: 0.30,
      iridescence: 0.38,
      iridescenceIOR: 1.38,
      envMapIntensity: 0.72,
    }),
  );
  Object.assign(exhaustIridescent, {
    iridescenceThicknessMinimum: 140,
    iridescenceThicknessMaximum: 290,
  });
  injectBlackbodyIncandescence(exhaustIridescent, nozzleHeatUniforms, new THREE.Color(1.0, 0.76, 0.56));

  const dimpledBlanket = reg(
    new THREE.MeshStandardMaterial({
      color: 0xa2a8b2,
      map: tex.dimpledBlanketAlbedo,
      normalMap: tex.dimpledBlanketNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      metalness: 0.78,
      roughness: 0.38,
      envMapIntensity: 0.66,
    }),
  );

  const afterburnerLiner = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x5c5755,
      map: tex.flameLinerTbcAlbedo,
      normalMap: tex.flameLinerTbcNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      metalness: 0.62,
      roughness: 0.48,
      envMapIntensity: 0.56,
    }),
  );
  injectBlackbodyIncandescence(afterburnerLiner, nozzleHeatUniforms, new THREE.Color(1.0, 0.82, 0.6));

  return {
    alPolished,
    alMachined,
    tiBlade,
    tiCasing,
    tiIntercase,
    carbonFan,
    tiLeadingEdge,
    spinnerMat,
    acousticLiner,
    nacelleWhite,
    pylonDark,
    cutCapMat,
    xrayGlass,
    steelShaft,
    hardenedGear,
    bronzeCage,
    mgGearbox,
    agbUnitDark,
    oilAmberGlass,
    torqueStripePaint,
    fuelManifoldMat,
    fuelTubeXrayMat,
    oilLineGold,
    bleedDuctSilver,
    braidedHose,
    ignLeadOrange,
    ceramicInsulator,
    dataPlateMat,
    exciterBoxMat,
    anodizedRed,
    anodizedBlue,
    anodizedGold,
    honeycombSeal,
    kevlarBand,
    hpcInconelBright,
    inconelHot,
    flameLinerTbc,
    hptBladeMat,
    hptSerpentineMat,
    lptBladeMat,
    exhaustIridescent,
    dimpledBlanket,
    afterburnerLiner,
    combHeatUniforms,
    hptHeatUniforms,
    lptHeatUniforms,
    nozzleHeatUniforms,
    fuelXrayUniforms,
    setCutCapStyle(style: 'crimson' | 'silver') {
      if (style === 'crimson') {
        cutCapMat.color.setHex(0x9e2323);
        cutCapMat.metalness = 0.22;
        cutCapMat.roughness = 0.48;
      } else {
        cutCapMat.color.setHex(0xc8d0dc);
        cutCapMat.metalness = 0.88;
        cutCapMat.roughness = 0.26;
      }
    },
    updateThermalUniforms(
      timeSec,
      combHeat,
      hptHeat,
      lptHeat,
      nozzleHeat,
      afterburnerAmt,
      fuelXrayOn,
      fuelFlowRate,
      fuelPressureNorm,
    ) {
      combHeatUniforms.uTime.value = timeSec;
      combHeatUniforms.uHeat.value = combHeat;
      hptHeatUniforms.uTime.value = timeSec;
      hptHeatUniforms.uHeat.value = hptHeat;
      lptHeatUniforms.uTime.value = timeSec;
      lptHeatUniforms.uHeat.value = lptHeat;
      nozzleHeatUniforms.uTime.value = timeSec;
      nozzleHeatUniforms.uHeat.value = Math.max(nozzleHeat, afterburnerAmt * 1.15);

      fuelXrayUniforms.uTime.value = timeSec;
      fuelXrayUniforms.uActive.value = fuelXrayOn ? 1.0 : 0.0;
      fuelXrayUniforms.uFlowRate.value = fuelFlowRate;
      fuelXrayUniforms.uPressure.value = fuelPressureNorm;
    },
    dispose() {
      for (const m of allMats) m.dispose();
    },
  };
}
