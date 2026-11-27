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
  createAnalyticSphereGeo,
  createBeveledBoxGeo,
  createHyperbolicLavalDiscGeo,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
} from './mathCadKernel';

export interface HpcVsvModule {
  root: THREE.Group;
  hpcRotorGroup: THREE.Group;
  updateVsv: (vsvDeg: number) => void;
}

/**
 * Stations 2.5–3.0 (Pillar 1 + 2 Mathematical High-Density Edition, Draw-Call Optimized):
 * - 10-Stage High-Pressure Compressor Rotor (N2 Spool):
 *   Stg 1–6 Titanium-6242 & Stg 7–10 Inconel 718 Hyperbolic Laval Discs, Curvic Couplings, 48 Tie-Bolts, 3-Tooth Knife Seals
 * - Live 5-Stage VSV Variable Stator Vane Mechanism (Batched InstancedMesh):
 *   5 Unison Rings + 160 Trunnion Bosses + 160 Articulated Bellcranks + 160 Analytic Spherical Rod-End Bearings +
 *   Twin Flank Torque Shafts + Twin Anodized Red Hydraulic Actuators with Moving Chrome Pistons
 * - Weighted-Normal Horizontal Split-Case Flanges + Instanced Hex Bolts + Yellow Torque Stripes
 * - 5 Threaded Borescope Inspection Plugs + 4 Transient Bleed Valves (TBVs) with Plungers + PS3/T3 Bosses
 * - Bishop-Frame Sinusoidal Corrugated ECS/HPTACC Bleed Bellows with Marmon Clamps
 */
