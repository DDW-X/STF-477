import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  createBladeRingInstanced,
  createBoltedFlangeRing,
  createForgedRotorDisc,
  createParametricAirfoilGeo,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';

export interface LpcIntercaseModule {
  root: THREE.Group;
  lpcRotorGroup: THREE.Group;
  vbvDoors: THREE.Mesh[];
  vbvActuatorRods: THREE.Mesh[];
  updateVbv: (vbvPct: number) => void;
}

/**
 * Stations 2.4-2.6:
 * - 3-Stage Low-Pressure Compressor (LPC) Booster with forged discs & knife-edge seals
 * - 8-Strut Cast Titanium Intermediate Case (Structural Engine Load Backbone)
 * - 12 Live Articulated Variable Bleed Valve (VBV) Doors, Master Ring, Actuators & Bypass Chutes
 * - T25 HPC Inlet Temperature Sensor
 */
export function buildLpcIntercase(mats: EngineMaterialLibrary, cutawayRegistry: CutawayPair[]): LpcIntercaseModule {
  const root = new THREE.Group();
  root.name = 'Module_LpcIntercase';

  // Cast Titanium Intermediate Case Shell (Cutaway Pair)
  const interProfile: Array<[number, number]> = [
    [-0.98, 0.495],
    [-0.52, 0.455],
    [-0.30, 0.442],
    [-0.30, 0.568],
    [-0.52, 0.578],
    [-0.98, 0.565],
  ];
  addCutawayShell(
    root,
    interProfile,
    mats.tiIntercase,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '8-Strut Cast Titanium Intermediate Case',
      alloy: 'Ti-6Al-4V Investment Casting',
      station: 'lpc',
      role: 'Primary Thrust Backbone & Core-to-Bypass Load Path',
    },
    52,
  );

  // 8 Structural Radial Load Struts across the goose-neck duct
  const strutGeo = new THREE.BoxGeometry(0.18, 0.14, 0.036);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const strut = tagCad(new THREE.Mesh(strutGeo, mats.tiIntercase), {
      cadName: `Intermediate Case Load Strut #${i + 1}`,
      alloy: 'Ti-6Al-4V Hollow Airfoil Strut',
      station: 'lpc',
      role: 'Transfers Front Bearing & Tower Shaft Loads',
    });
    strut.position.set(-0.42, Math.cos(a) * 0.415, Math.sin(a) * 0.415);
    strut.rotation.set(a, 0, 0);
    root.add(strut);
  }

  // Forward & Aft Intercase Bolted Flanges
  root.add(
    createBoltedFlangeRing(
      -0.31,
      0.55,
      0.595,
      28,
      mats.tiIntercase,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Intercase-to-HPC Structural Flange',
        alloy: 'Ti-6Al-4V Bolted Joint',
        station: 'lpc',
        role: 'Core Case Alignment Flange',
      },
      0.68,
    ),
  );

  // 3-Stage LPC Booster Rotating Spool (N1 driven)
  const lpcRotorGroup = new THREE.Group();
  lpcRotorGroup.name = 'LpcBoosterRotor_N1';

  const stageX = [-0.94, -0.78, -0.62];
  const stageRIn = [0.312, 0.308, 0.304];
  const stageROut = [0.492, 0.474, 0.456];
  const stageBlades = [38, 42, 46];

  for (let s = 0; s < 3; s++) {
    lpcRotorGroup.add(
      createForgedRotorDisc(
        stageX[s],
        0.16,
        stageRIn[s],
        0.072,
        0.056,
        mats.tiBlade,
        {
          cadName: `LPC Booster Stage ${s + 1} Forged Disc`,
          alloy: 'Ti-6Al-4V Forged Blisk',
          station: 'lpc',
          role: 'Low-Pressure Booster Compression',
        },
        { tieBolts: 12, knifeSeals: true, boltMat: mats.alPolished },
      ),
    );

    const bGeo = createParametricAirfoilGeo({
      rRoot: stageRIn[s] - 0.005,
      rTip: stageROut[s],
      chordRoot: 0.068,
      chordTip: 0.062,
      twistRootDeg: 26,
      twistTipDeg: 46,
      camber: 0.09,
      thickness: 0.09,
      spanSegs: 6,
      chordSegs: 8,
    });
    lpcRotorGroup.add(
      createBladeRingInstanced(bGeo, mats.tiBlade, stageBlades[s], stageX[s], {
        cadName: `LPC Booster Stage ${s + 1} Rotor Blades`,
        alloy: 'Ti-6Al-4V Supercritical Airfoils',
        station: 'lpc',
        role: 'Pre-Compresses Core Air (PR 2.4)',
      }),
    );

    // Inter-stage LPC Stator Vanes (static on root)
    const stGeo = createParametricAirfoilGeo({
      rRoot: stageRIn[s] + 0.005,
      rTip: stageROut[s] + 0.008,
      chordRoot: 0.052,
      chordTip: 0.054,
      twistRootDeg: -22,
      twistTipDeg: -14,
      camber: 0.08,
      thickness: 0.085,
      spanSegs: 5,
      chordSegs: 6,
    });
    root.add(
      createBladeRingInstanced(stGeo, mats.alMachined, stageBlades[s] + 4, stageX[s] + 0.078, {
        cadName: `LPC Stage ${s + 1} Stator Vanes`,
        alloy: '17-4PH Precipitation-Hardened Steel',
        station: 'lpc',
        role: 'Static Pressure Recovery Vanes',
      }),
    );
  }
  root.add(lpcRotorGroup);

  // 12 Live Articulated Variable Bleed Valve (VBV) Doors + Master Ring + Hydraulic Actuators
  const vbvRing = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.011, 8, 40), mats.alMachined), {
    cadName: 'VBV Master Synchronization Ring',
    alloy: '7075-T6 Machined Aluminum Ring',
    station: 'lpc',
    role: 'Synchronizes All 12 Variable Bleed Doors',
  });
  vbvRing.rotation.y = Math.PI / 2;
  vbvRing.position.x = -0.46;
  root.add(vbvRing);

  const vbvDoors: THREE.Mesh[] = [];
  const vbvActuatorRods: THREE.Mesh[] = [];
  const doorGeo = new THREE.BoxGeometry(0.082, 0.014, 0.076);
  doorGeo.translate(0.041, 0, 0); // Hinge at leading edge
  const rodGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.09, 8);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(-0.52, Math.cos(a) * 0.495, Math.sin(a) * 0.495);
    pivot.rotation.set(a, 0, 0);

    const door = tagCad(new THREE.Mesh(doorGeo, mats.alPolished), {
      cadName: `Variable Bleed Valve (VBV) Door #${i + 1}`,
      alloy: 'Ti-6Al-4V Hinged Surge-Relief Flap',
      station: 'lpc',
      role: 'Dumps Excess LPC Air to Bypass at Low RPM',
    });
    pivot.add(door);
    vbvDoors.push(door);

    if (i % 6 === 0) {
      const rod = new THREE.Mesh(rodGeo, mats.oilLineGold);
      rod.position.set(0.05, 0.055, 0);
      pivot.add(rod);
      vbvActuatorRods.push(rod);
    }
    root.add(pivot);
  }

  // T25 HPC Inlet Temperature Probe
  const t25 = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.08, 10), mats.alPolished), {
    cadName: 'T25 HPC Inlet Temperature Sensor',
    alloy: 'Inconel 600 Platinum RTD Probe',
    station: 'lpc',
    role: 'Schedules VSV & VBV Angles via FADEC',
  });
  t25.position.set(-0.34, -0.44, 0.25);
  t25.rotation.x = 0.55;
  root.add(t25);

  return {
    root,
    lpcRotorGroup,
    vbvDoors,
    vbvActuatorRods,
    updateVbv(vbvPct: number) {
      const openRad = (Math.max(0, Math.min(100, vbvPct)) / 100) * 0.62;
      for (let i = 0; i < vbvDoors.length; i++) {
        vbvDoors[i].rotation.z = openRad;
      }
      for (let i = 0; i < vbvActuatorRods.length; i++) {
        vbvActuatorRods[i].position.y = 0.055 + openRad * 0.032;
      }
    },
  };
}
