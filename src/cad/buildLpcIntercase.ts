import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  addMultiProfileCutawayShell,
  bakeRingGeometries,
  createParametricAirfoilGeo,
  createRotorSpacerDrumGeo,
  safeMergeGeometries,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAnalyticSphereGeo,
  createBeveledBoxGeo,
  createBishopTubeGeo,
  createHyperbolicLavalDiscGeo,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
} from './mathCadKernel';

export interface LpcIntercaseModule {
  root: THREE.Group;
  lpcRotorGroup: THREE.Group;
  updateVbv: (vbvPct: number) => void;
}

/**
 * Stations 2.2–2.5 (Pillar 1 + 2 Mathematical High-Density Edition, Draw-Call Optimized):
 * - 3-Stage Hyperbolic Laval LPC Booster Rotor (N1 Spool) with Supercritical Blades & Knife-Edge Labyrinth Seals
 * - 3-Stage LPC Stator Rings
 * - 8-Strut Hollow Cast Titanium Intermediate Case (Airfoil-Section Struts with Weighted Normals + Visible Internal Conduits)
 * - 12 Live Articulated VBV Surge Bleed Doors with Bypass Discharge Chutes, Bellcranks, Analytic Spherical Clevis Links,
 *   Rotating Master Ring & Twin Hydraulic VBV Actuators with LVDT Feedback Probes
 * - T25 Booster Discharge Temperature Probe
 */
