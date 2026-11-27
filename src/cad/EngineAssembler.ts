import * as THREE from 'three';
import {
  EXPLODE_OFFSETS,
  RATIO_AGB1_TO_N2,
  RATIO_TOWER_TO_N2,
  type ModuleKey,
} from '../config/constants';
import type { ViewMode } from '../config/state';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import type { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';
import { rebuildCutawayPair, safeMergeGeometries, type CutawayPair } from './cadPrimitives';
import { buildFanInlet, type FanInletModule } from './buildFanInlet';
import { buildLpcIntercase, type LpcIntercaseModule } from './buildLpcIntercase';
import { buildHpcVsv, type HpcVsvModule } from './buildHpcVsv';
import { buildShaftsBearings, type ShaftsBearingsModule } from './buildShaftsBearings';
import { buildCombustor, type CombustorModule } from './buildCombustor';
import { buildTurbines, type TurbinesModule } from './buildTurbines';
import { buildExhaustNozzle, type ExhaustNozzleModule } from './buildExhaustNozzle';
import { buildAgbDressings, type AgbDressingsModule } from './buildAgbDressings';
import { buildNacelleReverser, type NacelleReverserModule } from './buildNacelleReverser';

/**
 * Merges static, non-instanced, non-cutaway, non-dynamic sibling meshes that share the exact same
 * THREE.Material within a single engine module root, preserving per-module exploded teardown and CAD metadata.
 */
function batchStaticMeshesInModule(moduleRoot: THREE.Object3D, protectedObjs: Set<THREE.Object3D>): void {
  moduleRoot.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(moduleRoot.matrixWorld).invert();

  const isProtected = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (protectedObjs.has(cur) || cur.userData?.dynamic || cur.userData?.excludeFromFit) return true;
      if (cur === moduleRoot) break;
      cur = cur.parent;
    }
    return false;
  };

  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  moduleRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh) return;
    if (!obj.visible || isProtected(obj)) return;
    if (Array.isArray(obj.material)) return;
    const mat = obj.material;
    const list = byMat.get(mat);
    if (list) list.push(obj);
    else byMat.set(mat, [obj]);
  });

  const relMat = new THREE.Matrix4();
  for (const [mat, meshes] of byMat.entries()) {
    if (meshes.length < 2) continue;
    const bakedGeos: THREE.BufferGeometry[] = [];
    let bestUserData: Record<string, unknown> = {};
    let castShadow = false;
    let receiveShadow = false;

    for (const mesh of meshes) {
      if (!mesh.geometry) continue;
      relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      const g = mesh.geometry.clone();
      g.applyMatrix4(relMat);
      bakedGeos.push(g);
      if (!bestUserData.cadName && mesh.userData?.cadName) {
        bestUserData = { ...mesh.userData };
      }
      if (mesh.castShadow) castShadow = true;
      if (mesh.receiveShadow) receiveShadow = true;
    }

    const merged = safeMergeGeometries(bakedGeos);
    for (const g of bakedGeos) g.dispose();
    if (!merged) continue;

    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.parent?.remove(mesh);
    }

    const batchMesh = new THREE.Mesh(merged, mat);
    batchMesh.castShadow = castShadow;
    batchMesh.receiveShadow = receiveShadow;
    batchMesh.userData = bestUserData;
    moduleRoot.add(batchMesh);
  }
}

export interface AssembledTurbofan {
  engineRoot: THREE.Group;
  cutawayRegistry: CutawayPair[];
  modules: Record<ModuleKey, THREE.Group>;
  fan: FanInletModule;
  lpc: LpcIntercaseModule;
  hpc: HpcVsvModule;
  shafts: ShaftsBearingsModule;
  combustor: CombustorModule;
  turbines: TurbinesModule;
  exhaust: ExhaustNozzleModule;
  agb: AgbDressingsModule;
  nacelle: NacelleReverserModule;
  setViewMode: (mode: ViewMode, cutWidthDeg: number) => void;
  updateCutawaySector: (widthDeg: number, offsetDeg: number, viewMode: ViewMode) => void;
  setExplodeFactor: (factor: number) => void;
  setStageIsolation: (stage: string) => void;
  updateKinematics: (physics: TurbofanPhysicsEngine, timeSec?: number) => void;
  dispose: () => void;
}

/**
 * Orchestrates all 9 modular CAD sub-assemblies into the unified STF-477 V11 engine root,
 * managing view modes (Cutaway, Bare, Cowls 58 deg, Nacelle, Glass X-Ray), live cutaway width/offset,
 * exploded axial teardown, stage isolation, and synchronized spool/gear/actuator kinematics.
 */
