import * as THREE from 'three';
import type { StudioTheme } from '../config/state';

export interface StudioLightingRig {
  envRT: THREE.WebGLRenderTarget;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  combustorLight: THREE.PointLight;
  turbineGlowLight: THREE.PointLight;
  sparkLight: THREE.PointLight;
  exhaustLight: THREE.PointLight;
  surgeLight: THREE.PointLight;
  borescopeLight: THREE.PointLight;
  compressorFillLight: THREE.PointLight;
  applyTheme: (theme: StudioTheme) => void;
  dispose: () => void;
}

/**
 * V11 Golden-Master Bespoke Procedural HDR Softbox Studio IBL + Museum-Grade V-Ray Rig:
 * - Two parallel overhead warm-white Key Strip Softboxes aligned with engine +X axis
 * - Twin cool-sapphire Cyclorama Flank Fill Panels
 * - High-contrast Silver-White Rim Strip + Front-Left Intake Softbox
 * - Three Matte Obsidian Negative-Fill Black Bounce Cards for razor-sharp dark bevel contrast
 * - Softbox intensities scaled cleanly into [1.80..2.35] (strictly below 2.48 bloom threshold)
 * - Sharp PMREM sigma=0.018 matching V11 metallic specular brilliance with zero bloom blowouts
 */
export function createStudioLighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  enableShadows: boolean,
): StudioLightingRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x05070b);

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    look: [number, number, number],
    colorHex: number,
    intensity: number,
  ) => {
    const capped = Math.min(2.35, intensity);
    const c = new THREE.Color(colorHex).multiplyScalar(capped);
    const mat = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(look[0], look[1], look[2]);
    envScene.add(mesh);
  };

  // V11 Exact Bespoke Studio Softbox Layout (scaled cleanly to [1.80 .. 2.35] below 2.48 bloom threshold)
  // Two long overhead Key Strip Softboxes aligned parallel to engine X-axis
  addSoftbox(18.0, 2.2, [0.5, 7.2, 2.8], [0.5, 0, 0], 0xfff9f0, 2.25);
  addSoftbox(18.0, 2.2, [0.5, 7.2, -2.8], [0.5, 0, 0], 0xfff9f0, 2.25);
  // Cool-sapphire Cyclorama Fill Panels on flanks
  addSoftbox(14.0, 5.2, [0.0, 1.4, 8.5], [0.0, 0, 0], 0xc9dff7, 1.82);
  addSoftbox(14.0, 5.2, [0.0, 1.4, -8.5], [0.0, 0, 0], 0xc9dff7, 1.82);
  // High-contrast Silver-White Rim Strip behind/top + Front-left Intake Key Panel
  addSoftbox(16.0, 1.6, [-4.5, 5.8, -7.2], [0.0, 0, 0], 0xeaf3ff, 2.35);
  addSoftbox(7.0, 3.6, [-9.0, 1.8, 2.2], [0.0, 0, 0], 0xf0f5ff, 2.05);
  // Matte obsidian Negative-Fill Black Bounce Cards between softboxes for crisp dark bevel contrast
  addSoftbox(18.0, 2.4, [0.5, 6.8, 0.0], [0.5, 0, 0], 0x040609, 1.0);
  addSoftbox(18.0, 3.2, [0.5, -5.0, 4.8], [0.5, 0, 0], 0x040609, 1.0);
  addSoftbox(18.0, 3.2, [0.5, -5.0, -4.8], [0.5, 0, 0], 0x040609, 1.0);

  const envRT = pmrem.fromScene(envScene, 0.018);
  scene.environment = envRT.texture;
  pmrem.dispose();

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });

  // V11 Exact Aerospace Studio Light Rig
  const hemiLight = new THREE.HemisphereLight(0xdce6f2, 0x10141c, 0.40);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.55);
  keyLight.position.set(4.5, 6.4, 5.8);
  keyLight.castShadow = enableShadows;
  if (enableShadows) {
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 24.0;
    const dSh = 5.4;
    keyLight.shadow.camera.left = -dSh;
    keyLight.shadow.camera.right = dSh;
    keyLight.shadow.camera.top = dSh;
    keyLight.shadow.camera.bottom = -dSh;
    keyLight.shadow.bias = -0.00035;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xc9dff7, 0.65);
  fillLight.position.set(-5.2, 2.0, 3.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xeaf3ff, 1.08);
  rimLight.position.set(-3.8, 4.2, -5.8);
  scene.add(rimLight);

  // Dynamic Internal Engine Lights (Combustor, Turbine Gas Stream, 20kV Spark, Exhaust, Surge, Borescope LED)
  const combustorLight = new THREE.PointLight(0xff7a24, 1.2, 1.9, 2.0);
  combustorLight.position.set(0.92, 0.08, 0.24);
  scene.add(combustorLight);

  const turbineGlowLight = new THREE.PointLight(0xff5e18, 0.85, 2.0, 2.0);
  turbineGlowLight.position.set(1.62, 0.10, 0.30);
  scene.add(turbineGlowLight);

  const sparkLight = new THREE.PointLight(0x7dd3fc, 0.0, 1.4, 2.0);
  sparkLight.position.set(0.84, 0.24, 0.28);
  scene.add(sparkLight);

  const exhaustLight = new THREE.PointLight(0xff6b1a, 1.35, 5.4, 1.8);
  exhaustLight.position.set(3.45, -0.04, 0.0);
  scene.add(exhaustLight);

  const surgeLight = new THREE.PointLight(0xff5511, 0.0, 4.4, 1.8);
  surgeLight.position.set(-1.75, 0.0, 0.22);
  scene.add(surgeLight);

  const borescopeLight = new THREE.PointLight(0xf0f9ff, 0.0, 2.0, 1.8);
  scene.add(borescopeLight);

  // Gentle internal cutaway inspection fill light so HPC Stages 5-10 shine crisply without black voids
  const compressorFillLight = new THREE.PointLight(0xdcebff, 0.45, 2.6, 2.0);
  compressorFillLight.position.set(0.18, 0.20, 0.62);
  scene.add(compressorFillLight);

  const applyTheme = (theme: StudioTheme) => {
    if (theme === 'obsidian') {
      scene.background = new THREE.Color(0x070a10);
      scene.fog = new THREE.FogExp2(0x070a10, 0.028);
      hemiLight.intensity = 0.40;
      keyLight.intensity = 1.55;
      fillLight.intensity = 0.65;
      rimLight.intensity = 1.08;
    } else if (theme === 'imax') {
      scene.background = new THREE.Color(0x010203);
      scene.fog = new THREE.FogExp2(0x010203, 0.036);
      hemiLight.intensity = 0.28;
      keyLight.intensity = 1.72;
      fillLight.intensity = 0.52;
      rimLight.intensity = 1.15;
    } else {
      scene.background = new THREE.Color(0xdce2eb);
      scene.fog = new THREE.FogExp2(0xdce2eb, 0.014);
      hemiLight.intensity = 0.82;
      keyLight.intensity = 1.65;
      fillLight.intensity = 0.72;
      rimLight.intensity = 1.02;
    }
  };

  applyTheme('obsidian');

  return {
    envRT,
    keyLight,
    rimLight,
    fillLight,
    hemiLight,
    combustorLight,
    turbineGlowLight,
    sparkLight,
    exhaustLight,
    surgeLight,
    borescopeLight,
    compressorFillLight,
    applyTheme,
    dispose() {
      envRT.dispose();
    },
  };
}
