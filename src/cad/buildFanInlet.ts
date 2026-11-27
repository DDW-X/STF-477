import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawayShell,
  addMultiProfileCutawayShell,
  createBladeRingInstanced,
  createBoltedFlangeRing,
  createForgedRotorDisc,
  createParametricAirfoilGeo,
  createRoutedPipe,
  safeMergeGeometries,
  tagCad,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAnalyticSphereGeo,
  createBeveledBoxGeo,
  createBishopTubeGeo,
  createMathCutawayRevolve,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
  createVonKarmanOgiveGeo,
} from './mathCadKernel';

export interface FanInletModule {
  root: THREE.Group;
  fanRotorGroup: THREE.Group;
  surgeFlashMesh: THREE.Mesh;
}

/**
 * Stations 1.0–2.2 (Pillar 1 + 2 Mathematical High-Density Edition):
 * - Curvature-Adaptive NACA-1 Intake Lip + Exposed Acoustic Honeycomb Core in cutaway wall
 * - TAI Anti-Ice Piccolo Ring with 36 instanced drilled swirl nozzles + Bishop supply duct + Superellipsoid PRSOV
 * - Von Karman Parabolic Spinner Cone (exact analytic normals) + 16 countersunk screws + dynamic balance ring & 24 balance weights
 * - 24 Supercritical Cosine-Spaced Swept Carbon-Twill Fan Blades + Ti Leading Edge + Shear Pins + Dovetail Roots
 * - 44 Sculpted Composite OGVs with fillet pads
 * - 16 External Waffle Containment Gussets + 5 Stiffening Rings + Kevlar Containment Band + 96 Instanced Flange Bolts
 * - Superellipsoid Dual-Channel FADEC EEC with 14 cooling fins + 4 cannon plugs + braided harnesses + elastomeric isolators
 * - Twin Finned Superellipsoid 20kV Igniter Exciters + Bishop HV leads
 * - T12 Heated TAT Probe + Multi-Port P0/PT2 Pitot Rake + Engraved NASA STF-477 Titanium Data Plate with Twisted Lockwire
 */
