import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { safeMergeGeometries } from '../cad/cadPrimitives';
import { createAnalyticSphereGeo, createBeveledBoxGeo } from '../cad/mathCadKernel';

export interface SparkPlasmaRig {
  group: THREE.Group;
  updateSparkPlasmaArcs: (time: number, sparkPulse: number, active: boolean) => void;
  dispose: () => void;
}

interface SparkPlugNode {
  tipPos: THREE.Vector3;
  inwardDir: THREE.Vector3;
  tangentA: THREE.Vector3;
  tangentB: THREE.Vector3;
  coreSegments: THREE.Mesh[];
  haloSegments: THREE.Mesh[];
  tipFlare: THREE.Mesh;
}

/**
 * Builds 4x 7-part CNC aerospace spark igniter plugs around the combustor dome (Hero Plug #1 at 136 deg,
 * plus 8 deg, 215 deg, 305 deg) with oval flange, copper gasket, finned hex barrel, ribbed Al2O3 ceramic insulator,
 * armored HV elbow, SiC semiconductor pellet & analytic spherical tungsten electrode tip.
 * Updates 3D tubular 20,000V fractal plasma lightning arcs with ZERO per-frame heap allocations.
 */
export function createSparkPlasmaRig(mats: EngineMaterialLibrary): SparkPlasmaRig {
  const group = new THREE.Group();
  group.name = 'SparkPlasmaIgniterRig';

  const plugAnglesDeg = [136, 8, 215, 305];
  const segmentsPerArc = 7;

  const segCoreGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 1.0, 6, 1, true);
  const segHaloGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 1.0, 6, 1, true);
  const flareGeo = createAnalyticSphereGeo(0.015, 16, 12);

  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 2.5, 3.2),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.45, 0.85, 2.4),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 2.0, 3.2),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Merge static plug hardware by material across all 4 plugs to keep draw calls tiny (only 4 meshes total for all 28 CNC parts!)
  const bodySteelParts: THREE.BufferGeometry[] = [];
  const copperGasketParts: THREE.BufferGeometry[] = [];
  const ceramicRibParts: THREE.BufferGeometry[] = [];
  const hvElbowParts: THREE.BufferGeometry[] = [];

  const flangeBase = createBeveledBoxGeo(0.044, 0.012, 0.068, 0.0025);
  const barrelBase = new THREE.CylinderGeometry(0.022, 0.022, 0.032, 6);
  const finRing = new THREE.CylinderGeometry(0.025, 0.025, 0.004, 14);
  const stemBase = new THREE.CylinderGeometry(0.011, 0.0095, 0.095, 14);
  const tipSphere = createAnalyticSphereGeo(0.0072, 16, 12);
  const gasketBase = new THREE.CylinderGeometry(0.024, 0.024, 0.005, 16);
  const cerCore = new THREE.CylinderGeometry(0.012, 0.012, 0.052, 14);
  const cerRib = new THREE.TorusGeometry(0.0145, 0.0032, 8, 16);
  cerRib.rotateX(Math.PI / 2);
  const elbowCyl = new THREE.CylinderGeometry(0.014, 0.015, 0.036, 14);

  const plugs: SparkPlugNode[] = [];
  const upVec = new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);

  for (let pIdx = 0; pIdx < plugAnglesDeg.length; pIdx++) {
    const a = THREE.MathUtils.degToRad(plugAnglesDeg[pIdx]);
    const dirY = Math.cos(a);
    const dirZ = Math.sin(a);
    const xPos = 0.84;
    const outerR = 0.525;
    const tipR = 0.398;

    const basePos = new THREE.Vector3(xPos, dirY * outerR, dirZ * outerR);
    q.setFromUnitVectors(upVec, new THREE.Vector3(0, dirY, dirZ));
    m.compose(basePos, q, s);

    const addPart = (src: THREE.BufferGeometry, localY: number, dest: THREE.BufferGeometry[], rotZ = 0) => {
      const g = src.clone();
      if (rotZ !== 0) g.rotateZ(rotZ);
      g.translate(0, localY, 0);
      g.applyMatrix4(m);
      dest.push(g);
    };

    // 1. Oval mounting flange + 2. Finned hex barrel + 3. Cooling fins + 4. Inconel stem + 5. Analytic spherical tungsten tip
    addPart(flangeBase, 0.0, bodySteelParts);
    addPart(barrelBase, 0.022, bodySteelParts);
    addPart(finRing, 0.015, bodySteelParts);
    addPart(finRing, 0.025, bodySteelParts);
    addPart(finRing, 0.035, bodySteelParts);
    addPart(stemBase, -0.058, bodySteelParts);
    addPart(tipSphere, -0.114, bodySteelParts);

    // 6. Crushable copper seal gasket + SiC collar
    addPart(gasketBase, 0.008, copperGasketParts);
    addPart(gasketBase, -0.105, copperGasketParts);

    // 7. Ribbed Al2O3 high-voltage ceramic insulator
    addPart(cerCore, 0.058, ceramicRibParts);
    addPart(cerRib, 0.048, ceramicRibParts);
    addPart(cerRib, 0.060, ceramicRibParts);
    addPart(cerRib, 0.072, ceramicRibParts);

    // 8. Armored orange HV coaxial boot & elbow
    addPart(elbowCyl, 0.094, hvElbowParts, 0.25);

    // Pre-allocate tubular fractal arc segments
    const coreSegments: THREE.Mesh[] = [];
    const haloSegments: THREE.Mesh[] = [];
    for (let seg = 0; seg < segmentsPerArc; seg++) {
      const cMesh = new THREE.Mesh(segCoreGeo, coreMat);
      const hMesh = new THREE.Mesh(segHaloGeo, haloMat);
      cMesh.visible = false;
      hMesh.visible = false;
      cMesh.renderOrder = 17;
      hMesh.renderOrder = 17;
      cMesh.userData.excludeFromFit = true;
      hMesh.userData.excludeFromFit = true;
      group.add(cMesh, hMesh);
      coreSegments.push(cMesh);
      haloSegments.push(hMesh);
    }

    const tipFlare = new THREE.Mesh(flareGeo, flareMat);
    tipFlare.position.set(xPos, dirY * tipR, dirZ * tipR);
    tipFlare.visible = false;
    tipFlare.renderOrder = 18;
    tipFlare.userData.excludeFromFit = true;
    group.add(tipFlare);

    const inwardDir = new THREE.Vector3(0.24, -dirY, -dirZ).normalize();
    const tangentA = new THREE.Vector3(1, 0, 0).cross(inwardDir).normalize();
    const tangentB = inwardDir.clone().cross(tangentA).normalize();

    plugs.push({
      tipPos: new THREE.Vector3(xPos, dirY * tipR, dirZ * tipR),
      inwardDir,
      tangentA,
      tangentB,
      coreSegments,
      haloSegments,
      tipFlare,
    });
  }

  // Dispose temporary templates
  flangeBase.dispose();
  barrelBase.dispose();
  finRing.dispose();
  stemBase.dispose();
  tipSphere.dispose();
  gasketBase.dispose();
  cerCore.dispose();
  cerRib.dispose();
  elbowCyl.dispose();

  const mergedGeos: THREE.BufferGeometry[] = [];
  const addMerged = (parts: THREE.BufferGeometry[], mat: THREE.Material, cadName: string) => {
    const mg = safeMergeGeometries(parts);
    for (const p of parts) p.dispose();
    if (!mg) return;
    mergedGeos.push(mg);
    const mesh = new THREE.Mesh(mg, mat);
    mesh.userData = {
      cadName,
      alloy: 'Inconel 600 / Al2O3 Ceramic / Tungsten Surface-Gap Tip',
      station: 'combustor',
      role: '4x 20,000V High-Energy Surface-Gap Plasma Igniters',
    };
    group.add(mesh);
  };

  addMerged(bodySteelParts, mats.inconelHot, '4x 20,000V CNC Spark Igniter Barrels & Analytic Tungsten Tips');
  addMerged(copperGasketParts, mats.bronzeCage, 'Igniter Crushable Copper Gaskets & SiC Semiconductor Pellets');
  addMerged(ceramicRibParts, mats.ceramicInsulator, 'Ribbed Al2O3 High-Voltage Ceramic Insulators');
  addMerged(hvElbowParts, mats.ignLeadOrange, 'Armored 20kV Coaxial HV Igniter Elbows');

  // Strictly pre-allocated scratch objects for ZERO heap allocation in render loop
  const scratchPts: THREE.Vector3[] = Array.from({ length: segmentsPerArc + 1 }, () => new THREE.Vector3());
  const scratchMid = new THREE.Vector3();
  const scratchDelta = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);

  return {
    group,
    updateSparkPlasmaArcs(time: number, sparkPulse: number, active: boolean) {
      const show = active && sparkPulse > 0.03;
      coreMat.opacity = Math.min(1, sparkPulse * 1.15);
      haloMat.opacity = Math.min(0.8, sparkPulse * 0.65);
      flareMat.opacity = Math.min(1, sparkPulse * 1.1);

      const arcLen = 0.075;
      for (let p = 0; p < plugs.length; p++) {
        const node = plugs[p];
        node.tipFlare.visible = show;
        if (show) {
          const sFlare = 0.75 + 0.65 * sparkPulse + 0.25 * Math.sin(time * 95 + p * 3.1);
          node.tipFlare.scale.setScalar(sFlare);
        }

        if (!show) {
          for (let seg = 0; seg < segmentsPerArc; seg++) {
            node.coreSegments[seg].visible = false;
            node.haloSegments[seg].visible = false;
          }
          continue;
        }

        const seed = Math.floor(time * 42) * 13.37 + p * 7.13;
        for (let i = 0; i <= segmentsPerArc; i++) {
          const u = i / segmentsPerArc;
          const jitterAmp = Math.sin(u * Math.PI) * 0.016;
          const j1 = Math.sin(seed + i * 5.7) * jitterAmp;
          const j2 = Math.cos(seed * 1.3 + i * 8.1) * jitterAmp;
          scratchPts[i]
            .copy(node.tipPos)
            .addScaledVector(node.inwardDir, u * arcLen)
            .addScaledVector(node.tangentA, j1)
            .addScaledVector(node.tangentB, j2);
        }

        for (let seg = 0; seg < segmentsPerArc; seg++) {
          const a = scratchPts[seg];
          const b = scratchPts[seg + 1];
          scratchDelta.subVectors(b, a);
          const len = Math.max(0.001, scratchDelta.length());
          scratchMid.addVectors(a, b).multiplyScalar(0.5);
          scratchDir.copy(scratchDelta).divideScalar(len);
          scratchQuat.setFromUnitVectors(yAxis, scratchDir);

          const cMesh = node.coreSegments[seg];
          cMesh.visible = true;
          cMesh.position.copy(scratchMid);
          cMesh.quaternion.copy(scratchQuat);
          cMesh.scale.set(1, len, 1);

          const hMesh = node.haloSegments[seg];
          hMesh.visible = true;
          hMesh.position.copy(scratchMid);
          hMesh.quaternion.copy(scratchQuat);
          hMesh.scale.set(1, len, 1);
        }
      }
    },
    dispose() {
      segCoreGeo.dispose();
      segHaloGeo.dispose();
      flareGeo.dispose();
      for (const mg of mergedGeos) mg.dispose();
      coreMat.dispose();
      haloMat.dispose();
      flareMat.dispose();
    },
  };
}
