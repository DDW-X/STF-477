import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  createBladeRingInstanced,
  createBoltedFlangeRing,
  createParametricAirfoilGeo,
  createRoutedPipe,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';

export interface FanInletModule {
  root: THREE.Group;
  fanRotorGroup: THREE.Group;
  surgeFlashMesh: THREE.Mesh;
}

/**
 * Stations 0-2.3:
 * - NACA-1 Al-Li Polished Inlet Lip + Hollow TAI Piccolo Tube + Insulated Flank Duct + PRSOV
 * - Acoustic Honeycomb Liner + T12/P0 Instrumentation Probes
 * - Spinner Cone with Aviation Rotation Spiral & Machined Nose Bolts
 * - 24 Compound-Swept Wide-Chord 2x2 Twill CFRP CDA Fan Blades (Ti Leading Edge + Root Platforms + Acoustic Dampers)
 * - 44 Outlet Guide Vanes (OGVs) & Core Flow Splitter
 * - Kevlar-wrapped Titanium Fan Case, Gusseted Stiffener Ribs, NASA Data Plate, FADEC EEC, Twin 20,000V Exciters
 */
export function buildFanInlet(mats: EngineMaterialLibrary, cutawayRegistry: CutawayPair[]): FanInletModule {
  const root = new THREE.Group();
  root.name = 'Module_FanInlet';

  // 1. NACA-1 Inlet Lip & Fan Containment Case (Cutaway Pair)
  const inletProfile: Array<[number, number]> = [
    [-2.32, 0.945],
    [-2.24, 0.928],
    [-1.92, 0.938],
    [-1.45, 0.955],
    [-0.95, 0.968],
    [-0.45, 0.985],
    [-0.45, 1.035],
    [-0.95, 1.032],
    [-1.45, 1.045],
    [-1.92, 1.028],
    [-2.28, 0.995],
    [-2.35, 0.965],
  ];
  addCutawayShell(
    root,
    inletProfile,
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Kevlar/Titanium Fan Containment Case',
      alloy: 'Ti-6Al-4V / Kevlar 49 Wrap',
      station: 'fan',
      role: 'Blade-Off Containment & Bypass Shroud',
    },
    64,
    true,
  );

  // Polished NACA-1 Thermal Anti-Ice Leading Lip Ring
  const lipProfile: Array<[number, number]> = [
    [-2.36, 0.955],
    [-2.32, 0.930],
    [-2.14, 0.928],
    [-2.14, 1.015],
    [-2.32, 0.995],
    [-2.36, 0.968],
  ];
  addCutawayShell(
    root,
    lipProfile,
    mats.alPolished,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'NACA-1 Heated Inlet Lip',
      alloy: '2099 Al-Li Polished Alloy',
      station: 'fan',
      role: 'Laminar Lip & Thermal Anti-Ice Surface',
    },
    64,
  );

  // Perforated Acoustic Honeycomb Liner inside inlet barrel
  const linerProfile: Array<[number, number]> = [
    [-2.12, 0.926],
    [-1.56, 0.936],
    [-1.56, 0.948],
    [-2.12, 0.942],
  ];
  addCutawayShell(
    root,
    linerProfile,
    mats.acousticLiner,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Perforated Acoustic Honeycomb Liner',
      alloy: 'CFRP / Nomex Helmholtz Core',
      station: 'fan',
      role: 'Fan Blade-Pass Tone Attenuation',
    },
    56,
  );

  // Hollow TAI Piccolo Ring + Flank Bleed Duct + PRSOV Valve
  const piccolo = tagCad(new THREE.Mesh(new THREE.TorusGeometry(0.962, 0.017, 10, 48), mats.bleedDuctSilver), {
    cadName: 'TAI Piccolo Anti-Ice Tube',
    alloy: 'Inconel 625 Perforated Ring',
    station: 'fan',
    role: 'Hot HPC Bleed Ice Protection',
  });
  piccolo.rotation.y = Math.PI / 2;
  piccolo.position.x = -2.23;
  root.add(piccolo);

  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(-0.15, -0.52, -0.35),
        new THREE.Vector3(-0.92, -0.82, -0.68),
        new THREE.Vector3(-1.68, -0.88, -0.62),
        new THREE.Vector3(-2.22, -0.78, -0.56),
      ],
      0.022,
      mats.bleedDuctSilver,
      mats.alMachined,
      {
        cadName: 'TAI Insulated Bleed Duct & PRSOV',
        alloy: 'Ti-6Al-4V / Inconel Bellows',
        station: 'fan',
        role: 'Pressure-Regulating Shut-Off Anti-Ice Feed',
      },
      { bellowsAtU: [0.28, 0.72], clampsAtU: [0.15, 0.5, 0.85] },
    ),
  );

  // Structural Fan Case Containment Flanges & Torque-Stripe Bolts
  root.add(
    createBoltedFlangeRing(
      -1.45,
      1.03,
      1.078,
      36,
      mats.tiCasing,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Fan Case Forward Containment Flange',
        alloy: 'Ti-6Al-4V Forged Ring',
        station: 'fan',
        role: 'High-Energy Containment Stiffener',
      },
      0.68,
    ),
  );
  root.add(
    createBoltedFlangeRing(
      -0.48,
      1.028,
      1.072,
      36,
      mats.tiCasing,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Fan Case Aft Structural Flange',
        alloy: 'Ti-6Al-4V Forged Ring',
        station: 'fan',
        role: 'Bypass Duct & Intercase Joint',
      },
      0.68,
    ),
  );

  // T12 / P0 Inlet Air Data Probes
  for (const angDeg of [210, 330]) {
    const a = THREE.MathUtils.degToRad(angDeg);
    const probe = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.085, 10), mats.alPolished), {
      cadName: angDeg === 210 ? 'T12 Total Temperature Probe' : 'P0 Inlet Total Pressure Probe',
      alloy: 'Inconel 718 Pitot-Static Housing',
      station: 'fan',
      role: 'FADEC Inlet Air Data Telemetry',
    });
    probe.position.set(-1.95, Math.cos(a) * 0.90, Math.sin(a) * 0.90);
    probe.rotation.set(a, 0, 0);
    root.add(probe);
  }

  // External Fan Case Accessories: FADEC EEC Box, NASA STF-477 Data Plate, Twin 20kV Exciters
  const fadec = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.095), mats.agbUnitDark), {
    cadName: 'Dual-Channel FADEC EEC-IV Computer',
    alloy: 'Cast 356-T6 Aluminum Avionics Chassis',
    station: 'fan',
    role: 'Full-Authority Digital Engine Control',
  });
  fadec.position.set(-1.12, -0.36, -1.03);
  fadec.rotation.y = 0.22;
  root.add(fadec);

  const dataPlate = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.012), mats.dataPlateMat), {
    cadName: 'STF-477 V11 Engraved NASA Data Plate',
    alloy: 'Anodized 6061-T6 Identification Plaque',
    station: 'fan',
    role: 'Engine Certification & Thrust Rating Plate',
  });
  dataPlate.position.set(-1.68, -0.62, 0.86);
  dataPlate.rotation.set(0.62, 0.08, 0.0);
  root.add(dataPlate);

  for (let e = 0; e < 2; e++) {
    const exc = tagCad(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.095, 0.068), mats.exciterBoxMat), {
      cadName: `20,000V Ignition Exciter Unit #${e + 1}`,
      alloy: 'Hermetic Al-Si High-Voltage Enclosure',
      station: 'fan',
      role: 'Dual-Channel 4 Hz Capacitive Discharge Ignition',
    });
    exc.position.set(-0.78 + e * 0.22, -0.78, 0.72);
    exc.rotation.x = 0.78;
    root.add(exc);

    // High-voltage orange ignition conduit routed aft to combustor igniters
    root.add(
      createRoutedPipe(
        [
          new THREE.Vector3(-0.72 + e * 0.2, -0.76, 0.70),
          new THREE.Vector3(-0.15, -0.64, 0.56),
          new THREE.Vector3(0.45, -0.56, 0.44),
          new THREE.Vector3(0.84, e === 0 ? -0.38 : 0.39, e === 0 ? 0.36 : 0.35),
        ],
        0.0085,
        mats.ignLeadOrange,
        mats.alMachined,
        {
          cadName: `20kV Shielded Ignition Lead #${e + 1}`,
          alloy: 'PTFE / Braided Nickel Coaxial Conduit',
          station: 'combustor',
          role: 'High-Voltage Exciter-to-Igniter Conduit',
        },
        { clampsAtU: [0.25, 0.55, 0.82] },
      ),
    );
  }

  // Core / Bypass Flow Splitter Nose Lip
  const splitterProfile: Array<[number, number]> = [
    [-1.16, 0.535],
    [-1.08, 0.515],
    [-0.58, 0.485],
    [-0.58, 0.578],
    [-1.02, 0.578],
    [-1.16, 0.545],
  ];
  addCutawayShell(
    root,
    splitterProfile,
    mats.alMachined,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Core / Bypass Aerodynamic Flow Splitter',
      alloy: 'Ti-6Al-4V Forged Leading Edge',
      station: 'fan',
      role: 'Divides 8:1 Bypass vs Core Airflow',
    },
    52,
  );

  // 44 Bypass Outlet Guide Vanes (OGVs)
  const ogvGeo = createParametricAirfoilGeo({
    rRoot: 0.565,
    rTip: 0.945,
    chordRoot: 0.145,
    chordTip: 0.155,
    twistRootDeg: -14,
    twistTipDeg: -6,
    camber: 0.08,
    thickness: 0.09,
    spanSegs: 6,
    chordSegs: 8,
  });
  root.add(
    createBladeRingInstanced(ogvGeo, mats.tiBlade, 44, -0.78, {
      cadName: '44 Bypass Outlet Guide Vanes (OGVs)',
      alloy: 'Carbon-Epoxy / Ti-6Al-4V Hybrid',
      station: 'fan',
      role: 'Deswirls Bypass Jet & Structural Case Support',
    }),
  );

  // 2. Rotating Fan Spool Group (Spinner + Nose Bolts + 24 Scimitar CFRP Blades)
  const fanRotorGroup = new THREE.Group();
  fanRotorGroup.name = 'FanRotorSpool_N1';

  // Conical Spinner with Aviation Spiral
  const spinnerGeo = new THREE.ConeGeometry(0.295, 0.68, 42, 4);
  spinnerGeo.rotateZ(Math.PI / 2);
  spinnerGeo.translate(-1.66, 0, 0);
  const spinner = tagCad(new THREE.Mesh(spinnerGeo, mats.spinnerMat), {
    cadName: 'Conical Anti-Ice Nose Spinner',
    alloy: '2024-T3 Al / Elastomeric Tip',
    station: 'fan',
    role: 'Inlet Flow Conditioning & Rotation Indicator',
  });
  fanRotorGroup.add(spinner);

  // Spinner Nose Retention Bolts (12x)
  const sBoltGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.016, 6);
  const sBoltInst = new THREE.InstancedMesh(sBoltGeo, mats.alPolished, 12);
  const d = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    d.position.set(-1.35, Math.cos(a) * 0.278, Math.sin(a) * 0.278);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    sBoltInst.setMatrixAt(i, d.matrix);
  }
  sBoltInst.instanceMatrix.needsUpdate = true;
  fanRotorGroup.add(sBoltInst);

  // Forged Titanium Fan Hub Disc
  const hubMesh = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.312, 0.28, 36), mats.tiBlade), {
    cadName: 'Forged Titanium Fan Hub Disc',
    alloy: 'Ti-6Al-4V Dovetailed Forging',
    station: 'fan',
    role: 'Holds 24 Wide-Chord Fan Blades (2550 RPM)',
  });
  hubMesh.rotation.z = Math.PI / 2;
  hubMesh.position.x = -1.26;
  fanRotorGroup.add(hubMesh);

  // 24 Wide-Chord Compound-Swept 3D CDA CFRP Scimitar Fan Blades
  const fanBladeGeo = createParametricAirfoilGeo({
    rRoot: 0.295,
    rTip: 0.922,
    chordRoot: 0.24,
    chordTip: 0.30,
    twistRootDeg: 22,
    twistTipDeg: 58,
    camber: 0.11,
    thickness: 0.085,
    sweepTip: -0.075,
    bowMid: 0.042,
    spanSegs: 12,
    chordSegs: 12,
    midSpanDamper: true,
  });
  fanRotorGroup.add(
    createBladeRingInstanced(
      fanBladeGeo,
      mats.carbonFan,
      24,
      -1.26,
      {
        cadName: '24 Wide-Chord CDA Scimitar Fan Blades',
        alloy: '2x2 Twill CFRP / Ti-6Al-4V Leading Edge',
        station: 'fan',
        role: 'Primary Bypass Thrust Generator (FPR 1.70)',
      },
      mats.tiLeadingEdge,
      0.302,
      0.22,
    ),
  );

  // Titanium Leading-Edge Sheath Strips on the 24 Fan Blades
  const leGeo = createParametricAirfoilGeo({
    rRoot: 0.30,
    rTip: 0.924,
    chordRoot: 0.032,
    chordTip: 0.038,
    twistRootDeg: 22,
    twistTipDeg: 58,
    camber: 0.11,
    thickness: 0.18,
    sweepTip: -0.088,
    bowMid: 0.044,
    spanSegs: 10,
    chordSegs: 6,
  });
  fanRotorGroup.add(
    createBladeRingInstanced(leGeo, mats.tiLeadingEdge, 24, -1.34, {
      cadName: 'Titanium Bird-Strike Leading Edge Sheath',
      alloy: 'Ti-6Al-4V Diffusion-Bonded Foil',
      station: 'fan',
      role: 'FOD & Erosion Protection',
    }),
  );

  root.add(fanRotorGroup);

  // Compressor Surge Inlet Flashback Cone (hidden unless surge occurs)
  const surgeGeo = new THREE.ConeGeometry(0.74, 1.35, 28, 1, true);
  surgeGeo.rotateZ(-Math.PI / 2);
  surgeGeo.translate(-2.45, 0, 0);
  const surgeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.72, 0.14),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const surgeFlashMesh = new THREE.Mesh(surgeGeo, surgeMat);
  surgeFlashMesh.visible = false;
  root.add(surgeFlashMesh);

  return { root, fanRotorGroup, surgeFlashMesh };
}
