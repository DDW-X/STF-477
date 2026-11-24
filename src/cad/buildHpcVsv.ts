import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  createBladeRingInstanced,
  createBoltedFlangeRing,
  createForgedRotorDisc,
  createParametricAirfoilGeo,
  createRoutedPipe,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';

export interface HpcVsvModule {
  root: THREE.Group;
  hpcRotorGroup: THREE.Group;
  updateVsv: (vsvDeg: number) => void;
}

interface VsvRingHandle {
  stageIdx: number;
  xPos: number;
  rOuter: number;
  count: number;
  leverInst: THREE.InstancedMesh;
  vaneInst: THREE.InstancedMesh;
  unisonRing: THREE.Mesh;
}

/**
 * Stations 2.8-3.0:
 * - 10-Stage High-Pressure Compressor (Ti-6242 Front / Inconel 718 Rear Blisks) with tie-bolts & knife-edge seals
 * - Live Pitching Stage 1-5 Variable Stator Vanes (VSV) with INSTANCED trunnion bosses, clevis levers & unison rings
 * - Horizontal Split Flanges with Torque-Stripe Witness Paint, Borescope Inspection Plugs
 * - Transient Bleed Valve (TBV) & Sinusoidal Corrugated Bleed Bellows
 */
export function buildHpcVsv(mats: EngineMaterialLibrary, cutawayRegistry: CutawayPair[]): HpcVsvModule {
  const root = new THREE.Group();
  root.name = 'Module_HpcVsv';

  // 1. Conical High-Pressure Compressor Case (Cutaway Pair)
  const hpcCaseProfile: Array<[number, number]> = [
    [-0.30, 0.442],
    [0.64, 0.376],
    [0.68, 0.392],
    [0.68, 0.432],
    [0.64, 0.422],
    [-0.30, 0.496],
  ];
  addCutawayShell(
    root,
    hpcCaseProfile,
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '10-Stage HPC Horizontally Split Casing',
      alloy: 'Ti-6242 / Inconel 718 High-Pressure Case',
      station: 'compressor',
      role: 'Contains 45:1 OPR Compressor Discharge Air',
    },
    56,
    true,
  );

  // Horizontal Split Flanges with Torque-Stripe Bolts along lower/aft seam
  for (const side of [-1, 1]) {
    const flange = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.032, 0.044), mats.tiCasing), {
      cadName: 'HPC Horizontal Split Case Flange',
      alloy: 'Inconel 718 Machined Seam Flange',
      station: 'compressor',
      role: 'Enables Modular Top-Half Casing Overhaul',
    });
    flange.position.set(0.17, -0.14, side * 0.438);
    flange.rotation.y = side * 0.068;
    root.add(flange);
  }

  // Forward & Aft HPC Bolted Flanges
  root.add(
    createBoltedFlangeRing(
      0.66,
      0.41,
      0.462,
      32,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'HPC-to-Combustor Diffuser Flange',
        alloy: 'Inconel 718 High-Temp Flange',
        station: 'compressor',
        role: 'Seals 45-Bar P3 Discharge Air',
      },
      0.68,
    ),
  );

  // 2. 10-Stage HPC Rotating Spool (N2 Driven)
  const hpcRotorGroup = new THREE.Group();
  hpcRotorGroup.name = 'HpcRotorSpool_N2';

  const vsvRings: VsvRingHandle[] = [];
  const trunnionGeo = new THREE.CylinderGeometry(0.008, 0.009, 0.022, 8);
  const leverGeo = new THREE.BoxGeometry(0.034, 0.008, 0.011);
  leverGeo.translate(0.014, 0, 0);

  // Collect all trunnion bosses for stages 0..4 into ONE InstancedMesh to minimize draw calls!
  const vsvStages = 5;
  const vanesPerVsv = 32;
  const trunnionInst = tagCad(
    new THREE.InstancedMesh(trunnionGeo, mats.alPolished, vsvStages * vanesPerVsv),
    {
      cadName: 'VSV Articulated Trunnion Bosses (160x Instanced)',
      alloy: 'A286 Superalloy Clevis Bushings',
      station: 'compressor',
      role: 'Seals & Pivots Stage 1-5 Variable Stators',
    },
  );
  const dummy = new THREE.Object3D();
  let trunIdx = 0;

  for (let s = 0; s < 10; s++) {
    const u = s / 9;
    const xPos = THREE.MathUtils.lerp(-0.24, 0.58, u);
    const rHub = THREE.MathUtils.lerp(0.282, 0.332, u);
    const rTip = THREE.MathUtils.lerp(0.436, 0.372, u);
    const bladeCount = Math.round(THREE.MathUtils.lerp(42, 68, u));
    const matStage = s < 5 ? mats.tiBlade : mats.inconelHot;

    // Forged Blisk Disc + Tie-bolts + Inter-stage Knife-Edge Labyrinth Seals
    hpcRotorGroup.add(
      createForgedRotorDisc(
        xPos,
        0.195,
        rHub,
        0.044,
        0.036,
        matStage,
        {
          cadName: `HPC Stage ${s + 1} Forged Blisk Disc`,
          alloy: s < 5 ? 'Ti-6242 Near-Alpha Titanium' : 'Inconel 718 Superalloy',
          station: 'compressor',
          role: 'High-Pressure N2 Spool Compression Stage',
        },
        { tieBolts: s % 2 === 0 ? 12 : 0, knifeSeals: s < 9, boltMat: mats.alPolished },
      ),
    );

    const rotorGeo = createParametricAirfoilGeo({
      rRoot: rHub - 0.003,
      rTip: rTip - 0.004,
      chordRoot: THREE.MathUtils.lerp(0.046, 0.026, u),
      chordTip: THREE.MathUtils.lerp(0.042, 0.024, u),
      twistRootDeg: 28,
      twistTipDeg: 44,
      camber: 0.085,
      thickness: 0.085,
      spanSegs: 5,
      chordSegs: 6,
    });
    hpcRotorGroup.add(
      createBladeRingInstanced(rotorGeo, matStage, bladeCount, xPos, {
        cadName: `HPC Stage ${s + 1} Rotor Blades`,
        alloy: s < 5 ? 'Ti-6242 Blisk Airfoils' : 'Inconel 718 / Rene 88DT',
        station: 'compressor',
        role: 'Raises Core Pressure to 45:1 OPR',
      }),
    );

    // Inter-stage Stator Row (Stages 1..5 are LIVE Pitching VSV; Stages 6..10 are Fixed Shrouded Stators)
    const xStator = xPos + 0.044;
    if (s < vsvStages) {
      const vaneGeo = createParametricAirfoilGeo({
        rRoot: rHub + 0.002,
        rTip: rTip + 0.002,
        chordRoot: THREE.MathUtils.lerp(0.04, 0.028, u),
        chordTip: THREE.MathUtils.lerp(0.04, 0.028, u),
        twistRootDeg: -22,
        twistTipDeg: -16,
        camber: 0.08,
        thickness: 0.085,
        spanSegs: 4,
        chordSegs: 6,
      });

      const vaneInst = tagCad(new THREE.InstancedMesh(vaneGeo, mats.alMachined, vanesPerVsv), {
        cadName: `Stage ${s + 1} Live Pitching VSV Stators`,
        alloy: 'Inconel 718 Variable-Incidence Vanes',
        station: 'compressor',
        role: 'Prevents Low-RPM HPC Surge (0-34 deg Pitch)',
      });
      const leverInst = tagCad(new THREE.InstancedMesh(leverGeo, mats.oilLineGold, vanesPerVsv), {
        cadName: `Stage ${s + 1} VSV Bellcrank Levers`,
        alloy: '17-4PH Articulated Clevis Arm',
        station: 'compressor',
        role: 'Connects Unison Ring to VSV Trunnion Stem',
      });

      const rCase = rTip + 0.046;
      const unisonRing = tagCad(new THREE.Mesh(new THREE.TorusGeometry(rCase + 0.018, 0.0085, 8, 40), mats.alMachined), {
        cadName: `Stage ${s + 1} VSV Unison Actuation Ring`,
        alloy: 'Ti-6Al-4V Synchronization Ring',
        station: 'compressor',
        role: 'Rotates All VSV Bellcranks Synchronously',
      });
      unisonRing.rotation.y = Math.PI / 2;
      unisonRing.position.x = xStator;

      for (let i = 0; i < vanesPerVsv; i++) {
        const a = (i / vanesPerVsv) * Math.PI * 2;
        dummy.position.set(xStator, Math.cos(a) * rCase, Math.sin(a) * rCase);
        dummy.rotation.set(a, 0, 0);
        dummy.updateMatrix();
        trunnionInst.setMatrixAt(trunIdx++, dummy.matrix);
      }

      root.add(vaneInst, leverInst, unisonRing);
      vsvRings.push({ stageIdx: s, xPos: xStator, rOuter: rCase, count: vanesPerVsv, leverInst, vaneInst, unisonRing });
    } else if (s < 9) {
      const fixGeo = createParametricAirfoilGeo({
        rRoot: rHub + 0.002,
        rTip: rTip + 0.002,
        chordRoot: 0.026,
        chordTip: 0.026,
        twistRootDeg: -20,
        twistTipDeg: -15,
        camber: 0.08,
        thickness: 0.08,
        spanSegs: 4,
        chordSegs: 6,
      });
      root.add(
        createBladeRingInstanced(fixGeo, mats.inconelHot, bladeCount + 4, xStator, {
          cadName: `HPC Stage ${s + 1} Shrouded Stators`,
          alloy: 'Inconel 718 Braze-Shrouded Stator',
          station: 'compressor',
          role: 'Rear Stage Static Diffusion',
        }),
      );
    }
  }

  trunnionInst.instanceMatrix.needsUpdate = true;
  root.add(trunnionInst);
  root.add(hpcRotorGroup);

  // VSV Dual Torque Shafts & Hydraulic Actuators on lower/side casing
  for (const zSign of [-1, 1]) {
    const torqueShaft = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.56, 10), mats.oilLineGold), {
      cadName: 'VSV Master Torque Shaft & Hydraulic Actuator',
      alloy: '4340 Chrome-Moly Steel Shaft',
      station: 'compressor',
      role: 'Drives Stages 1-5 VSV Unison Rings',
    });
    torqueShaft.rotation.z = Math.PI / 2;
    torqueShaft.position.set(0.02, -0.42, zSign * 0.34);
    root.add(torqueShaft);
  }

  // Borescope Inspection Port Plugs (Stages 3, 6, 9)
  for (const bx of [-0.04, 0.22, 0.48]) {
    const plug = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.032, 6), mats.alPolished), {
      cadName: 'HPC Borescope Inspection Port Plug',
      alloy: 'Inconel 718 Hex Access Plug',
      station: 'compressor',
      role: 'Endoscopic Blade Inspection Access',
    });
    plug.position.set(bx, 0.44, -0.24);
    plug.rotation.x = -0.5;
    root.add(plug);
  }

  // Transient Bleed Valve (TBV) & Sinusoidal Corrugated Bleed Bellows Pipe
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(0.46, -0.34, -0.32),
        new THREE.Vector3(0.68, -0.48, -0.44),
        new THREE.Vector3(1.04, -0.52, -0.42),
        new THREE.Vector3(1.36, -0.48, -0.34),
      ],
      0.019,
      mats.bleedDuctSilver,
      mats.alMachined,
      {
        cadName: 'Stage-9 Transient Bleed Valve (TBV) & Corrugated Bellows',
        alloy: 'Inconel 625 Hydroformed Expansion Bellows',
        station: 'compressor',
        role: 'Relieves HPC Stall Pressure During Start/Acceleration',
      },
      { bellowsAtU: [0.24, 0.52, 0.78], clampsAtU: [0.12, 0.65, 0.9] },
    ),
  );

  // Zero-allocation scratch objects for live VSV pitch updates
  const mTmp = new THREE.Object3D();
  const qRing = new THREE.Quaternion();
  const qPitch = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);

  const updateVsv = (vsvDeg: number) => {
    const pitchRad = THREE.MathUtils.degToRad(vsvDeg);
    for (let rIdx = 0; rIdx < vsvRings.length; rIdx++) {
      const ring = vsvRings[rIdx];
      const stagePitch = pitchRad * (1 - rIdx * 0.14);
      ring.unisonRing.rotation.x = stagePitch * 0.35;

      for (let i = 0; i < ring.count; i++) {
        const a = (i / ring.count) * Math.PI * 2;
        // Pitch internal stator vane about its radial stem
        qRing.setFromAxisAngle(xAxis, a);
        qPitch.setFromAxisAngle(yAxis, stagePitch);
        mTmp.position.set(ring.xPos, 0, 0);
        mTmp.quaternion.copy(qRing).multiply(qPitch);
        mTmp.scale.set(1, 1, 1);
        mTmp.updateMatrix();
        ring.vaneInst.setMatrixAt(i, mTmp.matrix);

        // Articulated external bellcrank lever
        mTmp.position.set(ring.xPos, Math.cos(a) * (ring.rOuter + 0.012), Math.sin(a) * (ring.rOuter + 0.012));
        mTmp.quaternion.copy(qRing).multiply(qPitch);
        mTmp.updateMatrix();
        ring.leverInst.setMatrixAt(i, mTmp.matrix);
      }
      ring.vaneInst.instanceMatrix.needsUpdate = true;
      ring.leverInst.instanceMatrix.needsUpdate = true;
    }
  };

  updateVsv(6.0);

  return { root, hpcRotorGroup, updateVsv };
}