export function assembleTurbofanEngine(
  mats: EngineMaterialLibrary,
  noise3D: THREE.Data3DTexture,
): AssembledTurbofan {
  const engineRoot = new THREE.Group();
  engineRoot.name = 'STF477_TurbofanEngineRoot';

  const cutawayRegistry: CutawayPair[] = [];

  const fan = buildFanInlet(mats, cutawayRegistry);
  const lpc = buildLpcIntercase(mats, cutawayRegistry);
  const hpc = buildHpcVsv(mats, cutawayRegistry);
  const shafts = buildShaftsBearings(mats);
  const combustor = buildCombustor(mats, noise3D, cutawayRegistry);
  const turbines = buildTurbines(mats, cutawayRegistry);
  const exhaust = buildExhaustNozzle(mats, noise3D, cutawayRegistry);
  const agb = buildAgbDressings(mats);
  const nacelle = buildNacelleReverser(mats, cutawayRegistry);

  engineRoot.add(
    nacelle.root,
    fan.root,
    lpc.root,
    hpc.root,
    shafts.root,
    combustor.root,
    turbines.root,
    exhaust.root,
    exhaust.centerPlugGroup,
    agb.root,
  );

  // Batch static same-material hardware within each module (zero visual loss, guarantees <= 165 draw calls!)
  const protectedObjs = new Set<THREE.Object3D>([
    fan.fanRotorGroup,
    fan.surgeFlashMesh,
    lpc.lpcRotorGroup,
    hpc.hpcRotorGroup,
    shafts.n1ShaftGroup,
    shafts.n2ShaftGroup,
    combustor.fireRig.mesh,
    combustor.fuelSprayRig.group,
    turbines.hptRotorGroup,
    turbines.lptRotorGroup,
    exhaust.plumeRig.mesh,
    nacelle.root,
  ]);
  for (const bc of shafts.bearingCages) protectedObjs.add(bc.cage);
  for (const pair of cutawayRegistry) {
    protectedObjs.add(pair.cutMesh);
    protectedObjs.add(pair.fullMesh);
    if (pair.capMesh) protectedObjs.add(pair.capMesh);
  }

  for (const modRoot of [
    fan.root,
    lpc.root,
    hpc.root,
    shafts.root,
    combustor.root,
    turbines.hptGroup,
    turbines.lptGroup,
    exhaust.root,
    exhaust.centerPlugGroup,
    agb.root,
  ]) {
    batchStaticMeshesInModule(modRoot, protectedObjs);
  }

  // Also batch rigid same-material discs, rim rings, spacer drums & outer Z-shrouds within each rotating spool group
  const emptyProtected = new Set<THREE.Object3D>();
  for (const rotorGroup of [
    fan.fanRotorGroup,
    lpc.lpcRotorGroup,
    hpc.hpcRotorGroup,
    turbines.hptRotorGroup,
    turbines.lptRotorGroup,
  ]) {
    batchStaticMeshesInModule(rotorGroup, emptyProtected);
  }

  // Guarantee zero frustum-culling pop-out on ALL InstancedMesh objects across all 9 CAD modules
  engineRoot.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      obj.frustumCulled = false;
    }
  });

  const modules: Record<ModuleKey, THREE.Group> = {
    nacelle: nacelle.root,
    fan: fan.root,
    lpc: lpc.root,
    intercase: lpc.root,
    hpc: hpc.root,
    shafts: shafts.root,
    combustor: combustor.root,
    hpt: turbines.hptGroup,
    lpt: turbines.lptGroup,
    exhaust: exhaust.root,
    centerPlug: exhaust.centerPlugGroup,
    agb: agb.root,
  };

  let lastCutWidth = 115;
  let lastCutOffset = 0;
  let currentViewMode: ViewMode = 'cutaway';
  let currentStage = 'all';
  let reverserVisible = false;

  const updateNacelleVisibility = () => {
    // Keep outer nacelle hidden in default cutaway mode so all 12 internal core/fan/combustor/turbine/AGB modules are 100% unobstructed;
    // show it for nacelle/cowls/xray view modes, reverser stage inspection, or when cascade thrust reverser is deployed.
    const showNacelle =
      currentViewMode === 'nacelle' ||
      currentViewMode === 'cowls' ||
      currentViewMode === 'xray' ||
      currentStage === 'reverser' ||
      reverserVisible;
    nacelle.root.visible = showNacelle;
    nacelle.cowlLeftGroup.visible = currentViewMode === 'nacelle' || currentViewMode === 'cowls';
    nacelle.cowlRightGroup.visible = currentViewMode === 'nacelle' || currentViewMode === 'cowls';
  };

  const setViewMode = (mode: ViewMode, cutWidthDeg: number) => {
    currentViewMode = mode;
    const isCutaway = mode === 'cutaway' && cutWidthDeg > 2;
    const isXray = mode === 'xray';

    updateNacelleVisibility();
    nacelle.setCowlsOpen(mode === 'cowls' ? 1.0 : 0.0);
    nacelle.updateCutawayMask(cutWidthDeg, lastCutOffset, isCutaway);
    combustor.fireRig.rebuildCutaway(cutWidthDeg, lastCutOffset, isXray);

    for (let i = 0; i < cutawayRegistry.length; i++) {
      const p = cutawayRegistry[i];
      if (isXray) {
        p.cutMesh.visible = false;
        p.fullMesh.visible = true;
        p.fullMesh.material = mats.xrayGlass;
        if (p.capMesh) p.capMesh.visible = false;
      } else if (isCutaway) {
        p.cutMesh.visible = true;
        p.cutMesh.material = p.material;
        p.fullMesh.visible = false;
        p.fullMesh.material = p.material;
        if (p.capMesh) p.capMesh.visible = true;
      } else {
        p.cutMesh.visible = false;
        p.fullMesh.visible = true;
        p.fullMesh.material = p.material;
        if (p.capMesh) p.capMesh.visible = false;
      }
    }
  };

  const updateCutawaySector = (widthDeg: number, offsetDeg: number, viewMode: ViewMode) => {
    if (Math.abs(widthDeg - lastCutWidth) > 0.5 || Math.abs(offsetDeg - lastCutOffset) > 0.5) {
      lastCutWidth = widthDeg;
      lastCutOffset = offsetDeg;
      for (let i = 0; i < cutawayRegistry.length; i++) {
        rebuildCutawayPair(cutawayRegistry[i], widthDeg, offsetDeg);
      }
    }
    setViewMode(viewMode, widthDeg);
  };

  const setExplodeFactor = (factor: number) => {
    const f = Math.max(0, Math.min(1, factor));
    nacelle.root.position.x = EXPLODE_OFFSETS.nacelle * f;
    fan.root.position.x = EXPLODE_OFFSETS.fan * f;
    lpc.root.position.x = EXPLODE_OFFSETS.lpc * f;
    hpc.root.position.x = EXPLODE_OFFSETS.hpc * f;
    shafts.root.position.x = EXPLODE_OFFSETS.shafts * f;
    combustor.root.position.x = EXPLODE_OFFSETS.combustor * f;
    turbines.hptGroup.position.x = EXPLODE_OFFSETS.hpt * f;
    turbines.lptGroup.position.x = EXPLODE_OFFSETS.lpt * f;
    exhaust.root.position.x = EXPLODE_OFFSETS.exhaust * f;
    exhaust.centerPlugGroup.position.x = EXPLODE_OFFSETS.centerPlug * f;
    agb.root.position.x = EXPLODE_OFFSETS.agb * f;
  };

  const setStageIsolation = (stage: string) => {
    currentStage = stage;
    updateNacelleVisibility();
  };

  const updateKinematics = (physics: TurbofanPhysicsEngine, timeSec = 0) => {
    // Rotate N1 Low-Pressure Spool (Fan + LPC + Inner Shaft + 5-Stage LPT)
    fan.fanRotorGroup.rotation.x = physics.n1Angle;
    lpc.lpcRotorGroup.rotation.x = physics.n1Angle;
    shafts.n1ShaftGroup.rotation.x = physics.n1Angle;
    turbines.lptRotorGroup.rotation.x = physics.n1Angle;

    // Rotate N2 High-Pressure Spool (10-Stage HPC + Outer Drum Shaft + 2-Stage HPT)
    hpc.hpcRotorGroup.rotation.x = physics.n2Angle;
    shafts.n2ShaftGroup.rotation.x = physics.n2Angle;
    turbines.hptRotorGroup.rotation.x = physics.n2Angle;

    // Rotate 6 Windowed Bronze Epicyclic Bearing Cages (~0.44x shaft speed)
    for (let i = 0; i < shafts.bearingCages.length; i++) {
      const b = shafts.bearingCages[i];
      b.cage.rotation.x = (b.spool === 'n1' ? physics.n1Angle : physics.n2Angle) * b.ratio;
    }

    // Rotate AGB Tower Shaft, 6-Gear Involute Spur Train & Oil Sight-Glass Bubbles
    agb.updateKinematics(physics.n2Angle, RATIO_TOWER_TO_N2, RATIO_AGB1_TO_N2, timeSec);

    // Actuate VSV, VBV, Iris Nozzle Petals, and Cascade Thrust Reverser
    hpc.updateVsv(physics.vsvDeg);
    lpc.updateVbv(physics.vbvPct);
    exhaust.updateIrisPetals(physics.irisOpen);
    nacelle.updateReverser(physics.reverserAmt);

    const nextRevVis = physics.reverserAmt > 0.02;
    if (nextRevVis !== reverserVisible) {
      reverserVisible = nextRevVis;
      updateNacelleVisibility();
    }

    // Compressor Surge Inlet Flashback Cone
    fan.surgeFlashMesh.visible = physics.surgeIntensity > 0.04;
    if (fan.surgeFlashMesh.visible) {
      (fan.surgeFlashMesh.material as THREE.MeshBasicMaterial).opacity = physics.surgeIntensity * 0.78;
      const sc = 0.8 + physics.surgeIntensity * 0.45;
      fan.surgeFlashMesh.scale.set(sc, sc, sc);
    }
  };

  setViewMode('cutaway', 115);

  return {
    engineRoot,
    cutawayRegistry,
    modules,
    fan,
    lpc,
    hpc,
    shafts,
    combustor,
    turbines,
    exhaust,
    agb,
    nacelle,
    setViewMode,
    updateCutawaySector,
    setExplodeFactor,
    setStageIsolation,
    updateKinematics,
    dispose() {
      combustor.dispose();
      exhaust.dispose();
      engineRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
        }
      });
    },
  };
}
