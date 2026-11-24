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

export interface TurbinesModule {
  root: THREE.Group;
  hptGroup: THREE.Group;
  lptGroup: THREE.Group;
  hptRotorGroup: THREE.Group;
  lptRotorGroup: THREE.Group;
}

/**
 * Stations 4.0-5.5:
 * - 18-Nozzle Pre-Swirl Disc Cooling Ring
 * - 2-Stage Single-Crystal CMSX-4 Film-Cooled HPT with Fir-Tree Root Platforms & Exposed Serpentine Cooling Channel on Stage-1 NGV #1
 * - Turbine Center Frame (TCF) with 10 Structural Airfoil Load Struts
 * - 5-Stage Shrouded LPT (Interlocking Z-Shrouds)
 * - 7 Active Clearance Control (HPTACC / LPTACC) Spray Manifolds
 * - 10 Radial EGT (T49) Thermocouple Probes + Braided Harness Ring
 */
export function buildTurbines(mats: EngineMaterialLibrary, cutawayRegistry: CutawayPair[]): TurbinesModule {
  const root = new THREE.Group();
  root.name = 'Module_Turbines';

  // Separate sub-groups so Exploded Axial Teardown can pull HPT and LPT independently
  const hptGroup = new THREE.Group();
  hptGroup.name = 'SubModule_HPT';
  const lptGroup = new THREE.Group();
  lptGroup.name = 'SubModule_LPT';

  // ---------------------------------------------------------------------------
  // 1. 2-Stage High-Pressure Turbine (HPT, X = 1.18..1.48)
  // ---------------------------------------------------------------------------
  const hptCaseProfile: Array<[number, number]> = [
    [1.18, 0.434],
    [1.48, 0.464],
    [1.48, 0.506],
    [1.18, 0.482],
  ];
  addCutawayShell(
    hptGroup,
    hptCaseProfile,
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '2-Stage HPT Double-Walled Thermal Case',
      alloy: 'Rene 41 / Inconel 718 Active-Cooled Case',
      station: 'turbine',
      role: 'Contains 1900K High-Pressure Turbine Gas Path',
    },
    52,
    true,
  );

  // 18-Nozzle Pre-Swirl Disc Cooling Ring at HPT Front Face
  const preSwirlRing = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.011, 8, 36), mats.bleedDuctSilver), {
    cadName: '18-Nozzle Pre-Swirl Blade Cooling Manifold',
    alloy: 'Inconel 718 Precision-Drilled Ring',
    station: 'turbine',
    role: 'Accelerates HPC Stage-10 Cooling Air into HPT Blade Roots',
  });
  preSwirlRing.rotation.y = Math.PI / 2;
  preSwirlRing.position.x = 1.185;
  hptGroup.add(preSwirlRing);

  // Stage-1 HPT Nozzle Guide Vanes (NGVs) — 42 film-cooled stator vanes
  const ngv1Geo = createParametricAirfoilGeo({
    rRoot: 0.285,
    rTip: 0.432,
    chordRoot: 0.068,
    chordTip: 0.072,
    twistRootDeg: -36,
    twistTipDeg: -26,
    camber: 0.16,
    thickness: 0.14,
    spanSegs: 6,
    chordSegs: 8,
  });
  hptGroup.add(
    createBladeRingInstanced(ngv1Geo, mats.hptBladeMat, 42, 1.21, {
      cadName: 'HPT Stage 1 Film-Cooled NGVs (42x)',
      alloy: 'Single-Crystal CMSX-4 + TBC Coating',
      station: 'turbine',
      role: 'Accelerates 2000K Combustor Plasma to Sonic Velocity',
    }),
  );

  // Hero Cutaway Detail: Exposed Internal Serpentine Cooling Channel on Stage-1 NGV #1 at 128 deg
  const serpPts = [
    new THREE.Vector3(1.195, 0.295, 0),
    new THREE.Vector3(1.202, 0.415, 0),
    new THREE.Vector3(1.212, 0.415, 0),
    new THREE.Vector3(1.214, 0.305, 0),
    new THREE.Vector3(1.224, 0.305, 0),
    new THREE.Vector3(1.226, 0.418, 0),
  ];
  const serpCurve = new THREE.CatmullRomCurve3(serpPts);
  const serpMesh = tagCad(new THREE.Mesh(new THREE.TubeGeometry(serpCurve, 28, 0.0042, 8, false), mats.hptSerpentineMat), {
    cadName: 'Exposed HPT NGV #1 Internal Serpentine Cooling Passage',
    alloy: 'Investment-Cast Ceramic Core Air Passage',
    station: 'turbine',
    role: 'Feeds 850K HPC Bleed Air to Laser-Drilled Film Holes',
  });
  serpMesh.rotation.x = THREE.MathUtils.degToRad(128);
  hptGroup.add(serpMesh);

  // HPT Rotating Spool (N2 driven): 2 Film-Cooled Stages with Fir-Tree Root Platforms
  const hptRotorGroup = new THREE.Group();
  hptRotorGroup.name = 'HptRotorSpool_N2';

  const hptStages = [
    { x: 1.29, rHub: 0.285, rTip: 0.438, count: 64, chord: 0.052 },
    { x: 1.42, rHub: 0.282, rTip: 0.456, count: 68, chord: 0.054 },
  ];
  for (let i = 0; i < hptStages.length; i++) {
    const st = hptStages[i];
    hptRotorGroup.add(
      createForgedRotorDisc(
        st.x,
        0.155,
        st.rHub,
        0.068,
        0.052,
        mats.inconelHot,
        {
          cadName: `HPT Stage ${i + 1} Powder-Metal Forged Disc (Fir-Tree Broach)`,
          alloy: 'Rene 88DT Powder-Metallurgy Superalloy',
          station: 'turbine',
          role: 'Drives 10-Stage HPC at 11,800 RPM',
        },
        { tieBolts: 16, knifeSeals: true, boltMat: mats.alPolished },
      ),
    );

    const bGeo = createParametricAirfoilGeo({
      rRoot: st.rHub - 0.004,
      rTip: st.rTip - 0.004,
      chordRoot: st.chord,
      chordTip: st.chord * 0.92,
      twistRootDeg: 34,
      twistTipDeg: 52,
      camber: 0.15,
      thickness: 0.13,
      spanSegs: 6,
      chordSegs: 8,
    });
    hptRotorGroup.add(
      createBladeRingInstanced(
        bGeo,
        mats.hptBladeMat,
        st.count,
        st.x,
        {
          cadName: `HPT Stage ${i + 1} Single-Crystal Film-Cooled Blades`,
          alloy: 'CMSX-4 Single-Crystal Nickel Superalloy',
          station: 'turbine',
          role: 'Extracts 65,000 HP from Combustor Gas',
        },
        mats.inconelHot,
        st.rHub,
        st.chord,
      ),
    );

    if (i === 0) {
      // Stage-2 HPT NGVs between HPT Stage 1 and Stage 2
      const ngv2Geo = createParametricAirfoilGeo({
        rRoot: 0.283,
        rTip: 0.448,
        chordRoot: 0.054,
        chordTip: 0.058,
        twistRootDeg: -34,
        twistTipDeg: -24,
        camber: 0.14,
        thickness: 0.12,
        spanSegs: 5,
        chordSegs: 7,
      });
      hptGroup.add(
        createBladeRingInstanced(ngv2Geo, mats.hptBladeMat, 48, 1.355, {
          cadName: 'HPT Stage 2 Film-Cooled NGVs (48x)',
          alloy: 'Mar-M-247 Directionally Solidified Alloy',
          station: 'turbine',
          role: 'Re-Accelerates Core Stream into Stage 2 Rotor',
        }),
      );
    }
  }
  hptGroup.add(hptRotorGroup);

  // ---------------------------------------------------------------------------
  // 2. Turbine Center Frame (TCF) + 5-Stage LPT + 7 ACC Rings + 10 EGT Probes
  // ---------------------------------------------------------------------------
  const lptCaseProfile: Array<[number, number]> = [
    [1.48, 0.464],
    [1.62, 0.506],
    [2.08, 0.594],
    [2.08, 0.638],
    [1.62, 0.548],
    [1.48, 0.506],
  ];
  addCutawayShell(
    lptGroup,
    lptCaseProfile,
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '5-Stage LPT & Turbine Center Frame Casing',
      alloy: 'Inconel 718 Conical Expansion Case',
      station: 'turbine',
      role: 'Houses 5-Stage Low-Pressure Turbine & Bearing Sump',
    },
    56,
    true,
  );

  // TCF 10 Structural Load Struts (X = 1.50)
  const tcfStrutGeo = new THREE.BoxGeometry(0.11, 0.20, 0.024);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const strut = tagCad(new THREE.Mesh(tcfStrutGeo, mats.inconelHot), {
      cadName: `Turbine Center Frame (TCF) Load Strut #${i + 1}`,
      alloy: 'Inconel 718 Airfoil Fairing Strut',
      station: 'turbine',
      role: 'Supports Rear HP/LP Bearing Sump Through Hot Gas Path',
    });
    strut.position.set(1.50, Math.cos(a) * 0.365, Math.sin(a) * 0.365);
    strut.rotation.set(a, 0, 0);
    lptGroup.add(strut);
  }

  // 5-Stage LPT Rotating Spool (N1 driven) with Interlocking Z-Shrouds
  const lptRotorGroup = new THREE.Group();
  lptRotorGroup.name = 'LptRotorSpool_N1';

  for (let s = 0; s < 5; s++) {
    const u = s / 4;
    const xPos = THREE.MathUtils.lerp(1.58, 2.02, u);
    const rHub = THREE.MathUtils.lerp(0.258, 0.226, u);
    const rTip = THREE.MathUtils.lerp(0.478, 0.586, u);
    const count = Math.round(THREE.MathUtils.lerp(72, 86, u));

    lptRotorGroup.add(
      createForgedRotorDisc(
        xPos,
        0.095,
        rHub,
        0.044,
        0.036,
        mats.lptBladeMat,
        {
          cadName: `LPT Stage ${s + 1} Forged Disc`,
          alloy: 'Inconel 718 / Waspaloy Forging',
          station: 'turbine',
          role: 'Drives Coaxial N1 Fan & LPC Shaft',
        },
        { tieBolts: 12, knifeSeals: s < 4, boltMat: mats.alPolished },
      ),
    );

    const bGeo = createParametricAirfoilGeo({
      rRoot: rHub - 0.004,
      rTip: rTip - 0.006,
      chordRoot: 0.038,
      chordTip: 0.034,
      twistRootDeg: 28,
      twistTipDeg: 48,
      camber: 0.13,
      thickness: 0.095,
      spanSegs: 6,
      chordSegs: 6,
    });
    lptRotorGroup.add(
      createBladeRingInstanced(bGeo, mats.lptBladeMat, count, xPos, {
        cadName: `LPT Stage ${s + 1} Interlocking Z-Shroud Blades`,
        alloy: 'Rene 80 / TiAl Low-Weight Turbine Alloy',
        station: 'turbine',
        role: 'Extracts Remaining Gas Enthalpy to Drive Wide-Chord Fan',
      }),
    );

    // Outer Interlocking Z-Shroud Tip Ring on each LPT Rotor Row
    const shroudRing = new THREE.Mesh(new THREE.TorusGeometry(rTip - 0.005, 0.007, 6, 44), mats.lptBladeMat);
    shroudRing.rotation.y = Math.PI / 2;
    shroudRing.position.x = xPos;
    lptRotorGroup.add(shroudRing);

    // Inter-stage LPT Stator Vanes
    if (s < 4) {
      const stGeo = createParametricAirfoilGeo({
        rRoot: rHub + 0.004,
        rTip: rTip + 0.012,
        chordRoot: 0.036,
        chordTip: 0.036,
        twistRootDeg: -26,
        twistTipDeg: -18,
        camber: 0.12,
        thickness: 0.09,
        spanSegs: 5,
        chordSegs: 6,
      });
      lptGroup.add(
        createBladeRingInstanced(stGeo, mats.inconelHot, count - 6, xPos + 0.055, {
          cadName: `LPT Stage ${s + 1} Stator Vanes`,
          alloy: 'Inconel 713C Cast Vane Segments',
          station: 'turbine',
          role: 'Guides Expanding Hot Gas into Next LPT Rotor',
        }),
      );
    }
  }
  lptGroup.add(lptRotorGroup);

  // 7 Active Clearance Control (HPTACC / LPTACC) External Cooling Spray Manifolds
  const accStations = [
    { x: 1.26, r: 0.515, parent: hptGroup, label: 'HPTACC Ring #1' },
    { x: 1.38, r: 0.528, parent: hptGroup, label: 'HPTACC Ring #2' },
    { x: 1.56, r: 0.562, parent: lptGroup, label: 'LPTACC Ring #1' },
    { x: 1.68, r: 0.584, parent: lptGroup, label: 'LPTACC Ring #2' },
    { x: 1.80, r: 0.608, parent: lptGroup, label: 'LPTACC Ring #3' },
    { x: 1.92, r: 0.630, parent: lptGroup, label: 'LPTACC Ring #4' },
    { x: 2.04, r: 0.654, parent: lptGroup, label: 'LPTACC Ring #5' },
  ];
  for (const acc of accStations) {
    const ring = tagCad(new THREE.Mesh(new THREE.TorusGeometry(acc.r, 0.010, 8, 42, Math.PI * 1.36), mats.bleedDuctSilver), {
      cadName: `${acc.label} (Active Clearance Control)`,
      alloy: 'Inconel 625 Impingement Cooling Manifold',
      station: 'turbine',
      role: 'Shrinks Case via Fan Air to Maintain Tight Blade-Tip Clearance',
    });
    ring.rotation.y = Math.PI / 2;
    ring.rotation.x = THREE.MathUtils.degToRad(130);
    ring.position.x = acc.x;
    acc.parent.add(ring);
  }

  // 10 Radial EGT (T49) Chromel-Alumel Thermocouple Probes + Braided Harness Ring
  const egtHarness = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.668, 0.008, 8, 40), mats.braidedHose), {
    cadName: 'EGT (T49) 10-Probe Averaging Harness',
    alloy: 'Type-K Chromel-Alumel Braided Harness',
    station: 'turbine',
    role: 'Reports Live EGT & Nozzle-Clog Asymmetry to EICAS',
  });
  egtHarness.rotation.y = Math.PI / 2;
  egtHarness.position.x = 2.09;
  lptGroup.add(egtHarness);

  const egtProbeGeo = new THREE.CylinderGeometry(0.006, 0.008, 0.095, 8);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const probe = tagCad(new THREE.Mesh(egtProbeGeo, mats.alPolished), {
      cadName: `EGT (T49) Thermocouple Probe #${i + 1}`,
      alloy: 'Inconel 600 Dual-Element Immersion Probe',
      station: 'turbine',
      role: 'Measures Station 4.9 Exhaust Gas Temperature',
    });
    probe.position.set(2.07, Math.cos(a) * 0.625, Math.sin(a) * 0.625);
    probe.rotation.set(a, 0, 0);
    lptGroup.add(probe);
  }

  // Rear LPT-to-TRF Flange
  lptGroup.add(
    createBoltedFlangeRing(
      2.08,
      0.61,
      0.668,
      36,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'LPT-to-TRF Aft Case Flange',
        alloy: 'Inconel 718 High-Temp Bolted Flange',
        station: 'turbine',
        role: 'Joins LPT Case to Turbine Rear Frame',
      },
      0.68,
    ),
  );

  root.add(hptGroup, lptGroup);

  return { root, hptGroup, lptGroup, hptRotorGroup, lptRotorGroup };
}