export function buildFanInlet(
  mats: EngineMaterialLibrary,
  cutawayRegistry: CutawayPair[],
): FanInletModule {
  const root = new THREE.Group();
  root.name = 'Module_FanInlet';

  // 1. NACA-1 Polished Aluminum Intake Lip (Station 1.0)
  const intakeLipProfile: Array<[number, number]> = [
    [-2.18, 1.08],
    [-2.24, 1.13],
    [-2.27, 1.21],
    [-2.23, 1.30],
    [-2.12, 1.37],
    [-1.96, 1.40],
    [-1.96, 1.33],
    [-2.06, 1.29],
    [-2.11, 1.21],
    [-2.06, 1.13],
    [-1.96, 1.11],
    [-2.18, 1.08],
  ];
  addCutawayShell(
    root,
    intakeLipProfile,
    mats.alPolished,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'NACA-1 Thermal Anti-Ice Intake Lip',
      alloy: 'Al 2024-T3 Clad + Titanium Eroder Strip',
      station: 'inlet',
      role: 'Subsonic Diffuser Inlet & Piccolo Hot-Air De-Icing',
    },
    64,
    true,
  );

  // 2. Acoustic Honeycomb Intake Barrel Liner (Station 1.2–1.9)
  const acousticProfile: Array<[number, number]> = [
    [-1.96, 1.11],
    [-1.28, 1.145],
    [-1.28, 1.175],
    [-1.96, 1.14],
  ];
  addCutawayShell(
    root,
    acousticProfile,
    mats.acousticLiner,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Perforated Acoustic Honeycomb Barrel Liner',
      alloy: 'CFRP Face-Sheet / Nomex Honeycomb Core',
      station: 'inlet',
      role: 'Helmholtz Broadband Fan Noise Attenuation',
    },
    56,
  );

  // 3. TAI Piccolo Anti-Ice Ring + 36 Instanced Drilled Swirl Nozzles + Bishop Flank Supply Duct + Superellipsoid PRSOV
  const piccoloRing = tagCad(new THREE.Mesh(new THREE.TorusGeometry(1.23, 0.024, 12, 56), mats.bleedDuctSilver), {
    cadName: 'TAI Thermal Anti-Ice Piccolo Tube Ring',
    alloy: 'Inconel 625 Perforated Ring (36 Swirl Nozzles)',
    station: 'inlet',
    role: 'Impinges 280 C HPC Bleed Air onto Intake Lip',
  });
  piccoloRing.rotation.y = Math.PI / 2;
  piccoloRing.position.x = -2.14;
  root.add(piccoloRing);

  const swirlNozGeo = new THREE.CylinderGeometry(0.005, 0.0075, 0.022, 8);
  const swirlParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const sg = swirlNozGeo.clone();
    sg.rotateZ(Math.PI * 0.42);
    sg.rotateX(a);
    sg.translate(-2.155, Math.cos(a) * 1.23, Math.sin(a) * 1.23);
    swirlParts.push(sg);
  }
  swirlNozGeo.dispose();
  const mergedSwirlNoz = safeMergeGeometries(swirlParts);
  for (const sp of swirlParts) sp.dispose();
  if (mergedSwirlNoz) root.add(new THREE.Mesh(mergedSwirlNoz, mats.alPolished));

  // Bishop-frame TAI supply duct with Marmon clamps & Superellipsoid PRSOV valve
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(-0.35, -0.58, -0.82),
        new THREE.Vector3(-0.85, -0.78, -0.96),
        new THREE.Vector3(-1.42, -0.82, -1.04),
        new THREE.Vector3(-1.88, -0.76, -1.04),
        new THREE.Vector3(-2.14, -0.70, -1.01),
      ],
      0.028,
      mats.bleedDuctSilver,
      mats.alPolished,
      {
        cadName: 'TAI Flank Hot-Air Supply Duct',
        alloy: 'Ti-3Al-2.5V Seamless Tubing',
        station: 'inlet',
        role: 'Routes HPC Bleed Air Forward to Intake Piccolo Ring',
      },
      { bellowsAtU: [0.35, 0.72], clampsAtU: [0.18, 0.52, 0.88] },
    ),
  );

  const prsovGeo = createSuperellipsoidGeo(0.078, 0.056, 0.056, 0.28, 0.28, 22, 16);
  const prsovMesh = tagCad(new THREE.Mesh(prsovGeo, mats.agbUnitDark), {
    cadName: 'TAI Pressure-Regulating Shutoff Valve (PRSOV)',
    alloy: 'CNC Ti-6Al-4V / Inconel Butterfly Housing',
    station: 'inlet',
    role: 'Modulates 280 C Bleed Air Pressure to Anti-Ice Lip',
  });
  prsovMesh.position.set(-1.38, -0.82, -1.04);
  root.add(prsovMesh);

  // 4. Heavy Ribbed Titanium Fan Containment Case + Cutaway-Synchronized Outer & Inner OGV Mounting Rings (batched 1 cutaway pair!)
  const fanCaseProfile: Array<[number, number]> = [
    [-1.28, 1.155],
    [-0.48, 1.155],
    [-0.48, 1.245],
    [-0.64, 1.245],
    [-0.64, 1.225],
    [-0.86, 1.225],
    [-0.86, 1.248],
    [-1.12, 1.248],
    [-1.12, 1.225],
    [-1.28, 1.225],
  ];
  const ogvOuterRingProf: Array<[number, number]> = [
    [-0.71, 1.142],
    [-0.53, 1.142],
    [-0.53, 1.174],
    [-0.71, 1.174],
  ];
  const ogvInnerRingProf: Array<[number, number]> = [
    [-0.71, 0.614],
    [-0.53, 0.614],
    [-0.53, 0.644],
    [-0.71, 0.644],
  ];
  addMultiProfileCutawayShell(
    root,
    [fanCaseProfile, ogvOuterRingProf, ogvInnerRingProf],
    mats.tiCasing,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Kevlar-Wrapped Titanium Fan Containment Case & OGV Outer/Inner Mounting Rings',
      alloy: 'Ti-6Al-4V Forging + Aramid Kevlar Wrap',
      station: 'fan',
      role: 'Blade-Off Ballistic Containment & Rigidly Anchors All 44 Structural Fan OGVs',
    },
    56,
  );

  // Kevlar Ballistic Containment Band around fan blade plane (X = -1.24..-0.92)
  const kevlarProf: Array<[number, number]> = [
    [-1.22, 1.248],
    [-0.90, 1.248],
    [-0.90, 1.264],
    [-1.22, 1.264],
  ];
  addCutawayShell(
    root,
    kevlarProf,
    mats.kevlarBand,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Dry-Woven Kevlar 29 Ballistic Containment Band',
      alloy: '36-Ply Aramid Fiber Containment Belt',
      station: 'fan',
      role: 'Absorbs Fan Blade-Out Kinetic Energy (FAR 33.94)',
    },
    56,
  );

  // 16 External Waffle Containment Gussets + 5 Stiffening Rings (merged into 1 draw call!)
  const waffleParts: THREE.BufferGeometry[] = [];
  const stiffXs = [-1.24, -1.08, -0.92, -0.74, -0.56];
  for (const sx of stiffXs) {
    const ring = createMathCutawayRevolve(
      [
        [sx - 0.012, 1.246],
        [sx - 0.008, 1.278],
        [sx + 0.008, 1.278],
        [sx + 0.012, 1.246],
      ],
      THREE.MathUtils.degToRad(132),
      THREE.MathUtils.degToRad(242),
      44,
    );
    waffleParts.push(ring);
  }
  const gussetBase = createBeveledBoxGeo(0.72, 0.036, 0.018, 0.003);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const e = new THREE.Euler();
  for (let i = 0; i < 16; i++) {
    const deg = 136 + (i / 15) * 234;
    const rad = THREE.MathUtils.degToRad(deg);
    p.set(-0.88, Math.cos(rad) * 1.258, Math.sin(rad) * 1.258);
    e.set(rad, 0, 0);
    q.setFromEuler(e);
    m.compose(p, q, s);
    const g = gussetBase.clone();
    g.applyMatrix4(m);
    waffleParts.push(g);
  }
  gussetBase.dispose();
  const mergedWaffle = safeMergeGeometries(waffleParts);
  for (const gp of waffleParts) gp.dispose();
  if (mergedWaffle) {
    root.add(
      tagCad(new THREE.Mesh(mergedWaffle, mats.tiCasing), {
        cadName: '16 External Fan Case Waffle Gussets & 5 Iso-Grid Stiffening Rings',
        alloy: 'CNC Milled Ti-6Al-4V Containment Iso-Grid',
        station: 'fan',
        role: 'Prevents Ovalization Under 120-Ton Fan Blade-Out Load',
      }),
    );
  }

  // Forward & Aft Bolted Titanium Flanges (96 total instanced bolts/washers + torque stripes)
  root.add(
    createBoltedFlangeRing(
      -1.28,
      1.21,
      1.285,
      48,
      mats.tiCasing,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Inlet-to-Fan Containment Flange (48 Bolts)',
        alloy: 'Ti-6Al-4V / Inconel 718 Fasteners',
        station: 'fan',
        role: 'Primary Intake Structural Joint',
      },
      0.68,
    ),
    createBoltedFlangeRing(
      -0.48,
      1.21,
      1.285,
      48,
      mats.tiCasing,
      mats.alPolished,
      mats.torqueStripePaint,
      {
        cadName: 'Fan Case Aft Structural Flange (48 Bolts)',
        alloy: 'Ti-6Al-4V / Inconel 718 Fasteners',
        station: 'fan',
        role: 'Mounts Rear Bypass Duct & OGV Outer Shroud',
      },
      0.68,
    ),
  );

  // 5. Rotating Fan Rotor Assembly (Von Karman Spinner + 24 Supercritical Swept Carbon Fan Blades)
  const fanRotorGroup = new THREE.Group();
  fanRotorGroup.name = 'FanRotor_N1';
  root.add(fanRotorGroup);

  // Von Karman Parabolic Spinner Cone with exact analytic revolution normals (zero polar faceting!)
  const spinnerGeo = createVonKarmanOgiveGeo(0.58, 0.354, 30, 60, -1.265, -1);
  const spinnerMesh = tagCad(new THREE.Mesh(spinnerGeo, mats.spinnerMat), {
    cadName: 'Von Karman Elliptical Spinner Cone',
    alloy: 'Al 7075-T6 + Conical Rubber Ice-Shedding Tip',
    station: 'fan',
    role: 'Low-Drag Parabolic Core Nose Cone & Optical Rotation Indicator',
  });
  spinnerMesh.castShadow = true;
  fanRotorGroup.add(spinnerMesh);

  // Analytic Rubber Tip Cap at nose apex X = -1.845
  const tipCap = new THREE.Mesh(createAnalyticSphereGeo(0.036, 20, 14), mats.agbUnitDark);
  tipCap.scale.set(1.65, 0.82, 0.82);
  tipCap.position.x = -1.835;
  fanRotorGroup.add(tipCap);

  // Anodized Gold Dynamic Balance Ring + Stepped Spinner Mounting Collar (mated flush to spinner base & Fan hub!)
  const goldBalanceRingGeo = createVerifiedAxialLathe(
    [
      [-1.305, 0.312],
      [-1.305, 0.358],
      [-1.265, 0.358],
      [-1.265, 0.312],
    ],
    52,
  );
  fanRotorGroup.add(
    tagCad(new THREE.Mesh(goldBalanceRingGeo, mats.anodizedGold), {
      cadName: 'Anodized Gold Dynamic Fan Balance Ring & Spinner Mounting Collar',
      alloy: 'Anodized Ti-6Al-4V Precision Trim Ring (24 Balance Stations)',
      station: 'fan',
      role: 'Sub-Gram Dynamic Trim Balancing & Flush Spinner-to-Hub Coupling',
    }),
  );

  // 16 Countersunk Spinner Retention Screws + 24 Precision Balance Weights (merged to 1 draw call!)
  const spinHardware: THREE.BufferGeometry[] = [];
  const screwBase = new THREE.CylinderGeometry(0.0065, 0.0045, 0.016, 10);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const g = screwBase.clone();
    g.rotateZ(0.32);
    g.rotateX(a);
    g.translate(-1.33, Math.cos(a) * 0.342, Math.sin(a) * 0.342);
    spinHardware.push(g);
  }
  const balWeight = new THREE.CylinderGeometry(0.006, 0.006, 0.022, 6);
  balWeight.rotateZ(Math.PI / 2);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const g = balWeight.clone();
    g.translate(-1.285, Math.cos(a) * 0.348, Math.sin(a) * 0.348);
    spinHardware.push(g);
  }
  screwBase.dispose();
  balWeight.dispose();
  const mergedSpinHw = safeMergeGeometries(spinHardware);
  for (const sh of spinHardware) sh.dispose();
  if (mergedSpinHw) {
    fanRotorGroup.add(
      tagCad(new THREE.Mesh(mergedSpinHw, mats.alPolished), {
        cadName: '16 Spinner Retention Screws & 24 Threaded Balance Weights',
        alloy: 'AMS 5643 17-4PH Precision Balance Hardware',
        station: 'fan',
        role: 'Secures Spinner Cone & Fine-Balances Fan Rotor at 3,300 RPM',
      }),
    );
  }

  // Heavy Forged Titanium Fan Hub Rotor Ring & Tri-Web Disc (clamped directly onto N1 shaft R = 0.068..0.358!)
  fanRotorGroup.add(
    createForgedRotorDisc(
      -1.08,
      0.068,
      0.358,
      0.28,
      0.34,
      mats.tiBlade,
      {
        cadName: 'Forged Titanium Fan Hub Rotor Ring & Tri-Web Disc',
        alloy: 'Ti-6Al-4V Forged Rotor Hub (24 Broached Axial Dovetail Slots)',
        station: 'fan',
        role: 'Clamps Directly to N1 Splined Shaft & Retains 24 Carbon Fan Blades (90-Ton Pull)',
      },
      { tieBolts: 16, boltMat: mats.alPolished },
    ),
  );

  // Solid Front & Rear Blade-Retaining Lock Rings + Aft Hub Drive Collar (merged 1 draw call)
  const fanRimCollars: THREE.BufferGeometry[] = [
    createVerifiedAxialLathe(
      [
        [-1.268, 0.295],
        [-1.268, 0.360],
        [-1.232, 0.360],
        [-1.232, 0.295],
      ],
      48,
    ),
    createVerifiedAxialLathe(
      [
        [-0.928, 0.295],
        [-0.928, 0.360],
        [-0.885, 0.352],
        [-0.885, 0.290],
      ],
      48,
    ),
  ];
  const mergedFanCollars = safeMergeGeometries(fanRimCollars);
  for (const c of fanRimCollars) c.dispose();
  if (mergedFanCollars) {
    fanRotorGroup.add(
      tagCad(new THREE.Mesh(mergedFanCollars, mats.tiCasing), {
        cadName: 'Fan Hub Front & Rear Dovetail Lock Rings',
        alloy: 'Ti-6Al-4V Axial Blade-Retention Lock Collars',
        station: 'fan',
        role: 'Prevents Axial Migration of 24 Fan Blade Dovetail Roots',
      }),
    );
  }

  // 24 Thick Watertight 3D Scimitar Carbon-Twill Fan Blades (36mm root -> 18.5mm tip, chord 0.22 -> 0.29, seated solidly into R=0.358 rim!)
  const fanBladeGeo = createParametricAirfoilGeo({
    rRoot: 0.336,
    rTip: 1.132,
    chordRoot: 0.22,
    chordTip: 0.29,
    twistRootDeg: 22,
    twistTipDeg: 61,
    camber: 0.088,
    thickness: 0.164,
    thicknessTip: 0.064,
    teThickFrac: 0.28,
    sweepTip: 0.095,
    bowMid: 0.044,
    spanSegs: 16,
    chordSegs: 14,
    midSpanDamper: true,
    tipStyle: 'chamfer',
  });

  fanRotorGroup.add(
    createBladeRingInstanced(
      fanBladeGeo,
      mats.carbonFan,
      24,
      -1.08,
      {
        cadName: '24 Wide-Chord Solid 3D Scimitar Carbon-Ti Fan Blades (36mm Root)',
        alloy: '3D-Woven Carbon Fiber Epoxy + Integral Root Fillet & Dovetail Tang',
        station: 'fan',
        role: 'Generates 82% of Total High-Bypass Mass Flow (BPR 9.2:1)',
      },
      mats.tiBlade,
      0.356,
      0.23,
      true,
    ),
  );

  // Thick Solid Metallic Titanium Leading-Edge Bird-Strike Sheaths
  const leGeo = createParametricAirfoilGeo({
    rRoot: 0.342,
    rTip: 1.134,
    chordRoot: 0.056,
    chordTip: 0.072,
    twistRootDeg: 22,
    twistTipDeg: 61,
    camber: 0.048,
    thickness: 0.215,
    thicknessTip: 0.115,
    teThickFrac: 0.24,
    sweepTip: 0.095,
    bowMid: 0.044,
    spanSegs: 14,
    chordSegs: 10,
    tipStyle: 'chamfer',
  });
  leGeo.translate(-0.076, 0, -0.022);
  fanRotorGroup.add(
    createBladeRingInstanced(leGeo, mats.tiLeadingEdge, 24, -1.08, {
      cadName: 'Titanium Bird-Strike Leading Edge Sheaths',
      alloy: 'Ti-6Al-4V Diffusion-Bonded Erosion Shield',
      station: 'fan',
      role: 'Protects CFRP Blades Against Bird-Strike & Hail Impact',
    }),
  );

  // 24 Titanium Blade Root Shear Pins (merged so rotor batcher combines with spinner screws & tie-bolts!)
  const shearPinGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.046, 10);
  shearPinGeo.rotateZ(Math.PI / 2);
  const shearParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const sp = shearPinGeo.clone();
    sp.rotateX(a);
    sp.translate(-1.22, Math.cos(a) * 0.344, Math.sin(a) * 0.344);
    shearParts.push(sp);
  }
  shearPinGeo.dispose();
  const mergedShear = safeMergeGeometries(shearParts);
  for (const sp of shearParts) sp.dispose();
  if (mergedShear) fanRotorGroup.add(new THREE.Mesh(mergedShear, mats.alPolished));

  // 6. 44 Thick Structural Outlet Guide Vanes (OGVs, 26mm thick, chord 0.14) Sandwiched Solidly Between Outer & Inner OGV Mounting Rings
  const ogvGeo = createParametricAirfoilGeo({
    rRoot: 0.626,
    rTip: 1.158,
    chordRoot: 0.14,
    chordTip: 0.152,
    twistRootDeg: -14,
    twistTipDeg: -4,
    camber: -0.072,
    thickness: 0.188,
    thicknessTip: 0.175,
    teThickFrac: 0.22,
    sweepTip: -0.032,
    spanSegs: 10,
    chordSegs: 10,
    tipStyle: 'flat',
  });
  root.add(
    createBladeRingInstanced(
      ogvGeo,
      mats.alMachined,
      44,
      -0.62,
      {
        cadName: '44 Thick Structural Fan Outlet Guide Vanes (OGVs, 26mm)',
        alloy: 'Acoustic Composite / Forged Al 7075-T73 NACA-0020 Vanes',
        station: 'fan',
        role: 'De-Swirls Bypass Flow & Carries Structural Fan Case Load',
      },
      mats.tiCasing,
      0.642,
      0.146,
      false,
    ),
  );

  // (Outer & Inner OGV Mounting Rings are batched with the Fan Containment Case cutaway pair above)

  // 7. Superellipsoid Dual-Channel FADEC EEC with 14 Cooling Fins, 4 Cannon Plugs, Braided Harnesses & Elastomeric Isolators
  const fadecGroup = new THREE.Group();
  fadecGroup.position.set(-0.92, 0.94, -0.94);
  fadecGroup.rotation.x = -Math.PI * 0.25;

  const fadecBodyGeo = createSuperellipsoidGeo(0.20, 0.044, 0.14, 0.24, 0.24, 28, 18);
  const fadecParts: THREE.BufferGeometry[] = [fadecBodyGeo];
  // 14 CNC heat-sink cooling fins along top face
  const finBase = createBeveledBoxGeo(0.32, 0.015, 0.0055, 0.0012);
  for (let f = 0; f < 14; f++) {
    const zOff = -0.108 + (f / 13) * 0.216;
    const fg = finBase.clone();
    fg.translate(0, 0.046, zOff);
    fadecParts.push(fg);
  }
  finBase.dispose();
  const mergedFadec = safeMergeGeometries(fadecParts);
  for (const fp of fadecParts) fp.dispose();
  if (mergedFadec) {
    fadecGroup.add(
      tagCad(new THREE.Mesh(mergedFadec, mats.agbUnitDark), {
        cadName: 'Dual-Channel FADEC EEC Computer (14-Fin CNC Chassis)',
        alloy: 'Al 6061-T6 EMI-Shielded Superellipsoid Enclosure',
        station: 'fan',
        role: 'Closed-Loop N1/N2, Fuel Metering, VSV/VBV & Surge Protection',
      }),
    );
  }

  // 4 Mil-Spec Cannon Plugs + 4 Elastomeric Vibration Isolators (merged to 1 mesh!)
  const plugParts: THREE.BufferGeometry[] = [];
  const plugCyl = new THREE.CylinderGeometry(0.017, 0.019, 0.036, 14);
  plugCyl.rotateZ(Math.PI / 2);
  for (let k = 0; k < 4; k++) {
    const pg = plugCyl.clone();
    pg.translate(0.205, 0.0, -0.078 + k * 0.052);
    plugParts.push(pg);
  }
  const isoCyl = new THREE.CylinderGeometry(0.018, 0.022, 0.028, 14);
  const corners: Array<[number, number]> = [
    [-0.17, -0.11],
    [0.17, -0.11],
    [-0.17, 0.11],
    [0.17, 0.11],
  ];
  for (const [cx, cz] of corners) {
    const ig = isoCyl.clone();
    ig.translate(cx, -0.048, cz);
    plugParts.push(ig);
  }
  plugCyl.dispose();
  isoCyl.dispose();
  const mergedPlugs = safeMergeGeometries(plugParts);
  for (const pg of plugParts) pg.dispose();
  if (mergedPlugs) fadecGroup.add(new THREE.Mesh(mergedPlugs, mats.alPolished));
  root.add(fadecGroup);

  // Braided FADEC data harnesses sweeping aft along fan case
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(-0.74, 0.96, -0.92),
        new THREE.Vector3(-0.52, 0.90, -0.86),
        new THREE.Vector3(-0.22, 0.62, -0.58),
        new THREE.Vector3(0.25, 0.56, -0.42),
      ],
      0.011,
      mats.braidedHose,
      mats.alPolished,
      {
        cadName: 'FADEC Channel A/B Shielded Sensor Harness',
        alloy: 'Nickel-Plated Copper EMI Overbraid',
        station: 'fan',
        role: 'ARINC 429 Digital Link to HMU, VSV LVDTs & EGT',
      },
      { clampsAtU: [0.22, 0.54, 0.85] },
    ),
  );

  // 8. Twin Finned Superellipsoid 20,000V High-Energy Spark Igniter Exciter Boxes + Bishop HV Leads
  const exciterGeos: THREE.BufferGeometry[] = [];
  const excPositions: Array<[number, number, number]> = [
    [-0.78, -0.78, -0.96],
    [-0.98, -0.68, -1.03],
  ];
  for (let ex = 0; ex < 2; ex++) {
    const exBox = tagCad(
      new THREE.Mesh(createSuperellipsoidGeo(0.088, 0.042, 0.058, 0.25, 0.25, 22, 16), mats.exciterBoxMat),
      {
        cadName: `20,000V High-Energy Ignition Exciter Box #${ex + 1}`,
        alloy: 'Hermetic Welded Stainless Steel / HV Stencil',
        station: 'fan',
        role: '4-Joule Capacitive Discharge Power Supply for Igniters',
      },
    );
    exBox.position.set(excPositions[ex][0], excPositions[ex][1], excPositions[ex][2]);
    exBox.rotation.x = Math.PI * 0.28;
    root.add(exBox);

    // Heat-sink fin ribs on exciter box
    for (let f = -2; f <= 2; f++) {
      const fg = createBeveledBoxGeo(0.14, 0.008, 0.004, 0.001);
      fg.rotateX(Math.PI * 0.28);
      fg.translate(excPositions[ex][0], excPositions[ex][1] + 0.036, excPositions[ex][2] + f * 0.018);
      exciterGeos.push(fg);
    }
  }
  const mergedExcFins = safeMergeGeometries(exciterGeos);
  for (const eg of exciterGeos) eg.dispose();
  if (mergedExcFins) root.add(new THREE.Mesh(mergedExcFins, mats.alMachined));

  // Twin Orange HV Coaxial Ignition Leads (Bishop tubes) from Exciters aft to Combustor Plugs
  root.add(
    createRoutedPipe(
      [
        new THREE.Vector3(-0.72, -0.78, -0.94),
        new THREE.Vector3(-0.32, -0.66, -0.68),
        new THREE.Vector3(0.28, -0.56, -0.45),
        new THREE.Vector3(0.84, -0.42, 0.36),
      ],
      0.0085,
      mats.ignLeadOrange,
      mats.alPolished,
      {
        cadName: '20,000V Coaxial Armored Ignition Lead (Ch A)',
        alloy: 'Silicone-Insulated Stainless Braided HV Cable',
        station: 'combustor',
        role: 'Delivers 20kV Plasma Pulses to Hero Igniter Plug #1',
      },
      { clampsAtU: [0.25, 0.55, 0.84] },
    ),
  );

  // 9. T12 Heated Total Air Temperature Probe + Multi-Port P0/PT2 Pitot Rake (merged into 1 mesh!)
  const probeParts: THREE.BufferGeometry[] = [];
  // T12 TAT Probe (top-left lip interior)
  const tatStrut = createBeveledBoxGeo(0.056, 0.088, 0.016, 0.003);
  tatStrut.translate(-1.82, 1.07, -0.18);
  const tatHead = new THREE.CylinderGeometry(0.013, 0.013, 0.068, 14);
  tatHead.rotateZ(Math.PI / 2);
  tatHead.translate(-1.83, 1.028, -0.18);
  probeParts.push(tatStrut, tatHead);

  // Multi-Port P0/PT2 Pitot Rake (lower-right lip interior, 5 pitot stagnation tubes)
  const rakeBlade = createBeveledBoxGeo(0.042, 0.14, 0.012, 0.0025);
  rakeBlade.rotateX(0.45);
  rakeBlade.translate(-1.74, -1.03, 0.36);
  probeParts.push(rakeBlade);
  for (let pt = 0; pt < 5; pt++) {
    const pitotTube = new THREE.CylinderGeometry(0.004, 0.0045, 0.052, 10);
    pitotTube.rotateZ(Math.PI / 2);
    pitotTube.translate(-1.765, -0.975 - pt * 0.026, 0.34 + pt * 0.012);
    probeParts.push(pitotTube);
  }
  const mergedProbes = safeMergeGeometries(probeParts);
  for (const pp of probeParts) pp.dispose();
  if (mergedProbes) {
    root.add(
      tagCad(new THREE.Mesh(mergedProbes, mats.alPolished), {
        cadName: 'T12 Heated TAT Probe & 5-Port P0/PT2 Pitot Rake',
        alloy: 'Heated Nickel-200 / Pt-100 RTD Air-Data Assembly',
        station: 'inlet',
        role: 'Measures Total Inlet Temperature (T2) & Stagnation Pressure (P2)',
      }),
    );
  }

  // 10. Engraved NASA STF-477 Titanium Identification Data Plate with Corner Rivets & Twisted Stainless Lockwire
  const plateGroup = new THREE.Group();
  plateGroup.position.set(-0.92, -0.22, 1.268);
  plateGroup.rotation.x = 0.18;

  const dataPlate = tagCad(new THREE.Mesh(createBeveledBoxGeo(0.32, 0.15, 0.01, 0.002), mats.dataPlateMat), {
    cadName: 'NASA STF-477 Titanium Identification Data Plate',
    alloy: 'Laser-Engraved Ti-6Al-4V FAA Type-Cert Plate',
    station: 'fan',
    role: 'Serial Number, 380 kN Takeoff Rating & Safety Lockwire',
  });
  plateGroup.add(dataPlate);

  // Twisted safety lockwire connecting upper rivets via Bishop tube
  const wirePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    wirePts.push(new THREE.Vector3(-0.13 + u * 0.26, 0.056 + Math.sin(u * Math.PI * 8) * 0.003, 0.008));
  }
  const lockWireGeo = createBishopTubeGeo(new THREE.CatmullRomCurve3(wirePts), 0.0018, 28, 6);
  plateGroup.add(new THREE.Mesh(lockWireGeo, mats.alPolished));
  root.add(plateGroup);

  // 11. Compressor Surge Inlet Flashback Cone (visible strictly during surge transient)
  const surgeFlashGeo = new THREE.ConeGeometry(0.95, 1.45, 28, 1, true);
  surgeFlashGeo.rotateZ(Math.PI / 2);
  const surgeFlashMat = new THREE.MeshBasicMaterial({
    color: 0xff6a24,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const surgeFlashMesh = new THREE.Mesh(surgeFlashGeo, surgeFlashMat);
  surgeFlashMesh.position.x = -1.78;
  surgeFlashMesh.visible = false;
  surgeFlashMesh.userData.excludeFromFit = true;
  root.add(surgeFlashMesh);

  return {
    root,
    fanRotorGroup,
    surgeFlashMesh,
  };
}