export function buildHpcVsv(
  mats: EngineMaterialLibrary,
  cutawayRegistry: CutawayPair[],
): HpcVsvModule {
  const root = new THREE.Group();
  root.name = 'Module_HpcVsv';

  // 1. Forged High-Pressure Compressor Split Casing (Cutaway Pair)
  const hpcCaseProfile: Array<[number, number]> = [
    [-0.22, 0.515],
    [0.64, 0.432],
    [0.64, 0.464],
    [0.24, 0.495],
    [-0.22, 0.548],
  ];
  addCutawayShell(
    root,
    hpcCaseProfile,
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '10-Stage HPC Horizontally Split Forged Casing',
      alloy: 'Ti-6242 (Fwd) / Inconel 718 (Aft Stg 7–10)',
      station: 'hpc',
      role: 'Contains 45-Bar OPR High-Pressure Core Compression',
    },
    56,
    true,
  );

  // Horizontal Split-Case Flanges + 160 Trunnion Bosses will merge cleanly per material!
  const splitFlangeParts: THREE.BufferGeometry[] = [];
  const flangeRail = createBeveledBoxGeo(0.84, 0.024, 0.052, 0.003);
  for (const angDeg of [180, 315]) {
    const rad = THREE.MathUtils.degToRad(angDeg);
    const fg = flangeRail.clone();
    fg.rotateZ(-0.095);
    fg.rotateX(rad);
    fg.translate(0.21, Math.cos(rad) * 0.516, Math.sin(rad) * 0.516);
    splitFlangeParts.push(fg);
  }
  flangeRail.dispose();

  // Instanced Split-Flange Bolts & Yellow Torque Witness Stripes (24 bolts across both rails)
  const sfBoltGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.032, 6);
  const sfBoltInst = new THREE.InstancedMesh(sfBoltGeo, mats.alPolished, 24);
  sfBoltInst.frustumCulled = false;
  const sfStripeGeo = new THREE.BoxGeometry(0.006, 0.004, 0.014);
  const sfStripeInst = new THREE.InstancedMesh(sfStripeGeo, mats.torqueStripePaint, 24);
  sfStripeInst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  let bIdx = 0;
  for (const angDeg of [180, 315]) {
    const rad = THREE.MathUtils.degToRad(angDeg);
    for (let k = 0; k < 12; k++) {
      const f = k / 11;
      const x = -0.18 + f * 0.78;
      const r = THREE.MathUtils.lerp(0.556, 0.474, f);
      dummy.position.set(x, Math.cos(rad) * r, Math.sin(rad) * r);
      dummy.rotation.set(rad, 0, 0);
      dummy.updateMatrix();
      sfBoltInst.setMatrixAt(bIdx, dummy.matrix);
      dummy.position.set(x, Math.cos(rad) * (r + 0.016), Math.sin(rad) * (r + 0.016));
      dummy.updateMatrix();
      sfStripeInst.setMatrixAt(bIdx, dummy.matrix);
      bIdx++;
    }
  }
  sfBoltInst.instanceMatrix.needsUpdate = true;
  sfStripeInst.instanceMatrix.needsUpdate = true;
  root.add(sfBoltInst, sfStripeInst);

  // Rear HPC Discharge Bolted Flange (Station 3.0)
  root.add(
    createBoltedFlangeRing(
      0.64,
      0.435,
      0.486,
      36,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'HPC-to-Combustor Diffuser Flange (36 Bolts)',
        alloy: 'Inconel 718 High-Temp Flange',
        station: 'hpc',
        role: '45-Bar P3 Pressure Boundary Joint',
      },
      0.68,
    ),
  );

  // 2. 10-Stage HPC Rotor (N2 Spool — Batched into 3 ultra-lean draw calls: Ti Rotor, Inconel Rotor, Tie-Bolts!)
  const hpcRotorGroup = new THREE.Group();
  hpcRotorGroup.name = 'HpcRotor_N2';
  root.add(hpcRotorGroup);

  const stageCount = 10;
  const vsvStageMeta: Array<{ x: number; rCase: number }> = [];
  const vsvStatorMeshes: Array<{ inst: THREE.InstancedMesh; count: number; x: number }> = [];
  const vsvUnisonProfiles: Array<Array<[number, number]>> = [];

  const tiRotorParts: THREE.BufferGeometry[] = [];
  const incRotorParts: THREE.BufferGeometry[] = [];
  const tieBoltParts: THREE.BufferGeometry[] = [];
  const fixedStatorParts: THREE.BufferGeometry[] = [];
  const hpcShroudProfiles: Array<Array<[number, number]>> = [];
  const hpcHoneycombProfiles: Array<Array<[number, number]>> = [];

  const baseTrunnion = new THREE.CylinderGeometry(0.009, 0.0105, 0.026, 10);
  const baseTieBolt = new THREE.CylinderGeometry(0.0055, 0.0055, 0.056, 6);
  baseTieBolt.rotateZ(Math.PI / 2);

  // Non-cutaway casing arc for exterior VSV trunnions, bellcranks & rod-ends (136°..372°, skipping 15°..130° cutaway!)
  const linkCountPerStage = 20;
  const VSV_ARC_START_DEG = 136;
  const VSV_ARC_SPAN_DEG = 236;

  // Forward Conical Drive Hub coupling N2 Outer Shaft (X=-0.22, R=0.180) smoothly into HPC Stage 1 Disc
  tiRotorParts.push(
    createVerifiedAxialLathe(
      [
        [-0.22, 0.178],
        [-0.17, 0.178],
        [-0.17, 0.326],
        [-0.22, 0.245],
      ],
      44,
    ),
  );

  for (let s = 0; s < stageCount; s++) {
    const f = s / (stageCount - 1);
    const xPos = THREE.MathUtils.lerp(-0.15, 0.56, f);
    const rTip = THREE.MathUtils.lerp(0.502, 0.422, f);
    const rRoot = THREE.MathUtils.lerp(0.328, 0.356, f);
    const bladeCount = Math.round(THREE.MathUtils.lerp(38, 62, f));
    const statorCount = Math.round(THREE.MathUtils.lerp(42, 66, f));
    const chordRoot = THREE.MathUtils.lerp(0.056, 0.042, f);
    const chordTip = THREE.MathUtils.lerp(0.052, 0.040, f);
    const maxThickRoot = THREE.MathUtils.lerp(0.014, 0.011, f);
    const maxThickTip = THREE.MathUtils.lerp(0.009, 0.0075, f);
    // Stages 1-5 = Bright brushed Ti; Stages 6-10 = Warm bright champagne-bronze Inconel (ZERO dark void!)
    const rotorBucket = s < 5 ? tiRotorParts : incRotorParts;

    // Massive Hyperbolic Laval Disc tightly keyed to N2 Drum Shaft (R_bore = 0.178)
    rotorBucket.push(createHyperbolicLavalDiscGeo(xPos, 0.178, rRoot, 0.046, 0.042, 44));

    // Thick 28mm Raised Machined Blade-Retention Rim Ring
    rotorBucket.push(
      createVerifiedAxialLathe(
        [
          [xPos - 0.024, rRoot - 0.028],
          [xPos + 0.024, rRoot - 0.028],
          [xPos + 0.024, rRoot + 0.002],
          [xPos - 0.024, rRoot + 0.002],
        ],
        44,
      ),
    );

    // Integral Curved Root Platform Deck seated directly into raised rotor rim ring!
    const hpcPlatGeo = createBeveledBoxGeo(
      chordRoot * 0.96,
      0.016,
      ((Math.PI * 2 * rRoot) / bladeCount) * 0.92,
      0.002,
    );
    const bakedPlats = bakeRingGeometries(hpcPlatGeo, bladeCount, xPos, rRoot - 0.002);
    hpcPlatGeo.dispose();
    if (bakedPlats) rotorBucket.push(bakedPlats);

    // Continuous Inter-Stage Drum Spacer Ring with 3-Tooth Knife-Edge Labyrinth Seal linking to next disc!
    const nextF = Math.min(1, (s + 1) / (stageCount - 1));
    const nextX = s + 1 < stageCount ? THREE.MathUtils.lerp(-0.15, 0.56, nextF) - 0.022 : xPos + 0.058;
    const nextR = s + 1 < stageCount ? THREE.MathUtils.lerp(0.328, 0.356, nextF) - 0.004 : rRoot - 0.004;
    rotorBucket.push(
      createRotorSpacerDrumGeo(xPos + 0.022, nextX, rRoot - 0.032, rRoot - 0.004, nextR, 3, 44),
    );

    // 16 Inter-stage curvic tie-bolts on stages 1, 6, 10
    if (s === 0 || s === 5 || s === 9) {
      const rBolt = THREE.MathUtils.lerp(0.185, rRoot, 0.62);
      for (let b = 0; b < 16; b++) {
        const a = (b / 16) * Math.PI * 2;
        const bg = baseTieBolt.clone();
        bg.translate(xPos, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
        tieBoltParts.push(bg);
      }
    }

    // Thick Meaty 14mm->11mm Watertight Solid 3D Supercritical Rotor Blades embedded 7mm into the raised rim ring!
    const rGeo = createParametricAirfoilGeo({
      rRoot: rRoot - 0.007,
      rTip,
      chordRoot,
      chordTip,
      twistRootDeg: 32 - f * 8,
      twistTipDeg: 48 - f * 6,
      camber: 0.11,
      thickness: maxThickRoot / chordRoot,
      thicknessTip: maxThickTip / chordTip,
      teThickFrac: 0.28,
      spanSegs: 7,
      chordSegs: 10,
      tipStyle: 'chamfer',
    });
    const bakedRotorRing = bakeRingGeometries(rGeo, bladeCount, xPos);
    rGeo.dispose();
    if (bakedRotorRing) rotorBucket.push(bakedRotorRing);

    // Stator Ring (Stages 1–5 are Live Pitching VSVs with solid inner/outer trunnion spindles; 6–10 Fixed Stators)
    const xStator = xPos + 0.039;
    const sHalf = chordRoot * 0.42;
    const statorChord = chordRoot * 0.88;
    const sRawGeo = createParametricAirfoilGeo({
      rRoot: rRoot + 0.006,
      rTip: rTip + 0.010,
      chordRoot: statorChord,
      chordTip: statorChord,
      twistRootDeg: -22,
      twistTipDeg: -16,
      camber: -0.10,
      thickness: (maxThickRoot * 0.92) / statorChord,
      thicknessTip: (maxThickTip * 0.94) / statorChord,
      teThickFrac: 0.26,
      spanSegs: 6,
      chordSegs: 9,
      tipStyle: 'flat',
    });

    if (s < 5) {
      // Merge solid circular outer trunnion spindle & inner pivot button directly into the pitching VSV vane!
      const outerSpindle = new THREE.CylinderGeometry(0.0056, 0.0056, 0.028, 8);
      outerSpindle.translate(0, rTip + 0.018, 0);
      const innerSpindle = new THREE.CylinderGeometry(0.0048, 0.0048, 0.014, 8);
      innerSpindle.translate(0, rRoot + 0.004, 0);
      const sGeo = safeMergeGeometries([sRawGeo, outerSpindle, innerSpindle]) ?? sRawGeo;
      sRawGeo.dispose();
      outerSpindle.dispose();
      innerSpindle.dispose();

      const sInst = tagCad(new THREE.InstancedMesh(sGeo, mats.alMachined, statorCount), {
        cadName: `VSV Stage ${s + 1} Solid Variable Stator Vanes & Trunnion Spindles (${statorCount})`,
        alloy: '17-4PH / Inconel 718 Pitching Vanes',
        station: 'hpc',
        role: 'Pitches -4 deg to +32 deg Live via Unison Ring Between Case & Inner Shroud',
      });
      sInst.frustumCulled = false;
      root.add(sInst);
      vsvStatorMeshes.push({ inst: sInst, count: statorCount, x: xStator });

      const rCaseOuter = THREE.MathUtils.lerp(0.548, 0.506, f);
      const rRingMid = rCaseOuter + 0.017;
      vsvStageMeta.push({ x: xStator, rCase: rRingMid });

      // Cutaway-synchronized rectangular machined VSV Unison Ring profile (16mm x 18mm solid ring!)
      vsvUnisonProfiles.push([
        [xStator - 0.008, rRingMid - 0.009],
        [xStator + 0.008, rRingMid - 0.009],
        [xStator + 0.008, rRingMid + 0.009],
        [xStator - 0.008, rRingMid + 0.009],
      ]);

      // 20 External Trunnion Bosses per VSV Stage (100 total) clipped cleanly to the solid non-cutaway casing!
      for (let t = 0; t < linkCountPerStage; t++) {
        const deg = VSV_ARC_START_DEG + (t / (linkCountPerStage - 1)) * VSV_ARC_SPAN_DEG;
        const a = THREE.MathUtils.degToRad(deg);
        const tg = baseTrunnion.clone();
        tg.rotateX(a);
        tg.translate(xStator, Math.cos(a) * (rCaseOuter + 0.004), Math.sin(a) * (rCaseOuter + 0.004));
        splitFlangeParts.push(tg);
      }
    } else {
      const bakedFixed = bakeRingGeometries(sRawGeo, statorCount, xStator);
      sRawGeo.dispose();
      if (bakedFixed) fixedStatorParts.push(bakedFixed);

      // Outer T-Slot Carrier Ring for Fixed Stages 6–10
      hpcShroudProfiles.push([
        [xStator - sHalf, rTip + 0.006],
        [xStator + sHalf, rTip + 0.006],
        [xStator + sHalf, rTip + 0.018],
        [xStator - sHalf, rTip + 0.018],
      ]);
    }

    // Cutaway-Synchronized Inner Stator / VSV Shroud Ring on ALL 10 stages + Dark Honeycomb Rub Strip!
    hpcShroudProfiles.push([
      [xStator - sHalf, rRoot + 0.006],
      [xStator + sHalf, rRoot + 0.006],
      [xStator + sHalf, rRoot + 0.016],
      [xStator - sHalf, rRoot + 0.016],
    ]);
    hpcHoneycombProfiles.push([
      [xStator - sHalf * 0.85, rRoot + 0.001],
      [xStator + sHalf * 0.85, rRoot + 0.001],
      [xStator + sHalf * 0.85, rRoot + 0.0065],
      [xStator - sHalf * 0.85, rRoot + 0.0065],
    ]);
  }
  baseTrunnion.dispose();
  baseTieBolt.dispose();

  // Single merged Ti-6242 Rotor Drum (Stages 1–5 Discs + Spacer Drums + Knife Seals + Solid 14mm Blades)
  const mergedTiRotor = safeMergeGeometries(tiRotorParts);
  for (const g of tiRotorParts) g.dispose();
  if (mergedTiRotor) {
    hpcRotorGroup.add(
      tagCad(new THREE.Mesh(mergedTiRotor, mats.tiBlade), {
        cadName: 'HPC Stages 1–5 Continuous Ti-6242 Forged Drum, Discs & Solid 14mm Blades',
        alloy: 'Ti-6Al-2Sn-4Zr-2Mo Spacer Drum, Hyperbolic Discs & Solid CDA Airfoils',
        station: 'hpc',
        role: 'Forward High-Pressure Core Compression (11,500 RPM on N2 Shaft)',
      }),
    );
  }

  // Single merged Champagne-Bronze Bright Inconel 718 Rotor Drum (Stages 6–10 — ZERO dark void!)
  const mergedIncRotor = safeMergeGeometries(incRotorParts);
  for (const g of incRotorParts) g.dispose();
  if (mergedIncRotor) {
    hpcRotorGroup.add(
      tagCad(new THREE.Mesh(mergedIncRotor, mats.hpcInconelBright), {
        cadName: 'HPC Stages 6–10 Continuous Heat-Tempered Inconel 718 Rotor Drum & 11mm Blades',
        alloy: 'Heat-Tempered Champagne-Bronze Inconel 718 Superalloy (620 C P3 Discharge)',
        station: 'hpc',
        role: 'Final Core Compression to 45:1 Overall Pressure Ratio',
      }),
    );
  }

  // Single merged 48 Inter-Stage Rotor Tie-Bolts
  const mergedTieBolts = safeMergeGeometries(tieBoltParts);
  for (const g of tieBoltParts) g.dispose();
  if (mergedTieBolts) {
    hpcRotorGroup.add(
      tagCad(new THREE.Mesh(mergedTieBolts, mats.alPolished), {
        cadName: '48 HPC Drum Inter-Stage Tie-Bolts & Curvic Fasteners',
        alloy: 'Inconel 718 Tension Tie-Bolts',
        station: 'hpc',
        role: 'Clamps 10-Stage HPC Rotor Drum Under 40-Ton Preload',
      }),
    );
  }

  // Single merged Fixed Stators (Stages 6–10 in Bright Champagne-Bronze Inconel!)
  const mergedFixedStators = safeMergeGeometries(fixedStatorParts);
  for (const g of fixedStatorParts) g.dispose();
  if (mergedFixedStators) {
    root.add(
      tagCad(new THREE.Mesh(mergedFixedStators, mats.hpcInconelBright), {
        cadName: 'HPC Stages 6–10 Fixed High-Temp Inconel Diffuser Stator Vanes',
        alloy: 'Heat-Tempered Inconel 718 High-Pressure Stators',
        station: 'hpc',
        role: 'Recovers Static Pressure Into Combustor Diffuser',
      }),
    );
  }

  // Cutaway-Synchronized 10-Stage HPC Inner VSV/Stator Shroud Rings + Outer T-Slot Carrier Rings + Honeycomb Seals
  addMultiProfileCutawayShell(
    root,
    hpcShroudProfiles,
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '10-Stage HPC Inner VSV/Stator Shroud Rings & Outer T-Slot Carrier Rings',
      alloy: 'Ti-6242 / Inconel 718 Precision Shroud & Carrier Rings',
      station: 'hpc',
      role: 'Anchors All 10 HPC Stator Rows & VSV Inner Trunnion Spindles',
    },
    44,
  );
  addMultiProfileCutawayShell(
    root,
    hpcHoneycombProfiles,
    mats.honeycombSeal,
    null,
    cutawayRegistry,
    {
      cadName: '10-Stage HPC Inter-Stage Abradable Honeycomb Labyrinth Rub Strips',
      alloy: 'Brazed Hastelloy-X Metallic Honeycomb Seals',
      station: 'hpc',
      role: 'Prevents High-Pressure Recirculation Across Rotating 3-Tooth Knife Seals',
    },
    44,
  );

  // Cutaway-Synchronized 5-Stage VSV Unison Actuation Rings (100% clipped cleanly at cutaway edges — ZERO floating wire hoops!)
  const vsvRingsPair = addMultiProfileCutawayShell(
    root,
    vsvUnisonProfiles,
    mats.anodizedGold,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '5-Stage VSV Cutaway-Machined Gold-Anodized Unison Actuation Rings',
      alloy: 'Inconel 718 / Hard-Anodized Precision Unison Rings',
      station: 'hpc',
      role: 'Rotates Synchronously with Torque Shafts to Pitch 5 VSV Stages',
    },
    48,
  );

  // 6 Cast Pillow-Block Torque Shaft Brackets + 2 Solid Actuator Clevis Brackets bolted flush to intact HPC casing!
  // Both torque shafts & red actuators sit on the intact rear/lower flanks (angles 176° & 318° — NEVER floating in cutaway air!)
  const mountAnglesDeg = [176, 318];
  const pillowBase = createBeveledBoxGeo(0.036, 0.056, 0.038, 0.003);
  const clevisBrkBase = createBeveledBoxGeo(0.068, 0.052, 0.048, 0.003);
  for (const angDeg of mountAnglesDeg) {
    const rad = THREE.MathUtils.degToRad(angDeg);
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    // 3 pillow-block mounting pedestals along each torque shaft (6 total)
    for (const bx of [-0.12, 0.04, 0.20]) {
      const fB = THREE.MathUtils.clamp((bx + 0.15) / 0.71, 0, 1);
      const rPad = THREE.MathUtils.lerp(0.548, 0.468, fB) + 0.016;
      const pb = pillowBase.clone();
      pb.rotateX(rad);
      pb.translate(bx, cosA * rPad, sinA * rPad);
      splitFlangeParts.push(pb);
    }
    // Solid bolted clevis mounting bracket anchoring the red hydraulic actuator housing directly onto HPC casing
    const rActPad = 0.494 + 0.022;
    const cb = clevisBrkBase.clone();
    cb.rotateX(rad);
    cb.translate(0.36, cosA * rActPad, sinA * rActPad);
    splitFlangeParts.push(cb);
  }
  pillowBase.dispose();
  clevisBrkBase.dispose();

  // Single merged Split-Case Flanges + 100 VSV Trunnion Bosses + 6 Pillow Blocks + 2 Clevis Mount Brackets
  const mergedFlangeTrunnions = safeMergeGeometries(splitFlangeParts);
  for (const sp of splitFlangeParts) sp.dispose();
  if (mergedFlangeTrunnions) {
    root.add(
      tagCad(new THREE.Mesh(mergedFlangeTrunnions, mats.tiCasing), {
        cadName: 'HPC Split-Case Flanges, 100 VSV Trunnion Bosses, 6 Torque-Shaft Pillow Blocks & Actuator Clevis Brackets',
        alloy: 'CNC Milled Ti-6242 / Inconel 718 Case Hardware',
        station: 'hpc',
        role: 'Clamshell Case Joint, Pivoting VSV Bushings & Rigid Actuator/Shaft Mounts',
      }),
    );
  }

  // Batched VSV Hardware clipped cleanly outside cutaway: 100 Spherical Rod-Ends & 100 Gold-Cadmium Bellcrank Lever Arms!
  const totalLinks = 5 * linkCountPerStage;
  const sphereRodEndGeo = createAnalyticSphereGeo(0.0086, 16, 12);
  const vsvRodEndInst = tagCad(new THREE.InstancedMesh(sphereRodEndGeo, mats.bronzeCage, totalLinks), {
    cadName: '100 Analytic Spherical VSV Rod-End Bearings',
    alloy: 'AMS 4640 Silver-Plated Bronze Spherical Bearings',
    station: 'hpc',
    role: 'Zero-Backlash Articulation Between Unison Rings & VSV Cranks',
  });
  vsvRodEndInst.frustumCulled = false;
  root.add(vsvRodEndInst);

  const vsvCrankGeo = createBeveledBoxGeo(0.032, 0.010, 0.010, 0.0018);
  const vsvCrankInst = tagCad(new THREE.InstancedMesh(vsvCrankGeo, mats.anodizedGold, totalLinks), {
    cadName: '100 Gold-Cadmium Articulated VSV Bellcrank Lever Arms',
    alloy: 'Cadmium-Plated 17-4PH Precision Investment-Cast Cranks',
    station: 'hpc',
    role: 'Converts Unison Ring Rotation into Vane Pitch Angle',
  });
  vsvCrankInst.frustumCulled = false;
  root.add(vsvCrankInst);

  // Twin Flank VSV Torque Shafts mounted in their 6 bolted pillow-block brackets + Twin Anodized Red Actuators + Twin Chrome Pistons
  const torqueShaftGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.42, 12);
  torqueShaftGeo.rotateZ(Math.PI / 2);
  const torqueShaftInst = tagCad(new THREE.InstancedMesh(torqueShaftGeo, mats.steelShaft, 2), {
    cadName: 'Twin Master Flank VSV Torque Shafts (6 Pillow-Block Mounted)',
    alloy: '17-4PH Hardened Steel Bellcrank Shafts',
    station: 'hpc',
    role: 'Couples Hydraulic Actuator Force to All 5 Unison Rings',
  });
  torqueShaftInst.frustumCulled = false;
  root.add(torqueShaftInst);

  const actHousingGeo = createSuperellipsoidGeo(0.090, 0.026, 0.026, 0.28, 0.28, 20, 14);
  const actHousings: THREE.BufferGeometry[] = [];
  for (const angDeg of mountAnglesDeg) {
    const rad = THREE.MathUtils.degToRad(angDeg);
    const rAct = 0.538;
    const ah = actHousingGeo.clone();
    ah.rotateX(rad);
    ah.translate(0.36, Math.cos(rad) * rAct, Math.sin(rad) * rAct);
    actHousings.push(ah);
  }
  actHousingGeo.dispose();
  const mergedActHousings = safeMergeGeometries(actHousings);
  for (const ah of actHousings) ah.dispose();
  if (mergedActHousings) {
    root.add(
      tagCad(new THREE.Mesh(mergedActHousings, mats.anodizedRed), {
        cadName: 'Dual-Redundant Fueldraulic VSV Actuators (Clevis-Bolted to HPC Case)',
        alloy: 'Anodized Al 7075-T6 / 65-Bar Servo Cylinders',
        station: 'hpc',
        role: 'Positions 5-Stage VSV Schedule with +/-0.1 deg Precision',
      }),
    );
  }

  const pistonGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.12, 12);
  pistonGeo.rotateZ(Math.PI / 2);
  const pistonInst = new THREE.InstancedMesh(pistonGeo, mats.alPolished, 2);
  pistonInst.frustumCulled = false;
  root.add(pistonInst);

  // 3. 5 Threaded Borescope Plugs + 4 Transient Bleed Valves (TBVs) with Plungers + PS3/T3 Sensor Bosses (merged to 1 draw call!)
  const bossParts: THREE.BufferGeometry[] = [];
  const plugBase = new THREE.CylinderGeometry(0.015, 0.017, 0.032, 6);
  const bsXs = [-0.08, 0.08, 0.24, 0.40, 0.54];
  for (let i = 0; i < bsXs.length; i++) {
    const a = THREE.MathUtils.degToRad(210 + i * 16);
    const r = THREE.MathUtils.lerp(0.54, 0.47, i / 4);
    const pg = plugBase.clone();
    pg.rotateX(a);
    pg.translate(bsXs[i], Math.cos(a) * r, Math.sin(a) * r);
    bossParts.push(pg);
  }
  const tbvBody = createSuperellipsoidGeo(0.034, 0.042, 0.034, 0.3, 0.3, 16, 12);
  for (let t = 0; t < 4; t++) {
    const a = THREE.MathUtils.degToRad(155 + t * 55);
    const tg = tbvBody.clone();
    tg.rotateX(a);
    tg.translate(0.42, Math.cos(a) * 0.50, Math.sin(a) * 0.50);
    bossParts.push(tg);
  }
  for (const ang of [145, 235]) {
    const rad = THREE.MathUtils.degToRad(ang);
    const sg = plugBase.clone();
    sg.scale(1.15, 1.3, 1.15);
    sg.rotateX(rad);
    sg.translate(0.59, Math.cos(rad) * 0.475, Math.sin(rad) * 0.475);
    bossParts.push(sg);
  }
  plugBase.dispose();
  tbvBody.dispose();
  const mergedBosses = safeMergeGeometries(bossParts);
  for (const bp of bossParts) bp.dispose();
  if (mergedBosses) {
    root.add(
      tagCad(new THREE.Mesh(mergedBosses, mats.alMachined), {
        cadName: '5 Borescope Plugs, 4 Transient Bleed Valves (TBVs) & PS3/T3 Bosses',
        alloy: 'Inconel 718 / 17-4PH Instrumentation Hardware',
        station: 'hpc',
        role: 'Endoscope Inspection Ports, Start Bleed & P3/T3 Telemetry',
      }),
    );
  }

  // 4. Dual Heavy Flanged Bishop-Frame Corrugated Bleed-Air Ducts with Sinusoidal Expansion Bellows & Marmon Clamps
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(0.32, 0.50, -0.14),
        new THREE.Vector3(0.46, 0.58, -0.22),
        new THREE.Vector3(0.74, 0.60, -0.24),
        new THREE.Vector3(1.18, 0.59, -0.18),
        new THREE.Vector3(1.48, 0.57, -0.12),
      ],
      0.025,
      mats.bleedDuctSilver,
      mats.alPolished,
      {
        cadName: 'HPC Stage 7 ECS & HPTACC Primary Bleed Air Manifold',
        alloy: 'Inconel 625 Corrugated Expansion Bellows Duct',
        station: 'hpc',
        role: 'Extracts 20-Bar Bleed Air for Cabin Pressurization & Turbine Cooling',
      },
      { bellowsAtU: [0.34, 0.72], clampsAtU: [0.16, 0.52, 0.88] },
    ),
    createRoutedPipe(
      [
        new THREE.Vector3(0.18, -0.32, -0.46),
        new THREE.Vector3(0.44, -0.38, -0.49),
        new THREE.Vector3(0.82, -0.42, -0.46),
        new THREE.Vector3(1.26, -0.44, -0.42),
        new THREE.Vector3(1.54, -0.46, -0.36),
      ],
      0.024,
      mats.bleedDuctSilver,
      mats.alPolished,
      {
        cadName: 'HPC Stage 10 Wing Anti-Ice & Customer Bleed Air Duct',
        alloy: 'Inconel 625 Heavy Flanged Corrugated Bellows Duct',
        station: 'hpc',
        role: 'Supplies High-Pressure Bleed Air with Thermal Expansion Bellows & Marmon Clamps',
      },
      { bellowsAtU: [0.28, 0.68], clampsAtU: [0.14, 0.48, 0.84] },
    ),
  );

  // Live VSV Kinematic Actuator Update (zero-alloc)
  const updateVsv = (vsvDeg: number) => {
    const pitchRad = THREE.MathUtils.degToRad(vsvDeg * 0.55);
    const ringShift = THREE.MathUtils.degToRad(vsvDeg * 0.14);

    // Subtle live rotational micro-shift on cutaway unison rings
    vsvRingsPair.cutMesh.rotation.x = ringShift;
    vsvRingsPair.fullMesh.rotation.x = ringShift;
    if (vsvRingsPair.capMesh) vsvRingsPair.capMesh.rotation.x = ringShift;

    let linkIdx = 0;
    for (let s = 0; s < vsvStageMeta.length; s++) {
      const meta = vsvStageMeta[s];
      const deltaA = ringShift * (1 - s * 0.10);

      // Update pitching stator vanes
      const st = vsvStatorMeshes[s];
      dummy.scale.set(1, 1, 1);
      for (let i = 0; i < st.count; i++) {
        const a = (i / st.count) * Math.PI * 2;
        dummy.position.set(st.x, 0, 0);
        dummy.rotation.set(a, pitchRad * (1 - s * 0.14), 0);
        dummy.updateMatrix();
        st.inst.setMatrixAt(i, dummy.matrix);
      }
      st.inst.instanceMatrix.needsUpdate = true;

      // Update 100 spherical rod-end bearings & 100 gold-cadmium bellcranks strictly along intact casing arc!
      for (let i = 0; i < linkCountPerStage; i++) {
        const deg = VSV_ARC_START_DEG + (i / (linkCountPerStage - 1)) * VSV_ARC_SPAN_DEG;
        const a = THREE.MathUtils.degToRad(deg);
        const aRing = a + deltaA;
        dummy.position.set(meta.x, Math.cos(aRing) * (meta.rCase + 0.004), Math.sin(aRing) * (meta.rCase + 0.004));
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        vsvRodEndInst.setMatrixAt(linkIdx, dummy.matrix);

        dummy.position.set(
          meta.x - 0.011,
          Math.cos(a + deltaA * 0.5) * (meta.rCase - 0.004),
          Math.sin(a + deltaA * 0.5) * (meta.rCase - 0.004),
        );
        dummy.rotation.set(a, pitchRad * 0.8, 0.25);
        dummy.updateMatrix();
        vsvCrankInst.setMatrixAt(linkIdx, dummy.matrix);
        linkIdx++;
      }
    }
    vsvRodEndInst.instanceMatrix.needsUpdate = true;
    vsvCrankInst.instanceMatrix.needsUpdate = true;

    for (let k = 0; k < 2; k++) {
      const rad = THREE.MathUtils.degToRad(mountAnglesDeg[k]);
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      const rShaft = 0.556;
      dummy.position.set(0.04, cosA * rShaft, sinA * rShaft);
      dummy.rotation.set(rad + pitchRad * 1.1, 0, -0.095);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      torqueShaftInst.setMatrixAt(k, dummy.matrix);

      const rPist = 0.538;
      dummy.position.set(0.248 + (vsvDeg / 32) * 0.042, cosA * rPist, sinA * rPist);
      dummy.rotation.set(rad, 0, 0);
      dummy.updateMatrix();
      pistonInst.setMatrixAt(k, dummy.matrix);
    }
    torqueShaftInst.instanceMatrix.needsUpdate = true;
    pistonInst.instanceMatrix.needsUpdate = true;
  };
  updateVsv(6);

  return {
    root,
    hpcRotorGroup,
    updateVsv,
  };
}
