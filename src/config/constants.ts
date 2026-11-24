import * as THREE from 'three';

export const CUT_START = THREE.MathUtils.degToRad(130);
export const CUT_ARC = THREE.MathUtils.degToRad(245);
export const FULL_ARC = Math.PI * 2;

export const IGB_APEX_X = -0.36;
export const Z_IGB_N2 = 26;
export const Z_IGB_TOWER = 18;
export const Z_TGB_TOWER = 16;
export const Z_TGB_AGB = 22;
export const RATIO_TOWER_TO_N2 = -(Z_IGB_N2 / Z_IGB_TOWER);
export const RATIO_AGB1_TO_N2 = -(Z_IGB_N2 / Z_IGB_TOWER) * (Z_TGB_TOWER / Z_TGB_AGB);

export type ModuleKey =
  | 'nacelle'
  | 'fan'
  | 'lpc'
  | 'intercase'
  | 'hpc'
  | 'shafts'
  | 'combustor'
  | 'hpt'
  | 'lpt'
  | 'exhaust'
  | 'centerPlug'
  | 'agb';

export const EXPLODE_OFFSETS: Record<ModuleKey, number> = {
  nacelle: -1.72,
  fan: -1.18,
  lpc: -0.68,
  intercase: -0.34,
  agb: -0.34,
  hpc: 0.0,
  shafts: 0.0,
  combustor: 0.44,
  hpt: 0.9,
  lpt: 1.38,
  exhaust: 1.88,
  centerPlug: 2.3,
};

export interface StageCallout {
  station: string;
  title: string;
  desc: string;
  specs: string[];
}

export const STAGE_CALLOUTS: Record<string, StageCallout> = {
  fan: {
    station: 'STN 0-2.3 // INLET, TAI PICCOLO & WIDE-CHORD FAN',
    title: 'NACA-1 Lip, TAI Piccolo/PRSOV & 24 Compound-Swept CDA Blades',
    desc: 'Polished Al-Li NACA-1 lip housing a hollow TAI piccolo tube fed via insulated flank duct & PRSOV, T12/P0 probes, 2x2 twill CFRP wide-chord CDA scimitar blades with dovetailed root platforms, mid-span acoustic dampers, NASA STF-477 data plate, FADEC EEC, and twin 20,000V exciters.',
    specs: ['BPR 8.0:1 | FPR 1.70', 'CDA 3D Swept/Bowed Blades', 'TAI Piccolo + PRSOV', 'Twin 20,000V Exciters'],
  },
  lpc: {
    station: 'STN 2.4-2.6 // 3-STAGE LPC BOOSTER & 12 ARTICULATED VBV DOORS',
    title: 'Forged Booster Spool, Live VBV Bleed Doors & 8-Strut Intercase',
    desc: '3-stage LPC booster with knife-edge inter-stage seals feeding an 8-strut cast Ti-6Al-4V Intermediate Case fitted with 12 live-hinging Variable Bleed Valve doors, bellcranks, master actuation ring, hydraulic actuators, and T25 sensor.',
    specs: ['12 Articulated VBV Doors', 'Bypass Discharge Chutes', '8-Strut Ti Intercase', 'T25 HPC Inlet Sensor'],
  },
  compressor: {
    station: 'STN 2.8-3.0 // 10-STAGE HPC, LIVE VSV & BLEED BELLOWS',
    title: 'Ti-6242/Inconel 718 Blisks, Live Pitching VSV & Corrugated Bellows',
    desc: '10-stage HPC with curvic couplings, tie-bolts, 3-tooth knife-edge labyrinth seals, live pitching Stage 1-5 internal VSV stators with instanced clevis levers, horizontal split flanges with torque-stripe witness paint, borescope plugs, and sinusoidal bleed bellows.',
    specs: ['OPR 45.0:1', 'Live Internal VSV 0-34 deg', 'Torque-Stripe Bolts', 'Sinusoidal Expansion Bellows'],
  },
  combustor: {
    station: 'STN 3.0-4.0 // CONTINUOUS VOLUMETRIC FIRE & PRESSURIZED FUEL INJECTION',
    title: 'Dual-Orifice Airspray Atomizers, Staged Spray Cones & Depth-Occluded Core Fire',
    desc: 'BackSide analytical depth-occluded volumetric fire spanning from all 24 dual-orifice airspray atomizers (45 deg Pilot + 72 deg Main kerosene spray cones + 480 vaporizing micro-droplets) straight through the HPT, LPT, and 16-lobe mixer without any dead void, lit by 4x 20,000V plasma arcs.',
    specs: ['BackSide Depth-Occluded Fire', 'Pilot 45 deg + Main 72 deg Spray', '480 Vaporizing Fuel Droplets', '360 deg Ignition Wave'],
  },
  turbine: {
    station: 'STN 4.0-5.5 // FILM-COOLED HPT, TCF, 5-LPT, 7 ACC & 10 EGT',
    title: 'Fir-Tree HPT/LPT Discs, Serpentine Cutaway NGV & Continuous Hot Gas Stream',
    desc: 'Single-crystal CMSX-4 HPT blades with laser-drilled film-cooling normal maps, exposed internal serpentine cooling passages on Stage-1 NGV #1, 18-nozzle pre-swirl ring, Turbine Center Frame, 5-stage Z-shroud LPT, 7 ACC manifolds, 10 EGT probes, and continuous plasma tongues whipping between stages.',
    specs: ['Exposed NGV Serpentine Passages', 'Continuous HPT/LPT Fire Stream', '7 HPTACC/LPTACC Rings', '10 EGT (T49) Probes'],
  },
  exhaust: {
    station: 'STN 6-8 // 18-PETAL VARIABLE IRIS, AUGMENTOR & 56-STEP MACH FIRE',
    title: 'Nozzle-Conformal 56-Step Beer-Lambert Plume & Staged Afterburner Mode',
    desc: '18 iridescent titanium iris petals synchronized mathematically with the 56-step GLSL3 Beer-Lambert volumetric exhaust shader, optional Staged Zone 1-5 Afterburner lighting the 12 radial spraybars + dual V-gutter rings, 8 Prandtl-Meyer standing Mach diamonds, and 320 core-to-exhaust ember streaks.',
    specs: ['56-Step Conformal Plume', '8 Mach Shock Diamonds', 'Staged Z1-5 Afterburner', '320 Core-to-Exhaust Streaks'],
  },
  reverser: {
    station: 'STN 18 // LAMINAR NACELLE, PYLON MOUNTS & INSTANCED CASCADE REVERSER',
    title: 'Translating Cowl +0.56 m, 108 Instanced Cascade Vanes & 45 deg Forward Smoke',
    desc: 'Wing pylon with forward/aft engine mount yokes and thrust links, 58-deg C-duct cowls, translating boattail cowl, 18 bypass chevrons, 12 cascade grids (108 instanced turning vanes), and 12 folding 68-deg blocker doors deflecting contained CFD smoke 45 deg forward.',
    specs: ['Mount Yokes + Links', '108 Instanced Cascade Vanes', '12 Blocker Doors 68 deg', '45 deg Forward Smoke'],
  },
  agb: {
    station: 'EXT-AGB // 6-GEAR INVOLUTE TRAIN, 6 UNITS & 6 WINDOWED BEARINGS',
    title: 'Metric m=4.4mm Lightened Spur Train, ATS Volute & Oil Sight-Glass',
    desc: 'IGB/Tower/TGB bevel drive into crescent magnesium AGB driving all 6 units (ATS logarithmic scroll volute, HMU, finned IDG, Lube/Scavenge pump, EDP, Deoiler), oil tank with amber sight-glass, finned FOHE, 3 bayonet MCDs, spin-on filter, and 6 windowed bronze bearings.',
    specs: ['6-Gear m=4.4mm Train', 'ATS Volute + Finned IDG', '3 Bayonet Chip Detectors', '6 Windowed Bearings'],
  },
};

