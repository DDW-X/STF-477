import './ui/styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STAGE_CAMERA_PRESETS } from './config/constants';
import { appState } from './config/state';
import { TurbofanPhysicsEngine } from './physics/TurbofanPhysicsEngine';
import { createVolumeNoise3D } from './materials/volumeNoise3D';
import { createProceduralTexturePack } from './materials/proceduralTextures';
import { createMaterialLibrary } from './materials/materialLibrary';
import { createStudioLighting } from './materials/studioIBL';
import { createStudioFloor } from './shaders/floorReflectShader';
import { assembleTurbofanEngine } from './cad/EngineAssembler';
import { createCfdWindTunnel } from './effects/CfdWindTunnel';
import { createParticleSystems } from './effects/ParticleSystems';
import { createForceVectorsOverlay } from './effects/ForceVectorsOverlay';
import { createRenderPipeline } from './rendering/RenderPipeline';
import { TurbofanAudioEngine } from './audio/TurbofanAudioEngine';
import { FilmDirector, type FilmDirectorCallbacks } from './cinema/FilmDirector';
import { EicasDisplay } from './ui/EicasDisplay';
import { createCadInspector } from './ui/CadInspector';
import { createHudController } from './ui/HudController';

function bootstrap(): void {
  const container = document.getElementById('canvas-container');
  if (!container) return;

  // 1. Renderer & r187 Stable EffectComposer Pipeline (with SanitizeNaNPass)
  const pipeline = createRenderPipeline(container);
  const scene = new THREE.Scene();

  const width = Math.max(320, container.clientWidth || window.innerWidth);
  const height = Math.max(200, container.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 120);

  // Safe fallback hero framing if bounding box ever fails validation
  const FALLBACK_CAM_POS = new THREE.Vector3(-1.3, 0.95, 6.2);
  const FALLBACK_TARGET = new THREE.Vector3(0.3, -0.05, 0.0);
  camera.position.copy(FALLBACK_CAM_POS);

  const controls = new OrbitControls(camera, pipeline.renderer.domElement);
  controls.target.copy(FALLBACK_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.65;
  controls.maxDistance = 16.0;
  controls.update();

  // 2. HDR Studio Softbox IBL & Floor
  const studio = createStudioLighting(pipeline.renderer, scene, !pipeline.isSoftwareGl);
  const floor = createStudioFloor();
  scene.add(floor.mesh);

  // 3. Procedural PBR Texture Pack, 3D Perlin-Worley Volume Noise & Aerospace Material Library
  const maxAniso = Math.min(8, pipeline.renderer.capabilities.getMaxAnisotropy());
  const texPack = createProceduralTexturePack(pipeline.isSoftwareGl ? 1 : maxAniso, pipeline.isSoftwareGl ? 0.5 : 1);
  const noise3D = createVolumeNoise3D(pipeline.isSoftwareGl ? 24 : 44);
  const mats = createMaterialLibrary(texPack);

  // 4. Modular CAD Turbofan Assembly (9 Sub-Assemblies + Conformal Hardware Depth-Tested Fire + Pressurized Fuel Spray)
  const engine = assembleTurbofanEngine(mats, noise3D);
  scene.add(engine.engineRoot);

  // 5. Effects: CFD 96-Ribbon Wind Tunnel, Schlieren Shocks, Pooled Fuel Droplet/Ember Particles, Force Vectors
  const cfd = createCfdWindTunnel();
  const particles = createParticleSystems(texPack.softParticleTex);
  const vectors = createForceVectorsOverlay();
  scene.add(cfd.smokeGroup, cfd.schlierenGroup, particles.group, vectors.group);

  // 6. Physics, 8-Layer Audio, IMAX Film Director, EICAS, CAD Inspector
  const physics = new TurbofanPhysicsEngine();
  const audio = new TurbofanAudioEngine();
  const director = new FilmDirector();
  const eicas = new EicasDisplay();
  const inspector = createCadInspector(pipeline.renderer.domElement, camera, controls.target);

  // Smooth Camera Fly-To Transition State
  let camAnimActive = false;
  const camFromPos = new THREE.Vector3();
  const camToPos = new THREE.Vector3();
  const tgtFrom = new THREE.Vector3();
  const tgtTo = new THREE.Vector3();
  let camAnimT = 0;

  const startCameraFly = (pos: [number, number, number], target: [number, number, number]) => {
    camFromPos.copy(camera.position);
    camToPos.set(pos[0], pos[1], pos[2]);
    tgtFrom.copy(controls.target);
    tgtTo.set(target[0], target[1], target[2]);
    camAnimT = 0;
    camAnimActive = true;
  };

  /**
   * Computes exact world-space bounding box of visible solid CAD hardware (skipping floor,
   * volumetric fire, plumes, particles, sparks, and CFD meshes flagged excludeFromFit)
   * and frames the full 12-module turbofan cleanly with safe fallback.
   */
  const fitCameraToEngine = (instant = false) => {
    engine.engineRoot.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    const tmpBox = new THREE.Box3();

    const isExcluded = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible || cur.userData?.excludeFromFit) return true;
        cur = cur.parent;
      }
      return false;
    };

    engine.engineRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh) return;
      if (isExcluded(obj)) return;
      if (!obj.geometry) return;
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      if (!obj.geometry.boundingBox || obj.geometry.boundingBox.isEmpty()) return;
      tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      if (
        Number.isFinite(tmpBox.min.x) &&
        Number.isFinite(tmpBox.min.y) &&
        Number.isFinite(tmpBox.min.z) &&
        Number.isFinite(tmpBox.max.x) &&
        Number.isFinite(tmpBox.max.y) &&
        Number.isFinite(tmpBox.max.z)
      ) {
        box.union(tmpBox);
      }
    });

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const validBounds =
      !box.isEmpty() &&
      Number.isFinite(size.x) &&
      Number.isFinite(size.y) &&
      Number.isFinite(size.z) &&
      size.length() > 0.8 &&
      size.length() < 30.0;

    let targetPos: [number, number, number];
    let camPos: [number, number, number];

    if (validBounds) {
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const aspect = Math.max(0.5, camera.aspect);
      const hFov = 2 * Math.atan(Math.tan(fovRad * 0.5) * aspect);
      const distV = (size.y * 0.62) / Math.tan(fovRad * 0.5);
      // Account for left 268px drawer & right 276px EICAS dock so full engine + intake lip & exhaust sit cleanly centered
      const distH = (size.x * 0.88) / Math.tan(hFov * 0.5);
      const dist = Math.max(distV, distH, 8.2) * 1.22;

      // Hero 3/4 cutaway framing looking slightly from front-right into the 115-deg cutaway opening
      targetPos = [center.x + 0.18, center.y - 0.04, center.z];
      camPos = [center.x + 0.36, center.y + 0.96, center.z + dist];
    } else {
      targetPos = [FALLBACK_TARGET.x, FALLBACK_TARGET.y, FALLBACK_TARGET.z];
      camPos = [FALLBACK_CAM_POS.x, FALLBACK_CAM_POS.y, FALLBACK_CAM_POS.z];
    }

    if (instant) {
      camAnimActive = false;
      camera.position.set(camPos[0], camPos[1], camPos[2]);
      controls.target.set(targetPos[0], targetPos[1], targetPos[2]);
      controls.update();
    } else {
      startCameraFly(camPos, targetPos);
    }
  };

  const resetCameraFit = () => {
    appState.stage = 'all';
    engine.setStageIsolation('all');
    fitCameraToEngine(false);
  };

  const flyToStage = (stage: string) => {
    if (stage === 'all') {
      resetCameraFit();
      return;
    }
    const preset = STAGE_CAMERA_PRESETS[stage];
    if (preset) startCameraFly(preset.pos, preset.target);
  };

  controls.addEventListener('start', () => {
    camAnimActive = false;
  });

  // Fit camera immediately on boot so the full 12-module engine is perfectly framed
  fitCameraToEngine(true);

  // 7. HUD Controller
  let simTime = 0;

  const syncVisualsAndShaders = (dt: number) => {
    // Smooth Exploded Axial Teardown interpolation
    appState.explodeCurrent = THREE.MathUtils.lerp(
      appState.explodeCurrent,
      appState.explodeTarget,
      Math.min(1, dt * 6.5),
    );
    engine.setExplodeFactor(appState.explodeCurrent);

    // Spools, Bearings, AGB 6-Gear Train + Oil Sight-Glass Bubbles, VSV, VBV, Iris Petals, Cascade Reverser
    engine.updateKinematics(physics, simTime);

    // Total clean extinguish when in OFF or DRY motoring mode
    const isOffOrDry = physics.mode === 'OFF' || physics.mode === 'DRY';
    const effCombIntensity = isOffOrDry ? 0.0 : physics.combIntensity;
    const effPilotFrac = isOffOrDry ? 0.0 : physics.pilotFuelFrac;
    const effSecondaryFrac = isOffOrDry ? 0.0 : physics.secondaryFuelFrac;
    const effPrimingMist = isOffOrDry ? 0.0 : physics.fuelPrimingMist;
    const effAfterburnerAmt = isOffOrDry ? 0.0 : physics.afterburnerAmt;
    const effHotStartTorch = isOffOrDry ? 0.0 : physics.hotStartTorch;

    // Planck Blackbody Hot-Section Thermal Emission + Fuel Flow X-Ray Pulse
    const combHeat = isOffOrDry ? 0.0 : Math.max(0, Math.min(1.25, (physics.T4_K - 780) / 1150));
    const hptHeat = isOffOrDry ? 0.0 : Math.max(0, Math.min(1.15, (physics.T45_K - 720) / 960));
    const lptHeat = isOffOrDry ? 0.0 : Math.max(0, Math.min(0.95, (physics.T49_K - 660) / 880));
    const nozHeat = isOffOrDry ? 0.0 : Math.max(0, Math.min(1.15, (physics.T8_K - 640) / 1080));
    mats.updateThermalUniforms(
      simTime,
      combHeat,
      hptHeat,
      lptHeat,
      nozHeat,
      effAfterburnerAmt,
      appState.fuelXray && !isOffOrDry,
      isOffOrDry ? 0.0 : physics.fuelFlowKgS / 4.0,
      isOffOrDry ? 0.0 : physics.fuelPressureBar / 70.0,
    );

    // Zero-Allocation 20,000V Spark Plasma Arcs (allowed during TEST SPARKS even in OFF/DRY)
    engine.combustor.sparkRig.updateSparkPlasmaArcs(simTime, physics.sparkPulse, physics.sparkActive);

    // Pressurized Dual-Orifice Kerosene Spray Cones (45 deg Pilot + 72 deg Main)
    engine.combustor.fuelSprayRig.update({
      time: simTime,
      pilotFrac: effPilotFrac,
      secondaryFrac: effSecondaryFrac,
      primingMist: effPrimingMist,
      combIntensity: effCombIntensity,
      phi: physics.fuelTrimPhi,
      nozzleClog: physics.nozzleClogActive,
      enabled:
        !isOffOrDry && appState.fuelSprayDetail && (appState.viewMode === 'cutaway' || appState.viewMode === 'xray'),
      cutWidthDeg: appState.cutawayWidthDeg,
      cutOffsetDeg: appState.cutawayOffsetDeg,
      viewModeCutaway: appState.viewMode === 'cutaway',
    });

    // Continuous Core-to-HPT-to-LPT-to-Mixer Volumetric Fire (Hardware Depth-Tested Conformal Cavity!)
    const fireSteps = pipeline.isSoftwareGl
      ? 18
      : appState.qualityTier === 'ULTRA'
        ? 44
        : appState.qualityTier === 'HIGH'
          ? 34
          : 24;
    engine.combustor.fireRig.update({
      time: simTime,
      combIntensity: effCombIntensity,
      throttle: physics.throttle,
      ignWave: physics.ignitionWave,
      phi: physics.fuelTrimPhi,
      hotStartTorch: effHotStartTorch,
      nozzleClog: physics.nozzleClogActive,
      cutWidthDeg: appState.cutawayWidthDeg,
      cutOffsetDeg: appState.cutawayOffsetDeg,
      viewModeCutaway: appState.viewMode === 'cutaway',
      xrayMode: appState.viewMode === 'xray',
      camera,
      steps: fireSteps,
    });

    // Nozzle-Conformal 56-Step Supersonic Exhaust Plume + 8 Mach Diamonds + Staged Afterburner
    const plumeSteps = pipeline.isSoftwareGl
      ? 20
      : appState.qualityTier === 'ULTRA'
        ? 56
        : appState.qualityTier === 'HIGH'
          ? 44
          : 30;
    engine.exhaust.plumeRig.update({
      time: simTime,
      combIntensity: effCombIntensity,
      throttle: physics.throttle,
      m8: physics.m8,
      irisOpen: physics.irisOpen,
      afterburnerAmt: effAfterburnerAmt,
      afterburnerZone: physics.afterburnerZone,
      hotStartTorch: effHotStartTorch,
      phi: physics.fuelTrimPhi,
      camera,
      steps: plumeSteps,
    });

    // Dynamic Internal Engine Point Lights & Studio Floor Bounce (strictly 0.0 when OFF/DRY!)
    const flicker = 0.92 + 0.08 * Math.sin(simTime * 34.0);
    studio.combustorLight.intensity = isOffOrDry ? 0.0 : effCombIntensity * 1.15 * flicker;
    studio.turbineGlowLight.intensity = isOffOrDry
      ? 0.0
      : effCombIntensity * (0.45 + physics.throttle * 0.55 + effHotStartTorch * 0.85);
    studio.sparkLight.intensity = physics.sparkPulse * 3.8;
    studio.exhaustLight.intensity = isOffOrDry
      ? 0.0
      : (effCombIntensity * 1.15 + effAfterburnerAmt * 2.4 + effHotStartTorch * 1.6) * flicker;
    studio.surgeLight.intensity = isOffOrDry ? 0.0 : physics.surgeIntensity * 5.2;
    floor.update(effCombIntensity, effAfterburnerAmt, appState.studioTheme);

    // Pooled Particle Systems, CFD Wind Tunnel & Force Vectors
    particles.update({
      dt,
      time: simTime,
      n1Pct: physics.n1Pct,
      n2Pct: physics.n2Pct,
      altitudeM: physics.altitudeM,
      combIntensity: effCombIntensity,
      throttle: physics.throttle,
      pilotFuelFrac: effPilotFrac,
      secondaryFuelFrac: effSecondaryFrac,
      primingMist: effPrimingMist,
      waterMeth: !isOffOrDry && physics.waterMethEnabled,
      afterburnerAmt: effAfterburnerAmt,
      hotStartTorch: effHotStartTorch,
      phi: physics.fuelTrimPhi,
      nozzleClog: physics.nozzleClogActive,
      fuelSprayDetail: !isOffOrDry && appState.fuelSprayDetail,
      irisOpen: physics.irisOpen,
    });
    cfd.update(simTime, physics.n1Pct, physics.reverserAmt, physics.irisOpen, physics.m8, effAfterburnerAmt);
    vectors.update(physics.axialForces);
  };

  const fadeOverlayEl = document.getElementById('cinema-fade-overlay');

  const restorePostCinemaCameraAndState = () => {
    controls.enabled = true;
    controls.target.copy(director.currentLookTarget);
    camera.up.set(0, 1, 0);
    camera.fov = 38;
    camera.updateProjectionMatrix();
    controls.update();

    if (fadeOverlayEl) fadeOverlayEl.style.opacity = '0';
    appState.flirEnabled = false;
    document.body.classList.remove('flir-active');
    appState.borescopeActive = false;
    inspector.setBorescopeActive(false, appState.borescopePort);
    cfd.setSchlierenEnabled(false);
    appState.vectorsEnabled = false;
    vectors.setVisible(false);
    appState.explodeTarget = 0;
    appState.afterburnerMode = false;
    appState.studioTheme = 'obsidian';
    studio.applyTheme('obsidian');
    physics.timeScale = 1.0;
    physics.reverserCmd = false;
    physics.continuousIgn = false;
    physics.afterburnerEnabled = false;
    physics.afterburnerAmt = 0;
    physics.afterburnerZone = 0;
    physics.throttle = 0.78;
    hud.syncUiFromState();
  };

  const directorCallbacks: FilmDirectorCallbacks = {
    onApplyViewMode: (mode, cutWidthDeg) => {
      appState.viewMode = mode;
      appState.cutawayWidthDeg = cutWidthDeg;
      engine.updateCutawaySector(cutWidthDeg, appState.cutawayOffsetDeg, mode);
    },
    onApplyTheme: (theme) => {
      appState.studioTheme = theme;
      studio.applyTheme(theme);
    },
    onApplyCfdSmoke: (enabled) => cfd.setEnabled(enabled),
    onApplySchlieren: (enabled) => cfd.setSchlierenEnabled(enabled),
    onApplyFlir: (enabled) => {
      appState.flirEnabled = enabled;
      document.body.classList.toggle('flir-active', enabled);
    },
    onApplyBorescope: (port) => {
      const active = port !== null;
      appState.borescopeActive = active;
      if (port) appState.borescopePort = port;
      inspector.setBorescopeActive(active, appState.borescopePort);
    },
    onApplyVectors: (enabled) => {
      appState.vectorsEnabled = enabled;
      vectors.setVisible(enabled);
    },
    onApplyExplode: (factor) => {
      appState.explodeTarget = factor;
    },
    onApplyDof: (focusDist, aperture) => {
      appState.dofFocusDist = focusDist;
      appState.dofAperture = aperture;
    },
    onApplyFade: (opacity) => {
      if (fadeOverlayEl) {
        fadeOverlayEl.style.opacity = String(Math.max(0, Math.min(1, opacity)).toFixed(3));
      }
    },
    onShotChange: (shot) => {
      hud.updateCinemaHud(shot, director.elapsedSec, director.paused);
    },
    onFinish: () => {
      restorePostCinemaCameraAndState();
      hud.setCinemaUiMode(false);
      hud.showToast('105s IMAX Director Cut Complete');
    },
  };

  const startCinemaFilm = (fromSec = 0) => {
    camAnimActive = false;
    // Absolute Camera Authority: strictly lock out OrbitControls during cinema playback!
    controls.enabled = false;
    director.start(fromSec, directorCallbacks);
    // Evaluate immediately so first frame renders exact shot framing with zero 1-frame snap
    const shot = director.evaluateAtTime(director.elapsedSec, camera, controls.target, physics, directorCallbacks);
    hud.updateCinemaHud(shot, director.elapsedSec, director.paused);
  };

  const stopCinemaFilm = () => {
    director.stop();
    restorePostCinemaCameraAndState();
  };

  const hud = createHudController({
    physics,
    engine,
    mats,
    studio,
    pipeline,
    cfd,
    vectors,
    audio,
    director,
    inspector,
    flyToStage,
    resetCameraFit,
    startCinemaFilm,
    stopCinemaFilm,
    stepFilmFrameForExport(simSec, dt) {
      simTime += dt;
      physics.step(dt);
      const shot = director.evaluateAtTime(simSec, camera, controls.target, physics, directorCallbacks);
      syncVisualsAndShaders(dt);
      return shot;
    },
    renderExportSourceCanvas(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      pipeline.resize(w, h);
      pipeline.renderFrame({
        scene,
        camera,
        time: simTime,
        engineMode: physics.mode,
        combIntensity: physics.combIntensity,
        afterburnerAmt: physics.afterburnerAmt,
        sparkPulse: physics.sparkPulse,
        dofEnabled: appState.dofEnabled,
        dofFocusDist: appState.dofFocusDist,
        dofAperture: appState.dofAperture,
        flirEnabled: appState.flirEnabled,
      });
      return pipeline.renderer.domElement;
    },
    restoreExportViewport() {
      const rw = Math.max(320, container.clientWidth || window.innerWidth);
      const rh = Math.max(200, container.clientHeight || window.innerHeight);
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
      pipeline.resize(rw, rh);
    },
  });

  // 8. Responsive Resize Handler
  const handleResize = () => {
    if (appState.exportActive) return;
    const rw = Math.max(320, container.clientWidth || window.innerWidth);
    const rh = Math.max(200, container.clientHeight || window.innerHeight);
    camera.aspect = rw / rh;
    camera.updateProjectionMatrix();
    pipeline.resize(rw, rh);
  };
  window.addEventListener('resize', handleResize);

  // Clean test/inspection hook (non-visible)
  (window as unknown as Record<string, unknown>).__STF477__ = {
    physics,
    appState,
    engine,
    director,
    controls,
    camera,
    startCinemaFilm,
    stopCinemaFilm,
    flyToStage,
    resetCameraFit,
    fitCameraToEngine,
    getRenderInfo: () => ({
      calls: pipeline.renderer.info.render.calls,
      triangles: pipeline.renderer.info.render.triangles,
      geometries: pipeline.renderer.info.memory.geometries,
      textures: pipeline.renderer.info.memory.textures,
    }),
    isSoftwareGl: pipeline.isSoftwareGl,
  };

  // 9. Main Deterministic Render Loop (paced cleanly via pipeline.afterDraw on software WebGL)
  let lastMs = performance.now();
  let disposed = false;

  const tick = () => {
    if (disposed) return;

    const nowMs = performance.now();
    const dtReal = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
    lastMs = nowMs;

    if (!appState.exportActive) {
      if (!physics.paused) {
        simTime += dtReal * physics.timeScale;
      }

      physics.step(dtReal);

      if (director.playing) {
        // ZERO-CONFLICT CAMERA AUTHORITY: controls.enabled is strictly false & controls.update() is NEVER called!
        director.update(dtReal, camera, controls.target, physics, directorCallbacks);
        const curShot = director.getShotAt(director.elapsedSec);
        hud.updateCinemaHud(curShot, director.elapsedSec, director.paused);
      } else if (camAnimActive) {
        camAnimT = Math.min(1, camAnimT + dtReal * 1.75);
        const ease = 1 - Math.pow(1 - camAnimT, 3);
        camera.position.lerpVectors(camFromPos, camToPos, ease);
        controls.target.lerpVectors(tgtFrom, tgtTo, ease);
        if (camAnimT >= 1) camAnimActive = false;
        controls.update();
      } else if (!appState.borescopeActive) {
        controls.update();
      }

      syncVisualsAndShaders(dtReal);
      audio.update(physics, director.playing);
      eicas.update(physics, audio, appState.plotTab, nowMs);
      inspector.update(camera, engine.engineRoot, physics, appState.flirEnabled, studio.borescopeLight, nowMs);

      pipeline.renderFrame({
        scene,
        camera,
        time: simTime,
        engineMode: physics.mode,
        combIntensity: physics.combIntensity,
        afterburnerAmt: physics.afterburnerAmt,
        sparkPulse: physics.sparkPulse,
        dofEnabled: appState.dofEnabled,
        dofFocusDist: appState.dofFocusDist,
        dofAperture: appState.dofAperture,
        flirEnabled: appState.flirEnabled,
      });
    }

    pipeline.afterDraw(tick);
  };

  tick();

  window.addEventListener('beforeunload', () => {
    disposed = true;
    window.removeEventListener('resize', handleResize);
    controls.dispose();
    inspector.dispose();
    audio.dispose();
    cfd.dispose();
    particles.dispose();
    vectors.dispose();
    floor.dispose();
    engine.dispose();
    mats.dispose();
    texPack.dispose();
    noise3D.dispose();
    studio.dispose();
    pipeline.dispose();
  });
}

bootstrap();
