import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityTier } from '../config/state';
import type { EngineMode } from '../physics/TurbofanPhysicsEngine';
import {
  BokehDofShader,
  CinemaGradeShader,
  FlirThermalShader,
  HeatHazeShader,
  SanitizeNaNShader,
} from '../shaders/postShaders';

export interface RenderPipeline {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  maxTextureSize: number;
  resolution: THREE.Vector2;
  setQualityTier: (tier: QualityTier) => void;
  resize: (width: number, height: number) => void;
  renderFrame: (params: {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    time: number;
    engineMode: EngineMode;
    combIntensity: number;
    afterburnerAmt: number;
    sparkPulse: number;
    dofEnabled: boolean;
    dofFocusDist: number;
    dofAperture: number;
    flirEnabled: boolean;
  }) => void;
  afterDraw: (cb: () => void) => void;
  dispose: () => void;
}

/**
 * Three.js r187+ Stable Render Pipeline:
 * - Opaque alpha:false WebGL2 context with PCFShadowMap and AgXToneMapping (exposure 0.94)
 * - Standard EffectComposer with RenderPass -> HeatHaze -> SanitizeNaNPass -> UnrealBloomPass -> BokehDoF -> FLIR -> Grade -> OutputPass
 * - Zero custom depth-texture feedback loops; SanitizeNaNPass guarantees zero NaN/Inf white-screen floods.
 */
