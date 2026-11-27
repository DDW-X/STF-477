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
 * Generates an HDR studio softbox PMREM environment (strictly capped <= 1.75 intensity to prevent bloom blowouts)
 * plus a balanced 3-point aerospace CAD light rig and dynamic thermal/spark point lights.
 */
export function createStudioLighting(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  enableShadows: boolean,
): StudioLightingRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0e14);

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    look: [number, number, number],
    colorHex: number,
    intensity: number,
  ) => {
    // Strictly cap HDR softbox emission <= 1.65 to prevent HalfFloat bloom blowouts
    const capped = Math.min(1.65, intensity);
    const c = new THREE.Color(colorHex).multiplyScalar(capped);
    const mat = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(look[0], look[1], look[2]);
    envScene.add(mesh);
  };

  // Overhead elongated aerospace softbox strip
  addSoftbox(14, 4.2, [0, 7.5, 2.5], [0, 0, 0], 0xe8eff8, 1.62);
  // Warm key softbox front-right
  addSoftbox(8, 5, [6.5, 3.2, 6.2], [0, 0, 0], 0xffeedd, 1.42);
  // Cool rim softbox rear-left
  addSoftbox(9, 4.5, [-6.5, 2.6, -5.5], [0, 0, 0], 0xbfd8f8, 1.32);
  // Subtle lower studio floor bounce card
  addSoftbox(16, 12, [0, -6.5, 0], [0, 0, 0], 0x2a3342, 0.68);

  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  // Dispose temporary envScene geometries & materials (never added to main scene)
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });

  // 3-Point Aerospace Studio Lights
  const hemiLight = new THREE.HemisphereLight(0xd8e4f5, 0x1d2330, 0.65);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.1);
  keyLight.position.set(5.2, 6.4, 5.8);
  keyLight.castShadow = enableShadows;
  if (enableShadows) {
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 18.0;
    keyLight.shadow.camera.left = -4.8;
    keyLight.shadow.camera.right = 4.8;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.bias = -0.0005;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xa8c8f0, 1.25);
  rimLight.position.set(-5.8, 3.6, -4.4);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xdbe6f6, 0.78);
  fillLight.position.set(-2.5, -2.2, 5.5);
  scene.add(fillLight);

  // Dynamic Internal Engine Lights (Combustor, Turbine Gas Stream, 20kV Spark, Exhaust, Surge, Borescope LED)
  const combustorLight = new THREE.PointLight(0xff6218, 1.2, 2.0, 2.0);
  combustorLight.position.set(0.95, 0.12, 0.28);
  scene.add(combustorLight);

  const turbineGlowLight = new THREE.PointLight(0xff5a14, 0.85, 2.0, 2.0);
  turbineGlowLight.position.set(1.62, 0.14, 0.34);
  scene.add(turbineGlowLight);

  const sparkLight = new THREE.PointLight(0x66ccff, 0.0, 1.8, 2.0);
  sparkLight.position.set(0.84, 0.28, 0.26);
  scene.add(sparkLight);

  const exhaustLight = new THREE.PointLight(0xff6e24, 1.4, 4.2, 1.8);
  exhaustLight.position.set(3.25, 0.0, 0.0);
  scene.add(exhaustLight);

  const surgeLight = new THREE.PointLight(0xff5518, 0.0, 4.5, 1.6);
  surgeLight.position.set(-1.95, 0.0, 0.25);
  scene.add(surgeLight);

  const borescopeLight = new THREE.PointLight(0xeef6ff, 0.0, 1.4, 1.5);
  scene.add(borescopeLight);

  // Subtle cool-white internal cutaway inspection fill light inside LPC/HPC compressor corridor
  const compressorFillLight = new THREE.PointLight(0xdcebff, 0.55, 2.8, 2.0);
  compressorFillLight.position.set(0.18, 0.22, 0.64);
  scene.add(compressorFillLight);

  const applyTheme = (theme: StudioTheme) => {
    if (theme === 'obsidian') {
      scene.background = new THREE.Color(0x07090e);
      scene.fog = new THREE.FogExp2(0x07090e, 0.032);
      hemiLight.intensity = 0.65;
      keyLight.intensity = 2.1;
    } else if (theme === 'imax') {
      scene.background = new THREE.Color(0x010203);
      scene.fog = new THREE.FogExp2(0x010203, 0.04);
      hemiLight.intensity = 0.45;
      keyLight.intensity = 2.35;
    } else {
      scene.background = new THREE.Color(0xdce2eb);
      scene.fog = new THREE.FogExp2(0xdce2eb, 0.016);
      hemiLight.intensity = 1.0;
      keyLight.intensity = 2.15;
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
