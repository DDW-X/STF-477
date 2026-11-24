import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';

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
 * Builds 4x 7-part CNC aerospace spark igniter plugs around the combustor dome (Hero Plug #1 at 136 deg)
 * and updates 3D tubular 20,000V fractal plasma lightning arcs with ZERO per-frame heap allocations.
 */
export function createSparkPlasmaRig(mats: EngineMaterialLibrary): SparkPlasmaRig {
  const group = new THREE.Group();
  group.name = 'SparkPlasmaIgniterRig';

  const plugAnglesDeg = [136, 42, 224, 314];
  const segmentsPerArc = 7;

  // Shared geometries & materials for zero-allocation segment updates
  const segCoreGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 1.0, 6, 1, true);
  const segHaloGeo = new THREE.CylinderGeometry(0.0075, 0.0075, 1.0, 6, 1, true);
  const flareGeo = new THREE.SphereGeometry(0.014, 10, 10);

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

  // Reusable plug CNC part geometries
  const bossGeo = new THREE.CylinderGeometry(0.022, 0.025, 0.045, 14);
  const hexGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.022, 6);
  const cerGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.048, 12);
  const stemGeo = new THREE.CylinderGeometry(0.011, 0.009, 0.092, 12);
  const tipGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.018, 10);
  const bootGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.032, 12);
  const collarGeo = new THREE.TorusGeometry(0.015, 0.0035, 8, 16);
  collarGeo.rotateX(Math.PI / 2);

  const plugs: SparkPlugNode[] = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let pIdx = 0; pIdx < plugAnglesDeg.length; pIdx++) {
    const a = THREE.MathUtils.degToRad(plugAnglesDeg[pIdx]);
    const dirY = Math.cos(a);
    const dirZ = Math.sin(a);
    const xPos = 0.84;
    const outerR = 0.525;
    const tipR = 0.398;

    // 7-part CNC Spark Igniter Assembly
    const plugGrp = new THREE.Group();
    plugGrp.name = `SparkIgniterPlug_${pIdx + 1}`;
    plugGrp.position.set(xPos, dirY * outerR, dirZ * outerR);
    plugGrp.quaternion.setFromUnitVectors(upVec, new THREE.Vector3(0, dirY, dirZ));

    const boss = new THREE.Mesh(bossGeo, mats.tiCasing);
    const hexNut = new THREE.Mesh(hexGeo, mats.alMachined);
    hexNut.position.y = 0.028;
    const ceramic = new THREE.Mesh(cerGeo, mats.ceramicInsulator);
    ceramic.position.y = 0.056;
    const boot = new THREE.Mesh(bootGeo, mats.ignLeadOrange);
    boot.position.y = 0.088;
    const collar = new THREE.Mesh(collarGeo, mats.fuelManifoldMat);
    collar.position.y = 0.039;
    const stem = new THREE.Mesh(stemGeo, mats.inconelHot);
    stem.position.y = -0.062;
    const tip = new THREE.Mesh(tipGeo, mats.alPolished);
    tip.position.y = -0.114;

    plugGrp.add(boss, hexNut, ceramic, boot, collar, stem, tip);
    plugGrp.userData = {
      cadName: `20,000V Spark Igniter Plug #${pIdx + 1}`,
      alloy: 'Inconel 600 / Al2O3 Ceramic / Ir-Pt Tip',
      station: 'combustor',
      role: 'High-Energy Surface-Gap Plasma Igniter',
    };
    group.add(plugGrp);

    // Pre-allocate tubular fractal arc segments
    const coreSegments: THREE.Mesh[] = [];
    const haloSegments: THREE.Mesh[] = [];
    for (let s = 0; s < segmentsPerArc; s++) {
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

      const arcLen = 0.072;
      for (let p = 0; p < plugs.length; p++) {
        const node = plugs[p];
        node.tipFlare.visible = show;
        if (show) {
          const sFlare = 0.75 + 0.65 * sparkPulse + 0.25 * Math.sin(time * 95 + p * 3.1);
          node.tipFlare.scale.setScalar(sFlare);
        }

        if (!show) {
          for (let s = 0; s < segmentsPerArc; s++) {
            node.coreSegments[s].visible = false;
            node.haloSegments[s].visible = false;
          }
          continue;
        }

        // Compute jagged fractal plasma polyline strictly inside pre-allocated scratchPts
        const seed = Math.floor(time * 42) * 13.37 + p * 7.13;
        for (let i = 0; i <= segmentsPerArc; i++) {
          const u = i / segmentsPerArc;
          const jitterAmp = Math.sin(u * Math.PI) * 0.015;
          const j1 = Math.sin(seed + i * 5.7) * jitterAmp;
          const j2 = Math.cos(seed * 1.3 + i * 8.1) * jitterAmp;
          scratchPts[i]
            .copy(node.tipPos)
            .addScaledVector(node.inwardDir, u * arcLen)
            .addScaledVector(node.tangentA, j1)
            .addScaledVector(node.tangentB, j2);
        }

        for (let s = 0; s < segmentsPerArc; s++) {
          const a = scratchPts[s];
          const b = scratchPts[s + 1];
          scratchDelta.subVectors(b, a);
          const len = Math.max(0.001, scratchDelta.length());
          scratchMid.addVectors(a, b).multiplyScalar(0.5);
          scratchDir.copy(scratchDelta).divideScalar(len);
          scratchQuat.setFromUnitVectors(yAxis, scratchDir);

          const cMesh = node.coreSegments[s];
          cMesh.visible = true;
          cMesh.position.copy(scratchMid);
          cMesh.quaternion.copy(scratchQuat);
          cMesh.scale.set(1, len, 1);

          const hMesh = node.haloSegments[s];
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
      bossGeo.dispose();
      hexGeo.dispose();
      cerGeo.dispose();
      stemGeo.dispose();
      tipGeo.dispose();
      bootGeo.dispose();
      collarGeo.dispose();
      coreMat.dispose();
      haloMat.dispose();
      flareMat.dispose();
    },
  };
}
