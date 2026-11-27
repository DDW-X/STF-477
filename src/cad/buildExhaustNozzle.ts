import * as THREE from 'three';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { createExhaustPlumeRig, type ExhaustPlumeRig } from '../shaders/exhaustPlumeShader';
import {
  addCutawayShell,
  addMultiProfileCutawayShell,
  createBoltedFlangeRing,
  createParametricAirfoilGeo,
  createRoutedPipe,
  safeMergeGeometries,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';
import {
  applyWeightedHardSurfaceNormals,
  createAnalyticSphereGeo,
  createBeveledBoxGeo,
  createDoubleWalledScallopedMixerGeo,
  createMathCutawayRevolve,
  createScallopedMixerCutCapsGeo,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
  createVonKarmanOgiveGeo,
  ensureOutwardSolidWinding,
} from './mathCadKernel';

export interface ExhaustNozzleModule {
  root: THREE.Group;
  centerPlugGroup: THREE.Group;
  plumeRig: ExhaustPlumeRig;
  updateIrisPetals: (irisOpen: number) => void;
  setHardwareMode: (augmentedIris: boolean) => void;
  dispose: () => void;
}

/**
 * Stations 5.0–9.0 — Complete 11-Sub-Assembly Aerospace Rear Exhaust Nozzle & Forced Mixer:
 *  1. Turbine Rear Frame (TRF): 10 hollow airfoil struts + inner bearing-sump hub + heavy 40-bolt outer flange
 *     + rear EVMU vibration accelerometer + Sump C oil drain boss
 *  2. True Solid Double-Walled 10mm 16-Lobe Scalloped Forced Mixer (cutaway-synchronized with crimson cut caps!)
 *  3. Heavy Cutaway Exhaust Barrel (>= 18mm wall) + Dimpled Foil Thermal Blanket + 4 Stainless Tension Bands & Turnbuckles
 *  4. Internal Augmentor Flameholder: 2 concentric hollow 60-deg V-gutter rings (cutaway-synced!) + 6 radial V-channel spokes
 *     + 12 thick NACA-0018 teardrop radial spraybars + external fuel manifold ring & 12 braided feed pigtails
 *  5. Translating Actuator Sync Ring riding on 6 bolted axial guide rails + 6 Dual-Barrel Anodized Red Hydraulic Actuator Rams
 *     with moving chrome piston rods, clevis forks & braided hydraulic manifold hoses
 *  6. 18 Inner Convergent Primary Petals (16mm thick, perforated thermal-barrier lined) pivoting live with irisOpen
 *  7. 18 Outer Divergent "Turkey-Feather" Flaps (18mm thick) with twin dorsal stiffening ribs, twin clevis hinge lugs,
 *     curved dorsal cam roller guide tracks, and serrated trailing-edge tips
 *  8. 18 Overlapping Inter-Petal Seal Strips (10mm thick dark steel) nested tightly between adjacent outer flaps
 *  9. 36 Articulated Push-Links & 36 Cam Roller Arms mechanically connecting translating sync ring to every outer flap
 * 10. Solid Double-Walled 12mm 12-Tooth Core + 18-Tooth Bypass Chevrons (commercial toggle)
 * 11. Solid Von Kármán Acoustic Tailcone Plug with bolted mounting flange & circumferential acoustic vent slots
 */
export function buildExhaustNozzle(
  mats: EngineMaterialLibrary,
  noise3D: THREE.Data3DTexture,
  cutawayRegistry: CutawayPair[],
): ExhaustNozzleModule {
  const root = new THREE.Group();
  root.name = 'Module_ExhaustNozzle';

  // =========================================================================
  // SUB-ASSEMBLY 1: Turbine Rear Frame (TRF) + 40-Bolt Flange + EVMU + Sump C Boss
  // =========================================================================
  const trfParts: THREE.BufferGeometry[] = [
    createVerifiedAxialLathe(
      [
        [2.31, 0.170],
        [2.44, 0.170],
        [2.44, 0.264],
        [2.31, 0.264],
      ],
      48,
    ),
  ];
  const trfStrut = createParametricAirfoilGeo({
    rRoot: 0.248,
    rTip: 0.734,
    chordRoot: 0.140,
    chordTip: 0.152,
    twistRootDeg: 8,
    twistTipDeg: 4,
    camber: 0.025,
    thickness: 0.24,
    thicknessTip: 0.20,
    teThickFrac: 0.20,
    spanSegs: 8,
    chordSegs: 10,
    tipStyle: 'flat',
  });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const sg = trfStrut.clone();
    sg.rotateX(a);
    sg.translate(2.38, 0, 0);
    trfParts.push(sg);
  }
  trfStrut.dispose();
  const mergedTrf = safeMergeGeometries(trfParts);
  for (const tp of trfParts) tp.dispose();
  if (mergedTrf) {
    root.add(
      tagCad(new THREE.Mesh(mergedTrf, mats.inconelHot), {
        cadName: '10-Strut Hollow Airfoil Turbine Rear Frame (TRF) & Inner Bearing-Sump Hub',
        alloy: 'Inconel 718 Cast Structural Frame',
        station: 'exhaust',
        role: 'Supports Rear No. 6 Roller Sump, Mates Exhaust Tailcone & De-Swirls LPT Exit Gas',
      }),
    );
  }

  // Heavy 40-bolt TRF outer mounting flange + torque stripes
  root.add(
    createBoltedFlangeRing(
      2.44,
      0.728,
      0.790,
      40,
      mats.inconelHot,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'TRF-to-Exhaust Bolted Structural Flange (40 Bolts)',
        alloy: 'Inconel 718 Machined Flange + Torque Witness Stripes',
        station: 'exhaust',
        role: 'Primary Aft Structural Mount for Forced Mixer & Augmentor Barrel',
      },
      0.68,
    ),
  );

  // Rear EVMU Vibration Accelerometer + Sump C Oil Drain Boss (merged 1 mesh)
  const trfSensors: THREE.BufferGeometry[] = [];
  const evmuBody = createSuperellipsoidGeo(0.042, 0.028, 0.030, 0.26, 0.26, 18, 12);
  evmuBody.translate(2.40, 0.792, -0.08);
  const evmuMount = createBeveledBoxGeo(0.056, 0.024, 0.044, 0.003);
  evmuMount.translate(2.40, 0.768, -0.08);
  const sumpCBoss = new THREE.CylinderGeometry(0.022, 0.026, 0.055, 12);
  sumpCBoss.translate(2.40, -0.785, -0.04);
  const sumpCHex = new THREE.CylinderGeometry(0.018, 0.018, 0.022, 6);
  sumpCHex.translate(2.40, -0.820, -0.04);
  trfSensors.push(evmuBody, evmuMount, sumpCBoss, sumpCHex);
  const mergedTrfSensors = safeMergeGeometries(trfSensors);
  for (const ts of trfSensors) ts.dispose();
  if (mergedTrfSensors) {
    root.add(
      tagCad(new THREE.Mesh(mergedTrfSensors, mats.agbUnitDark), {
        cadName: 'Rear EVMU Piezoelectric Vibration Accelerometer & Sump C Oil Drain Boss',
        alloy: 'Inconel 718 / Hermetic Piezo-Ceramic Sensor & Magnetic Chip Drain',
        station: 'exhaust',
        role: 'Monitors N1/N2 Rear Bearing Vibration & Sump C Scavenge Drain',
      }),
    );
  }

  // =========================================================================
  // SUB-ASSEMBLY 2: True Solid Double-Walled 10mm 16-Lobe Scalloped Forced Mixer (Cutaway-Synced!)
  // =========================================================================
  const mixerCutGeo = createDoubleWalledScallopedMixerGeo(
    2.36,
    2.74,
    0.695,
    0.585,
    16,
    0.088,
    0.010,
    128,
    12,
    CUT_START,
    CUT_ARC,
  );
  const mixerFullGeo = createDoubleWalledScallopedMixerGeo(
    2.36,
    2.74,
    0.695,
    0.585,
    16,
    0.088,
    0.010,
    128,
    12,
    0,
    FULL_ARC,
  );
  const mixerCapGeo = createScallopedMixerCutCapsGeo(
    2.36,
    2.74,
    0.695,
    0.585,
    16,
    0.088,
    0.010,
    12,
    CUT_START,
    CUT_ARC,
  );
  const mixerMeta = {
    cadName: '16-Lobe Solid Double-Walled Forced Core-Bypass Exhaust Mixer (10mm Wall)',
    alloy: 'Inconel 625 Double-Walled Heat-Tinted Superalloy',
    station: 'exhaust',
    role: 'Mixes Hot Core Exhaust & Bypass Air with Closed Scalloped Trailing Edges',
  };
  const mixerCutMesh = tagCad(new THREE.Mesh(mixerCutGeo, mats.exhaustIridescent), mixerMeta);
  const mixerFullMesh = tagCad(new THREE.Mesh(mixerFullGeo, mats.exhaustIridescent), mixerMeta);
  const mixerCapMesh = tagCad(new THREE.Mesh(mixerCapGeo, mats.cutCapMat), {
    ...mixerMeta,
    cadName: `${mixerMeta.cadName} (Machined Cut Face)`,
  });
  mixerFullMesh.visible = false;
  root.add(mixerCutMesh, mixerFullMesh, mixerCapMesh);

  cutawayRegistry.push({
    cutMesh: mixerCutMesh,
    fullMesh: mixerFullMesh,
    capMesh: mixerCapMesh,
    profile: [],
    radialSegs: 128,
    material: mats.exhaustIridescent,
    capMaterial: mats.cutCapMat,
    customRebuild: (phiStart, phiLength, widthDeg) => {
      mixerCutMesh.geometry.dispose();
      mixerCutMesh.geometry = createDoubleWalledScallopedMixerGeo(
        2.36,
        2.74,
        0.695,
        0.585,
        16,
        0.088,
        0.010,
        128,
        12,
        phiStart,
        phiLength,
      );
      mixerCapMesh.geometry.dispose();
      mixerCapMesh.geometry =
        widthDeg > 2
          ? createScallopedMixerCutCapsGeo(2.36, 2.74, 0.695, 0.585, 16, 0.088, 0.010, 12, phiStart, phiLength)
          : new THREE.BufferGeometry();
    },
  });

  // =========================================================================
  // SUB-ASSEMBLY 3: Heavy Cutaway Exhaust Barrel + Dimpled Thermal Blanket + 4 Stainless Tension Bands & Turnbuckles
  // =========================================================================
  const exhaustDuctProfile: Array<[number, number]> = [
    [2.32, 0.732],
    [2.98, 0.674],
    [2.98, 0.716],
    [2.32, 0.774],
  ];
  addCutawayShell(
    root,
    exhaustDuctProfile,
    mats.dimpledBlanket,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Heavy Dimpled Titanium-Foil Acoustic Exhaust Barrel (42mm Wall)',
      alloy: 'Inconel 625 / Embossed Dimpled Thermal Foil Blanket',
      station: 'exhaust',
      role: 'Structural Pressure Vessel & Acoustic Thermal Shield Around Augmentor',
    },
    52,
    true,
  );

  // Perforated Screech-Damping Afterburner Liner (18mm wall!)
  const abLinerProfile: Array<[number, number]> = [
    [2.42, 0.648],
    [2.94, 0.620],
    [2.94, 0.640],
    [2.42, 0.668],
  ];
  addCutawayShell(
    root,
    abLinerProfile,
    mats.afterburnerLiner,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Perforated Screech-Damping Afterburner Liner (20mm Wall)',
      alloy: 'Haynes 230 Film-Cooled Acoustic Liner',
      station: 'exhaust',
      role: 'Suppresses High-Frequency Augmentor Screech Instability',
    },
    48,
  );

  // 4 Stainless Tension Bands & CNC Turnbuckle Latches clamping the thermal blanket (1 merged mesh!)
  const bandParts: THREE.BufferGeometry[] = [];
  const bandXs = [2.46, 2.61, 2.76, 2.90];
  const latchBase = createBeveledBoxGeo(0.036, 0.024, 0.056, 0.003);
  for (let b = 0; b < bandXs.length; b++) {
    const bx = bandXs[b];
    const fB = (bx - 2.32) / (2.98 - 2.32);
    const rOut = THREE.MathUtils.lerp(0.774, 0.716, fB);
    bandParts.push(
      createMathCutawayRevolve(
        [
          [bx - 0.011, rOut - 0.002],
          [bx + 0.011, rOut - 0.002],
          [bx + 0.011, rOut + 0.009],
          [bx - 0.011, rOut + 0.009],
        ],
        CUT_START,
        CUT_ARC,
        48,
      ),
    );
    // Turnbuckle latch blocks along intact upper & lower flanks
    for (const angDeg of [156, 338]) {
      const rad = THREE.MathUtils.degToRad(angDeg);
      const lg = latchBase.clone();
      lg.rotateX(rad);
      lg.translate(bx, Math.cos(rad) * (rOut + 0.016), Math.sin(rad) * (rOut + 0.016));
      bandParts.push(lg);
    }
  }
  latchBase.dispose();
  const mergedBands = safeMergeGeometries(bandParts);
  for (const bp of bandParts) bp.dispose();
  if (mergedBands) {
    root.add(
      tagCad(new THREE.Mesh(mergedBands, mats.alPolished), {
        cadName: '4 Stainless Thermal-Blanket Tension Bands & Turnbuckle Latches',
        alloy: '321 Stainless Steel Tension Straps & Quick-Release Turnbuckles',
        station: 'exhaust',
        role: 'Secures Embossed Dimpled Thermal Blanket Under Acoustic Vibration',
      }),
    );
  }

  // =========================================================================
  // SUB-ASSEMBLY 4: Internal Augmentor Flameholder (2 Cutaway 60-deg V-Gutters + 6 Spokes + 12 Spraybars + Fuel Manifold)
  // =========================================================================
  // Real hollow 60-degree V-gutter chevron cross-sections synchronized with cutawayRegistry!
  const makeVGutterProfile = (xApex: number, rCenter: number): Array<[number, number]> => [
    [xApex - 0.028, rCenter],
    [xApex + 0.026, rCenter + 0.032],
    [xApex + 0.026, rCenter + 0.020],
    [xApex - 0.012, rCenter],
    [xApex + 0.026, rCenter - 0.020],
    [xApex + 0.026, rCenter - 0.032],
  ];
  addMultiProfileCutawayShell(
    root,
    [makeVGutterProfile(2.58, 0.365), makeVGutterProfile(2.58, 0.505)],
    mats.inconelHot,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Dual Concentric 60-Deg V-Gutter Augmentor Flameholder Rings',
      alloy: 'Cobalt Superalloy Haynes 188 Hollow V-Gutter Stabilizers',
      station: 'exhaust',
      role: 'Creates Recirculation Wake Zones Anchoring Staged Afterburner Flame',
    },
    48,
  );

  // 6 Radial V-Channel Connecting Spokes + 12 Thick NACA-0018 Teardrop Spraybars (clipped outside cutaway sector!)
  const abSpokeParts: THREE.BufferGeometry[] = [];
  const spokeBase = createBeveledBoxGeo(0.034, 0.31, 0.022, 0.003);
  for (let i = 0; i < 6; i++) {
    const deg = 148 + (i / 5) * 212;
    const a = THREE.MathUtils.degToRad(deg);
    const sg = spokeBase.clone();
    sg.translate(0, 0.435, 0);
    sg.rotateX(a);
    sg.translate(2.58, 0, 0);
    abSpokeParts.push(sg);
  }
  spokeBase.dispose();

  const sprayBarBase = createParametricAirfoilGeo({
    rRoot: 0.28,
    rTip: 0.62,
    chordRoot: 0.032,
    chordTip: 0.028,
    twistRootDeg: 0,
    twistTipDeg: 0,
    camber: 0,
    thickness: 0.36,
    thicknessTip: 0.32,
    teThickFrac: 0.24,
    spanSegs: 5,
    chordSegs: 9,
    tipStyle: 'flat',
  });
  for (let i = 0; i < 12; i++) {
    const deg = 138 + (i / 11) * 230;
    const a = THREE.MathUtils.degToRad(deg);
    const sb = sprayBarBase.clone();
    sb.rotateX(a);
    sb.translate(2.50, 0, 0);
    abSpokeParts.push(sb);
  }
  sprayBarBase.dispose();
  const mergedAbSpokes = safeMergeGeometries(abSpokeParts);
  for (const ap of abSpokeParts) ap.dispose();
  if (mergedAbSpokes) {
    root.add(
      tagCad(new THREE.Mesh(mergedAbSpokes, mats.inconelHot), {
        cadName: '6 Radial V-Channel Flameholder Spokes & 12 NACA-0018 Teardrop Fuel Spraybars',
        alloy: 'Haynes 188 / Inconel 718 Multi-Orifice Augmentor Spraybars',
        station: 'exhaust',
        role: 'Injects Staged Afterburner Kerosene Upstream of Dual V-Gutters',
      }),
    );
  }

  // External Augmentor Fuel Manifold Ring (cutaway-matched) + 12 Braided Feed Pigtails (1 merged gold-anodized mesh!)
  const abFuelParts: THREE.BufferGeometry[] = [
    createMathCutawayRevolve(
      [
        [2.49, 0.778],
        [2.518, 0.778],
        [2.518, 0.800],
        [2.49, 0.800],
      ],
      CUT_START,
      CUT_ARC,
      48,
    ),
  ];
  const pigtailCyl = new THREE.CylinderGeometry(0.0065, 0.0065, 0.072, 8);
  for (let i = 0; i < 12; i++) {
    const deg = 138 + (i / 11) * 230;
    const a = THREE.MathUtils.degToRad(deg);
    const pg = pigtailCyl.clone();
    pg.rotateX(a);
    pg.translate(2.502, Math.cos(a) * 0.748, Math.sin(a) * 0.748);
    abFuelParts.push(pg);
  }
  pigtailCyl.dispose();
  const mergedAbFuel = safeMergeGeometries(abFuelParts);
  for (const fp of abFuelParts) fp.dispose();
  if (mergedAbFuel) {
    root.add(
      tagCad(new THREE.Mesh(mergedAbFuel, mats.fuelManifoldMat), {
        cadName: 'External Augmentor Fuel Manifold Ring & 12 Spraybar Feed Pigtails',
        alloy: 'Inconel 625 High-Flow Augmentor Fuel Distribution Ring',
        station: 'exhaust',
        role: 'Feeds Pressurized Jet-A Fuel to All 12 Radial Spraybars (Zones 1–5)',
      }),
    );
  }

  // =========================================================================
  // SUB-ASSEMBLIES 5, 6, 7, 8, 9: Complete Variable-Geometry Convergent-Divergent Iris Nozzle!
  // =========================================================================
  const irisGroup = new THREE.Group();
  irisGroup.name = 'ConvergentDivergentIrisNozzle';
  irisGroup.userData.dynamic = true;
  root.add(irisGroup);

  const petalCount = 18;

  // SUB-ASSEMBLY 5A: Heavy Machined Translating Actuator Sync Ring (double-flanged axial yoke!)
  const syncRingGeo = createVerifiedAxialLathe(
    [
      [-0.032, 0.722],
      [0.032, 0.722],
      [0.032, 0.768],
      [0.014, 0.768],
      [0.014, 0.746],
      [-0.014, 0.746],
      [-0.014, 0.768],
      [-0.032, 0.768],
    ],
    56,
  );
  const syncRing = tagCad(new THREE.Mesh(syncRingGeo, mats.alMachined), {
    cadName: 'A8 Nozzle Translating Synchronizing Yoke Ring',
    alloy: 'CNC Inconel 718 Double-Flanged Actuator Ring',
    station: 'exhaust',
    role: 'Translates Axially on 6 Guide Rails to Drive All 18 Outer & Inner Petals',
  });
  syncRing.position.x = 2.94;
  syncRing.userData.dynamic = true;
  irisGroup.add(syncRing);

  // SUB-ASSEMBLY 5B: 6 Bolted Axial Guide Rails + 6 Rear Hinge Clevis Collars (merged 1 mesh!)
  const railParts: THREE.BufferGeometry[] = [];
  const railBar = createBeveledBoxGeo(0.46, 0.022, 0.028, 0.003);
  const railMount = createBeveledBoxGeo(0.048, 0.046, 0.042, 0.003);
  const hingeCollar = createVerifiedAxialLathe(
    [
      [2.92, 0.672],
      [2.97, 0.672],
      [2.97, 0.718],
      [2.92, 0.718],
    ],
    56,
  );
  railParts.push(hingeCollar);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const cy = Math.cos(a);
    const cz = Math.sin(a);
    const rb = railBar.clone();
    rb.rotateX(a);
    rb.translate(2.74, cy * 0.736, cz * 0.736);
    railParts.push(rb);

    for (const mx of [2.54, 2.92]) {
      const rm = railMount.clone();
      rm.rotateX(a);
      rm.translate(mx, cy * 0.728, cz * 0.728);
      railParts.push(rm);
    }
  }
  railBar.dispose();
  railMount.dispose();
  const mergedRails = safeMergeGeometries(railParts);
  for (const rp of railParts) rp.dispose();
  if (mergedRails) {
    irisGroup.add(
      tagCad(new THREE.Mesh(mergedRails, mats.tiCasing), {
        cadName: '6 Bolted Axial Sync-Ring Guide Rails & Aft Nozzle Hinge Collar',
        alloy: 'Ti-6Al-4V / Inconel 718 Linear Slide Tracks & Hinge Ring',
        station: 'exhaust',
        role: 'Guides Translating Sync Ring Under 12-Ton Hydraulic Thrust Load',
      }),
    );
  }

  // SUB-ASSEMBLY 5C: 6 Dual-Barrel Anodized Red Hydraulic Actuator Rams + Clevis Forks + Moving Chrome Pistons + Braided Hoses!
  const ramBarrelGeo = createSuperellipsoidGeo(0.150, 0.021, 0.021, 0.28, 0.28, 18, 12);
  const ramBridgeGeo = createBeveledBoxGeo(0.056, 0.028, 0.072, 0.003);
  const ramBodies: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(a, 0, 0));
    const s = new THREE.Vector3(1, 1, 1);
    // Twin parallel barrels per dual-barrel ram!
    for (const zOff of [-0.025, 0.025]) {
      const b = ramBarrelGeo.clone();
      b.translate(0, 0.768, zOff);
      m.compose(new THREE.Vector3(2.68, 0, 0), q, s);
      b.applyMatrix4(m);
      ramBodies.push(b);
    }
    const br = ramBridgeGeo.clone();
    br.translate(0, 0.758, 0);
    m.compose(new THREE.Vector3(2.58, 0, 0), q, s);
    br.applyMatrix4(m);
    ramBodies.push(br);
  }
  ramBarrelGeo.dispose();
  ramBridgeGeo.dispose();
  // Braided Red/Blue Hydraulic Supply & Return Manifold Hoses feeding the 6 nozzle rams!
  const hydSupplyPts: THREE.Vector3[] = [];
  const hydReturnPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = CUT_START + (i / 16) * CUT_ARC;
    hydSupplyPts.push(new THREE.Vector3(2.56, Math.cos(a) * 0.796, Math.sin(a) * 0.796));
    hydReturnPts.push(new THREE.Vector3(2.62, Math.cos(a) * 0.790, Math.sin(a) * 0.790));
  }
  const supplyPipeGrp = createRoutedPipe(hydSupplyPts, 0.009, mats.anodizedRed, mats.alPolished, {
    cadName: '3,000 PSI Hydraulic Supply Manifold (Nozzle Actuators)',
    alloy: 'Braided PTFE / Red-Sheathed Aeroquip Supply Line',
    station: 'exhaust',
    role: 'Supplies High-Pressure Hydraulic Fluid to All 6 Dual-Barrel Rams',
  });
  supplyPipeGrp.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry) {
      ramBodies.push(o.geometry.clone());
      o.geometry.dispose();
    }
  });
  const mergedRams = safeMergeGeometries(ramBodies);
  for (const rb of ramBodies) rb.dispose();
  if (mergedRams) {
    irisGroup.add(
      tagCad(new THREE.Mesh(mergedRams, mats.anodizedRed), {
        cadName: '6 Dual-Barrel Anodized Red Hydraulic A8 Rams & 3,000 PSI Supply Manifold',
        alloy: 'Anodized Al 7075 / 3,000 PSI Twin-Barrel Servo Actuators & Supply Line',
        station: 'exhaust',
        role: 'Generates 12-Ton Throat Closure Force Under Supersonic Plume Load',
      }),
    );
  }
  // Twin Chrome Piston Rods per Ram (12 pistons in 1 InstancedMesh!)
  const ramRodGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.24, 10);
  ramRodGeo.rotateZ(Math.PI / 2);
  const ramRodInst = tagCad(new THREE.InstancedMesh(ramRodGeo, mats.alPolished, 12), {
    cadName: '12 Hard-Chrome Hydraulic Nozzle Actuator Piston Rods',
    alloy: 'Hard-Chrome Plated 17-4PH Hydraulic Pistons',
    station: 'exhaust',
    role: 'Transmits Hydraulic Ram Force to Translating Sync Ring Clevises',
  });
  ramRodInst.frustumCulled = false;

  const hydReturnGrp = createRoutedPipe(hydReturnPts, 0.0085, mats.anodizedBlue, mats.alPolished, {
    cadName: 'Hydraulic Return Manifold (Nozzle Actuators)',
    alloy: 'Braided PTFE / Blue-Anodized Aeroquip Return Line',
    station: 'exhaust',
    role: 'Returns Servo Fluid from 6 Variable-Nozzle Rams to Reservoir',
  });
  const hydReturnParts: THREE.BufferGeometry[] = [];
  hydReturnGrp.updateMatrixWorld(true);
  hydReturnGrp.traverse((o) => {
    if (o instanceof THREE.Mesh && o.geometry) {
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      hydReturnParts.push(g);
      o.geometry.dispose();
    }
  });
  const mergedHydReturn = safeMergeGeometries(hydReturnParts);
  for (const hp of hydReturnParts) hp.dispose();

  irisGroup.add(ramRodInst);
  if (mergedHydReturn) {
    irisGroup.add(
      tagCad(new THREE.Mesh(mergedHydReturn, mats.anodizedBlue), {
        cadName: 'Hydraulic Return Manifold (Nozzle Actuators)',
        alloy: 'Braided PTFE / Blue-Anodized Aeroquip Return Line',
        station: 'exhaust',
        role: 'Returns Servo Fluid from 6 Variable-Nozzle Rams to Reservoir',
      }),
    );
  }

  // SUB-ASSEMBLY 6: 18 Inner Convergent Primary Petals (16mm thick, thermal-barrier lined!)
  const innerPetalGeo = createBeveledBoxGeo(0.28, 0.016, 0.202, 0.0035);
  innerPetalGeo.translate(0.14, 0, 0);
  const innerPetalInst = tagCad(new THREE.InstancedMesh(innerPetalGeo, mats.afterburnerLiner, petalCount), {
    cadName: '18 Inner Convergent Primary Nozzle Petals (16mm Thermal-Barrier Lined)',
    alloy: 'Haynes 230 / Ceramic-Lined Convergent Throat Flaps',
    station: 'exhaust',
    role: 'Forms Sonic A8 Throat & Pivots Live Ahead of Outer Turkey-Feather Flaps',
  });
  innerPetalInst.frustumCulled = false;
  irisGroup.add(innerPetalInst);

  // SUB-ASSEMBLY 7: 18 Outer Divergent "Turkey-Feather" Flaps (18mm thick!) with Twin Dorsal Ribs,
  // Twin Clevis Hinge Lugs, Curved Dorsal Cam Roller Guide Track & Serrated Trailing-Edge Tips!
  const buildTurkeyFeatherGeo = (): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    // Main 18mm thick tapered flap body (X = 0 .. 0.46)
    const body = createBeveledBoxGeo(0.46, 0.018, 0.188, 0.004);
    body.translate(0.23, 0, 0);
    parts.push(body);

    // Serrated diamond trailing-edge tip extension (X = 0.44 .. 0.56, 16mm thick!)
    const tipShape = new THREE.Shape();
    tipShape.moveTo(0.43, -0.090);
    tipShape.lineTo(0.56, 0.0);
    tipShape.lineTo(0.43, 0.090);
    tipShape.closePath();
    const rawTip = new THREE.ExtrudeGeometry(tipShape, {
      depth: 0.015,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 1,
    });
    rawTip.rotateX(Math.PI / 2);
    rawTip.translate(0, 0.0075, 0);
    const tipGeo = applyWeightedHardSurfaceNormals(rawTip, 38);
    rawTip.dispose();
    parts.push(tipGeo);

    // Twin raised dorsal stiffening ribs (running full length of flap!)
    for (const zRib of [-0.048, 0.048]) {
      const rib = createBeveledBoxGeo(0.44, 0.022, 0.016, 0.0025);
      rib.translate(0.22, 0.018, zRib);
      parts.push(rib);
    }

    // Curved dorsal cam roller guide track bridge
    const camTrack = createBeveledBoxGeo(0.22, 0.024, 0.032, 0.003);
    camTrack.rotateZ(-0.14);
    camTrack.translate(0.14, 0.032, 0);
    parts.push(camTrack);

    // Twin clevis hinge lugs + machined hinge pin at root X = 0
    for (const zLug of [-0.068, 0.068]) {
      const lug = createBeveledBoxGeo(0.056, 0.038, 0.016, 0.0025);
      lug.translate(0.016, 0.016, zLug);
      parts.push(lug);
    }
    const pin = new THREE.CylinderGeometry(0.0075, 0.0075, 0.168, 10);
    pin.rotateX(Math.PI / 2);
    pin.translate(0.006, 0.022, 0);
    parts.push(pin);

    const merged = safeMergeGeometries(parts) ?? body;
    for (const p of parts) p.dispose();
    return merged;
  };
  const petalGeo = buildTurkeyFeatherGeo();
  const petalInst = tagCad(new THREE.InstancedMesh(petalGeo, mats.exhaustIridescent, petalCount), {
    cadName: '18 Outer Divergent "Turkey-Feather" Nozzle Flaps (18mm, Twin Ribs, Cam Tracks & Serrated Tips)',
    alloy: 'Titanium-Aluminide / Carbon-SiC Heat-Tinted Superalloy Flaps',
    station: 'exhaust',
    role: 'Varies A9 Exit Area Live with Dorsal Stiffeners & Serrated Low-RCS Tips',
  });
  petalInst.frustumCulled = false;
  irisGroup.add(petalInst);

  // SUB-ASSEMBLY 8: 18 Overlapping Inter-Petal Seal Strips (10mm thick dark steel nested between outer flaps!)
  const sealGeo = createBeveledBoxGeo(0.50, 0.010, 0.094, 0.002);
  sealGeo.translate(0.25, 0, 0);
  const sealInst = tagCad(new THREE.InstancedMesh(sealGeo, mats.pylonDark, petalCount), {
    cadName: '18 Overlapping Inter-Petal Seal Strips (10mm Dark Steel)',
    alloy: 'Heat-Treated Inconel 625 Sliding Inter-Flap Seals',
    station: 'exhaust',
    role: 'Seals High-Pressure Exhaust Gas Gaps Between Adjacent Outer Turkey-Feather Flaps',
  });
  sealInst.frustumCulled = false;
  irisGroup.add(sealInst);

  // SUB-ASSEMBLY 9: 36 Articulated Push-Links & 36 Cam Rollers (2 per outer flap!)
  const linkGeo = createBeveledBoxGeo(0.18, 0.011, 0.013, 0.002);
  const linkInst = tagCad(new THREE.InstancedMesh(linkGeo, mats.alMachined, petalCount * 2), {
    cadName: '36 Articulated Nozzle Push-Links & Cam Roller Arms',
    alloy: '17-4PH Forged Push-Pull Linkages (Twin Links per Flap)',
    station: 'exhaust',
    role: 'Mechanically Connects Translating Sync Ring to Every Outer Flap Dorsal Cam',
  });
  linkInst.frustumCulled = false;

  const rollerGeo = createAnalyticSphereGeo(0.012, 14, 10);
  const rollerInst = tagCad(new THREE.InstancedMesh(rollerGeo, mats.bronzeCage, petalCount * 2), {
    cadName: '36 Bronze Cam Roller Followers & Spherical Rod-End Bearings',
    alloy: 'AMS 4640 High-Temp Bronze Cam Rollers',
    station: 'exhaust',
    role: 'Rides Inside Outer Flap Cam Guide Tracks During A8/A9 Nozzle Articulation',
  });
  rollerInst.frustumCulled = false;
  irisGroup.add(linkInst, rollerInst);

  // =========================================================================
  // SUB-ASSEMBLY 10: Solid Double-Walled 12mm 12-Tooth Core + 18-Tooth Bypass Chevrons (Commercial Toggle)
  // =========================================================================
  const chevronGroup = new THREE.Group();
  chevronGroup.name = 'CommercialChevrons';
  chevronGroup.visible = false;
  chevronGroup.userData.dynamic = true;
  root.add(chevronGroup);

  const buildCurvedChevronRing = (
    xBase: number,
    rBase: number,
    toothLen: number,
    count: number,
    wallThick: number,
    inwardTaper: number,
  ): THREE.BufferGeometry => {
    const segsPerTooth = 8;
    const totalSegs = count * segsPerTooth;
    const aSegs = 6;
    const stride = totalSegs + 1;
    const skinVerts = (aSegs + 1) * stride;
    const positions = new Float32Array(skinVerts * 2 * 3);
    const uvs = new Float32Array(skinVerts * 2 * 2);
    const indices: number[] = [];
    const halfT = wallThick * 0.5;

    for (let ai = 0; ai <= aSegs; ai++) {
      const v = ai / aSegs;
      for (let ri = 0; ri <= totalSegs; ri++) {
        const u = ri / totalSegs;
        const a = u * Math.PI * 2;
        const toothPhase = (ri % segsPerTooth) / segsPerTooth;
        const tri = 1 - Math.abs(toothPhase * 2 - 1);
        const xLocal = v * (0.045 + toothLen * Math.pow(tri, 0.92));
        const x = xBase + xLocal;
        const rMid = rBase - inwardTaper * (xLocal / (0.045 + toothLen));
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);

        const oIdx = ai * stride + ri;
        const o3 = oIdx * 3;
        positions[o3] = x;
        positions[o3 + 1] = cosA * (rMid + halfT);
        positions[o3 + 2] = sinA * (rMid + halfT);
        uvs[oIdx * 2] = u * count;
        uvs[oIdx * 2 + 1] = v;

        const iIdx = skinVerts + oIdx;
        const i3 = iIdx * 3;
        positions[i3] = x;
        positions[i3 + 1] = cosA * (rMid - halfT);
        positions[i3 + 2] = sinA * (rMid - halfT);
        uvs[iIdx * 2] = u * count;
        uvs[iIdx * 2 + 1] = v;
      }
    }

    for (let ai = 0; ai < aSegs; ai++) {
      for (let ri = 0; ri < totalSegs; ri++) {
        const a = ai * stride + ri;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
        indices.push(skinVerts + a, skinVerts + c, skinVerts + b, skinVerts + b, skinVerts + c, skinVerts + d);
      }
    }
    for (let ri = 0; ri < totalSegs; ri++) {
      indices.push(ri, skinVerts + ri, ri + 1, ri + 1, skinVerts + ri, skinVerts + ri + 1);
      const aft = aSegs * stride + ri;
      indices.push(aft, aft + 1, skinVerts + aft, aft + 1, skinVerts + aft + 1, skinVerts + aft);
    }

    const raw = new THREE.BufferGeometry();
    raw.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    raw.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    raw.setIndex(indices);
    ensureOutwardSolidWinding(raw);
    const weighted = applyWeightedHardSurfaceNormals(raw, 42);
    raw.dispose();
    return weighted;
  };

  const coreChevGeo = buildCurvedChevronRing(2.94, 0.678, 0.44, 12, 0.012, 0.075);
  const bypassChevGeo = buildCurvedChevronRing(1.90, 1.028, 0.34, 18, 0.012, 0.055);
  const mergedChevs = safeMergeGeometries([coreChevGeo, bypassChevGeo]);
  coreChevGeo.dispose();
  bypassChevGeo.dispose();
  if (mergedChevs) {
    chevronGroup.add(
      tagCad(new THREE.Mesh(mergedChevs, mats.exhaustIridescent), {
        cadName: '12 Core & 18 Bypass Solid 12mm Double-Walled Acoustic Sawtooth Chevrons',
        alloy: 'Ti-6Al-4V / Inconel 625 Curved Acoustic Chevron Nozzles',
        station: 'exhaust',
        role: 'Reduces Community Takeoff Jet Shear Noise by 4.5 EPNdB',
      }),
    );
  }

  // =========================================================================
  // SUB-ASSEMBLY 11: Solid Von Kármán Acoustic Tailcone Plug + Bolted Flange + Acoustic Vent Slots
  // =========================================================================
  const centerPlugGroup = new THREE.Group();
  centerPlugGroup.name = 'Module_CenterPlug';

  const plugGeo = createVonKarmanOgiveGeo(1.10, 0.262, 30, 56, 2.36, 1);
  const plugMesh = tagCad(new THREE.Mesh(plugGeo, mats.exhaustIridescent), {
    cadName: 'Von Kármán Acoustic Tailcone Exhaust Plug',
    alloy: 'Inconel 625 Perforated Acoustic Tailcone',
    station: 'exhaust',
    role: 'Smoothly Closes Core Flow & Suppresses Low-Frequency Tailpipe Rumbling',
  });
  centerPlugGroup.add(plugMesh);

  // Bolted Tailcone Mounting Flange mated flush to TRF Hub (24 hex bolts)
  centerPlugGroup.add(
    createBoltedFlangeRing(
      2.38,
      0.246,
      0.282,
      24,
      mats.inconelHot,
      mats.alPolished,
      null,
      {
        cadName: 'Tailcone Plug-to-TRF Bolted Mounting Flange (24 Bolts)',
        alloy: 'Inconel 718 Precision Mating Collar',
        station: 'exhaust',
        role: 'Rigidly Secures Acoustic Exhaust Tailcone to TRF Inner Hub',
      },
      1.0,
    ),
  );

  // 3 Rows of Circumferential Acoustic Vent Slots around the Von Kármán Tailcone (merged 1 dark mesh!)
  const ventSlotParts: THREE.BufferGeometry[] = [];
  const slotBox = createBeveledBoxGeo(0.056, 0.008, 0.016, 0.0015);
  const ventRows: Array<{ x: number; r: number; count: number; slope: number }> = [
    { x: 2.54, r: 0.244, count: 16, slope: -0.14 },
    { x: 2.74, r: 0.215, count: 16, slope: -0.18 },
    { x: 2.94, r: 0.175, count: 12, slope: -0.22 },
  ];
  for (const row of ventRows) {
    for (let i = 0; i < row.count; i++) {
      const a = (i / row.count) * Math.PI * 2;
      const sg = slotBox.clone();
      sg.rotateZ(row.slope);
      sg.rotateX(a);
      sg.translate(row.x, Math.cos(a) * row.r, Math.sin(a) * row.r);
      ventSlotParts.push(sg);
    }
  }
  slotBox.dispose();
  const mergedVents = safeMergeGeometries(ventSlotParts);
  for (const vp of ventSlotParts) vp.dispose();
  if (mergedVents) {
    centerPlugGroup.add(
      tagCad(new THREE.Mesh(mergedVents, mats.pylonDark), {
        cadName: 'Tailcone Circumferential Helmholtz Acoustic Vent Slots',
        alloy: 'Laser-Slotted Inconel 625 Acoustic Attenuation Ports',
        station: 'exhaust',
        role: 'Attenuates Core Exhaust Rumble Across Subsonic & Supersonic Regimes',
      }),
    );
  }

  // Nozzle-Conformal 56-Step Supersonic Exhaust Plume + 8 Mach Shock Diamonds + Staged Afterburner
  const plumeRig = createExhaustPlumeRig(noise3D);
  root.add(plumeRig.mesh);

  // =========================================================================
  // LIVE KINEMATICS: Sync Ring, 12 Chrome Ram Rods, 18 Inner Petals, 18 Outer Flaps, 18 Seals, 36 Push-Links & 36 Rollers
  // =========================================================================
  const dummy = new THREE.Object3D();
  const updateIrisPetals = (irisOpen: number) => {
    const open = Math.max(0.15, Math.min(1.0, irisOpen));
    const outerTilt = THREE.MathUtils.lerp(-0.32, 0.06, open);
    const innerTilt = THREE.MathUtils.lerp(-0.36, -0.05, open);
    const ringX = THREE.MathUtils.lerp(2.86, 2.98, open);
    syncRing.position.x = ringX;

    let linkIdx = 0;
    for (let i = 0; i < petalCount; i++) {
      const a = (i / petalCount) * Math.PI * 2;
      const cy = Math.cos(a);
      const cz = Math.sin(a);

      // 18 Inner Convergent Primary Petals hinged at X = 2.74, R = 0.635
      dummy.position.set(2.74, cy * 0.635, cz * 0.635);
      dummy.rotation.set(a, 0, innerTilt);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      innerPetalInst.setMatrixAt(i, dummy.matrix);

      // 18 Outer Divergent Turkey-Feather Flaps hinged at X = 2.95, R = 0.680
      dummy.position.set(2.95, cy * 0.680, cz * 0.680);
      dummy.rotation.set(a, 0, outerTilt);
      dummy.updateMatrix();
      petalInst.setMatrixAt(i, dummy.matrix);

      // 18 Overlapping Inter-Petal Dark-Steel Seal Strips offset half a pitch angularly!
      const aSeal = a + Math.PI / petalCount;
      dummy.position.set(2.95, Math.cos(aSeal) * 0.666, Math.sin(aSeal) * 0.666);
      dummy.rotation.set(aSeal, 0, outerTilt);
      dummy.updateMatrix();
      sealInst.setMatrixAt(i, dummy.matrix);

      // 36 Articulated Push-Links & 36 Bronze Cam Rollers (Twin parallel linkages per outer flap!)
      const rRoller = 0.706 + Math.sin(outerTilt) * 0.14;
      for (const dAng of [-0.055, 0.055]) {
        const aL = a + dAng;
        const cly = Math.cos(aL);
        const clz = Math.sin(aL);
        dummy.position.set(ringX + 0.085, cly * 0.728, clz * 0.728);
        dummy.rotation.set(aL, 0, outerTilt * 0.65 - 0.16);
        dummy.updateMatrix();
        linkInst.setMatrixAt(linkIdx, dummy.matrix);

        dummy.position.set(3.09, cly * rRoller, clz * rRoller);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        rollerInst.setMatrixAt(linkIdx, dummy.matrix);
        linkIdx++;
      }
    }
    innerPetalInst.instanceMatrix.needsUpdate = true;
    petalInst.instanceMatrix.needsUpdate = true;
    sealInst.instanceMatrix.needsUpdate = true;
    linkInst.instanceMatrix.needsUpdate = true;
    rollerInst.instanceMatrix.needsUpdate = true;

    // 12 Hard-Chrome Piston Rods (2 parallel pistons per Dual-Barrel Hydraulic Ram!)
    let rodIdx = 0;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const cy = Math.cos(a);
      const cz = Math.sin(a);
      const ty = -cz;
      const tz = cy;
      for (const zOff of [-0.025, 0.025]) {
        dummy.position.set(ringX - 0.115, cy * 0.768 + ty * zOff, cz * 0.768 + tz * zOff);
        dummy.rotation.set(a, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ramRodInst.setMatrixAt(rodIdx++, dummy.matrix);
      }
    }
    ramRodInst.instanceMatrix.needsUpdate = true;
  };
  updateIrisPetals(0.55);

  const setHardwareMode = (augmentedIris: boolean) => {
    irisGroup.visible = augmentedIris;
    chevronGroup.visible = !augmentedIris;
  };

  return {
    root,
    centerPlugGroup,
    plumeRig,
    updateIrisPetals,
    setHardwareMode,
    dispose() {
      plumeRig.dispose();
    },
  };
}
