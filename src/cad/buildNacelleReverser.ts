import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { addCutawayShell, tagCad, type CutawayPair } from './cadPrimitives';

export interface NacelleReverserModule {
  root: THREE.Group;
  cowlLeftGroup: THREE.Group;
  cowlRightGroup: THREE.Group;
  translatingCowlGroup: THREE.Group;
  blockerDoors: THREE.Group[];
  setCowlsOpen: (openAmt: number) => void;
  updateReverser: (revAmt: number) => void;
  updateCutawayMask: (cutWidthDeg: number, cutOffsetDeg: number, isCutaway: boolean) => void;
}

function isInsideCutawayWindow(angDeg: number, cutWidthDeg: number, cutOffsetDeg: number): boolean {
  const cutCenter = (((72.5 + cutOffsetDeg) % 360) + 360) % 360;
  const d = Math.abs((((angDeg - cutCenter + 540) % 360) - 180));
  return d < cutWidthDeg * 0.5;
}

/**
 * Station 18: Laminar Nacelle, Wing Pylon, 58-deg Hinged C-Duct Cowls & Cascade Thrust Reverser:
 * - Upper Wing Pylon with Forward & Aft Titanium Mount Yokes and Thrust Links
 * - Hinged Left/Right 58-deg Maintenance C-Duct Fan Cowls
 * - Translating Boattail Cowl (+0.56 m aft translation) with 18 Bypass Acoustic Chevrons
 * - 12 Cascade Reverser Grids with 108 INSTANCED Forward-Deflecting Turning Vanes (single InstancedMesh!)
 * - 12 Articulated 68-deg Folding Blocker Doors & Ballscrew Actuators
 */
