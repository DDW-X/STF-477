import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { createCombustorFireRig, type CombustorFireRig } from '../shaders/combustorFireShader';
import { createFuelSprayRig, type FuelSprayRig } from '../shaders/fuelSprayShader';
import { createSparkPlasmaRig, type SparkPlasmaRig } from '../effects/SparkPlasmaRig';
import {
  addCutawayShell,
  createBoltedFlangeRing,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';

export interface CombustorModule {
  root: THREE.Group;
  fireRig: CombustorFireRig;
  fuelSprayRig: FuelSprayRig;
  sparkRig: SparkPlasmaRig;
  dispose: () => void;
}

/**
 * Stations 3.0-4.0:
 * - Outer Pressure Plenum & Inner Diffuser Cone (Cutaway Pairs)
 * - 5-Louver YSZ TBC Ceramic Annular Flame Liner (inner radius 0.406, strictly outside volumetric fire R=0.402!)
 * - 24 INSTANCED Multi-Part Dual-Orifice Airspray Fuel Atomizers (Pilot + Main + Dual Counter-Rotating Swirlers + Heat Shroud)
 * - Dual High-Pressure Fuel Manifolds (Pilot + Main) + Fuel Flow Distributor Valve + 24 Curved J-Tubes with Fuel Flow X-Ray Pulse
 * - 4x 7-Part CNC 20,000V Spark Igniters + Zero-Allocation Fractal Plasma Arcs
 * - BackSide Analytical Depth-Occluded Continuous Core-to-Mixer Volumetric Fire (X = 0.71..2.48)
 * - Staged Pressurized Kerosene Spray Cones (45 deg Pilot + 72 deg Main + Pre-Ignition Mist)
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

  // 2. 5-Louver YSZ Thermal Barrier Coated (TBC) Outer Flame Liner
  // Inner wall sits cleanly at R = 0.406 so volumetric fire (R = 0.285..0.402) renders with ZERO wall burial!
  const outerLinerProfile: Array<[number, number]> = [
    [0.71, 0.406],
    [0.82, 0.412],
    [0.82, 0.406],
    [0.94, 0.412],
    [0.94, 0.406],
    [1.06, 0.412],
    [1.18, 0.416],
    [1.18, 0.432],
    [0.71, 0.422],
  ];
  addCutawayShell(
    root,
    outerLinerProfile,
    mats.flameLinerTbc,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: '5-Louver TBC Outer Annular Flame Liner',
      alloy: 'Hastelloy X + YSZ Ceramic Thermal Barrier',
      station: 'combustor',
      role: 'Film-Cooled Primary & Dilution Combustion Chamber',
    },
    56,
  );

  // Inner Annular Flame Liner (outer surface at R = 0.280, strictly inside fire inner bound R = 0.285)
  const innerLinerProfile: Array<[number, number]> = [
    [0.71, 0.264],
    [1.18, 0.264],
    [1.18, 0.280],
    [0.71, 0.280],
  ];
  addCutawayShell(
    root,
    innerLinerProfile,
    mats.flameLinerTbc,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'TBC Inner Annular Flame Liner',
      alloy: 'Hastelloy X + Effusion Cooling Holes',
      station: 'combustor',
      role: 'Shields N2 Drum Shaft from 2000K Plasma',
    },
    48,
  );

  // Rear Combustor-to-HPT Structural Bolted Flange
  root.add(
    createBoltedFlangeRing(
      1.19,
      0.47,
      0.525,
      32,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Combustor-to-HPT Case Flange',
        alloy: 'Inconel 718 High-Temp Flange',
        station: 'combustor',
        role: 'Hot-Section Structural Joint',
      },
      0.68,
    ),
  );

  // 3. Dual High-Pressure Fuel Manifolds (Pilot + Main) + Fuel Flow Distributor Valve
  const pilotManifold = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.556, 0.011, 10, 48), mats.fuelManifoldMat), {
    cadName: 'Primary Pilot Fuel Manifold (65 Bar)',
    alloy: 'AMS 5561 Braided Inconel 625',
    station: 'combustor',
    role: 'Feeds 24 Pilot Atomizer Orifices (Idle-to-TOGA)',
  });
  pilotManifold.rotation.y = Math.PI / 2;
  pilotManifold.position.x = 0.69;
  root.add(pilotManifold);

  const mainManifold = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.562, 0.013, 10, 48), mats.fuelTubeXrayMat), {
    cadName: 'Secondary Main Staged Fuel Manifold',
    alloy: 'Inconel 625 High-Flow Ring',
    station: 'combustor',
    role: 'Stages Open Above 35% Throttle for Max Power',
  });
  mainManifold.rotation.y = Math.PI / 2;
  mainManifold.position.x = 0.73;
  root.add(mainManifold);

  // Fuel Flow Divider / Distributor Valve mounted at bottom of combustor case
  const distributor = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.11, 16), mats.fuelManifoldMat), {
    cadName: 'Pressurized Fuel Flow Distributor Valve',
    alloy: 'CNC Stainless 17-4PH Metering Block',
    station: 'combustor',
    role: 'Balances Pilot & Secondary Main Pressures Across 24 Nozzles',
  });
  distributor.position.set(0.71, -0.575, 0.12);
  distributor.rotation.z = Math.PI / 2;
  root.add(distributor);

  // 4. 24 INSTANCED Multi-Part Dual-Orifice Airspray Fuel Atomizers (zero draw-call bloat!)
  const nozzleCount = 24;
  const stemGeo = new THREE.CylinderGeometry(0.0085, 0.010, 0.215, 10);
  const shroudGeo = new THREE.CylinderGeometry(0.025, 0.022, 0.036, 14, 1, true);
  shroudGeo.rotateZ(Math.PI / 2);
  const swirlerGeo = new THREE.TorusGeometry(0.017, 0.0042, 6, 12);
  swirlerGeo.rotateY(Math.PI / 2);
  const tipGeo = new THREE.ConeGeometry(0.011, 0.024, 12);
  tipGeo.rotateZ(-Math.PI / 2);
  const bossGeo = new THREE.CylinderGeometry(0.019, 0.021, 0.024, 6);

  const stemInst = tagCad(new THREE.InstancedMesh(stemGeo, mats.fuelTubeXrayMat, nozzleCount), {
    cadName: '24 Dual-Passage Fuel Injector J-Tubes',
    alloy: 'Inconel 625 Heat-Shielded Fuel Stem',
    station: 'combustor',
    role: 'Delivers Pilot & Main Jet-A1 to Dome Swirl Cups',
  });
  const shroudInst = tagCad(new THREE.InstancedMesh(shroudGeo, mats.inconelHot, nozzleCount), {
    cadName: '24 Counter-Rotating Airspray Swirl Cups',
    alloy: 'Haynes 188 Heat-Resistant Shroud',
    station: 'combustor',
    role: 'Shears Pressurized Kerosene into 20-Micron Droplets',
  });
  const swirlerInst = new THREE.InstancedMesh(swirlerGeo, mats.alPolished, nozzleCount);
  const tipInst = new THREE.InstancedMesh(tipGeo, mats.fuelManifoldMat, nozzleCount);
  const bossInst = new THREE.InstancedMesh(bossGeo, mats.alMachined, nozzleCount);

  const d = new THREE.Object3D();
  for (let i = 0; i < nozzleCount; i++) {
    const a = (i / nozzleCount) * Math.PI * 2;
    const cy = Math.cos(a);
    const cz = Math.sin(a);

    // Outer mounting hex boss on pressure plenum
    d.position.set(0.71, cy * 0.528, cz * 0.528);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    bossInst.setMatrixAt(i, d.matrix);

    // Radial J-tube fuel stem from outer manifold inward to dome center R=0.344
    d.position.set(0.715, cy * 0.445, cz * 0.445);
    d.rotation.set(a, 0, -0.14);
    d.updateMatrix();
    stemInst.setMatrixAt(i, d.matrix);

    // Counter-rotating swirl cup shroud & dual-orifice atomizer tip facing +X at X=0.742
    d.position.set(0.744, cy * 0.344, cz * 0.344);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    shroudInst.setMatrixAt(i, d.matrix);
    swirlerInst.setMatrixAt(i, d.matrix);

    d.position.set(0.742, cy * 0.344, cz * 0.344);
    d.updateMatrix();
    tipInst.setMatrixAt(i, d.matrix);
  }
  stemInst.instanceMatrix.needsUpdate = true;
  shroudInst.instanceMatrix.needsUpdate = true;
  swirlerInst.instanceMatrix.needsUpdate = true;
  tipInst.instanceMatrix.needsUpdate = true;
  bossInst.instanceMatrix.needsUpdate = true;
  root.add(bossInst, stemInst, shroudInst, swirlerInst, tipInst);

  // 5. 24 Cooling Dilution Air Grommets along Outer Liner at X = 0.94
  const gromGeo = new THREE.TorusGeometry(0.015, 0.0038, 6, 12);
  const gromInst = new THREE.InstancedMesh(gromGeo, mats.alPolished, nozzleCount);
  for (let i = 0; i < nozzleCount; i++) {
    const a = (i / nozzleCount) * Math.PI * 2 + Math.PI / nozzleCount;
    d.position.set(0.94, Math.cos(a) * 0.418, Math.sin(a) * 0.418);
    d.rotation.set(a + Math.PI / 2, 0, 0);
    d.updateMatrix();
    gromInst.setMatrixAt(i, d.matrix);
  }
  gromInst.instanceMatrix.needsUpdate = true;
  root.add(gromInst);

  // 6. 4x 7-Part CNC Spark Igniter Assemblies + Zero-Allocation Fractal Plasma Arcs
  const sparkRig = createSparkPlasmaRig(mats);
  root.add(sparkRig.group);

  // 7. Pressurized Dual-Orifice Fuel Spray Cones (Pilot 45 deg + Main 72 deg)
  const fuelSprayRig = createFuelSprayRig();
  root.add(fuelSprayRig.group);

  // 8. BackSide Depth-Occluded Continuous Core-to-HPT-to-LPT-to-Mixer Volumetric Fire (X = 0.71..2.48)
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
