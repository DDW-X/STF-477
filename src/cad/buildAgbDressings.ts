import * as THREE from 'three';
import { IGB_APEX_X, Z_IGB_TOWER, Z_TGB_AGB, Z_TGB_TOWER } from '../config/constants';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  createConicalBevelGear,
  createInvoluteSpurGear,
  createRoutedPipe,
  tagCad,
} from './cadPrimitives';

export interface AgbDressingsModule {
  root: THREE.Group;
  towerShaftGroup: THREE.Group;
  agbGears: Array<{ mesh: THREE.Object3D; ratioToAgb1: number }>;
  updateKinematics: (n2Angle: number, ratioTowerToN2: number, ratioAgb1ToN2: number) => void;
}

/**
 * External Accessory Gearbox (AGB), Radial Tower Drive & Core Dressings:
 * - Vertical Radial Tower Shaft + Upper IGB Bevel Pinion + Lower TGB Bevel Pair
 * - Crescent Sand-Cast Magnesium AGB Housing (Cut-Open Inspection Window)
 * - 6-Gear Exact Metric m=4.4mm Involute Spur Gear Train with Weight-Relief Lightening Holes
 * - All 6 Accessory Units: ATS (Logarithmic Scroll Volute), HMU, Finned IDG, Lube/Scavenge Pump, EDP, Centrifugal Deoiler
 * - Oil Tank with Amber Sight-Glass Fluid, Spin-On Filter, Finned FOHE, 3 Bayonet Magnetic Chip Detectors (MCDs)
 * - Pressurized Fuel Feed & Braided Oil Lines
 */
