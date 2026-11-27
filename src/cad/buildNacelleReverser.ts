import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  safeMergeGeometries,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';
import {
  createBeveledBoxGeo,
  createMathCutawayRevolve,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
} from './mathCadKernel';

export interface NacelleReverserModule {
  root: THREE.Group;
  cowlLeftGroup: THREE.Group;
  cowlRightGroup: THREE.Group;
  updateReverser: (reverserAmt: number) => void;
  setCowlsOpen: (openFrac: number) => void;
  updateCutawayMask: (cutWidthDeg: number, cutOffsetDeg: number, isCutaway: boolean) => void;
}

/**
 * Outer Aerodynamic Nacelle, 58 deg Hinged C-Duct Cowls, Cascade Thrust Reverser & Under-Wing Pylon
 * (Pillar 1 + 2 Mathematical High-Density Edition):
 * - Curvature-Adaptive Aerodynamic Nacelle Barrel & Translating Sleeve Cowl
 * - Weighted-Normal Aerodynamic Wing Strut Pylon & Barr Superellipsoid Forward/Aft Mount Yokes
 * - 180-Degree Cascade Turning Vane Grid (merged weighted-normal vanes) + 12 Beveled Folding Blocker Doors
 * - Twin Hydraulic Cowl Hold-Open Struts
 */