export function createRenderPipeline(container: HTMLElement): RenderPipeline {
  const probeCanvas = document.createElement('canvas');
  const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
  let rendererName = '';
  let maxTextureSize = 4096;
  if (probeGl) {
    const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      rendererName = String(probeGl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    }
    maxTextureSize = Number(probeGl.getParameter(probeGl.MAX_TEXTURE_SIZE) || 4096);
  }
  const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(isSoftwareGl ? 0.6 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  container.appendChild(renderer.domElement);

  const onContextLost = (e: Event) => {
    e.preventDefault();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

  const width = Math.max(320, container.clientWidth || window.innerWidth);
  const height = Math.max(200, container.clientHeight || window.innerHeight);
  renderer.setSize(width, height, false);

  const resolution = new THREE.Vector2(width, height);
  let qualityTier: QualityTier = isSoftwareGl ? 'PERF' : 'ULTRA';

  let composer: EffectComposer | null = null;
  let renderPass: RenderPass | null = null;
  let heatHazePass: ShaderPass | null = null;
  let sanitizePass: ShaderPass | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let dofPass: ShaderPass | null = null;
  let flirPass: ShaderPass | null = null;
  let gradePass: ShaderPass | null = null;
  let outputPass: OutputPass | null = null;

  const ensureComposer = (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => {
    if (isSoftwareGl || composer) return;
    const rtW = Math.max(1, Math.floor(width * renderer.getPixelRatio()));
    const rtH = Math.max(1, Math.floor(height * renderer.getPixelRatio()));
    resolution.set(rtW, rtH);

    const composerRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    composer = new EffectComposer(renderer, composerRT);

    renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    heatHazePass = new ShaderPass(HeatHazeShader);
    composer.addPass(heatHazePass);

    // Mandatory NaN / Inf / HDR firewall immediately before UnrealBloomPass
    sanitizePass = new ShaderPass(SanitizeNaNShader);
    composer.addPass(sanitizePass);

    // Strictly calibrated bloom: threshold=2.65, radius=0.22, strength dynamically <= 0.16 (0.0 in OFF/DRY)
    bloomPass = new UnrealBloomPass(new THREE.Vector2(rtW, rtH), 0.12, 0.22, 2.65);
    composer.addPass(bloomPass);

    dofPass = new ShaderPass(BokehDofShader);
    dofPass.uniforms.uResolution.value.set(rtW, rtH);
    dofPass.uniforms.uEnabled.value = 0.0;
    composer.addPass(dofPass);

    flirPass = new ShaderPass(FlirThermalShader);
    composer.addPass(flirPass);

    gradePass = new ShaderPass(CinemaGradeShader);
    composer.addPass(gradePass);

    outputPass = new OutputPass();
    composer.addPass(outputPass);
  };

  const resize = (w: number, h: number) => {
    const safeW = Math.max(320, Math.floor(w));
    const safeH = Math.max(200, Math.floor(h));
    const dpr = isSoftwareGl
      ? 0.6
      : qualityTier === 'PERF'
        ? 1
        : qualityTier === 'HIGH'
          ? Math.min(window.devicePixelRatio || 1, 1.5)
          : Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(safeW, safeH, false);

    const rtW = Math.max(1, Math.floor(safeW * dpr));
    const rtH = Math.max(1, Math.floor(safeH * dpr));
    resolution.set(rtW, rtH);

    if (composer) {
      composer.setSize(rtW, rtH);
      if (bloomPass) bloomPass.setSize(rtW, rtH);
      if (dofPass) dofPass.uniforms.uResolution.value.set(rtW, rtH);
    }
  };

  const setQualityTier = (tier: QualityTier) => {
    qualityTier = tier;
    if (heatHazePass) {
      heatHazePass.enabled = tier !== 'PERF';
    }
    resize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  };

  const plumePos = new THREE.Vector3(3.45, 0, 0);

  const renderFrame: RenderPipeline['renderFrame'] = (p) => {
    if (isSoftwareGl) {
      renderer.setRenderTarget(null);
      renderer.render(p.scene, p.camera);
      return;
    }

    ensureComposer(p.scene, p.camera);
    if (!composer || !renderPass) {
      renderer.render(p.scene, p.camera);
      return;
    }

    renderPass.scene = p.scene;
    renderPass.camera = p.camera;

    const isOffOrDry = p.engineMode === 'OFF' || p.engineMode === 'DRY';

    if (heatHazePass) {
      plumePos.set(3.45, 0, 0).project(p.camera);
      heatHazePass.uniforms.uTime.value = p.time;
      heatHazePass.uniforms.uPlumeScreenPos.value.set(plumePos.x * 0.5 + 0.5, plumePos.y * 0.5 + 0.5);
      heatHazePass.uniforms.uStrength.value =
        isOffOrDry || p.flirEnabled ? 0.0 : p.combIntensity * 0.002 + p.afterburnerAmt * 0.0034;
    }

    if (bloomPass) {
      bloomPass.threshold = 2.65;
      bloomPass.radius = 0.22;
      if (isOffOrDry && p.sparkPulse < 0.1) {
        bloomPass.strength = 0.0;
      } else {
        const tierMult = qualityTier === 'ULTRA' ? 1.0 : qualityTier === 'HIGH' ? 0.88 : 0.65;
        const targetStrength =
          (0.03 + p.combIntensity * 0.085 + p.afterburnerAmt * 0.045 + p.sparkPulse * 0.045) * tierMult;
        bloomPass.strength = Math.min(0.16, Math.max(0.0, targetStrength));
      }
    }

    if (dofPass) {
      dofPass.uniforms.uEnabled.value = p.dofEnabled && !p.flirEnabled ? 1.0 : 0.0;
      dofPass.uniforms.uFocusDist.value = p.dofFocusDist;
      dofPass.uniforms.uAperture.value = p.dofAperture;
    }

    if (flirPass) {
      flirPass.uniforms.uEnabled.value = p.flirEnabled ? 1.0 : 0.0;
    }

    composer.render();
  };

  const afterDraw = (cb: () => void) => {
    if (!isSoftwareGl) {
      requestAnimationFrame(cb);
      return;
    }
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        const t0 = performance.now();
        const poll = () => {
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status !== gl.TIMEOUT_EXPIRED || performance.now() - t0 > 3500) {
            gl.deleteSync(sync);
            setTimeout(cb, 220);
          } else {
            setTimeout(poll, 35);
          }
        };
        setTimeout(poll, 35);
        return;
      }
    }
    setTimeout(cb, 350);
  };

  return {
    renderer,
    isSoftwareGl,
    maxTextureSize,
    resolution,
    setQualityTier,
    resize,
    renderFrame,
    afterDraw,
    dispose() {
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      composer?.dispose();
      renderer.dispose();
    },
  };
}