export const STAGE_CAMERA_PRESETS: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  fan: { pos: [-2.9, 0.25, 3.0], target: [-1.45, -0.15, 0] },
  lpc: { pos: [-0.95, 0.55, 1.85], target: [-0.46, 0.12, 0] },
  compressor: { pos: [-0.1, 0.56, 2.05], target: [0.02, 0.02, 0] },
  combustor: { pos: [1.05, 0.42, 1.78], target: [1.18, 0.06, 0.0] },
  turbine: { pos: [1.82, 0.48, 2.05], target: [1.56, 0.02, 0] },
  exhaust: { pos: [4.85, 0.72, 3.65], target: [3.15, 0, 0] },
  reverser: { pos: [1.35, 0.75, 3.3], target: [0.65, 0, 0] },
  agb: { pos: [-0.62, -0.96, 1.48], target: [-0.66, -0.88, 0] },
};

export const BORESCOPE_PORTS = {
  hpc: { label: 'HPC STAGE 6', pos: new THREE.Vector3(0.18, 0.42, 0.14), look: new THREE.Vector3(0.08, 0.34, 0.0) },
  combustor: { label: 'COMBUSTOR DOME', pos: new THREE.Vector3(0.84, 0.39, 0.16), look: new THREE.Vector3(0.75, 0.34, 0.0) },
  hpt: { label: 'HPT STAGE 1 NGVs', pos: new THREE.Vector3(1.16, 0.41, 0.15), look: new THREE.Vector3(1.26, 0.35, 0.0) },
} as const;

export type BorescopePortKey = keyof typeof BORESCOPE_PORTS;