export function buildLpcIntercase(
  mats: EngineMaterialLibrary,
  cutawayRegistry: CutawayPair[],
): LpcIntercaseModule {
  const root = new THREE.Group();
  root.name = 'Module_LpcIntercase';

  // 1. Core Flow Splitter Fairing & LPC Outer Casing (Cutaway Pair)
  const splitterProfile: Array<[number, number]> = [
    [-0.78, 0.565],
    [-0.74, 0.625],
    [-0.36, 0.635],
    [-0.22, 0.555],
    [-0.22, 0.515],
    [-0.36, 0.575],
    [-0.74, 0.555],
  ];
  addCutawayShell(
    root,
    splitterProfile,
    mats.tiIntercase,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Core-Bypass Flow Splitter & LPC Booster Casing',
      alloy: 'Investment-Cast Ti-6Al-4V Structural Splitter',
      station: 'lpc',
      role: 'Divides Fan Stream into Core (10%) & High-Bypass Duct (90%)',
    },
    52,
    true,
  );

  // 2. 3-Stage LPC Booster Rotor Drum (Continuous Forged Drum + 3 Discs + Inter-Stage Spacer Drums + Thick Blades)
  const lpcRotorGroup = new THREE.Group();
  lpcRotorGroup.name = 'LpcRotor_N1';
  root.add(lpcRotorGroup);

  const lpcStages = [
    { x: -0.71, rRoot: 0.342, rTip: 0.546, blades: 36, stators: 42, chord: 0.064 },
    { x: -0.59, rRoot: 0.356, rTip: 0.535, blades: 40, stators: 46, chord: 0.064 },
    { x: -0.47, rRoot: 0.370, rTip: 0.522, blades: 44, stators: 50, chord: 0.064 },
  ];

  const lpcRotorParts: THREE.BufferGeometry[] = [];
  const lpcStatorParts: THREE.BufferGeometry[] = [];
  const lpcShroudProfiles: Array<Array<[number, number]>> = [];
  const lpcHoneycombProfiles: Array<Array<[number, number]>> = [];

  // Forward Conical Drive Adapter coupling Fan Hub rear face (X=-0.91) directly to LPC Stage-1 & N1 shaft (R=0.088..0.118)
  lpcRotorParts.push(
    createVerifiedAxialLathe(
      [
        [-0.915, 0.116],
        [-0.73, 0.090],
        [-0.73, 0.336],
        [-0.915, 0.348],
        [-0.915, 0.295],
        [-0.78, 0.275],
        [-0.78, 0.155],
        [-0.915, 0.155],
      ],
      48,
    ),
  );

  for (let i = 0; i < lpcStages.length; i++) {
    const st = lpcStages[i];
    // Massive forged hyperbolic Laval disc clamped tightly to N1 shaft bore (R=0.088)
    lpcRotorParts.push(createHyperbolicLavalDiscGeo(st.x, 0.088, st.rRoot, 0.076, 0.062, 48));

    // Heavy 28mm-thick raised slotted blade-retention rim ring
    lpcRotorParts.push(
      createVerifiedAxialLathe(
        [
          [st.x - 0.034, st.rRoot - 0.028],
          [st.x + 0.034, st.rRoot - 0.028],
          [st.x + 0.034, st.rRoot + 0.002],
          [st.x - 0.034, st.rRoot + 0.002],
        ],
        48,
      ),
    );

    // Integral curved solid root platforms seated flush into the raised LPC rotor rim ring
    const lpcPlatGeo = createBeveledBoxGeo(
      st.chord * 0.96,
      0.018,
      ((Math.PI * 2 * st.rRoot) / st.blades) * 0.94,
      0.0025,
    );
    const bakedLpcPlats = bakeRingGeometries(lpcPlatGeo, st.blades, st.x, st.rRoot - 0.002);
    lpcPlatGeo.dispose();
    if (bakedLpcPlats) lpcRotorParts.push(bakedLpcPlats);

    // Continuous thick solid inter-stage spacer drum with double knife-edge labyrinth teeth linking to next disc!
    const nextX = i + 1 < lpcStages.length ? lpcStages[i + 1].x - 0.030 : st.x + 0.082;
    const nextR = i + 1 < lpcStages.length ? lpcStages[i + 1].rRoot - 0.004 : st.rRoot - 0.004;
    lpcRotorParts.push(
      createRotorSpacerDrumGeo(st.x + 0.030, nextX, st.rRoot - 0.038, st.rRoot - 0.004, nextR, 2, 48),
    );

    // Thick meaty 15mm->10mm watertight solid 3D LPC rotor blades seated 8mm inside the raised rim ring!
    const bladeGeo = createParametricAirfoilGeo({
      rRoot: st.rRoot - 0.008,
      rTip: st.rTip,
      chordRoot: st.chord,
      chordTip: st.chord * 0.94,
      twistRootDeg: 28,
      twistTipDeg: 46,
      camber: 0.105,
      thickness: 0.235,
      thicknessTip: 0.167,
      teThickFrac: 0.24,
      spanSegs: 8,
      chordSegs: 11,
      tipStyle: 'chamfer',
    });
    const bakedRot = bakeRingGeometries(bladeGeo, st.blades, st.x);
    bladeGeo.dispose();
    if (bakedRot) lpcRotorParts.push(bakedRot);

    // Thick Stationary LPC Stator Vanes sandwiched solidly between cutaway Outer Carrier & Inner Shroud Rings!
    const xStat = st.x + 0.060;
    const statorGeo = createParametricAirfoilGeo({
      rRoot: st.rRoot + 0.005,
      rTip: st.rTip + 0.014,
      chordRoot: 0.054,
      chordTip: 0.054,
      twistRootDeg: -22,
      twistTipDeg: -14,
      camber: -0.095,
      thickness: 0.22,
      thicknessTip: 0.17,
      teThickFrac: 0.22,
      spanSegs: 7,
      chordSegs: 10,
      tipStyle: 'flat',
    });
    const bakedStat = bakeRingGeometries(statorGeo, st.stators, xStat);
    statorGeo.dispose();
    if (bakedStat) lpcStatorParts.push(bakedStat);

    const sHalf = st.chord * 0.44;
    // Outer Stator Carrier Ring seated inside splitter casing
    lpcShroudProfiles.push([
      [xStat - sHalf, st.rTip + 0.005],
      [xStat + sHalf, st.rTip + 0.005],
      [xStat + sHalf, st.rTip + 0.022],
      [xStat - sHalf, st.rTip + 0.022],
    ]);
    // Inner Stator Shroud Ring anchoring stator roots
    lpcShroudProfiles.push([
      [xStat - sHalf, st.rRoot + 0.006],
      [xStat + sHalf, st.rRoot + 0.006],
      [xStat + sHalf, st.rRoot + 0.020],
      [xStat - sHalf, st.rRoot + 0.020],
    ]);
    // Dark Abradable Honeycomb Seal Strip hovering 2mm above rotating inter-stage knife-edge teeth!
    lpcHoneycombProfiles.push([
      [xStat - sHalf * 0.85, st.rRoot + 0.0005],
      [xStat + sHalf * 0.85, st.rRoot + 0.0005],
      [xStat + sHalf * 0.85, st.rRoot + 0.0065],
      [xStat - sHalf * 0.85, st.rRoot + 0.0065],
    ]);
  }

  const mergedLpcRotor = safeMergeGeometries(lpcRotorParts);
  for (const g of lpcRotorParts) g.dispose();
  if (mergedLpcRotor) {
    lpcRotorGroup.add(
      tagCad(new THREE.Mesh(mergedLpcRotor, mats.tiBlade), {
        cadName: '3-Stage Continuous Forged Ti LPC Booster Rotor Drum, Discs & Blades (144)',
        alloy: 'Ti-6Al-4V Forged Spacer Drum, Hyperbolic Discs & Solid CDA Airfoils',
        station: 'lpc',
        role: 'Supercharges Core Air Ahead of 10-Stage HPC (Coupled Directly to Fan & N1 Shaft)',
      }),
    );
  }

  const mergedLpcStators = safeMergeGeometries(lpcStatorParts);
  for (const g of lpcStatorParts) g.dispose();
  if (mergedLpcStators) {
    root.add(
      tagCad(new THREE.Mesh(mergedLpcStators, mats.alMachined), {
        cadName: '3-Stage LPC Booster Stator Vane Rings (162 Solid Vanes)',
        alloy: '17-4PH Stainless Steel Vanes',
        station: 'lpc',
        role: 'Static Pressure Recovery & Flow Straightening',
      }),
    );
  }

  // Cutaway-Synchronized 3-Stage LPC Inner & Outer Stator Shroud Rings + Dark Abradable Honeycomb Rub Strips
  addMultiProfileCutawayShell(
    root,
    lpcShroudProfiles,
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '3-Stage LPC Outer Carrier & Inner Stator Shroud Rings',
      alloy: 'CNC Ti-6Al-4V / 17-4PH Stator Shroud Rings',
      station: 'lpc',
      role: 'Mechanically Anchors All 3 LPC Stator Rows Inside Core Flowpath',
    },
    48,
  );
  addMultiProfileCutawayShell(
    root,
    lpcHoneycombProfiles,
    mats.honeycombSeal,
    null,
    cutawayRegistry,
    {
      cadName: '3-Stage LPC Abradable Honeycomb Labyrinth Seal Strips',
      alloy: 'Brazed Hastelloy-X Metallic Honeycomb Rub Strips',
      station: 'lpc',
      role: 'Zero-Clearance Inter-Stage Air Seal Against Rotating Knife-Edge Teeth',
    },
    48,
  );

  // 3. 8-Strut Hollow Cast Titanium Intermediate Structural Case + Solid Inner Hub Ring (merged to 1 draw call!)
  const strutParts: THREE.BufferGeometry[] = [];
  const conduitParts: THREE.BufferGeometry[] = [];

  // Solid Inner Intercase Hub Ring anchoring all 8 structural struts to Bearing #2/#3 sump housing
  strutParts.push(
    createVerifiedAxialLathe(
      [
        [-0.37, 0.246],
        [-0.21, 0.246],
        [-0.21, 0.355],
        [-0.37, 0.355],
      ],
      48,
    ),
  );

  const baseStrut = createParametricAirfoilGeo({
    rRoot: 0.335,
    rTip: 0.625,
    chordRoot: 0.148,
    chordTip: 0.158,
    twistRootDeg: 0,
    twistTipDeg: 0,
    camber: 0.012,
    thickness: 0.24,
    thicknessTip: 0.21,
    teThickFrac: 0.18,
    spanSegs: 8,
    chordSegs: 10,
    tipStyle: 'flat',
  });

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sg = baseStrut.clone();
    sg.rotateX(a);
    sg.translate(-0.29, 0, 0);
    strutParts.push(sg);

    const cCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.30, Math.cos(a) * 0.32, Math.sin(a) * 0.32),
      new THREE.Vector3(-0.29, Math.cos(a) * 0.48, Math.sin(a) * 0.48),
      new THREE.Vector3(-0.28, Math.cos(a) * 0.65, Math.sin(a) * 0.65),
    ]);
    conduitParts.push(createBishopTubeGeo(cCurve, 0.011, 12, 8));
  }
  baseStrut.dispose();

  const mergedStruts = safeMergeGeometries(strutParts);
  for (const sp of strutParts) sp.dispose();
  if (mergedStruts) {
    root.add(
      tagCad(new THREE.Mesh(mergedStruts, mats.tiIntercase), {
        cadName: '8-Strut Hollow Cast Titanium Intermediate Case & Inner Sump Hub Ring',
        alloy: 'Investment-Cast Ti-6Al-4V Structural Spine',
        station: 'lpc',
        role: 'Transfers Thrust & Houses Radial AGB Tower Drive + Service Conduits',
      }),
    );
  }

  const mergedConduits = safeMergeGeometries(conduitParts);
  for (const cp of conduitParts) cp.dispose();
  if (mergedConduits) {
    root.add(
      tagCad(new THREE.Mesh(mergedConduits, mats.oilLineGold), {
        cadName: 'Internal Strut Oil/Air Service Conduits',
        alloy: 'AMS 5561 Stainless Sump Feed & Scavenge Lines',
        station: 'lpc',
        role: 'Routes Pressure Oil & Sump Venting Through Hollow Intercase Struts',
      }),
    );
  }

  // 4. 12 Live Articulated Variable Bleed Valve (VBV) Surge Doors + Discharge Chutes + Bellcranks + Analytic Spherical Clevis Links
  const vbvCount = 12;
  const vbvDoorGeo = createBeveledBoxGeo(0.088, 0.013, 0.092, 0.0025);
  const vbvDoorInst = tagCad(new THREE.InstancedMesh(vbvDoorGeo, mats.alPolished, vbvCount), {
    cadName: '12 Articulated VBV Surge Bleed Doors',
    alloy: 'CNC Ti-6Al-4V / Teflon-Sealed Flapper Doors',
    station: 'lpc',
    role: 'Dumps Excess LPC Mass Flow to Bypass Duct to Prevent Stall',
  });
  vbvDoorInst.frustumCulled = false;
  root.add(vbvDoorInst);

  const chuteParts: THREE.BufferGeometry[] = [];
  const chuteBase = createBeveledBoxGeo(0.098, 0.044, 0.104, 0.003);
  const crankBase = createBeveledBoxGeo(0.036, 0.012, 0.012, 0.002);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const e = new THREE.Euler();

  for (let i = 0; i < vbvCount; i++) {
    const a = (i / vbvCount) * Math.PI * 2 + Math.PI / 12;
    p.set(-0.34, Math.cos(a) * 0.618, Math.sin(a) * 0.618);
    e.set(a, 0, -0.22);
    q.setFromEuler(e);
    m.compose(p, q, s);
    const cg = chuteBase.clone();
    cg.applyMatrix4(m);
    chuteParts.push(cg);

    p.set(-0.37, Math.cos(a) * 0.652, Math.sin(a) * 0.652);
    e.set(a, 0, 0.4);
    q.setFromEuler(e);
    m.compose(p, q, s);
    const bg = crankBase.clone();
    bg.applyMatrix4(m);
    chuteParts.push(bg);
  }
  chuteBase.dispose();
  crankBase.dispose();
  const mergedChutes = safeMergeGeometries(chuteParts);
  for (const cp of chuteParts) cp.dispose();
  if (mergedChutes) root.add(new THREE.Mesh(mergedChutes, mats.tiCasing));

  // 12 Analytic Spherical Rod-End Clevis Bearings
  const clevisGeo = createAnalyticSphereGeo(0.011, 18, 12);
  const clevisInst = new THREE.InstancedMesh(clevisGeo, mats.bronzeCage, vbvCount);
  clevisInst.frustumCulled = false;
  root.add(clevisInst);

  // VBV Rotating Master Actuation Ring
  const vbvMasterRing = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.652, 0.012, 10, 48), mats.fuelManifoldMat), {
    cadName: 'VBV Synchronized Master Actuation Ring',
    alloy: 'Inconel 718 / Hard-Anodized Linkage',
    station: 'lpc',
    role: 'Synchronizes All 12 VBV Doors via Twin Hydraulic Actuators',
  });
  vbvMasterRing.rotation.y = Math.PI / 2;
  vbvMasterRing.position.x = -0.375;
  vbvMasterRing.userData.dynamic = true;
  root.add(vbvMasterRing);

  // Twin Anodized Red Hydraulic VBV Actuators (merged 1 mesh) + Twin Blue LVDTs (merged 1 mesh) + Twin Chrome Rods (1 InstancedMesh)
  const actBodyGeo = createSuperellipsoidGeo(0.072, 0.022, 0.022, 0.3, 0.3, 18, 12);
  const actB1 = actBodyGeo.clone();
  actB1.translate(-0.24, -0.655, -0.14);
  const actB2 = actBodyGeo.clone();
  actB2.translate(-0.24, 0.655, -0.14);
  actBodyGeo.dispose();
  const mergedVbvBodies = safeMergeGeometries([actB1, actB2]);
  actB1.dispose();
  actB2.dispose();
  if (mergedVbvBodies) {
    root.add(
      tagCad(new THREE.Mesh(mergedVbvBodies, mats.anodizedRed), {
        cadName: 'Twin Hydraulic VBV Fueldraulic Actuators',
        alloy: 'Anodized Al 7075 / 65-Bar Servo Cylinders',
        station: 'lpc',
        role: 'Drives VBV Master Ring Based on FADEC Surge Schedule',
      }),
    );
  }

  const lvdtGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.068, 10);
  lvdtGeo.rotateZ(Math.PI / 2);
  const lv1 = lvdtGeo.clone();
  lv1.translate(-0.23, -0.682, -0.14);
  const lv2 = lvdtGeo.clone();
  lv2.translate(-0.23, 0.682, -0.14);
  lvdtGeo.dispose();
  const mergedLvdts = safeMergeGeometries([lv1, lv2]);
  lv1.dispose();
  lv2.dispose();
  if (mergedLvdts) {
    root.add(new THREE.Mesh(mergedLvdts, mats.anodizedBlue));
  }

  const actRodGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.095, 12);
  actRodGeo.rotateZ(Math.PI / 2);
  const vbvRodInst = new THREE.InstancedMesh(actRodGeo, mats.alPolished, 2);
  vbvRodInst.frustumCulled = false;
  root.add(vbvRodInst);

  // T25 Booster Discharge Temperature Sensor Probe
  const t25Probe = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.095, 12), mats.alPolished), {
    cadName: 'T25 LPC Discharge Temperature Sensor',
    alloy: 'Inconel 600 Dual-Element Thermocouple',
    station: 'lpc',
    role: 'Feeds HPC Inlet Temp to FADEC VSV/VBV Control Laws',
  });
  t25Probe.position.set(-0.24, 0.56, 0.24);
  t25Probe.rotation.x = 0.42;
  root.add(t25Probe);

  const dummy = new THREE.Object3D();
  const updateVbv = (vbvPct: number) => {
    const frac = Math.max(0, Math.min(1, vbvPct / 100));
    const openRad = frac * 0.62;
    const ringShift = (frac - 0.5) * 0.14;
    vbvMasterRing.rotation.x = ringShift;

    for (let i = 0; i < vbvCount; i++) {
      const a = (i / vbvCount) * Math.PI * 2 + Math.PI / 12;
      const rDoor = 0.606 + frac * 0.022;
      dummy.position.set(-0.34, Math.cos(a) * rDoor, Math.sin(a) * rDoor);
      dummy.rotation.set(a, 0, -openRad);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      vbvDoorInst.setMatrixAt(i, dummy.matrix);

      const aClev = a + ringShift * 0.45;
      dummy.position.set(-0.375, Math.cos(aClev) * 0.652, Math.sin(aClev) * 0.652);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      clevisInst.setMatrixAt(i, dummy.matrix);
    }
    vbvDoorInst.instanceMatrix.needsUpdate = true;
    clevisInst.instanceMatrix.needsUpdate = true;

    const sideSigns = [-1, 1];
    for (let k = 0; k < 2; k++) {
      dummy.position.set(-0.315 - frac * 0.036, sideSigns[k] * 0.655, -0.14);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      vbvRodInst.setMatrixAt(k, dummy.matrix);
    }
    vbvRodInst.instanceMatrix.needsUpdate = true;
  };
  updateVbv(18);

  return {
    root,
    lpcRotorGroup,
    updateVbv,
  };
}
