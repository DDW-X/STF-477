import * as THREE from 'three';
import { IGB_APEX_X, Z_IGB_N2 } from '../config/constants';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { createConicalBevelGear, tagCad } from './cadPrimitives';

export interface ShaftsBearingsModule {
  root: THREE.Group;
  n1ShaftGroup: THREE.Group;
  n2ShaftGroup: THREE.Group;
  bearingCages: Array<{ cage: THREE.Object3D; ratio: number; spool: 'n1' | 'n2' }>;
}

/**
 * Coaxial Twin-Spool Shafts & 6 Windowed Bronze Epicyclic Bearing Assemblies:
 * - Solid Inner N1 LP Shaft (Fan + LPC <-> 5-Stage LPT)
 * - Hollow Outer N2 HP Drum Shaft (10-Stage HPC <-> 2-Stage HPT)
 * - Axial Balance Piston, Phonic Speed Wheel + Magnetic Pickups, IGB Bevel Gear
 * - 6 Windowed Bronze Cage Ball/Roller Bearings with Oil-Jet Nozzles, Carbon Seal & Squeeze-Film Damper
 */
export function buildShaftsBearings(mats: EngineMaterialLibrary): ShaftsBearingsModule {
  const root = new THREE.Group();
  root.name = 'Module_ShaftsBearings';

  // 1. Inner Coaxial N1 Shaft (Fan -1.26 to LPT +2.06)
  const n1ShaftGroup = new THREE.Group();
  n1ShaftGroup.name = 'CoaxialShaft_N1';
  const n1Geo = new THREE.CylinderGeometry(0.068, 0.068, 3.42, 24);
  n1Geo.rotateZ(Math.PI / 2);
  n1Geo.translate(0.38, 0, 0);
  n1ShaftGroup.add(
    tagCad(new THREE.Mesh(n1Geo, mats.steelShaft), {
      cadName: 'Inner Coaxial LP Shaft (N1 Spool)',
      alloy: 'Maraging 300 Ultra-High-Strength Steel',
      station: 'agb',
      role: 'Transmits 75,000 SHP from 5-Stage LPT to Fan/LPC',
    }),
  );

  // Splined Fan Coupling Hub on N1
  const splineGeo = new THREE.CylinderGeometry(0.095, 0.088, 0.22, 18);
  splineGeo.rotateZ(Math.PI / 2);
  splineGeo.translate(-1.08, 0, 0);
  n1ShaftGroup.add(new THREE.Mesh(splineGeo, mats.hardenedGear));

  // 2. Outer Hollow Coaxial N2 Drum Shaft (Intercase -0.40 to HPT +1.44)
  const n2ShaftGroup = new THREE.Group();
  n2ShaftGroup.name = 'CoaxialShaft_N2';
  const n2Geo = new THREE.CylinderGeometry(0.148, 0.148, 1.84, 28, 1, true);
  n2Geo.rotateZ(Math.PI / 2);
  n2Geo.translate(0.52, 0, 0);
  n2ShaftGroup.add(
    tagCad(new THREE.Mesh(n2Geo, mats.inconelHot), {
      cadName: 'Hollow Outer HP Drum Shaft (N2 Spool)',
      alloy: 'Inconel 718 Forged Torque Tube',
      station: 'compressor',
      role: 'Couples 2-Stage HPT to 10-Stage HPC (11,800 RPM)',
    }),
  );

  // Axial Balance Piston Labyrinth Drum
  const balPiston = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.08, 32), mats.steelShaft), {
    cadName: 'N2 Axial Thrust Balance Piston',
    alloy: 'Inconel 718 Labyrinth Seal Drum',
    station: 'compressor',
    role: 'Offsets Forward HPC Aerodynamic Thrust Load',
  });
  balPiston.rotation.z = Math.PI / 2;
  balPiston.position.x = 0.72;
  n2ShaftGroup.add(balPiston);

  // Phonic Tachometer Speed Wheel (36 teeth) on N2
  const phonicWheel = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.024, 36), mats.hardenedGear), {
    cadName: 'N2 Phonic Speed Wheel',
    alloy: '4340 Ferromagnetic Steel',
    station: 'agb',
    role: 'Generates 36-Pulse/Rev Tachometer Signal for FADEC',
  });
  phonicWheel.rotation.z = Math.PI / 2;
  phonicWheel.position.x = -0.26;
  n2ShaftGroup.add(phonicWheel);

  // Internal Gearbox (IGB) Conical Bevel Drive Gear mounted on N2 at IGB_APEX_X (-0.36)
  const igbGear = createConicalBevelGear(Z_IGB_N2, 0.165, 0.048, mats.hardenedGear, {
    cadName: 'IGB Spiral Bevel Drive Gear (26T)',
    alloy: 'AMS 6265 Carburized Gear Steel',
    station: 'agb',
    role: 'Extracts N2 Power to Radial Tower Drive Shaft',
  });
  igbGear.rotation.z = -Math.PI / 2;
  igbGear.position.x = IGB_APEX_X;
  n2ShaftGroup.add(igbGear);

  root.add(n1ShaftGroup, n2ShaftGroup);

  // 3. 6 Windowed Bronze Epicyclic Bearing Assemblies (Ball Thrust + Cylindrical Roller)
  const bearingSpecs: Array<{
    name: string;
    x: number;
    rInner: number;
    rOuter: number;
    balls: number;
    spool: 'n1' | 'n2';
    isBall: boolean;
  }> = [
    { name: '#1 Fan Roller Bearing', x: -1.04, rInner: 0.078, rOuter: 0.132, balls: 14, spool: 'n1', isBall: false },
    { name: '#2 LP Thrust Ball Bearing', x: -0.50, rInner: 0.078, rOuter: 0.138, balls: 14, spool: 'n1', isBall: true },
    { name: '#3 HP Front Ball Bearing', x: -0.32, rInner: 0.152, rOuter: 0.206, balls: 18, spool: 'n2', isBall: true },
    { name: '#4 Inter-Shaft Roller Bearing', x: 1.12, rInner: 0.074, rOuter: 0.136, balls: 14, spool: 'n2', isBall: false },
    { name: '#5 HPT Aft Roller Bearing', x: 1.44, rInner: 0.152, rOuter: 0.212, balls: 18, spool: 'n2', isBall: false },
    { name: '#6 LPT Rear Roller Bearing', x: 2.12, rInner: 0.076, rOuter: 0.134, balls: 14, spool: 'n1', isBall: false },
  ];

  const bearingCages: Array<{ cage: THREE.Object3D; ratio: number; spool: 'n1' | 'n2' }> = [];

  for (const b of bearingSpecs) {
    const bGrp = new THREE.Group();
    bGrp.position.x = b.x;

    // Outer race + squeeze-film oil damper ring
    const outerRace = tagCad(new THREE.Mesh(new THREE.TorusGeometry(b.rOuter, 0.011, 10, 32), mats.steelShaft), {
      cadName: `${b.name} (Outer Race + Squeeze-Film Damper)`,
      alloy: 'M50 NiL Vacuum-Melted Bearing Steel',
      station: 'agb',
      role: 'Supports Rotor Shaft with Damped Oil Film',
    });
    outerRace.rotation.y = Math.PI / 2;
    bGrp.add(outerRace);

    const innerRace = new THREE.Mesh(new THREE.TorusGeometry(b.rInner, 0.009, 10, 32), mats.steelShaft);
    innerRace.rotation.y = Math.PI / 2;
    bGrp.add(innerRace);

    // Epicyclic Rotating Bronze Cage + Balls / Rollers (rotates at ~0.44x shaft speed)
    const cage = new THREE.Group();
    const rPitch = (b.rInner + b.rOuter) * 0.5;
    const elemR = (b.rOuter - b.rInner) * 0.34;
    const cageRing = new THREE.Mesh(new THREE.TorusGeometry(rPitch, elemR * 0.42, 8, 28), mats.bronzeCage);
    cageRing.rotation.y = Math.PI / 2;
    cage.add(cageRing);

    const elemGeo = b.isBall
      ? new THREE.SphereGeometry(elemR, 10, 10)
      : new THREE.CylinderGeometry(elemR * 0.88, elemR * 0.88, 0.032, 10).rotateZ(Math.PI / 2);
    const elemInst = new THREE.InstancedMesh(elemGeo, mats.alPolished, b.balls);
    const d = new THREE.Object3D();
    for (let i = 0; i < b.balls; i++) {
      const a = (i / b.balls) * Math.PI * 2;
      d.position.set(0, Math.cos(a) * rPitch, Math.sin(a) * rPitch);
      d.rotation.set(a, 0, 0);
      d.updateMatrix();
      elemInst.setMatrixAt(i, d.matrix);
    }
    elemInst.instanceMatrix.needsUpdate = true;
    cage.add(elemInst);
    bGrp.add(cage);

    // Directed lubrication oil-jet nozzle aimed at pitch circle
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.045, 8), mats.oilLineGold);
    jet.position.set(-0.025, rPitch, 0.02);
    jet.rotation.z = -0.6;
    bGrp.add(jet);

    root.add(bGrp);
    bearingCages.push({ cage, ratio: 0.44, spool: b.spool });
  }

  // Carbon Face Seal + Magnetic Phonic Pickup
  const pickup = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8), mats.ignLeadOrange), {
    cadName: 'N2 Magnetic Speed Pickup Sensor',
    alloy: 'Inconel / Variable-Reluctance Coil',
    station: 'agb',
    role: 'Reads N2 Phonic Wheel RPM for FADEC',
  });
  pickup.position.set(-0.26, -0.22, 0.04);
  root.add(pickup);

  return { root, n1ShaftGroup, n2ShaftGroup, bearingCages };
}
