import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  addMultiProfileCutawayShell,
  bakeRingGeometries,
  createBoltedFlangeRing,
  createParametricAirfoilGeo,
  createRotorSpacerDrumGeo,
  createRoutedPipe,
  safeMergeGeometries,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';
import {
  createBeveledBoxGeo,
  createBishopTubeGeo,
  createHyperbolicLavalDiscGeo,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
} from './mathCadKernel';

export interface TurbinesModule {
  root: THREE.Group;
  hptGroup: THREE.Group;
  lptGroup: THREE.Group;
  hptRotorGroup: THREE.Group;
  lptRotorGroup: THREE.Group;
}

/**
 * Stations 4.0–5.0 (Pillar 1 + 2 Mathematical High-Density Edition, Draw-Call Optimized):
 * - 2-Stage Single-Crystal CMSX-4 HPT (N2 Spool):
 *   Hyperbolic Laval René 88DT discs, fir-tree root broaches, squealer-tip trenches,
 *   Bishop-frame exposed serpentine internal cooling passage on Hero Stage-1 NGV #1,
 *   18-nozzle pre-swirl disc cooling ring
 * - Turbine Center Frame (TCF) with 8 merged hollow airfoil struts
 * - 5-Stage Shrouded LPT (N1 Spool) with interlocking Z-shrouds & double knife-edge tip seals
 * - 7 External HPTACC / LPTACC Active Clearance Control Spray Rings + Superellipsoid Modulating Valve
 * - 10 Radial EGT Thermocouple Probes wired to Braided Harness & Superellipsoid EGT Junction Box
 */