export function buildNacelleReverser(
  mats: EngineMaterialLibrary,
  cutawayRegistry: CutawayPair[],
): NacelleReverserModule {
  const root = new THREE.Group();
  root.name = 'Module_NacelleReverser';

  // 1. Wing Pylon with Forward/Aft Mount Yokes & Diagonal Thrust Links
  const pylonGroup = new THREE.Group();
  const pylonBody = tagCad(new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.42, 0.34), mats.pylonDark), {
    cadName: 'Titanium Structural Wing Pylon Strut',
    alloy: 'Ti-6Al-4V / Inconel 718 Box-Beam',
    station: 'reverser',
    role: 'Transfers 512 kN Engine Thrust to Aircraft Wing Box',
  });
  pylonBody.position.set(0.15, 1.38, 0);
  pylonGroup.add(pylonBody);

  // Forward & Aft Engine Mount Yokes
  for (const mx of [-0.52, 1.48]) {
    const yoke = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.48), mats.tiIntercase), {
      cadName: mx < 0 ? 'Forward Fan-Case Thrust Mount Yoke' : 'Aft Turbine-Frame Mount Yoke',
      alloy: 'Inconel 718 Forged Fail-Safe Yoke',
      station: 'reverser',
      role: 'Captures Vertical, Lateral & Axial Thrust Loads',
    });
    yoke.position.set(mx, 1.12, 0);
    pylonGroup.add(yoke);
  }

  // Diagonal Thrust Links (seated cleanly under pylon yoke)
  const link = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.72, 10), mats.alMachined);
  link.position.set(0.32, 1.14, -0.22);
  link.rotation.z = 1.38;
  pylonGroup.add(link);
  root.add(pylonGroup);

  // 2. Outer Laminar Nacelle Barrel (Cutaway Pair)
  const nacelleProfile: Array<[number, number]> = [
    [-2.35, 1.015],
    [-1.85, 1.145],
    [-0.95, 1.195],
    [0.25, 1.185],
    [0.25, 1.065],
    [-0.95, 1.045],
    [-2.35, 0.995],
  ];
  addCutawayShell(
    root,
    nacelleProfile,
    mats.nacelleWhite,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Laminar Composite Outer Fan Nacelle',
      alloy: 'Carbon-Epoxy Honeycomb Aerodynamic Fairing',
      station: 'reverser',
      role: 'Low-Drag Transonic Nacelle Aerodynamic Loft',
    },
    64,
    true,
  );

  // 3. Hinged 58-Deg Maintenance C-Duct Fan Cowls (Left & Right clamshells hinged under pylon)
  const cowlLeftGroup = new THREE.Group();
  const cowlRightGroup = new THREE.Group();
  cowlLeftGroup.position.set(-0.95, 1.18, 0.14);
  cowlRightGroup.position.set(-0.95, 1.18, -0.14);

  const makeCowlDoor = (isLeft: boolean) => {
    const phiStart = isLeft ? 0.14 : Math.PI + 0.14;
    const geo = new THREE.CylinderGeometry(1.205, 1.195, 1.65, 28, 1, true, phiStart, Math.PI - 0.28);
    geo.rotateZ(-Math.PI / 2);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -1.18, isLeft ? -0.14 : 0.14);
    return tagCad(new THREE.Mesh(geo, mats.nacelleWhite), {
      cadName: isLeft ? 'Left Hinged C-Duct Fan Cowl (58 deg)' : 'Right Hinged C-Duct Fan Cowl (58 deg)',
      alloy: 'CFRP / Nomex Hinged Maintenance Cowl',
      station: 'reverser',
      role: 'Opens 58 Degrees for AGB & Fan Case Servicing',
    });
  };
  cowlLeftGroup.add(makeCowlDoor(true));
  cowlRightGroup.add(makeCowlDoor(false));
  // Hidden by default in cutaway mode; revealed in 'cowls' and 'nacelle' modes
  cowlLeftGroup.visible = false;
  cowlRightGroup.visible = false;
  root.add(cowlLeftGroup, cowlRightGroup);

  // 4. 12 Cascade Thrust Reverser Grids with 108 INSTANCED Turning Vanes (X = 0.28..0.82)
  // Tucked cleanly inside the translating cowl (R=1.08 vs cowl outer R=1.18) and cutaway-masked!
  const cascadeGridCount = 12;
  const vanesPerGrid = 9;
  const totalVanes = cascadeGridCount * vanesPerGrid; // 108 instanced turning vanes!

  const vaneGeo = new THREE.BoxGeometry(0.026, 0.032, 0.28);
  const cascadeInst = tagCad(new THREE.InstancedMesh(vaneGeo, mats.alMachined, totalVanes), {
    cadName: '12 Cascade Reverser Grids (108 Instanced Turning Vanes)',
    alloy: 'Cast 356-T6 Magnesium-Aluminum Cascade Box',
    station: 'reverser',
    role: 'Deflects Bypass Airflow 45 Degrees Forward During Landing',
  });
  root.add(cascadeInst);

  // 5. 12 Articulated 68-Deg Folding Blocker Doors & Ballscrew Actuators
  const blockerDoors: THREE.Group[] = [];
  const blockerAnglesDeg: number[] = [];
  const blockerGeo = new THREE.BoxGeometry(0.32, 0.016, 0.30);
  blockerGeo.translate(-0.16, 0, 0); // Hinged at trailing edge

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    blockerAnglesDeg.push((i / 12) * 360);
    const pivot = new THREE.Group();
    pivot.position.set(0.86, Math.cos(a) * 1.03, Math.sin(a) * 1.03);
    pivot.rotation.set(a, 0, 0);

    const door = tagCad(new THREE.Mesh(blockerGeo, mats.tiCasing), {
      cadName: `Reverser Blocker Door #${i + 1} (68 deg Fold)`,
      alloy: 'Carbon-Epoxy Acoustic Blocker Flap',
      station: 'reverser',
      role: 'Blocks Bypass Duct to Force Air Through Forward Cascades',
    });
    pivot.add(door);
    blockerDoors.push(pivot);
    root.add(pivot);
  }

  // 6. Translating Boattail Cowl (+0.56 m aft stroke) + 18 Bypass Acoustic Chevrons
  const translatingCowlGroup = new THREE.Group();
  translatingCowlGroup.name = 'TranslatingReverserCowl';

  const transProfile: Array<[number, number]> = [
    [0.25, 1.095],
    [1.38, 0.995],
    [1.42, 1.018],
    [0.85, 1.158],
    [0.25, 1.185],
  ];
  addCutawayShell(
    translatingCowlGroup,
    transProfile,
    mats.nacelleWhite,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Translating Thrust-Reverser Boattail Cowl',
      alloy: 'CFRP Translating Sleeve (+0.56 m Stroke)',
      station: 'reverser',
      role: 'Slides Aft to Expose 108 Cascade Turning Vanes',
    },
    56,
  );

  // 18 Bypass Acoustic Sawtooth Chevrons around trailing edge X = 1.40
  const bChevShape = new THREE.Shape();
  bChevShape.moveTo(0, -0.14);
  bChevShape.lineTo(0.28, 0);
  bChevShape.lineTo(0, 0.14);
  bChevShape.closePath();
  const bChevGeo = new THREE.ExtrudeGeometry(bChevShape, { depth: 0.012, bevelEnabled: false });
  bChevGeo.rotateX(Math.PI / 2);

  const bChevInst = tagCad(new THREE.InstancedMesh(bChevGeo, mats.nacelleWhite, 18), {
    cadName: '18 Bypass Acoustic Sawtooth Chevrons',
    alloy: 'CFRP Serrated Noise-Reduction Trailing Edge',
    station: 'reverser',
    role: 'Smooths Shear Mixing Between Bypass Jet & Ambient Air',
  });
  translatingCowlGroup.add(bChevInst);
  root.add(translatingCowlGroup);

  const d = new THREE.Object3D();

  const updateCutawayMask = (cutWidthDeg: number, cutOffsetDeg: number, isCutaway: boolean) => {
    // 1. Cascade turning vanes: mask out grids inside open cutaway window
    let vIdx = 0;
    for (let g = 0; g < cascadeGridCount; g++) {
      const angDeg = (g / cascadeGridCount) * 360;
      const a = THREE.MathUtils.degToRad(angDeg);
      const hidden = isCutaway && isInsideCutawayWindow(angDeg, cutWidthDeg, cutOffsetDeg);
      const cy = Math.cos(a);
      const cz = Math.sin(a);
      for (let v = 0; v < vanesPerGrid; v++) {
        const x = 0.30 + v * 0.056;
        d.position.set(x, cy * 1.07, cz * 1.07);
        d.rotation.set(a, 0, 0.72);
        d.scale.setScalar(hidden ? 0 : 1);
        d.updateMatrix();
        cascadeInst.setMatrixAt(vIdx++, d.matrix);
      }
    }
    cascadeInst.instanceMatrix.needsUpdate = true;

    // 2. Blocker doors: mask out doors inside open cutaway window
    for (let i = 0; i < blockerDoors.length; i++) {
      blockerDoors[i].visible = !(isCutaway && isInsideCutawayWindow(blockerAnglesDeg[i], cutWidthDeg, cutOffsetDeg));
    }

    // 3. Bypass acoustic chevrons: mask out chevrons inside open cutaway window
    for (let i = 0; i < 18; i++) {
      const angDeg = (i / 18) * 360;
      const a = THREE.MathUtils.degToRad(angDeg);
      const hidden = isCutaway && isInsideCutawayWindow(angDeg, cutWidthDeg, cutOffsetDeg);
      d.position.set(1.40, Math.cos(a) * 1.01, Math.sin(a) * 1.01);
      d.rotation.set(a, 0, -0.06);
      d.scale.setScalar(hidden ? 0 : 1);
      d.updateMatrix();
      bChevInst.setMatrixAt(i, d.matrix);
    }
    bChevInst.instanceMatrix.needsUpdate = true;
  };

  // Initialize default 115 deg cutaway mask
  updateCutawayMask(115, 0, true);

  return {
    root,
    cowlLeftGroup,
    cowlRightGroup,
    translatingCowlGroup,
    blockerDoors,
    setCowlsOpen(openAmt: number) {
      const rad = THREE.MathUtils.degToRad(58) * Math.max(0, Math.min(1, openAmt));
      cowlLeftGroup.rotation.x = -rad;
      cowlRightGroup.rotation.x = rad;
    },
    updateReverser(revAmt: number) {
      const r = Math.max(0, Math.min(1, revAmt));
      translatingCowlGroup.position.x = r * 0.56;
      const doorFold = r * THREE.MathUtils.degToRad(68);
      for (let i = 0; i < blockerDoors.length; i++) {
        blockerDoors[i].children[0].rotation.z = doorFold;
      }
    },
    updateCutawayMask,
  };
}
