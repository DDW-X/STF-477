import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { createCombustorFireRig, type CombustorFireRig } from '../shaders/combustorFireShader';
import { createFuelSprayRig, type FuelSprayRig } from '../shaders/fuelSprayShader';
import { createSparkPlasmaRig, type SparkPlasmaRig } from '../effects/SparkPlasmaRig';
import {
  addCutawayShell,
  addMultiProfileCutawayShell,
  createBoltedFlangeRing,
  safeMergeGeometries,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';
import {
  createBeveledBoxGeo,
  createBishopTubeGeo,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
} from './mathCadKernel';

export interface CombustorModule {
  root: THREE.Group;
  fireRig: CombustorFireRig;
  fuelSprayRig: FuelSprayRig;
  sparkRig: SparkPlasmaRig;
  dispose: () => void;
}

/**
 * Stations 3.0–4.0 (Pillar 1 + 2 Mathematical High-Density Edition):
 * - Outer 45-Bar Pressure Plenum & 5-Louver YSZ TBC Flame Liner (inner R=0.406 > fire R=0.402)
 * - 24 Recessed Dilution Air Grommets + 24 Liner Mounting Pins
 * - 24 Instanced Multi-Part CNC Dual-Orifice Airspray Atomizers:
 *   Diamond Mounting Flange + Twin Bolts + Counter-Rotating Swirl Cup + 8-Vane Swirler + Pilot/Main Lip +
 *   24 Curved Bishop-Frame Stainless J-Tube Pigtails with AN-6 Gold Hex B-Nuts (merged to 2 draw calls!)
 * - Dual High-Pressure Fuel Manifolds (Pilot + Main) + Superellipsoid CNC Fuel Flow Distributor Valve
 * - Red Fire-Extinguisher Halon Spray Ring + White Ceramic Fire-Detection Sensing Loop
 * - 4x 7-Part CNC 20,000V Spark Igniters + Zero-Allocation Fractal Plasma Arcs
 * - Hardware Depth-Tested Conformal Core-to-Mixer Volumetric Fire (X = 0.71..2.48) + Dual-Orifice Spray Cones
 */
export function buildCombustor(
  mats: EngineMaterialLibrary,
  noise3D: THREE.Data3DTexture,
  cutawayRegistry: CutawayPair[],
): CombustorModule {
  const root = new THREE.Group();
  root.name = 'Module_Combustor';

  // 1. Outer High-Pressure Combustor Casing (45 Bar P3 Containment)
  const outerPlenumProfile: Array<[number, number]> = [
    [0.64, 0.432],
    [0.74, 0.492],
    [1.14, 0.502],
    [1.22, 0.468],
    [1.22, 0.498],
    [1.14, 0.534],
    [0.74, 0.526],
    [0.64, 0.462],
  ];
  addCutawayShell(
    root,
    outerPlenumProfile,
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '45-Bar Annular Combustor Outer Pressure Case',
      alloy: 'Inconel 718 Forged Pressure Vessel',
      station: 'combustor',
      role: 'Contains HPC Discharge Diffuser Air',
    },
    56,
    true,
  );

  // 2. 5-Louver YSZ TBC Outer + Inner Annular Flame Liners (10mm+ solid double-walled profiles, batched 1 cutaway pair!)
  const outerLinerProfile: Array<[number, number]> = [
    [0.71, 0.406],
    [0.80, 0.412],
    [0.80, 0.406],
    [0.89, 0.412],
    [0.89, 0.406],
    [0.98, 0.412],
    [0.98, 0.406],
    [1.08, 0.413],
    [1.18, 0.416],
    [1.18, 0.432],
    [0.71, 0.424],
  ];
  const innerLinerProfile: Array<[number, number]> = [
    [0.71, 0.264],
    [1.18, 0.264],
    [1.18, 0.280],
    [0.71, 0.280],
  ];
  addMultiProfileCutawayShell(
    root,
    [outerLinerProfile, innerLinerProfile],
    mats.flameLinerTbc,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '5-Louver Solid 10mm TBC Outer & Inner Annular Flame Liners',
      alloy: 'Hastelloy X + YSZ Ceramic Thermal Barrier & Effusion Cooling',
      station: 'combustor',
      role: 'Film-Cooled Primary/Dilution Combustion Chamber Shielding N2 Drum Shaft',
    },
    52,
  );

  // Rear Combustor-to-HPT Structural Bolted Flange
  root.add(
    createBoltedFlangeRing(
      1.19,
      0.47,
      0.525,
      36,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Combustor-to-HPT Case Flange (36 Bolts)',
        alloy: 'Inconel 718 High-Temp Flange',
        station: 'combustor',
        role: 'Hot-Section Structural Joint',
      },
      0.68,
    ),
  );

  // 3. Dual High-Pressure Fuel Manifolds (Pilot + Main) + Superellipsoid Fuel Flow Distributor Valve
  const pilotManifold = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.556, 0.011, 12, 56), mats.fuelManifoldMat), {
    cadName: 'Primary Pilot Fuel Manifold (65 Bar)',
    alloy: 'AMS 5561 Braided Inconel 625',
    station: 'combustor',
    role: 'Feeds 24 Pilot Atomizer Orifices (Idle-to-TOGA)',
  });
  pilotManifold.rotation.y = Math.PI / 2;
  pilotManifold.position.x = 0.69;
  root.add(pilotManifold);

  const mainManifold = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.562, 0.013, 12, 56), mats.fuelTubeXrayMat), {
    cadName: 'Secondary Main Staged Fuel Manifold',
    alloy: 'Inconel 625 High-Flow Ring',
    station: 'combustor',
    role: 'Stages Open Above 35% Throttle for Max Power',
  });
  mainManifold.rotation.y = Math.PI / 2;
  mainManifold.position.x = 0.73;
  root.add(mainManifold);

  // Superellipsoid CNC Fuel Flow Divider / Distributor Valve
  const distBody = tagCad(
    new THREE.Mesh(createSuperellipsoidGeo(0.064, 0.044, 0.048, 0.25, 0.25, 22, 16), mats.fuelManifoldMat),
    {
      cadName: 'Pressurized CNC Fuel Flow Distributor Valve',
      alloy: 'CNC Stainless 17-4PH Metering Block',
      station: 'combustor',
      role: 'Balances Pilot & Secondary Main Pressures Across 24 Nozzles',
    },
  );
  distBody.position.set(0.71, -0.585, 0.12);
  root.add(distBody);

  // 4. 24 Multi-Part CNC Dual-Orifice Airspray Atomizers + 24 Curved Bishop-Frame Stainless J-Tube Pigtails & AN-6 Gold Hex B-Nuts
  const nozzleCount = 24;
  // Combine diamond flange + twin mounting bolts into 1 instanced flange mesh
  const flgPlate = createBeveledBoxGeo(0.042, 0.012, 0.056, 0.002);
  const flgBoltL = new THREE.CylinderGeometry(0.004, 0.004, 0.022, 6);
  flgBoltL.translate(0, 0.006, -0.02);
  const flgBoltR = new THREE.CylinderGeometry(0.004, 0.004, 0.022, 6);
  flgBoltR.translate(0, 0.006, 0.02);
  const diamondFlangeGeo = safeMergeGeometries([flgPlate, flgBoltL, flgBoltR]) ?? flgPlate;
  flgPlate.dispose();
  flgBoltL.dispose();
  flgBoltR.dispose();

  // Solid 3D double-walled swirl cup + converging venturi cone + 8 radial swirler vanes (ZERO thin open cylinders!)
  const shroudParts: THREE.BufferGeometry[] = [];
  const solidSwirlCup = createVerifiedAxialLathe(
    [
      [-0.018, 0.017],
      [0.002, 0.014], // Converging venturi throat
      [0.018, 0.024], // Diverging flare exit
      [0.018, 0.029],
      [0.002, 0.023],
      [-0.018, 0.025],
    ],
    20,
    0,
    Math.PI * 2,
    40,
  );
  shroudParts.push(solidSwirlCup);
  const vaneBox = createBeveledBoxGeo(0.016, 0.015, 0.0036, 0.0008);
  for (let v = 0; v < 8; v++) {
    const va = (v / 8) * Math.PI * 2;
    const vg = vaneBox.clone();
    vg.rotateY(0.55);
    vg.rotateX(va);
    vg.translate(-0.004, Math.cos(va) * 0.014, Math.sin(va) * 0.014);
    shroudParts.push(vg);
  }
  vaneBox.dispose();
  const mergedCupGeo = safeMergeGeometries(shroudParts) ?? solidSwirlCup;
  for (const sp of shroudParts) sp.dispose();

  // Dual-orifice concentric atomizer tip (inner Pilot + outer Main lip)
  const outerTip = new THREE.ConeGeometry(0.012, 0.026, 14);
  outerTip.rotateZ(-Math.PI / 2);
  const innerTip = new THREE.CylinderGeometry(0.0045, 0.0055, 0.03, 12);
  innerTip.rotateZ(Math.PI / 2);
  const bNutGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.016, 6);
  const dualTipGeo = safeMergeGeometries([outerTip, innerTip]) ?? outerTip;
  outerTip.dispose();
  innerTip.dispose();

  const flangeParts: THREE.BufferGeometry[] = [];
  const shroudParts24: THREE.BufferGeometry[] = [];
  const tipParts: THREE.BufferGeometry[] = [];
  const bNutParts: THREE.BufferGeometry[] = [];

  // Merge all 24 curved Bishop-frame J-tube pigtails & internal feed struts into 1 single mesh (with Fuel X-Ray Pulse material!)
  const jTubeParts: THREE.BufferGeometry[] = [];
  const d = new THREE.Object3D();

  for (let i = 0; i < nozzleCount; i++) {
    const a = (i / nozzleCount) * Math.PI * 2;
    const cy = Math.cos(a);
    const cz = Math.sin(a);
    const ty = -cz;
    const tz = cy;

    // Diamond mounting flange on plenum wall
    d.position.set(0.712, cy * 0.526, cz * 0.526);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    const fg = diamondFlangeGeo.clone();
    fg.applyMatrix4(d.matrix);
    flangeParts.push(fg);

    // 2x AN-6 Gold Hex B-Nuts (one at manifold, one at flange)
    d.position.set(0.695, cy * 0.556, cz * 0.556);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    const bn1 = bNutGeo.clone();
    bn1.applyMatrix4(d.matrix);
    bNutParts.push(bn1);
    d.position.set(0.712, cy * 0.538, cz * 0.538);
    d.updateMatrix();
    const bn2 = bNutGeo.clone();
    bn2.applyMatrix4(d.matrix);
    bNutParts.push(bn2);

    // Curved external Bishop-frame stainless J-tube pigtail (manifold -> flange) + radial internal feed strut (flange -> swirl cup)
    const jCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.692, cy * 0.556, cz * 0.556),
      new THREE.Vector3(0.676, cy * 0.576 + ty * 0.024, cz * 0.576 + tz * 0.024),
      new THREE.Vector3(0.708, cy * 0.552 + ty * 0.012, cz * 0.552 + tz * 0.012),
      new THREE.Vector3(0.715, cy * 0.515, cz * 0.515),
      new THREE.Vector3(0.732, cy * 0.425, cz * 0.425),
      new THREE.Vector3(0.742, cy * 0.344, cz * 0.344),
    ]);
    jTubeParts.push(createBishopTubeGeo(jCurve, 0.0072, 16, 8));

    // Swirl cup & dual-orifice tip at X = 0.742
    d.position.set(0.744, cy * 0.344, cz * 0.344);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    const sg = mergedCupGeo.clone();
    sg.applyMatrix4(d.matrix);
    shroudParts24.push(sg);
    d.position.set(0.742, cy * 0.344, cz * 0.344);
    d.updateMatrix();
    const tg = dualTipGeo.clone();
    tg.applyMatrix4(d.matrix);
    tipParts.push(tg);
  }
  diamondFlangeGeo.dispose();
  mergedCupGeo.dispose();
  dualTipGeo.dispose();
  bNutGeo.dispose();

  const mergedFlanges = safeMergeGeometries(flangeParts);
  const mergedShrouds = safeMergeGeometries(shroudParts24);
  const mergedTips = safeMergeGeometries(tipParts);
  const mergedBNuts = safeMergeGeometries(bNutParts);
  for (const g of flangeParts) g.dispose();
  for (const g of shroudParts24) g.dispose();
  for (const g of tipParts) g.dispose();
  for (const g of bNutParts) g.dispose();

  if (mergedFlanges) {
    root.add(
      tagCad(new THREE.Mesh(mergedFlanges, mats.alMachined), {
        cadName: '24 Diamond Fuel Injector Mounting Flanges',
        alloy: 'Inconel 718 Bolted Pad',
        station: 'combustor',
        role: 'Seals High-Pressure Fuel Stems Against 45-Bar Plenum',
      }),
    );
  }
  if (mergedShrouds) {
    root.add(
      tagCad(new THREE.Mesh(mergedShrouds, mats.inconelHot), {
        cadName: '24 Counter-Rotating 8-Vane Airspray Swirl Cups',
        alloy: 'Haynes 188 Heat-Resistant Shroud',
        station: 'combustor',
        role: 'Shears Pressurized Kerosene into 20-Micron Droplets',
      }),
    );
  }
  if (mergedTips) {
    root.add(
      tagCad(new THREE.Mesh(mergedTips, mats.fuelManifoldMat), {
        cadName: '24 Dual-Orifice Pilot + Main Fuel Atomizers',
        alloy: 'Cobalt-Chrome Stellite Wear-Resistant Tips',
        station: 'combustor',
        role: 'Staged 45 deg Pilot & 72 deg Main Kerosene Atomization',
      }),
    );
  }
  if (mergedBNuts) {
    root.add(
      tagCad(new THREE.Mesh(mergedBNuts, mats.oilLineGold), {
        cadName: '48 AN-6 Gold Hex Fuel Line B-Nuts',
        alloy: 'Gold-Anodized Stainless Flare Nuts',
        station: 'combustor',
        role: 'Locks High-Pressure J-Tube Pigtails to Manifolds & Injector Pads',
      }),
    );
  }

  const mergedJTubes = safeMergeGeometries(jTubeParts);
  for (const jt of jTubeParts) jt.dispose();
  if (mergedJTubes) {
    root.add(
      tagCad(new THREE.Mesh(mergedJTubes, mats.fuelTubeXrayMat), {
        cadName: '24 Bishop-Frame Stainless J-Tube Fuel Pigtails',
        alloy: 'AMS 5561 Double-Walled Inconel 625 Fuel Lines',
        station: 'combustor',
        role: 'Thermally Compliant High-Pressure Fuel Delivery (Supports X-Ray Pulse)',
      }),
    );
  }

  // 5. 24 Recessed Dilution Air Grommets + 24 Liner Mounting Pins (merged so EngineAssembler batches into existing materials!)
  const gromGeo = new THREE.TorusGeometry(0.015, 0.004, 8, 14);
  const pinGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.044, 8);
  const gromParts: THREE.BufferGeometry[] = [];
  const pinParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < nozzleCount; i++) {
    const a = (i / nozzleCount) * Math.PI * 2 + Math.PI / nozzleCount;
    const gg = gromGeo.clone();
    gg.rotateX(a + Math.PI / 2);
    gg.translate(0.94, Math.cos(a) * 0.418, Math.sin(a) * 0.418);
    gromParts.push(gg);

    const pg = pinGeo.clone();
    pg.rotateX(a);
    pg.translate(0.79, Math.cos(a) * 0.468, Math.sin(a) * 0.468);
    pinParts.push(pg);
  }
  gromGeo.dispose();
  pinGeo.dispose();
  const mergedGroms = safeMergeGeometries(gromParts);
  const mergedPins = safeMergeGeometries(pinParts);
  for (const g of gromParts) g.dispose();
  for (const p of pinParts) p.dispose();
  if (mergedGroms) root.add(new THREE.Mesh(mergedGroms, mats.alPolished));
  if (mergedPins) root.add(new THREE.Mesh(mergedPins, mats.inconelHot));

  // 6. Red Halon Fire-Extinguisher Spray Ring + White Ceramic Dual-Loop Fire-Detection Harness
  const fireExtRing = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.578, 0.0075, 8, 52), mats.anodizedRed), {
    cadName: 'Red Halon 1301 Engine Fire-Extinguisher Spray Ring',
    alloy: 'Anodized Red Stainless Suppression Manifold',
    station: 'combustor',
    role: 'Floods Core Fire Zone on Cockpit Fire Handle Pull',
  });
  fireExtRing.rotation.y = Math.PI / 2;
  fireExtRing.position.x = 0.96;
  root.add(fireExtRing);

  const fireDetectRing = tagCad(
    new THREE.Mesh(new THREE.TorusGeometry(0.568, 0.0045, 8, 52), mats.ceramicInsulator),
    {
      cadName: 'Dual-Loop Pneumatic/Ceramic Fire Detection Sensor Ring',
      alloy: 'Inconel Sheathed Eutectic-Salt Ceramic Core',
      station: 'combustor',
      role: 'Triggers EICAS ENGINE FIRE Warning Above 315 C Zone Temp',
    },
  );
  fireDetectRing.rotation.y = Math.PI / 2;
  fireDetectRing.position.x = 1.04;
  root.add(fireDetectRing);

  // 7. 4x 7-Part CNC Spark Igniter Assemblies + Welded Outer Case & Liner Boss Collars + Fractal Plasma Arcs
  const sparkRig = createSparkPlasmaRig(mats);
  root.add(sparkRig.group);

  const ignBossParts: THREE.BufferGeometry[] = [];
  const ignAnglesDeg = [42, 138, 222, 318];
  const outerBossBase = new THREE.CylinderGeometry(0.018, 0.022, 0.034, 14);
  const linerFerruleBase = new THREE.CylinderGeometry(0.015, 0.017, 0.024, 14);
  for (const deg of ignAnglesDeg) {
    const rad = THREE.MathUtils.degToRad(deg);
    const ob = outerBossBase.clone();
    ob.rotateX(rad);
    ob.translate(0.84, Math.cos(rad) * 0.515, Math.sin(rad) * 0.515);
    ignBossParts.push(ob);

    const lf = linerFerruleBase.clone();
    lf.rotateX(rad);
    lf.translate(0.84, Math.cos(rad) * 0.422, Math.sin(rad) * 0.422);
    ignBossParts.push(lf);
  }
  outerBossBase.dispose();
  linerFerruleBase.dispose();
  const mergedIgnBosses = safeMergeGeometries(ignBossParts);
  for (const b of ignBossParts) b.dispose();
  if (mergedIgnBosses) {
    root.add(
      tagCad(new THREE.Mesh(mergedIgnBosses, mats.inconelHot), {
        cadName: '4 Welded Igniter Boss Collars & Floating Flame-Liner Ferrules',
        alloy: 'Inconel 718 Electron-Beam Welded Pressure Bosses',
        station: 'combustor',
        role: 'Pressure-Seals All 4 20kV Spark Igniters Through Outer Case & Liner',
      }),
    );
  }

  // 8. Pressurized Dual-Orifice Fuel Spray Cones (Pilot 45 deg + Main 72 deg)
  const fuelSprayRig = createFuelSprayRig();
  root.add(fuelSprayRig.group);

  // 9. Hardware Depth-Tested Conformal Continuous Core-to-Mixer Volumetric Fire (X = 0.71..2.48)
  const fireRig = createCombustorFireRig(noise3D);
  root.add(fireRig.mesh);

  return {
    root,
    fireRig,
    fuelSprayRig,
    sparkRig,
    dispose() {
      fireRig.dispose();
      fuelSprayRig.dispose();
      sparkRig.dispose();
    },
  };
}