export function buildAgbDressings(mats: EngineMaterialLibrary): AgbDressingsModule {
  const root = new THREE.Group();
  root.name = 'Module_AgbDressings';

  // 1. Radial Tower Shaft (connects N2 IGB at y=0 to lower AGB TGB at y=-0.88)
  const towerShaftGroup = new THREE.Group();
  towerShaftGroup.position.set(IGB_APEX_X, 0, 0);

  const shaftCyl = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.84, 14), mats.steelShaft), {
    cadName: 'Radial Accessory Tower Drive Shaft',
    alloy: '4340 High-Torque Hollow Steel Shaft',
    station: 'agb',
    role: 'Transmits N2 Core Torque Down to Accessory Gearbox',
  });
  shaftCyl.position.y = -0.44;
  towerShaftGroup.add(shaftCyl);

  const igbPinion = createConicalBevelGear(Z_IGB_TOWER, 0.064, 0.036, mats.hardenedGear, {
    cadName: 'IGB Radial Tower Bevel Pinion (18T)',
    alloy: 'AMS 6265 Carburized Gear Steel',
    station: 'agb',
    role: 'Meshes 90-Deg with N2 Shaft IGB Gear',
  });
  igbPinion.position.y = -0.145;
  towerShaftGroup.add(igbPinion);

  const tgbPinion = createConicalBevelGear(Z_TGB_TOWER, 0.058, 0.034, mats.hardenedGear, {
    cadName: 'TGB Lower Bevel Pinion (16T)',
    alloy: 'AMS 6265 Carburized Gear Steel',
    station: 'agb',
    role: 'Drives Transfer Gearbox Input Gear',
  });
  tgbPinion.rotation.x = Math.PI;
  tgbPinion.position.y = -0.84;
  towerShaftGroup.add(tgbPinion);
  root.add(towerShaftGroup);

  // Protective Tower Drive Shroud Tube
  const towerHousing = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.62, 14, 1, true), mats.tiIntercase), {
    cadName: 'Radial Drive Strut & Oil Return Shroud',
    alloy: 'Ti-6Al-4V Cast Tunnel',
    station: 'agb',
    role: 'Encloses Tower Drive Shaft Through Lower Strut',
  });
  towerHousing.position.set(IGB_APEX_X, -0.48, 0);
  root.add(towerHousing);

  // 2. Crescent Sand-Cast Magnesium Accessory Gearbox (AGB) Housing
  const agbCenterY = -0.90;
  const agbCenterX = -0.58;
  const housing = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.92), mats.mgGearbox), {
    cadName: 'Crescent Sand-Cast Magnesium AGB Housing',
    alloy: 'ZE41A-T5 Magnesium Aerospace Casting',
    station: 'agb',
    role: 'Houses 6-Gear Spur Train & All 6 Engine Accessories',
  });
  housing.position.set(agbCenterX, agbCenterY, 0);
  root.add(housing);

  // 3. Exact Metric m=4.4mm 6-Gear Involute Spur Gear Train (exposed on front face X = -0.445)
  const moduleM = 0.0044;
  const gearSpecs = [
    { name: 'AGB #1 Input Transfer Gear (22T)', teeth: Z_TGB_AGB, y: agbCenterY, z: 0.0, ratio: 1.0 },
    { name: 'AGB #2 HMU Fuel Drive Gear (28T)', teeth: 28, y: agbCenterY - 0.012, z: 0.112, ratio: -Z_TGB_AGB / 28 },
    { name: 'AGB #3 IDG Generator Gear (32T)', teeth: 32, y: agbCenterY + 0.024, z: 0.246, ratio: Z_TGB_AGB / 32 },
    { name: 'AGB #4 Air Turbine Starter Gear (30T)', teeth: 30, y: agbCenterY - 0.012, z: -0.116, ratio: -Z_TGB_AGB / 30 },
    { name: 'AGB #5 Lube/Scavenge Pump Gear (24T)', teeth: 24, y: agbCenterY + 0.020, z: -0.236, ratio: Z_TGB_AGB / 24 },
    { name: 'AGB #6 EDP Hydraulic / Deoiler Gear (26T)', teeth: 26, y: agbCenterY + 0.052, z: -0.346, ratio: -Z_TGB_AGB / 26 },
  ];

  const agbGears: Array<{ mesh: THREE.Object3D; ratioToAgb1: number }> = [];
  for (const g of gearSpecs) {
    const mesh = createInvoluteSpurGear(
      g.teeth,
      moduleM,
      0.028,
      0.014,
      mats.hardenedGear,
      {
        cadName: g.name,
        alloy: 'AMS 6265 Case-Hardened Spur Gear (m=4.4mm)',
        station: 'agb',
        role: 'Precision Involute Accessory Drive Train',
      },
      6,
    );
    mesh.position.set(agbCenterX + 0.142, g.y, g.z);
    root.add(mesh);
    agbGears.push({ mesh, ratioToAgb1: g.ratio });
  }

  // 4. All 6 Engine Accessory Units Mounted on Aft/Fwd AGB Pads
  // Unit 1: Pneumatic Air Turbine Starter (ATS) with Logarithmic Scroll Volute
  const atsGroup = new THREE.Group();
  atsGroup.position.set(agbCenterX - 0.19, agbCenterY - 0.02, -0.14);
  const atsScroll = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.032, 12, 24), mats.alMachined), {
    cadName: 'Pneumatic Air Turbine Starter (ATS) Scroll Volute',
    alloy: '356-T6 Cast Aluminum Logarithmic Volute',
    station: 'agb',
    role: 'Spins N2 Spool to 25% RPM During Auto-Start / Dry Motor',
  });
  atsScroll.rotation.y = Math.PI / 2;
  const atsBody = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.14, 16), mats.agbUnitDark);
  atsBody.rotation.z = Math.PI / 2;
  atsBody.position.x = 0.05;
  atsGroup.add(atsScroll, atsBody);
  root.add(atsGroup);

  // Unit 2: Hydro-Mechanical Fuel Metering Unit (HMU)
  const hmu = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.12), mats.agbUnitDark), {
    cadName: 'Hydro-Mechanical Unit (HMU) High-Pressure Fuel Pump',
    alloy: 'Anodized Al / 17-4PH Metering Valve Body',
    station: 'agb',
    role: 'Pressurizes Jet-A1 up to 65 Bar Under FADEC Command',
  });
  hmu.position.set(agbCenterX - 0.20, agbCenterY - 0.02, 0.12);
  root.add(hmu);

  // Unit 3: Finned Integrated Drive Generator (IDG — 120 kVA)
  const idgGrp = new THREE.Group();
  idgGrp.position.set(agbCenterX - 0.22, agbCenterY + 0.03, 0.28);
  const idgBody = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.22, 18), mats.agbUnitDark), {
    cadName: '120 kVA Finned Integrated Drive Generator (IDG)',
    alloy: 'Oil-Cooled Cast Magnesium Housing',
    station: 'agb',
    role: 'Generates Constant-Frequency 400 Hz Aircraft Power',
  });
  idgBody.rotation.z = Math.PI / 2;
  idgGrp.add(idgBody);
  for (let f = -3; f <= 3; f++) {
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.008, 18), mats.alMachined);
    fin.rotation.z = Math.PI / 2;
    fin.position.x = f * 0.024;
    idgGrp.add(fin);
  }
  root.add(idgGrp);

  // Unit 4: Lube & Scavenge Oil Pump + 3 Bayonet Magnetic Chip Detectors (MCDs)
  const lubePump = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.16, 14), mats.oilLineGold), {
    cadName: '6-Element Lube & Scavenge Gear Pump',
    alloy: 'CNC 7075-T6 / Hardened Steel Gerotor',
    station: 'agb',
    role: 'Pressurizes 65 PSI Oil to All 6 Bearing Sumps',
  });
  lubePump.rotation.z = Math.PI / 2;
  lubePump.position.set(agbCenterX - 0.19, agbCenterY + 0.01, -0.25);
  root.add(lubePump);

  for (let m = 0; m < 3; m++) {
    const mcd = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.044, 8), mats.ignLeadOrange), {
      cadName: `Bayonet Magnetic Chip Detector (MCD) #${m + 1}`,
      alloy: 'AlNiCo Magnet / Quick-Release Bayonet Cap',
      station: 'agb',
      role: 'Captures Ferrous Bearing Debris for Health Monitoring',
    });
    mcd.position.set(agbCenterX - 0.12 + m * 0.06, agbCenterY - 0.135, -0.22);
    root.add(mcd);
  }

  // Unit 5: Engine-Driven Hydraulic Pump (EDP — 3000 PSI) + Unit 6: Centrifugal Deoiler
  const edp = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.05, 0.15, 14), mats.alMachined), {
    cadName: '3,000 PSI Engine-Driven Hydraulic Pump (EDP)',
    alloy: 'Titanium Swashplate Axial-Piston Pump',
    station: 'agb',
    role: 'Powers Aircraft Flight Controls & Landing Gear',
  });
  edp.rotation.z = Math.PI / 2;
  edp.position.set(agbCenterX - 0.18, agbCenterY + 0.05, -0.37);
  root.add(edp);

  const deoiler = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.12, 14), mats.tiCasing), {
    cadName: 'Centrifugal Air/Oil Mist Deoiler',
    alloy: 'Cast Aluminum Vortex Separator',
    station: 'agb',
    role: 'Recovers Bearing Sump Oil Mist Before Breather Vent',
  });
  deoiler.rotation.z = Math.PI / 2;
  deoiler.position.set(agbCenterX + 0.18, agbCenterY + 0.04, -0.35);
  root.add(deoiler);

  // 5. Oil Tank with Translucent Amber Sight-Glass, Spin-On Filter & Finned FOHE
  const oilTank = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.088, 0.24, 20), mats.alMachined), {
    cadName: '24-Quart Pressurized Oil Reservoir Tank',
    alloy: 'Welded 6061-T6 Aluminum Tank',
    station: 'agb',
    role: 'Stores MIL-PRF-23699 Synthetic Turbine Oil',
  });
  oilTank.position.set(-0.92, -0.78, 0.44);
  root.add(oilTank);

  const sightGlass = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 12), mats.oilAmberGlass), {
    cadName: 'Oil Reservoir Amber Sight-Glass Gauge',
    alloy: 'Borosilicate Sight Tube (Amber Synthetic Oil)',
    station: 'agb',
    role: 'Visual Ground-Crew Oil Quantity Inspection',
  });
  sightGlass.position.set(-0.92, -0.78, 0.538);
  root.add(sightGlass);

  const fohe = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.095, 0.11), mats.oilLineGold), {
    cadName: 'Finned Fuel-Oil Heat Exchanger (FOHE)',
    alloy: 'Brazed Aluminum Plate-Fin Heat Exchanger',
    station: 'agb',
    role: 'Cools Hot Bearing Oil While Pre-Heating Cold Jet-A1 Fuel',
  });
  fohe.position.set(-0.24, -0.82, 0.34);
  root.add(fohe);

  const spinFilter = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.10, 14), mats.agbUnitDark), {
    cadName: '10-Micron Spin-On Fuel/Oil Filter Bowl',
    alloy: 'Anodized Aluminum Filter Housing',
    station: 'agb',
    role: 'Traps Particulate Contamination Ahead of HMU',
  });
  spinFilter.position.set(-0.46, -0.96, 0.26);
  root.add(spinFilter);

  // 6. Pressurized Fuel Feed Line (HMU -> FOHE -> Combustor Fuel Distributor Valve) with X-Ray Pulse Material!
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(agbCenterX - 0.14, agbCenterY + 0.03, 0.14),
        new THREE.Vector3(-0.24, -0.82, 0.32),
        new THREE.Vector3(0.22, -0.68, 0.26),
        new THREE.Vector3(0.71, -0.575, 0.12),
      ],
      0.014,
      mats.fuelTubeXrayMat,
      mats.alMachined,
      {
        cadName: 'High-Pressure Main Fuel Feed Line (HMU -> Distributor)',
        alloy: 'AMS 5561 Stainless Tube (Fuel Flow X-Ray Ready)',
        station: 'combustor',
        role: 'Delivers Metered 65-Bar Jet-A1 to Dual Manifolds',
      },
      { clampsAtU: [0.22, 0.52, 0.80] },
    ),
  );

  // Braided Oil Supply & Scavenge Bus
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(-0.88, -0.82, 0.38),
        new THREE.Vector3(-0.62, -0.88, -0.22),
        new THREE.Vector3(-0.36, -0.58, -0.14),
        new THREE.Vector3(-0.34, -0.24, -0.06),
      ],
      0.012,
      mats.braidedHose,
      mats.oilLineGold,
      {
        cadName: 'Braided Stainless Bearing Sump Oil Feed Line',
        alloy: 'PTFE-Lined 304SS Braided Flex Hose',
        station: 'agb',
        role: 'Supplies Filtered Pressure Oil to Core Bearing Sumps',
      },
      { clampsAtU: [0.3, 0.65] },
    ),
  );

  return {
    root,
    towerShaftGroup,
    agbGears,
    updateKinematics(n2Angle: number, ratioTowerToN2: number, ratioAgb1ToN2: number) {
      towerShaftGroup.rotation.y = n2Angle * ratioTowerToN2;
      const agb1Angle = n2Angle * ratioAgb1ToN2;
      for (let i = 0; i < agbGears.length; i++) {
        agbGears[i].mesh.rotation.x = agb1Angle * agbGears[i].ratioToAgb1;
      }
    },
  };
}