export function buildNacelleReverser(
  mats: EngineMaterialLibrary,
  cutawayRegistry: CutawayPair[],
): NacelleReverserModule {
  const root = new THREE.Group();
  root.name = 'Module_NacelleReverser';

  // 1. Forward Stationary Fan Cowl Barrel (Cutaway Pair)
  const fwdCowlProfile: Array<[number, number]> = [
    [-1.96, 1.33],
    [-1.96, 1.40],
    [-1.12, 1.46],
    [-0.36, 1.44],
    [-0.36, 1.36],
    [-1.12, 1.38],
  ];
  addCutawayShell(
    root,
    fwdCowlProfile,
    mats.nacelleWhite,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Aerodynamic CFRP Forward Fan Cowl',
      alloy: 'Carbon-Epoxy Acoustic Sandwich Composite',
      station: 'nacelle',
      role: 'Low-Drag Outer Aerodynamic Streamline Fairing',
    },
    60,
    true,
  );

  // 2. Hinged 58 deg Maintenance C-Duct Cowls (Left & Right halves hinged at pylon top Y = +1.42)
  const cowlLeftGroup = new THREE.Group();
  cowlLeftGroup.position.set(0, 1.42, 0);
  const cowlRightGroup = new THREE.Group();
  cowlRightGroup.position.set(0, 1.42, 0);
  root.add(cowlLeftGroup, cowlRightGroup);

  const cDuctProfile: Array<[number, number]> = [
    [-0.36, 1.36],
    [-0.36, 1.44],
    [1.18, 1.32],
    [1.18, 1.24],
  ];
  const leftGeo = createMathCutawayRevolve(cDuctProfile, 0.08, Math.PI - 0.16, 40, 42);
  leftGeo.translate(0, -1.42, 0);
  const leftMesh = tagCad(new THREE.Mesh(leftGeo, mats.nacelleWhite), {
    cadName: 'Starboard Hinged C-Duct Maintenance Cowl (58 deg)',
    alloy: 'CFRP Honeycomb C-Duct Door',
    station: 'nacelle',
    role: 'Opens 58 deg Upward for Full AGB, VSV & Core Access',
  });
  cowlLeftGroup.add(leftMesh);

  const rightGeo = createMathCutawayRevolve(cDuctProfile, Math.PI + 0.08, Math.PI - 0.16, 40, 42);
  rightGeo.translate(0, -1.42, 0);
  const rightMesh = tagCad(new THREE.Mesh(rightGeo, mats.nacelleWhite), {
    cadName: 'Port Hinged C-Duct Maintenance Cowl (58 deg)',
    alloy: 'CFRP Honeycomb C-Duct Door',
    station: 'nacelle',
    role: 'Opens 58 deg Upward for Full Core & FADEC Maintenance',
  });
  cowlRightGroup.add(rightMesh);

  // Twin Hydraulic Cowl Hold-Open Struts
  const strutGeo = new THREE.CylinderGeometry(0.011, 0.013, 0.85, 10);
  const strutL = new THREE.Mesh(strutGeo, mats.alPolished);
  strutL.position.set(0.35, -0.58, 0.92);
  strutL.rotation.x = 0.55;
  cowlLeftGroup.add(strutL);

  const strutR = new THREE.Mesh(strutGeo, mats.alPolished);
  strutR.position.set(0.35, -0.58, -0.92);
  strutR.rotation.x = -0.55;
  cowlRightGroup.add(strutR);

  // 3. Translating Cascade Thrust Reverser Sleeve + Beveled Cascade Turning Vanes + 12 Beveled Blocker Doors
  const transSleeveGroup = new THREE.Group();
  transSleeveGroup.name = 'TranslatingReverserSleeve';
  root.add(transSleeveGroup);

  const sleeveProfile: Array<[number, number]> = [
    [0.08, 1.32],
    [0.08, 1.40],
    [1.46, 1.24],
    [1.92, 1.06],
    [1.92, 1.00],
    [1.46, 1.18],
  ];
  const sleeveGeo = createMathCutawayRevolve(sleeveProfile, 0, Math.PI * 2, 56, 42);
  const sleeveMesh = tagCad(new THREE.Mesh(sleeveGeo, mats.nacelleWhite), {
    cadName: 'Translating Cascade Thrust Reverser Cowl Sleeve',
    alloy: 'CFRP / Titanium Translating Bypass Nozzle',
    station: 'nacelle',
    role: 'Slides 0.52m Aft on Ball-Screw Actuators to Expose 45 deg Cascades',
  });
  transSleeveGroup.add(sleeveMesh);

  // Fixed Cascade Turning Vane Boxes: Curved Aerodynamic Turning Vanes Inside Solid Frame Rails + Guide Tracks (1 draw call!)
  const cascadeParts: THREE.BufferGeometry[] = [];
  // Curved aerodynamic turning vane cross-section (extruded solid, 10mm thick!)
  const vaneCurve = new THREE.Shape();
  vaneCurve.moveTo(-0.022, -0.036);
  vaneCurve.quadraticCurveTo(0.012, -0.006, 0.024, 0.036);
  vaneCurve.lineTo(0.012, 0.038);
  vaneCurve.quadraticCurveTo(0.002, -0.002, -0.032, -0.032);
  vaneCurve.closePath();
  const baseVane = new THREE.ExtrudeGeometry(vaneCurve, {
    depth: 0.215,
    bevelEnabled: true,
    bevelSize: 0.0015,
    bevelThickness: 0.0015,
    bevelSegments: 1,
  });
  baseVane.translate(0, 0, -0.1075);

  const ringCount = 5;
  const vaneRingCount = 16;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const e = new THREE.Euler();

  // Solid forward & aft cascade containment frame rings + 16 longitudinal cascade box splitter rails!
  cascadeParts.push(
    createVerifiedAxialLathe(
      [
        [0.125, 1.245],
        [0.155, 1.245],
        [0.155, 1.335],
        [0.125, 1.335],
      ],
      48,
    ),
    createVerifiedAxialLathe(
      [
        [0.575, 1.245],
        [0.605, 1.245],
        [0.605, 1.335],
        [0.575, 1.335],
      ],
      48,
    ),
  );
  const boxRail = createBeveledBoxGeo(0.48, 0.088, 0.016, 0.002);
  for (let i = 0; i < vaneRingCount; i++) {
    const a = ((i + 0.5) / vaneRingCount) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.14 && Math.cos(a) > 0.7) continue;
    p.set(0.365, Math.cos(a) * 1.29, Math.sin(a) * 1.29);
    e.set(a, 0, 0);
    q.setFromEuler(e);
    m.compose(p, q, s);
    const rg = boxRail.clone();
    rg.applyMatrix4(m);
    cascadeParts.push(rg);
  }
  boxRail.dispose();

  for (let r = 0; r < ringCount; r++) {
    const xPos = 0.18 + r * 0.092;
    for (let i = 0; i < vaneRingCount; i++) {
      const a = (i / vaneRingCount) * Math.PI * 2;
      if (Math.abs(Math.sin(a)) < 0.14 && Math.cos(a) > 0.7) continue; // Pylon clearance gap at 12 o'clock
      p.set(xPos, Math.cos(a) * 1.29, Math.sin(a) * 1.29);
      e.set(a, 0, 0.25);
      q.setFromEuler(e);
      m.compose(p, q, s);
      const vg = baseVane.clone();
      vg.applyMatrix4(m);
      cascadeParts.push(vg);
    }
  }
  baseVane.dispose();
  const mergedCascades = safeMergeGeometries(cascadeParts);
  for (const cp of cascadeParts) cp.dispose();
  if (mergedCascades) {
    root.add(
      tagCad(new THREE.Mesh(mergedCascades, mats.alMachined), {
        cadName: '45-Degree Solid Curved Cascade Vane Boxes & Frame Rails',
        alloy: 'Die-Cast Al 380 / Composite Forward-Deflecting Cascades',
        station: 'nacelle',
        role: 'Turns Bypass Fan Stream 135 deg Forward for Landing Deceleration',
      }),
    );
  }

  // 12 Articulated 22mm Solid Folding Blocker Doors with Structural Back Stiffening Ribs & Drag-Link Strut (Instanced!)
  const blockerCount = 12;
  const blockerPanel = createBeveledBoxGeo(0.42, 0.022, 0.36, 0.004);
  const ribL = createBeveledBoxGeo(0.38, 0.024, 0.018, 0.002);
  ribL.translate(0, 0.018, -0.11);
  const ribM = createBeveledBoxGeo(0.38, 0.024, 0.018, 0.002);
  ribM.translate(0, 0.018, 0);
  const ribR = createBeveledBoxGeo(0.38, 0.024, 0.018, 0.002);
  ribR.translate(0, 0.018, 0.11);
  const dragLink = new THREE.CylinderGeometry(0.010, 0.010, 0.34, 10);
  dragLink.rotateZ(-0.48);
  dragLink.translate(-0.08, -0.14, 0);
  const blockerGeo = safeMergeGeometries([blockerPanel, ribL, ribM, ribR, dragLink]) ?? blockerPanel;
  blockerPanel.dispose();
  ribL.dispose();
  ribM.dispose();
  ribR.dispose();
  dragLink.dispose();

  const blockerInst = tagCad(new THREE.InstancedMesh(blockerGeo, mats.tiCasing, blockerCount), {
    cadName: '12 Solid 22mm Ribbed Folding Bypass Blocker Doors & Drag Links',
    alloy: 'Titanium-Faced Composite Blocker Panels with Integral Ribs & Struts',
    station: 'nacelle',
    role: 'Folds Down Across Bypass Duct to Divert Fan Flow Out Cascades',
  });
  blockerInst.frustumCulled = false;
  root.add(blockerInst);

  // 4. Sculpted Under-Wing Structural Pylon Strut & Barr Superellipsoid Forward/Aft Mount Yokes (Zero raw boxes!)
  const pylonParts: THREE.BufferGeometry[] = [];
  const pylonBeam = createBeveledBoxGeo(3.65, 0.42, 0.34, 0.022);
  pylonBeam.translate(0.15, 1.56, 0);
  const pylonFairingFwd = createSuperellipsoidGeo(0.48, 0.18, 0.15, 0.38, 0.42, 20, 14);
  pylonFairingFwd.translate(-1.55, 1.54, 0);
  const pylonFairingAft = createSuperellipsoidGeo(0.56, 0.16, 0.14, 0.38, 0.42, 20, 14);
  pylonFairingAft.translate(2.02, 1.52, 0);
  pylonParts.push(pylonBeam, pylonFairingFwd, pylonFairingAft);
  const mergedPylon = safeMergeGeometries(pylonParts);
  for (const pp of pylonParts) pp.dispose();
  if (mergedPylon) {
    root.add(
      tagCad(new THREE.Mesh(mergedPylon, mats.pylonDark), {
        cadName: 'Under-Wing Titanium Structural Pylon Strut & Aerodynamic Fairings',
        alloy: 'Ti-6Al-4V Torque Box & Fuse-Pin Strut',
        station: 'nacelle',
        role: 'Transfers 380 kN Forward & Reverse Thrust to Aircraft Wing Spar',
      }),
    );
  }

  // Superellipsoid Forward & Aft Thrust Mount Yokes + Shear Fuse Pins (merged to 1 draw call!)
  const yokeParts: THREE.BufferGeometry[] = [];
  const yokeFwd = createSuperellipsoidGeo(0.24, 0.17, 0.25, 0.26, 0.26, 20, 14);
  yokeFwd.translate(-0.34, 1.32, 0);
  const yokeAft = createSuperellipsoidGeo(0.24, 0.19, 0.24, 0.26, 0.26, 20, 14);
  yokeAft.translate(2.26, 1.15, 0);
  const fusePin = new THREE.CylinderGeometry(0.024, 0.024, 0.56, 14);
  fusePin.rotateX(Math.PI / 2);
  fusePin.translate(-0.34, 1.32, 0);
  const fusePinAft = new THREE.CylinderGeometry(0.024, 0.024, 0.54, 14);
  fusePinAft.rotateX(Math.PI / 2);
  fusePinAft.translate(2.26, 1.15, 0);
  yokeParts.push(yokeFwd, yokeAft, fusePin, fusePinAft);
  const mergedYokes = safeMergeGeometries(yokeParts);
  for (const yp of yokeParts) yp.dispose();
  if (mergedYokes) {
    root.add(
      tagCad(new THREE.Mesh(mergedYokes, mats.tiCasing), {
        cadName: 'Forward & Aft Forged Titanium Thrust Mount Yokes & Fuse Pins',
        alloy: 'Forged Ti-6Al-4V / Inconel 718 Shear Fuse Pins',
        station: 'nacelle',
        role: 'Primary Axial Thrust Load Path into Wing Pylon Torque Box',
      }),
    );
  }

  const dummy = new THREE.Object3D();
  const updateReverser = (reverserAmt: number) => {
    const rev = Math.max(0, Math.min(1, reverserAmt));
    transSleeveGroup.position.x = rev * 0.54;
    const foldRad = rev * 1.18;
    for (let i = 0; i < blockerCount; i++) {
      const a = (i / blockerCount) * Math.PI * 2 + Math.PI / 12;
      const rDoor = THREE.MathUtils.lerp(1.25, 1.04, rev);
      dummy.position.set(0.68 + rev * 0.18, Math.cos(a) * rDoor, Math.sin(a) * rDoor);
      dummy.rotation.set(a, 0, foldRad);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      blockerInst.setMatrixAt(i, dummy.matrix);
    }
    blockerInst.instanceMatrix.needsUpdate = true;
  };
  updateReverser(0);

  const setCowlsOpen = (openFrac: number) => {
    const ang = THREE.MathUtils.degToRad(58) * Math.max(0, Math.min(1, openFrac));
    cowlLeftGroup.rotation.x = -ang;
    cowlRightGroup.rotation.x = ang;
    strutL.visible = openFrac > 0.08;
    strutR.visible = openFrac > 0.08;
  };
  setCowlsOpen(0);

  const updateCutawayMask = (_cutWidthDeg: number, _cutOffsetDeg: number, isCutaway: boolean) => {
    transSleeveGroup.visible = !isCutaway;
  };

  return {
    root,
    cowlLeftGroup,
    cowlRightGroup,
    updateReverser,
    setCowlsOpen,
    updateCutawayMask,
  };
}