export function buildTurbines(
  mats: EngineMaterialLibrary,
  cutawayRegistry: CutawayPair[],
): TurbinesModule {
  const root = new THREE.Group();
  root.name = 'Module_Turbines';

  const hptGroup = new THREE.Group();
  hptGroup.name = 'SubModule_HPT';
  const lptGroup = new THREE.Group();
  lptGroup.name = 'SubModule_LPT';
  root.add(hptGroup, lptGroup);

  const hptRotorGroup = new THREE.Group();
  hptRotorGroup.name = 'HptRotor_N2';
  hptGroup.add(hptRotorGroup);

  const lptRotorGroup = new THREE.Group();
  lptRotorGroup.name = 'LptRotor_N1';
  lptGroup.add(lptRotorGroup);

  // 1. HPT Casing (Cutaway Pair)
  const hptCaseProfile: Array<[number, number]> = [
    [1.19, 0.455],
    [1.56, 0.485],
    [1.56, 0.520],
    [1.19, 0.495],
  ];
  addCutawayShell(
    hptGroup,
    hptCaseProfile,
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '2-Stage HPT Superalloy Casing',
      alloy: 'Inconel 718 / Waspaloy Containment Ring',
      station: 'hpt',
      role: 'Houses 1,780 K Single-Crystal HPT Stages 1 & 2',
    },
    52,
    true,
  );

  // 18-Nozzle Tangential On-Board Injection (TOBI) Pre-Swirl HPT Disc Cooling Ring (merged into 1 draw call!)
  const tobiParts: THREE.BufferGeometry[] = [];
  const tobiRingGeo = new THREE.TorusGeometry(0.285, 0.011, 10, 44);
  tobiRingGeo.rotateY(Math.PI / 2);
  tobiRingGeo.translate(1.245, 0, 0);
  tobiParts.push(tobiRingGeo);
  const tobiNozBase = new THREE.CylinderGeometry(0.0055, 0.007, 0.022, 8);
  tobiNozBase.rotateZ(Math.PI / 2);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const ng = tobiNozBase.clone();
    ng.rotateY(0.35);
    ng.rotateX(a);
    ng.translate(1.255, Math.cos(a) * 0.285, Math.sin(a) * 0.285);
    tobiParts.push(ng);
  }
  tobiNozBase.dispose();
  const mergedTobi = safeMergeGeometries(tobiParts);
  for (const tp of tobiParts) tp.dispose();
  if (mergedTobi) {
    hptGroup.add(
      tagCad(new THREE.Mesh(mergedTobi, mats.bleedDuctSilver), {
        cadName: '18-Nozzle TOBI Pre-Swirl HPT Disc Cooling Ring',
        alloy: 'Inconel 718 Swirl-Nozzle Manifold',
        station: 'hpt',
        role: 'Injects P3 Bleed Air into HPT Stage-1 Blade Root Cooling Passages',
      }),
    );
  }

  // 2. 2-Stage HPT NGVs & Bulbous Single-Crystal CMSX-4 Rotor Blades + Inter-Stage Torque Drum + Cutaway NGV Shrouds
  const hptStages = [
    { xNgv: 1.24, xRot: 1.32, rRoot: 0.312, rTip: 0.436, ngvs: 40, blades: 52, chord: 0.058 },
    { xNgv: 1.40, xRot: 1.48, rRoot: 0.308, rTip: 0.456, ngvs: 40, blades: 52, chord: 0.058 },
  ];

  const hptNgvParts: THREE.BufferGeometry[] = [];
  const hptDiscPlatformParts: THREE.BufferGeometry[] = [];
  const hptBladeParts: THREE.BufferGeometry[] = [];
  const hptBoltParts: THREE.BufferGeometry[] = [];
  const hptShroudProfiles: Array<Array<[number, number]>> = [];
  const hptHoneycombProfiles: Array<Array<[number, number]>> = [];

  const hptBoltBase = new THREE.CylinderGeometry(0.0058, 0.0058, 0.076, 6);
  hptBoltBase.rotateZ(Math.PI / 2);

  // Solid Inter-Stage HPT Torque Drum & Forward Curvic Drive Collar coupling HPT discs tightly to N2 shaft (R=0.184)
  hptDiscPlatformParts.push(
    createRotorSpacerDrumGeo(1.348, 1.452, 0.242, 0.306, 0.302, 3, 48),
    createVerifiedAxialLathe(
      [
        [1.24, 0.184],
        [1.29, 0.184],
        [1.29, 0.265],
        [1.24, 0.215],
      ],
      48,
    ),
  );

  for (let i = 0; i < hptStages.length; i++) {
    const st = hptStages[i];
    // Bulbous High-Camber 18mm->13mm HPT Nozzle Guide Vanes (camber -0.20)
    const ngvGeo = createParametricAirfoilGeo({
      rRoot: st.rRoot - 0.002,
      rTip: st.rTip + 0.012,
      chordRoot: st.chord,
      chordTip: st.chord * 1.04,
      twistRootDeg: -52,
      twistTipDeg: -42,
      camber: -0.20,
      thickness: 0.31,
      thicknessTip: 0.224,
      teThickFrac: 0.24,
      spanSegs: 8,
      chordSegs: 12,
      tipStyle: 'flat',
    });
    const bakedNgv = bakeRingGeometries(ngvGeo, st.ngvs, st.xNgv);
    ngvGeo.dispose();
    if (bakedNgv) hptNgvParts.push(bakedNgv);

    // Cutaway-Synchronized Inner & Outer HPT NGV Platform Shroud Rings
    const nHalf = st.chord * 0.52;
    hptShroudProfiles.push(
      [
        [st.xNgv - nHalf, st.rRoot - 0.012],
        [st.xNgv + nHalf, st.rRoot - 0.012],
        [st.xNgv + nHalf, st.rRoot + 0.002],
        [st.xNgv - nHalf, st.rRoot + 0.002],
      ],
      [
        [st.xNgv - nHalf, st.rTip + 0.006],
        [st.xNgv + nHalf, st.rTip + 0.006],
        [st.xNgv + nHalf, st.rTip + 0.020],
        [st.xNgv - nHalf, st.rTip + 0.020],
      ],
    );

    // Dark Abradable Honeycomb Tip Rub Ring hovering right above HPT Rotor squealer tips!
    const rHalf = st.chord * 0.50;
    hptHoneycombProfiles.push([
      [st.xRot - rHalf, st.rTip + 0.006],
      [st.xRot + rHalf, st.rTip + 0.006],
      [st.xRot + rHalf, st.rTip + 0.016],
      [st.xRot - rHalf, st.rTip + 0.016],
    ]);

    // Massive Forged Heat-Tempered Hyperbolic Laval René 88DT Disc clamped directly to N2 Shaft (R=0.184)
    hptDiscPlatformParts.push(createHyperbolicLavalDiscGeo(st.xRot, 0.184, st.rRoot, 0.074, 0.064, 48));

    // Thick 28mm Broached Fir-Tree Blade-Retention Rim Ring + Contoured Fir-Tree Root Blocks
    hptDiscPlatformParts.push(
      createVerifiedAxialLathe(
        [
          [st.xRot - 0.032, st.rRoot - 0.028],
          [st.xRot + 0.032, st.rRoot - 0.028],
          [st.xRot + 0.032, st.rRoot + 0.002],
          [st.xRot - 0.032, st.rRoot + 0.002],
        ],
        48,
      ),
    );
    const pGeo = createBeveledBoxGeo(
      st.chord * 0.96,
      0.024,
      ((Math.PI * 2 * st.rRoot) / st.blades) * 0.94,
      0.0025,
    );
    const bakedPlatforms = bakeRingGeometries(pGeo, st.blades, st.xRot, st.rRoot - 0.004);
    pGeo.dispose();
    if (bakedPlatforms) hptDiscPlatformParts.push(bakedPlatforms);

    // 16 disc tie-bolts
    const rBolt = THREE.MathUtils.lerp(0.184, st.rRoot, 0.62);
    for (let b = 0; b < 16; b++) {
      const a = (b / 16) * Math.PI * 2;
      const bg = hptBoltBase.clone();
      bg.translate(st.xRot, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
      hptBoltParts.push(bg);
    }

    // Thick Bulbous 18mm->13mm High-Camber Single-Crystal HPT Rotor Blade with Integrated Recessed Squealer-Tip Trench!
    const rawRot = createParametricAirfoilGeo({
      rRoot: st.rRoot - 0.008,
      rTip: st.rTip,
      chordRoot: st.chord,
      chordTip: st.chord * 0.94,
      twistRootDeg: 42,
      twistTipDeg: 58,
      camber: 0.20,
      thickness: 0.31,
      thicknessTip: 0.238,
      teThickFrac: 0.24,
      spanSegs: 8,
      chordSegs: 12,
      tipStyle: 'squealer',
    });
    const bakedHptBlades = bakeRingGeometries(rawRot, st.blades, st.xRot);
    rawRot.dispose();
    if (bakedHptBlades) hptBladeParts.push(bakedHptBlades);
  }
  hptBoltBase.dispose();

  const mergedHptNgv = safeMergeGeometries(hptNgvParts);
  for (const g of hptNgvParts) g.dispose();
  if (mergedHptNgv) {
    hptGroup.add(
      tagCad(new THREE.Mesh(mergedHptNgv, mats.hptBladeMat), {
        cadName: '2-Stage Bulbous Film-Cooled HPT Nozzle Guide Vanes (98 NGVs)',
        alloy: 'CMSX-4 Single-Crystal + YSZ TBC + Laser Cooling Holes',
        station: 'hpt',
        role: 'Accelerates 1,780 K Combustor Gas into HPT Rotor',
      }),
    );
  }

  addMultiProfileCutawayShell(
    hptGroup,
    hptShroudProfiles,
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '2-Stage HPT Inner & Outer NGV Platform Shroud Rings',
      alloy: 'Inconel 718 / Waspaloy High-Temp Stator Rings',
      station: 'hpt',
      role: 'Anchors Both Ends of All 98 Single-Crystal HPT Nozzle Guide Vanes',
    },
    48,
  );
  addMultiProfileCutawayShell(
    hptGroup,
    hptHoneycombProfiles,
    mats.honeycombSeal,
    null,
    cutawayRegistry,
    {
      cadName: '2-Stage HPT Ceramic-Metallic Abradable Tip Shroud Rub Rings',
      alloy: 'Sintered NiCrAlY / YSZ Abradable Blade-Tip Rub Segments',
      station: 'hpt',
      role: 'Seals HPT Squealer-Tip Clearance at 1,780 K Turbine Inlet Temp',
    },
    48,
  );

  const mergedHptDiscs = safeMergeGeometries(hptDiscPlatformParts);
  for (const g of hptDiscPlatformParts) g.dispose();
  if (mergedHptDiscs) {
    hptRotorGroup.add(
      tagCad(new THREE.Mesh(mergedHptDiscs, mats.inconelHot), {
        cadName: '2-Stage HPT Forged René 88DT Discs, Inter-Stage Torque Drum & Fir-Tree Rims',
        alloy: 'Powder-Metallurgy René 88DT Superalloy',
        station: 'hpt',
        role: 'Drives 10-Stage HPC via N2 Outer Drum Shaft (48 MW Torque)',
      }),
    );
  }

  const mergedHptBlades = safeMergeGeometries(hptBladeParts);
  for (const g of hptBladeParts) g.dispose();
  if (mergedHptBlades) {
    hptRotorGroup.add(
      tagCad(new THREE.Mesh(mergedHptBlades, mats.hptBladeMat), {
        cadName: '2-Stage Thick Single-Crystal CMSX-4 HPT Blades + Squealer-Tip Trenches (148)',
        alloy: 'CMSX-4 Single-Crystal + Fir-Tree Broaches & Laser Film Cooling',
        station: 'hpt',
        role: 'Extracts 48 MW Shaft Power from 1,780 K Gas Stream',
      }),
    );
  }

  const mergedHptBolts = safeMergeGeometries(hptBoltParts);
  for (const g of hptBoltParts) g.dispose();
  if (mergedHptBolts) {
    hptRotorGroup.add(new THREE.Mesh(mergedHptBolts, mats.alPolished));
  }

  // Hero Stage-1 NGV #1 Exposed Bishop-Frame Internal Serpentine Cooling Air Passage (Borescope Port 3 target!)
  const serpCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.236, 0.312, 0.088),
    new THREE.Vector3(1.244, 0.342, 0.095),
    new THREE.Vector3(1.236, 0.372, 0.088),
    new THREE.Vector3(1.246, 0.402, 0.096),
    new THREE.Vector3(1.238, 0.428, 0.088),
  ]);
  const serpGeo = createBishopTubeGeo(serpCurve, 0.0046, 28, 8);
  hptGroup.add(
    tagCad(new THREE.Mesh(serpGeo, mats.hptSerpentineMat), {
      cadName: 'HPT Stage-1 NGV #1 Internal Serpentine Cooling Channel',
      alloy: 'Internal Bleed-Air Investment-Cast Cavity (620 C)',
      station: 'hpt',
      role: 'Prevents Single-Crystal Blade Melting Above 1,650 K Gas Temp',
    }),
  );

  // 3. Turbine Center Frame (TCF) — 8 Thick Hollow Airfoil Struts + Solid Inner Bearing Sump Hub Ring (1 draw call!)
  const tcfParts: THREE.BufferGeometry[] = [
    createVerifiedAxialLathe(
      [
        [1.56, 0.236],
        [1.68, 0.236],
        [1.68, 0.268],
        [1.56, 0.268],
      ],
      48,
    ),
  ];
  const tcfStrut = createParametricAirfoilGeo({
    rRoot: 0.254,
    rTip: 0.512,
    chordRoot: 0.118,
    chordTip: 0.128,
    twistRootDeg: -10,
    twistTipDeg: -8,
    camber: -0.02,
    thickness: 0.24,
    thicknessTip: 0.20,
    teThickFrac: 0.18,
    spanSegs: 8,
    chordSegs: 10,
    tipStyle: 'flat',
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sg = tcfStrut.clone();
    sg.rotateX(a);
    sg.translate(1.62, 0, 0);
    tcfParts.push(sg);
  }
  tcfStrut.dispose();
  const mergedTcf = safeMergeGeometries(tcfParts);
  for (const tp of tcfParts) tp.dispose();
  if (mergedTcf) {
    lptGroup.add(
      tagCad(new THREE.Mesh(mergedTcf, mats.inconelHot), {
        cadName: 'Turbine Center Frame (TCF) — 8 Hollow Airfoil Struts & Sump Hub Ring',
        alloy: 'Inconel 718 Structural Cast Frame',
        station: 'lpt',
        role: 'Supports No. 4/5 Inter-Shaft Bearing Sump & Guides Gas to LPT',
      }),
    );
  }

  // 4. 5-Stage Shrouded LPT Casing (Cutaway Pair)
  const lptCaseProfile: Array<[number, number]> = [
    [1.56, 0.485],
    [1.72, 0.535],
    [2.32, 0.725],
    [2.32, 0.758],
    [1.72, 0.568],
    [1.56, 0.520],
  ];
  addCutawayShell(
    lptGroup,
    lptCaseProfile,
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '5-Stage LPT Conical Expansion Casing',
      alloy: 'Inconel 718 / Waspaloy Outer Case',
      station: 'lpt',
      role: 'Expands Hot Gas Across 5 High-Aspect Shrouded LPT Stages',
    },
    56,
    true,
  );

  // Rear LPT-to-Exhaust Bolted Flange
  lptGroup.add(
    createBoltedFlangeRing(
      2.32,
      0.725,
      0.785,
      44,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'LPT-to-TRF Structural Flange (44 Bolts)',
        alloy: 'Inconel 718 Bolted Joint',
        station: 'lpt',
        role: 'Connects Turbine Rear Frame & Exhaust Mixer',
      },
      0.68,
    ),
  );

  // 5. 5-Stage Shrouded LPT Rotor (Conical Drive Cone + 5 Discs + Torque Drums + Solid 10mm Rotating Z-Shrouds + NGV Shrouds!)
  const lptStageCount = 5;
  const lptStatorParts: THREE.BufferGeometry[] = [];
  const lptRotorParts: THREE.BufferGeometry[] = [];
  const lptShroudParts: THREE.BufferGeometry[] = [];
  const lptNgvShroudProfiles: Array<Array<[number, number]>> = [];
  const lptHoneycombProfiles: Array<Array<[number, number]>> = [];

  // Solid Forged Conical LPT Drive Cone coupling N1 Shaft (R=0.112 at X=1.70..2.30) solidly to all 5 LPT Discs!
  lptRotorParts.push(
    createVerifiedAxialLathe(
      [
        [1.70, 0.112],
        [2.29, 0.112],
        [2.29, 0.155],
        [2.22, 0.258],
        [1.78, 0.238],
        [1.70, 0.145],
      ],
      48,
    ),
  );

  for (let s = 0; s < lptStageCount; s++) {
    const f = s / (lptStageCount - 1);
    const xStator = THREE.MathUtils.lerp(1.74, 2.18, f);
    const xRotor = xStator + 0.052;
    const rRoot = THREE.MathUtils.lerp(0.285, 0.308, f);
    const rTip = THREE.MathUtils.lerp(0.515, 0.695, f);
    const count = Math.round(THREE.MathUtils.lerp(46, 62, f));
    const chord = 0.048;

    // Thick 14mm->10mm High-Camber LPT NGV Vanes
    const stGeo = createParametricAirfoilGeo({
      rRoot: rRoot + 0.002,
      rTip: rTip + 0.012,
      chordRoot: chord * 0.94,
      chordTip: chord,
      twistRootDeg: -38,
      twistTipDeg: -26,
      camber: -0.17,
      thickness: 0.285,
      thicknessTip: 0.215,
      teThickFrac: 0.22,
      spanSegs: 6,
      chordSegs: 10,
      tipStyle: 'flat',
    });
    const bakedStator = bakeRingGeometries(stGeo, count - 4, xStator);
    stGeo.dispose();
    if (bakedStator) lptStatorParts.push(bakedStator);

    // Cutaway-Synchronized LPT NGV Inner & Outer Carrier Rings + Inner Honeycomb Seal Strip
    const nHalf = chord * 0.48;
    lptNgvShroudProfiles.push(
      [
        [xStator - nHalf, rRoot - 0.006],
        [xStator + nHalf, rRoot - 0.006],
        [xStator + nHalf, rRoot + 0.006],
        [xStator - nHalf, rRoot + 0.006],
      ],
      [
        [xStator - nHalf, rTip + 0.006],
        [xStator + nHalf, rTip + 0.006],
        [xStator + nHalf, rTip + 0.020],
        [xStator - nHalf, rTip + 0.020],
      ],
    );
    lptHoneycombProfiles.push([
      [xStator - nHalf * 0.85, rRoot - 0.012],
      [xStator + nHalf * 0.85, rRoot - 0.012],
      [xStator + nHalf * 0.85, rRoot - 0.006],
      [xStator - nHalf * 0.85, rRoot - 0.006],
    ]);

    // Massive Hyperbolic Laval LPT Disc + Raised 26mm Rim Ring + Inter-Stage Torque Drum with Double Knife Seals!
    lptRotorParts.push(createHyperbolicLavalDiscGeo(xRotor, 0.114, rRoot, 0.058, 0.048, 44));
    lptRotorParts.push(
      createVerifiedAxialLathe(
        [
          [xRotor - 0.024, rRoot - 0.026],
          [xRotor + 0.024, rRoot - 0.026],
          [xRotor + 0.024, rRoot + 0.002],
          [xRotor - 0.024, rRoot + 0.002],
        ],
        44,
      ),
    );
    if (s + 1 < lptStageCount) {
      const nextF = (s + 1) / (lptStageCount - 1);
      const nextXRotor = THREE.MathUtils.lerp(1.74, 2.18, nextF) + 0.052;
      const nextRRoot = THREE.MathUtils.lerp(0.285, 0.308, nextF);
      lptRotorParts.push(
        createRotorSpacerDrumGeo(xRotor + 0.022, nextXRotor - 0.022, rRoot - 0.038, rRoot - 0.014, nextRRoot - 0.014, 2, 44),
      );
    }

    // Thick 14mm->10mm High-Camber Solid 3D LPT Rotor Blades seated solidly between forged disc rim & rotating outer Z-shroud ring!
    const rotGeo = createParametricAirfoilGeo({
      rRoot: rRoot - 0.008,
      rTip: rTip + 0.002,
      chordRoot: chord,
      chordTip: chord * 0.92,
      twistRootDeg: 34,
      twistTipDeg: 52,
      camber: 0.17,
      thickness: 0.292,
      thicknessTip: 0.226,
      teThickFrac: 0.22,
      spanSegs: 7,
      chordSegs: 10,
      tipStyle: 'flat',
    });
    const bakedRot = bakeRingGeometries(rotGeo, count, xRotor);
    rotGeo.dispose();
    if (bakedRot) lptRotorParts.push(bakedRot);

    // SOLID 11mm-Thick Rotating Outer Z-Shroud Tip Ring with Integral Twin Raised Radial Knife-Edge Seal Fins!
    const shHalf = chord * 0.48;
    lptShroudParts.push(
      createVerifiedAxialLathe(
        [
          [xRotor - shHalf, rTip - 0.002],
          [xRotor + shHalf, rTip - 0.002],
          [xRotor + shHalf, rTip + 0.010],
          [xRotor + shHalf * 0.48, rTip + 0.010],
          [xRotor + shHalf * 0.38, rTip + 0.017], // Aft raised knife-edge tip fin
          [xRotor + shHalf * 0.28, rTip + 0.010],
          [xRotor - shHalf * 0.28, rTip + 0.010],
          [xRotor - shHalf * 0.38, rTip + 0.017], // Fwd raised knife-edge tip fin
          [xRotor - shHalf * 0.48, rTip + 0.010],
          [xRotor - shHalf, rTip + 0.010],
        ],
        52,
        0,
        Math.PI * 2,
        32,
      ),
    );
  }

  const mergedLptStators = safeMergeGeometries(lptStatorParts);
  for (const g of lptStatorParts) g.dispose();
  if (mergedLptStators) {
    lptGroup.add(
      tagCad(new THREE.Mesh(mergedLptStators, mats.lptBladeMat), {
        cadName: '5-Stage LPT Cast Superalloy Thick Nozzle Vane Rings',
        alloy: 'René 80 Cast Superalloy Stators',
        station: 'lpt',
        role: 'Turns Expanding Hot Gas Into 5-Stage N1 Turbine',
      }),
    );
  }

  addMultiProfileCutawayShell(
    lptGroup,
    lptNgvShroudProfiles,
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '5-Stage LPT Inner NGV Shroud Rings & Outer Carrier Rings',
      alloy: 'Inconel 718 / René 80 Stator Carrier Shrouds',
      station: 'lpt',
      role: 'Anchors Both Inner & Outer Ends of All 5 LPT NGV Rows',
    },
    48,
  );
  addMultiProfileCutawayShell(
    lptGroup,
    lptHoneycombProfiles,
    mats.honeycombSeal,
    null,
    cutawayRegistry,
    {
      cadName: '5-Stage LPT Inter-Stage Honeycomb Labyrinth Seals',
      alloy: 'Brazed Hastelloy-X Abradable Honeycomb',
      station: 'lpt',
      role: 'Seals Hot Gas Leakage Across Rotating LPT Inter-Stage Torque Drums',
    },
    48,
  );

  const mergedLptRotor = safeMergeGeometries(lptRotorParts);
  for (const g of lptRotorParts) g.dispose();
  if (mergedLptRotor) {
    lptRotorGroup.add(
      tagCad(new THREE.Mesh(mergedLptRotor, mats.lptBladeMat), {
        cadName: '5-Stage Shrouded LPT Conical Drive Cone, Hyperbolic Discs, Torque Drums & Solid Blades',
        alloy: 'Inconel 718 Conical Drive Drum + TiAl/René-77 High-Camber Blades',
        station: 'lpt',
        role: 'Extracts Core Energy to Drive 9.2:1 Bypass Fan via N1 Inner Shaft (3,300 RPM)',
      }),
    );
  }

  const mergedLptShrouds = safeMergeGeometries(lptShroudParts);
  for (const g of lptShroudParts) g.dispose();
  if (mergedLptShrouds) {
    lptRotorGroup.add(
      tagCad(new THREE.Mesh(mergedLptShrouds, mats.alPolished), {
        cadName: '5-Stage LPT Solid 10mm Rotating Outer Z-Shroud Rings & Twin Knife-Edge Fins',
        alloy: 'Precision-Ground Superalloy Integral Tip Shrouds',
        station: 'lpt',
        role: 'Eliminates LPT Tip-Leakage Vortex Losses & Dampens High-Aspect Blade Flutter',
      }),
    );
  }

  // 6. 7 External HPTACC / LPTACC Active Clearance Control Spray Rings (merged to 1 draw call!) + Superellipsoid Modulating Valve
  const accRings: Array<{ x: number; r: number }> = [
    { x: 1.30, r: 0.545 },
    { x: 1.46, r: 0.558 },
    { x: 1.78, r: 0.618 },
    { x: 1.91, r: 0.658 },
    { x: 2.04, r: 0.698 },
    { x: 2.16, r: 0.738 },
    { x: 2.27, r: 0.774 },
  ];
  const accGeos: THREE.BufferGeometry[] = [];
  for (const ar of accRings) {
    const tg = new THREE.TorusGeometry(ar.r, 0.0095, 8, 48, Math.PI * 1.36);
    tg.rotateY(Math.PI / 2);
    tg.rotateX(Math.PI * 0.72);
    tg.translate(ar.x, 0, 0);
    accGeos.push(tg);
  }
  const mergedAcc = safeMergeGeometries(accGeos);
  for (const g of accGeos) g.dispose();
  if (mergedAcc) {
    lptGroup.add(
      tagCad(new THREE.Mesh(mergedAcc, mats.bleedDuctSilver), {
        cadName: '7 HPTACC & LPTACC Active Clearance Control Spray Rings',
        alloy: 'Inconel 625 Perforated Impingement Manifolds',
        station: 'lpt',
        role: 'Thermally Shrinks Turbine Case to Optimize Blade Tip Clearance at Cruise',
      }),
    );
  }

  // Superellipsoid ACC Modulating Valve + Prominent Overhead Aluminum ACC Fan-Air Scoop Duct feeding all 7 spray rings!
  const accValve = tagCad(
    new THREE.Mesh(createSuperellipsoidGeo(0.056, 0.040, 0.042, 0.28, 0.28, 20, 14), mats.agbUnitDark),
    {
      cadName: 'HPTACC / LPTACC Proportional Modulating Valve',
      alloy: 'CNC Ti-6Al-4V Stepper-Actuated Butterfly Valve',
      station: 'lpt',
      role: 'Controls Cooling Air Flow to 7 Turbine Clearance Rings',
    },
  );
  accValve.position.set(1.62, 0.61, -0.24);
  lptGroup.add(accValve);

  // Overhead Aluminum ACC Fan-Air Scoop & Spine Distribution Duct (bolted cleanly along top of core casing)
  lptGroup.add(
    createRoutedPipe(
      [
        new THREE.Vector3(0.56, 0.63, -0.26),
        new THREE.Vector3(1.06, 0.65, -0.26),
        new THREE.Vector3(1.42, 0.62, -0.25),
        new THREE.Vector3(1.62, 0.61, -0.24),
        new THREE.Vector3(1.88, 0.69, -0.22),
        new THREE.Vector3(2.26, 0.79, -0.18),
      ],
      0.024,
      mats.alMachined,
      mats.alPolished,
      {
        cadName: 'Overhead Aluminum ACC Fan-Air Scoop & Spine Manifold Duct',
        alloy: 'Formed Al 6061-T6 / Inconel 625 Expansion Bellows Duct',
        station: 'lpt',
        role: 'Routes Cool Bypass Fan Air Through ACC Valve to All 7 Turbine Spray Rings',
      },
      { bellowsAtU: [0.32, 0.78], clampsAtU: [0.14, 0.48, 0.66, 0.92] },
    ),
  );

  // 7. 10 Radial EGT Thermocouple Probes + Braided Harness Ring + Superellipsoid EGT Junction Box
  const egtProbeParts: THREE.BufferGeometry[] = [];
  const probeCyl = new THREE.CylinderGeometry(0.007, 0.0085, 0.072, 10);
  const probeHex = new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.18;
    const g1 = probeCyl.clone();
    g1.rotateX(a);
    g1.translate(1.64, Math.cos(a) * 0.56, Math.sin(a) * 0.56);
    egtProbeParts.push(g1);

    const g2 = probeHex.clone();
    g2.rotateX(a);
    g2.translate(1.64, Math.cos(a) * 0.588, Math.sin(a) * 0.588);
    egtProbeParts.push(g2);
  }
  probeCyl.dispose();
  probeHex.dispose();
  const mergedEgtProbes = safeMergeGeometries(egtProbeParts);
  for (const ep of egtProbeParts) ep.dispose();
  if (mergedEgtProbes) {
    lptGroup.add(
      tagCad(new THREE.Mesh(mergedEgtProbes, mats.alPolished), {
        cadName: '10 Radial Chromel-Alumel EGT Thermocouple Probes (Station 4.9)',
        alloy: 'Inconel 600 Sheathed Type-K Dual-Junction Probes',
        station: 'lpt',
        role: 'Measures Inter-Turbine Exhaust Gas Temperature (EGT) for EICAS',
      }),
    );
  }

  // Braided EGT Collector Harness Ring + Superellipsoid EGT Junction Box
  lptGroup.add(
    createRoutedPipe(
      [
        new THREE.Vector3(1.64, 0.60, -0.05),
        new THREE.Vector3(1.64, 0.42, -0.45),
        new THREE.Vector3(1.64, -0.02, -0.61),
        new THREE.Vector3(1.64, -0.46, -0.42),
        new THREE.Vector3(1.64, -0.60, 0.08),
      ],
      0.008,
      mats.braidedHose,
      mats.alPolished,
      {
        cadName: 'EGT Chromel-Alumel Braided Collector Harness',
        alloy: 'High-Temp Ceramic-Insulated Stainless Overbraid',
        station: 'lpt',
        role: 'Averages All 10 Radial EGT Probes into FADEC EGT Signal',
      },
      { clampsAtU: [0.15, 0.5, 0.85] },
    ),
  );

  const egtBox = tagCad(
    new THREE.Mesh(createSuperellipsoidGeo(0.058, 0.036, 0.044, 0.25, 0.25, 20, 14), mats.agbUnitDark),
    {
      cadName: 'EGT Thermocouple Summing Junction Box',
      alloy: 'CNC Inconel 718 / Hermetic Alumina Terminal Block',
      station: 'lpt',
      role: 'Averages 10 Station-4.9 EGT Probes & Routes Redundant Signal to FADEC',
    },
  );
  egtBox.position.set(1.64, -0.61, 0.14);
  lptGroup.add(egtBox);

  return {
    root,
    hptGroup,
    lptGroup,
    hptRotorGroup,
    lptRotorGroup,
  };
}
