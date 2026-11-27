import * as THREE from 'three';
import type { BorescopePortKey } from '../config/constants';
import type { StudioTheme, ViewMode } from '../config/state';
import type { EngineMode, TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';

export interface FilmShot {
  id: number;
  act: string;
  title: string;
  subtitle: string;
  startSec: number;
  endSec: number;
  /** 3–5 3D world-space camera rail waypoints (centripetal CatmullRomCurve3) */
  posWaypoints: Array<[number, number, number]>;
  /** 3–5 3D world-space lookAt rail waypoints (centripetal CatmullRomCurve3) */
  targetWaypoints: Array<[number, number, number]>;
  fovStart: number;
  fovEnd: number;
  /** Optional smooth Dutch roll angle in degrees */
  rollStartDeg?: number;
  rollEndDeg?: number;
  /** Enables true optical Vertigo Dolly-Zoom coupling between FOV & distance */
  dollyZoom?: boolean;
  /** Optional thrust vibration multiplier (defaults to 1.0) */
  shakeScale?: number;
  /** Fade from black at shot start (0..1 fraction of shot duration) */
  fadeInFrac?: number;
  /** Fade to black at shot end (0..1 fraction of shot duration) */
  fadeOutFrac?: number;

  // Engine, CAD & Optics Cues
  engineMode?: EngineMode;
  throttleStart?: number;
  throttleEnd?: number;
  timeScaleStart?: number;
  timeScaleEnd?: number;
  viewMode?: ViewMode;
  cutWidthDeg?: number;
  studioTheme?: StudioTheme;
  afterburner?: boolean;
  reverser?: boolean;
  continuousIgn?: boolean;
  triggerSparks?: boolean;
  triggerSurge?: boolean;
  cfdSmoke?: boolean;
  schlieren?: boolean;
  flir?: boolean;
  borescopePort?: BorescopePortKey | null;
  vectors?: boolean;
  explode?: number;
  dofFocus?: number;
  dofAperture?: number;
}

export const FILM_TOTAL_DURATION = 105.0;

/**
 * 28-Shot / 6-Act / 105-Second IMAX Director Choreography
 * Every camera waypoint is strictly positioned outside physical casings (except Borescope Shot 19)
 * with sweeping multi-point centripetal Catmull-Rom rails.
 */
export const FILM_SHOTS: FilmShot[] = [
  // ================= ACT I (0.0 – 14.5s): COLD HARDWARE REVEAL =================
  {
    id: 1,
    act: 'ACT I // PROLOGUE',
    title: 'ECLIPSE PROLOGUE — SCIMITAR CARBON MACRO',
    subtitle: '22 DEG MACRO // VON KARMAN SPINNER & 3D CARBON TWILL BLADES',
    startSec: 0.0,
    endSec: 3.8,
    posWaypoints: [
      [-3.15, 0.25, 2.35],
      [-2.85, 0.34, 2.10],
      [-2.52, 0.42, 1.85],
    ],
    targetWaypoints: [
      [-1.32, 0.14, 0.10],
      [-1.18, 0.22, 0.18],
      [-1.08, 0.28, 0.22],
    ],
    fovStart: 22,
    fovEnd: 24,
    rollStartDeg: -1.5,
    rollEndDeg: 0.0,
    fadeInFrac: 0.38,
    shakeScale: 0.15,
    engineMode: 'OFF',
    throttleStart: 0.0,
    throttleEnd: 0.0,
    timeScaleStart: 1.0,
    timeScaleEnd: 1.0,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'imax',
    afterburner: false,
    reverser: false,
    continuousIgn: false,
    cfdSmoke: false,
    schlieren: false,
    flir: false,
    borescopePort: null,
    vectors: false,
    explode: 0,
    dofFocus: 2.3,
    dofAperture: 2.0,
  },
  {
    id: 2,
    act: 'ACT I // PROLOGUE',
    title: 'NACA-1 ANTI-ICE LIP & T12 PITOT RAKE',
    subtitle: 'POLISHED AL 2024 LIP // TAI PICCOLO RING & 5-PORT PT2 RAKE',
    startSec: 3.8,
    endSec: 7.2,
    posWaypoints: [
      [-3.45, 0.55, 2.55],
      [-2.75, 0.48, 3.05],
      [-2.15, 0.26, 3.15],
    ],
    targetWaypoints: [
      [-1.92, 0.28, 0.15],
      [-1.84, 0.08, 0.12],
      [-1.68, -0.22, 0.28],
    ],
    fovStart: 30,
    fovEnd: 28,
    shakeScale: 0.1,
    engineMode: 'OFF',
    viewMode: 'nacelle',
    cutWidthDeg: 0,
    studioTheme: 'obsidian',
    dofFocus: 3.2,
    dofAperture: 2.8,
  },
  {
    id: 3,
    act: 'ACT I // PROLOGUE',
    title: '58 DEG HINGED C-DUCT COWLS OPEN',
    subtitle: 'HYDRAULIC HOLD-OPEN STRUTS // FULL CORE & FADEC ACCESS',
    startSec: 7.2,
    endSec: 11.2,
    posWaypoints: [
      [-0.85, 0.72, 5.25],
      [0.15, 0.92, 5.45],
      [1.05, 0.78, 5.15],
    ],
    targetWaypoints: [
      [-0.15, 0.15, 0.0],
      [0.10, 0.12, 0.0],
      [0.25, 0.08, 0.0],
    ],
    fovStart: 36,
    fovEnd: 34,
    shakeScale: 0.1,
    engineMode: 'OFF',
    viewMode: 'cowls',
    cutWidthDeg: 0,
    studioTheme: 'obsidian',
    dofFocus: 5.3,
    dofAperture: 4.0,
  },
  {
    id: 4,
    act: 'ACT I // PROLOGUE',
    title: 'NASA STF-477 DATA PLATE -> 115 DEG CUTAWAY',
    subtitle: 'LOCKWIRED TITANIUM SPEC PLATE // CHAMFERED CAD SECTION REVEAL',
    startSec: 11.2,
    endSec: 14.5,
    posWaypoints: [
      [-1.15, -0.18, 2.38],
      [-0.78, 0.16, 3.15],
      [-0.20, 0.58, 4.45],
    ],
    targetWaypoints: [
      [-0.92, -0.22, 1.24],
      [-0.42, -0.04, 0.45],
      [0.18, 0.0, 0.0],
    ],
    fovStart: 24,
    fovEnd: 34,
    shakeScale: 0.1,
    engineMode: 'OFF',
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 2.8,
    dofAperture: 2.8,
  },

  // ================= ACT II (14.5 – 28.0s): MECHANICAL STARTUP SEQUENCE =================
  {
    id: 5,
    act: 'ACT II // STARTUP',
    title: '6-GEAR INVOLUTE AGB & LOG-SPIRAL ATS',
    subtitle: '45 PSI PNEUMATIC STARTER ENGAGED // M=4.4MM LIGHTENED SPUR TRAIN',
    startSec: 14.5,
    endSec: 17.5,
    posWaypoints: [
      [-1.38, -0.92, 1.38],
      [-1.12, -0.88, 1.18],
      [-0.88, -0.98, 1.06],
    ],
    targetWaypoints: [
      [-0.36, -0.94, 0.02],
      [-0.34, -0.95, 0.0],
      [-0.28, -0.95, -0.02],
    ],
    fovStart: 28,
    fovEnd: 26,
    engineMode: 'START',
    throttleStart: 0.05,
    throttleEnd: 0.08,
    timeScaleStart: 1.0,
    timeScaleEnd: 1.0,
    viewMode: 'cutaway',
    cutWidthDeg: 130,
    studioTheme: 'obsidian',
    dofFocus: 1.5,
    dofAperture: 2.2,
  },
  {
    id: 6,
    act: 'ACT II // STARTUP',
    title: 'NO. 3 ANALYTIC CHROME BALL BEARING',
    subtitle: 'SILVER-PLATED BRONZE CAGE (0.44X SPOOL) // 65 PSI OIL JETS',
    startSec: 17.5,
    endSec: 20.0,
    posWaypoints: [
      [-0.55, 0.24, 1.32],
      [-0.22, 0.18, 1.18],
      [0.08, 0.14, 1.24],
    ],
    targetWaypoints: [
      [-0.18, 0.04, 0.18],
      [-0.18, 0.02, 0.16],
      [-0.18, 0.02, 0.16],
    ],
    fovStart: 24,
    fovEnd: 22,
    engineMode: 'START',
    viewMode: 'cutaway',
    cutWidthDeg: 145,
    dofFocus: 1.25,
    dofAperture: 2.0,
  },
  {
    id: 7,
    act: 'ACT II // STARTUP',
    title: '90 DEG SPIRAL BEVEL TOWER DRIVE',
    subtitle: 'N2 CORE POWER TAKE-OFF DOWN 6-O-CLOCK INTERCASE STRUT',
    startSec: 20.0,
    endSec: 22.1,
    posWaypoints: [
      [-0.95, -0.35, 1.38],
      [-0.86, -0.58, 1.28],
      [-0.76, -0.78, 1.24],
    ],
    targetWaypoints: [
      [-0.28, -0.22, 0.0],
      [-0.28, -0.52, 0.0],
      [-0.28, -0.78, 0.0],
    ],
    fovStart: 27,
    fovEnd: 26,
    engineMode: 'START',
    viewMode: 'cutaway',
    cutWidthDeg: 135,
    dofFocus: 1.35,
    dofAperture: 2.4,
  },
  {
    id: 8,
    act: 'ACT II // STARTUP',
    title: 'LIVE 5-STAGE HPC VSV MECHANISM',
    subtitle: '5 UNISON RINGS // 160 SPHERICAL ROD-ENDS & HYDRAULIC ACTUATORS',
    startSec: 22.1,
    endSec: 24.1,
    posWaypoints: [
      [-0.25, 0.56, 1.62],
      [0.18, 0.42, 1.48],
      [0.58, 0.34, 1.56],
    ],
    targetWaypoints: [
      [0.05, 0.14, 0.44],
      [0.18, 0.10, 0.46],
      [0.28, 0.08, 0.44],
    ],
    fovStart: 28,
    fovEnd: 26,
    engineMode: 'START',
    throttleStart: 0.15,
    throttleEnd: 0.72,
    viewMode: 'cutaway',
    cutWidthDeg: 120,
    dofFocus: 1.45,
    dofAperture: 2.4,
  },
  {
    id: 9,
    act: 'ACT II // STARTUP',
    title: '12 ARTICULATED VBV SURGE DOORS',
    subtitle: 'SYNCHRONIZED MASTER RING // BYPASS DISCHARGE CHUTES & LVDTS',
    startSec: 24.1,
    endSec: 26.0,
    posWaypoints: [
      [-0.82, 0.68, 1.75],
      [-0.44, 0.54, 1.58],
      [-0.14, 0.46, 1.65],
    ],
    targetWaypoints: [
      [-0.36, 0.22, 0.48],
      [-0.34, 0.24, 0.52],
      [-0.34, 0.20, 0.50],
    ],
    fovStart: 27,
    fovEnd: 26,
    engineMode: 'START',
    throttleStart: 0.10,
    throttleEnd: 0.10,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    dofFocus: 1.5,
    dofAperture: 2.4,
  },
  {
    id: 10,
    act: 'ACT II // STARTUP',
    title: 'HERO SPARK PLUG #1 & FUEL MIST PRIMING',
    subtitle: '24 BISHOP J-TUBES // DUAL-ORIFICE 65-BAR PILOT ATOMIZATION',
    startSec: 26.0,
    endSec: 28.0,
    posWaypoints: [
      [0.42, 0.14, 1.52],
      [0.62, 0.04, 1.32],
      [0.74, -0.06, 1.18],
    ],
    targetWaypoints: [
      [0.78, -0.22, 0.34],
      [0.82, -0.26, 0.36],
      [0.84, -0.28, 0.36],
    ],
    fovStart: 26,
    fovEnd: 22,
    engineMode: 'START',
    throttleStart: 0.12,
    throttleEnd: 0.22,
    viewMode: 'cutaway',
    cutWidthDeg: 135,
    dofFocus: 1.1,
    dofAperture: 2.0,
  },

  // ================= ACT III (28.0 – 43.5s): 20,000V PLASMA IGNITION & LIGHT-OFF =================
  {
    id: 11,
    act: 'ACT III // IGNITION',
    title: '20,000V 3D TUBULAR PLASMA LIGHTNING',
    subtitle: '0.03X PHANTOM 1000 FPS // AL2O3 CERAMIC PLUG & FRACTAL ARC',
    startSec: 28.0,
    endSec: 33.8,
    posWaypoints: [
      [0.64, -0.06, 1.12],
      [0.76, -0.14, 0.98],
      [0.92, -0.18, 1.06],
    ],
    targetWaypoints: [
      [0.84, -0.27, 0.32],
      [0.84, -0.28, 0.30],
      [0.86, -0.26, 0.28],
    ],
    fovStart: 21,
    fovEnd: 23,
    rollStartDeg: 0.0,
    rollEndDeg: -2.0,
    shakeScale: 0.45,
    engineMode: 'COMBUSTION',
    throttleStart: 0.32,
    throttleEnd: 0.48,
    timeScaleStart: 0.03,
    timeScaleEnd: 0.03,
    continuousIgn: true,
    triggerSparks: true,
    viewMode: 'cutaway',
    cutWidthDeg: 140,
    studioTheme: 'imax',
    dofFocus: 0.92,
    dofAperture: 1.8,
  },
  {
    id: 12,
    act: 'ACT III // IGNITION',
    title: '360 DEG COMBUSTOR WAVE -> HPT/LPT PULL',
    subtitle: '0.06X -> 0.14X // CONTINUOUS 2,100 K GAS STREAM ACROSS TURBINES',
    startSec: 33.8,
    endSec: 39.2,
    posWaypoints: [
      [0.82, 0.16, 1.48],
      [1.24, 0.26, 1.98],
      [1.76, 0.34, 2.55],
    ],
    targetWaypoints: [
      [0.95, 0.02, 0.15],
      [1.36, 0.0, 0.10],
      [1.82, 0.0, 0.05],
    ],
    fovStart: 27,
    fovEnd: 33,
    shakeScale: 0.85,
    engineMode: 'COMBUSTION',
    throttleStart: 0.55,
    throttleEnd: 0.88,
    timeScaleStart: 0.06,
    timeScaleEnd: 0.14,
    continuousIgn: false,
    viewMode: 'cutaway',
    cutWidthDeg: 135,
    studioTheme: 'imax',
    dofFocus: 2.1,
    dofAperture: 2.4,
  },
  {
    id: 13,
    act: 'ACT III // IGNITION',
    title: 'SMASH CUT TO 1.00X TOGA FULL POWER',
    subtitle: '380 KN TAKEOFF THRUST // 45:1 OPR & STAGED AFTERBURNER ENGAGED',
    startSec: 39.2,
    endSec: 43.5,
    posWaypoints: [
      [-1.55, 0.62, 5.65],
      [0.45, 0.84, 5.85],
      [2.15, 0.58, 5.25],
    ],
    targetWaypoints: [
      [0.35, 0.0, 0.0],
      [0.85, 0.0, 0.0],
      [1.55, 0.0, 0.0],
    ],
    fovStart: 36,
    fovEnd: 38,
    shakeScale: 1.25,
    engineMode: 'COMBUSTION',
    throttleStart: 1.0,
    throttleEnd: 1.0,
    timeScaleStart: 1.0,
    timeScaleEnd: 1.0,
    afterburner: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 5.5,
    dofAperture: 4.5,
  },

  // ================= ACT IV (43.5 – 67.5s): SUPERSONIC MACH, SURGE, FLIR & BORESCOPE =================
  {
    id: 14,
    act: 'ACT IV // AFTERBURNER',
    title: 'SNORRICAM 18-PETAL IRIDESCENT IRIS FLARE',
    subtitle: '6 HYDRAULIC SYNC RAMS // VARIABLE A8 THROAT & DUAL V-GUTTERS',
    startSec: 43.5,
    endSec: 47.5,
    posWaypoints: [
      [2.55, 0.42, 2.08],
      [3.12, 0.24, 1.86],
      [3.68, 0.14, 1.72],
    ],
    targetWaypoints: [
      [2.95, 0.0, 0.0],
      [3.10, 0.0, 0.0],
      [3.22, 0.0, 0.0],
    ],
    fovStart: 34,
    fovEnd: 31,
    rollStartDeg: -2.0,
    rollEndDeg: 3.0,
    shakeScale: 1.3,
    engineMode: 'COMBUSTION',
    throttleStart: 1.0,
    throttleEnd: 1.0,
    afterburner: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'imax',
    dofFocus: 2.0,
    dofAperture: 2.8,
  },
  {
    id: 15,
    act: 'ACT IV // AFTERBURNER',
    title: 'VERTIGO DOLLY-ZOOM — 8 MACH DIAMONDS',
    subtitle: '40 DEG -> 22 DEG OPTICAL DOLLY-ZOOM // PRANDTL-MEYER SHOCK CELL TRAIN',
    startSec: 47.5,
    endSec: 52.2,
    posWaypoints: [
      [4.55, 0.34, 3.35],
      [4.70, 0.36, 4.65],
      [4.85, 0.38, 6.25],
    ],
    targetWaypoints: [
      [4.65, 0.0, 0.0],
      [4.75, 0.0, 0.0],
      [4.85, 0.0, 0.0],
    ],
    fovStart: 40,
    fovEnd: 22,
    dollyZoom: true,
    shakeScale: 1.1,
    engineMode: 'COMBUSTION',
    throttleStart: 1.0,
    throttleEnd: 1.0,
    afterburner: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'imax',
    dofFocus: 4.8,
    dofAperture: 3.6,
  },
  {
    id: 16,
    act: 'ACT IV // AFTERBURNER',
    title: 'DOWN-THE-BARREL SUPERSONIC TAILPIPE',
    subtitle: '+6 DEG DUTCH ROLL // VON KARMAN PLUG & 16-LOBE FORCED MIXER',
    startSec: 52.2,
    endSec: 55.6,
    posWaypoints: [
      [7.15, 0.72, 1.95],
      [6.45, 0.56, 1.38],
      [5.85, 0.42, 0.96],
    ],
    targetWaypoints: [
      [2.65, 0.0, 0.0],
      [2.50, 0.0, 0.0],
      [2.35, 0.0, 0.0],
    ],
    fovStart: 30,
    fovEnd: 34,
    rollStartDeg: 2.0,
    rollEndDeg: 6.0,
    shakeScale: 1.35,
    engineMode: 'COMBUSTION',
    throttleStart: 1.0,
    throttleEnd: 1.0,
    afterburner: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'imax',
    dofFocus: 3.9,
    dofAperture: 3.2,
  },
  {
    id: 17,
    act: 'ACT IV // SURGE',
    title: 'COMPRESSOR SURGE & VBV RECOVERY',
    subtitle: 'INLET FLASHBACK TRANSIENT // FADEC VBV DUMP & AUTOMATIC RELIGHT',
    startSec: 55.6,
    endSec: 59.6,
    posWaypoints: [
      [-3.55, 0.52, 2.75],
      [-2.85, 0.36, 3.25],
      [-1.75, 0.42, 3.55],
    ],
    targetWaypoints: [
      [-1.18, 0.02, 0.0],
      [-0.78, 0.0, 0.0],
      [-0.35, 0.05, 0.15],
    ],
    fovStart: 35,
    fovEnd: 33,
    rollStartDeg: -3.0,
    rollEndDeg: 1.0,
    shakeScale: 1.85,
    engineMode: 'COMBUSTION',
    throttleStart: 0.92,
    throttleEnd: 0.78,
    afterburner: false,
    triggerSurge: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 3.5,
    dofAperture: 3.5,
  },
  {
    id: 18,
    act: 'ACT IV // DIAGNOSTICS',
    title: 'FLIR IRONBOW THERMAL IR SWEEP',
    subtitle: 'LWIR 8–14 UM // 15 C INLET TO 1,780 K HPT BLACKBODY GRADIENT',
    startSec: 59.6,
    endSec: 63.4,
    posWaypoints: [
      [-1.45, 0.65, 5.45],
      [0.65, 0.78, 5.35],
      [2.65, 0.55, 5.15],
    ],
    targetWaypoints: [
      [-0.10, 0.0, 0.0],
      [0.85, 0.0, 0.0],
      [1.75, 0.0, 0.0],
    ],
    fovStart: 35,
    fovEnd: 35,
    shakeScale: 0.5,
    engineMode: 'COMBUSTION',
    throttleStart: 0.88,
    throttleEnd: 0.88,
    afterburner: true,
    flir: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 5.4,
    dofAperture: 5.6,
  },
  {
    id: 19,
    act: 'ACT IV // DIAGNOSTICS',
    title: '3-PORT BORESCOPE — HPT STAGE-1 NGV #1',
    subtitle: '0.18X SLOW-MO // LED RING & EXPOSED SERPENTINE COOLING CHANNEL',
    startSec: 63.4,
    endSec: 67.5,
    posWaypoints: [
      [1.23, 0.44, 0.25],
      [1.24, 0.41, 0.22],
      [1.24, 0.39, 0.20],
    ],
    targetWaypoints: [
      [1.25, 0.35, 0.07],
      [1.28, 0.36, 0.06],
      [1.31, 0.36, 0.05],
    ],
    fovStart: 46,
    fovEnd: 42,
    shakeScale: 0.2,
    engineMode: 'COMBUSTION',
    throttleStart: 0.55,
    throttleEnd: 0.55,
    timeScaleStart: 0.18,
    timeScaleEnd: 0.18,
    afterburner: false,
    flir: false,
    borescopePort: 'hpt',
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    dofFocus: 0.25,
    dofAperture: 4.0,
  },

  // ================= ACT V (67.5 – 83.0s): AERODYNAMICS, SCHLIEREN & REVERSE THRUST =================
  {
    id: 20,
    act: 'ACT V // AERODYNAMICS',
    title: '96 WALL-CONTAINED NASA SMOKE RIBBONS',
    subtitle: 'LAMINAR INTAKE STREAMLINES // 9.2:1 BYPASS VS CORE COMPRESSION',
    startSec: 67.5,
    endSec: 71.8,
    posWaypoints: [
      [-2.15, 0.85, 6.25],
      [0.35, 1.05, 6.45],
      [2.45, 0.82, 6.15],
    ],
    targetWaypoints: [
      [0.25, 0.0, 0.0],
      [0.55, 0.0, 0.0],
      [1.05, 0.0, 0.0],
    ],
    fovStart: 36,
    fovEnd: 36,
    shakeScale: 0.5,
    engineMode: 'COMBUSTION',
    throttleStart: 0.82,
    throttleEnd: 0.88,
    timeScaleStart: 1.0,
    timeScaleEnd: 1.0,
    afterburner: false,
    borescopePort: null,
    cfdSmoke: true,
    schlieren: false,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 6.4,
    dofAperture: 5.6,
  },
  {
    id: 21,
    act: 'ACT V // AERODYNAMICS',
    title: 'OPTICAL SCHLIEREN SHOCK ARCS',
    subtitle: 'DENSITY-GRADIENT REFRACTION // SUPERSONIC FAN TIP & EXHAUST SHOCKS',
    startSec: 71.8,
    endSec: 75.2,
    posWaypoints: [
      [1.65, 0.45, 5.45],
      [2.85, 0.36, 5.15],
      [3.95, 0.28, 4.95],
    ],
    targetWaypoints: [
      [2.65, 0.0, 0.0],
      [3.45, 0.0, 0.0],
      [4.10, 0.0, 0.0],
    ],
    fovStart: 33,
    fovEnd: 31,
    shakeScale: 0.7,
    engineMode: 'COMBUSTION',
    throttleStart: 0.96,
    throttleEnd: 1.0,
    afterburner: true,
    cfdSmoke: true,
    schlieren: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 5.2,
    dofAperture: 4.5,
  },
  {
    id: 22,
    act: 'ACT V // REVERSER',
    title: '45 DEG CASCADE REVERSE THRUST',
    subtitle: 'TRANSLATING COWL AFT + 12 FOLDING BLOCKER DOORS // FORWARD DEFLECTION',
    startSec: 75.2,
    endSec: 79.4,
    posWaypoints: [
      [-1.55, 0.55, 5.15],
      [-0.25, 0.62, 4.85],
      [0.85, 0.48, 4.75],
    ],
    targetWaypoints: [
      [0.45, 0.05, 0.0],
      [0.55, 0.02, 0.0],
      [0.65, 0.0, 0.0],
    ],
    fovStart: 35,
    fovEnd: 34,
    shakeScale: 1.15,
    engineMode: 'COMBUSTION',
    throttleStart: 0.85,
    throttleEnd: 0.85,
    afterburner: false,
    reverser: true,
    cfdSmoke: true,
    schlieren: false,
    viewMode: 'nacelle',
    cutWidthDeg: 0,
    studioTheme: 'obsidian',
    dofFocus: 4.9,
    dofAperture: 4.0,
  },
  {
    id: 23,
    act: 'ACT V // REVERSER',
    title: 'LOW HERO PASS — REVERSER STOW',
    subtitle: 'SLEEVE RETRACTION // SMOOTH AERODYNAMIC BYPASS RE-INTEGRATION',
    startSec: 79.4,
    endSec: 83.0,
    posWaypoints: [
      [2.65, -0.45, 4.55],
      [0.85, -0.35, 4.85],
      [-1.05, -0.15, 5.25],
    ],
    targetWaypoints: [
      [0.75, 0.02, 0.0],
      [0.35, 0.04, 0.0],
      [0.10, 0.05, 0.0],
    ],
    fovStart: 36,
    fovEnd: 35,
    rollStartDeg: 2.0,
    rollEndDeg: 0.0,
    shakeScale: 0.6,
    engineMode: 'COMBUSTION',
    throttleStart: 0.65,
    throttleEnd: 0.55,
    reverser: false,
    cfdSmoke: false,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 5.0,
    dofAperture: 4.0,
  },

  // ================= ACT VI (83.0 – 105.0s): EXPLODED ANATOMY & FINALE =================
  {
    id: 24,
    act: 'ACT VI // ANATOMY',
    title: '90% EXPLODED AXIAL TEARDOWN + PART 20 VECTORS',
    subtitle: '12 MODULAR ASSEMBLIES // NET AXIAL THRUST LOAD PATH VECTORS',
    startSec: 83.0,
    endSec: 88.0,
    posWaypoints: [
      [-1.85, 1.35, 8.65],
      [0.45, 1.55, 9.25],
      [2.55, 1.25, 8.85],
    ],
    targetWaypoints: [
      [0.45, 0.0, 0.0],
      [0.55, 0.0, 0.0],
      [0.65, 0.0, 0.0],
    ],
    fovStart: 38,
    fovEnd: 38,
    shakeScale: 0.2,
    engineMode: 'COMBUSTION',
    throttleStart: 0.65,
    throttleEnd: 0.65,
    explode: 0.90,
    vectors: true,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 9.0,
    dofAperture: 6.4,
  },
  {
    id: 25,
    act: 'ACT VI // ANATOMY',
    title: 'COAXIAL CENTERLINE FLY-THROUGH',
    subtitle: 'N1 INNER & N2 OUTER SHAFTS // 6 WINDOWED BRONZE BEARINGS',
    startSec: 88.0,
    endSec: 92.5,
    posWaypoints: [
      [-2.35, 0.58, 2.35],
      [0.25, 0.46, 1.92],
      [2.85, 0.54, 2.25],
    ],
    targetWaypoints: [
      [-0.45, 0.0, 0.0],
      [0.85, 0.0, 0.0],
      [2.15, 0.0, 0.0],
    ],
    fovStart: 34,
    fovEnd: 34,
    shakeScale: 0.25,
    engineMode: 'COMBUSTION',
    throttleStart: 0.42,
    throttleEnd: 0.35,
    explode: 0.85,
    vectors: false,
    viewMode: 'cutaway',
    cutWidthDeg: 135,
    studioTheme: 'obsidian',
    dofFocus: 2.3,
    dofAperture: 2.8,
  },
  {
    id: 26,
    act: 'ACT VI // COOLDOWN',
    title: 'REASSEMBLY & BLACKBODY COOL-DOWN',
    subtitle: 'FUEL CUTOFF // THERMAL INCANDESCENCE DECAY & SPOOL WIND-DOWN',
    startSec: 92.5,
    endSec: 97.0,
    posWaypoints: [
      [2.35, 0.88, 5.75],
      [0.85, 0.96, 5.95],
      [-0.55, 0.92, 6.15],
    ],
    targetWaypoints: [
      [0.95, 0.0, 0.0],
      [0.55, 0.0, 0.0],
      [0.35, 0.0, 0.0],
    ],
    fovStart: 36,
    fovEnd: 36,
    shakeScale: 0.1,
    engineMode: 'OFF',
    throttleStart: 0.0,
    throttleEnd: 0.0,
    explode: 0.0,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 5.8,
    dofAperture: 4.0,
  },
  {
    id: 27,
    act: 'ACT VI // FINALE',
    title: 'STF-477 DIGITAL TWIN HERO PORTRAIT',
    subtitle: 'GE90-CLASS HIGH-BYPASS TWIN-SPOOL TURBOFAN // V11 TITAN',
    startSec: 97.0,
    endSec: 101.2,
    posWaypoints: [
      [-1.15, 0.95, 6.65],
      [0.35, 1.02, 6.85],
      [1.45, 0.88, 6.65],
    ],
    targetWaypoints: [
      [0.35, -0.04, 0.0],
      [0.42, -0.04, 0.0],
      [0.48, -0.04, 0.0],
    ],
    fovStart: 36,
    fovEnd: 35,
    shakeScale: 0.4,
    engineMode: 'COMBUSTION',
    throttleStart: 0.78,
    throttleEnd: 0.78,
    afterburner: false,
    explode: 0.0,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'obsidian',
    dofFocus: 6.7,
    dofAperture: 4.5,
  },
  {
    id: 28,
    act: 'ACT VI // FINALE',
    title: 'ECLIPSE FINALE',
    subtitle: 'STF-477 V11 TITAN // PRECISION AEROSPACE DIGITAL TWIN',
    startSec: 101.2,
    endSec: 105.0,
    posWaypoints: [
      [1.45, 0.88, 6.65],
      [0.75, 0.94, 7.25],
      [-0.15, 0.98, 7.95],
    ],
    targetWaypoints: [
      [0.48, -0.04, 0.0],
      [0.42, -0.04, 0.0],
      [0.35, -0.04, 0.0],
    ],
    fovStart: 35,
    fovEnd: 34,
    fadeOutFrac: 0.45,
    shakeScale: 0.25,
    engineMode: 'COMBUSTION',
    throttleStart: 0.78,
    throttleEnd: 0.65,
    viewMode: 'cutaway',
    cutWidthDeg: 115,
    studioTheme: 'imax',
    dofFocus: 7.4,
    dofAperture: 4.0,
  },
];

export interface FilmDirectorCallbacks {
  onApplyViewMode: (mode: ViewMode, cutWidthDeg: number) => void;
  onApplyTheme: (theme: StudioTheme) => void;
  onApplyCfdSmoke: (enabled: boolean) => void;
  onApplySchlieren: (enabled: boolean) => void;
  onApplyFlir: (enabled: boolean) => void;
  onApplyBorescope: (port: BorescopePortKey | null) => void;
  onApplyVectors: (enabled: boolean) => void;
  onApplyExplode: (factor: number) => void;
  onApplyDof: (focusDist: number, aperture: number) => void;
  onApplyFade: (opacity: number) => void;
  onShotChange: (shot: FilmShot) => void;
  onPlaybackStateChange?: (playing: boolean, paused: boolean) => void;
  onFinish: () => void;
}

/** Quintic smootherstep 6u^5 - 15u^4 + 10u^3 for cinema camera acceleration/deceleration */
export function smootherstep(u: number): number {
  const x = Math.max(0, Math.min(1, u));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * True Spline Rail & Quaternion Camera Rig:
 * Evaluates centripetal Catmull-Rom position & target splines, applies optical Vertigo Dolly-Zoom coupling,
 * quaternion lookAt + smooth local Z Dutch roll, and continuous multi-frequency harmonic thrust vibration.
 */
export class CameraRail {
  private readonly posCurves = new Map<number, THREE.CatmullRomCurve3>();
  private readonly tgtCurves = new Map<number, THREE.CatmullRomCurve3>();

  // Scratch math objects (zero per-frame heap allocations!)
  private readonly posOut = new THREE.Vector3();
  private readonly tgtOut = new THREE.Vector3();
  private readonly dirTmp = new THREE.Vector3();
  private readonly lookMat = new THREE.Matrix4();
  private readonly baseQuat = new THREE.Quaternion();
  private readonly rollQuat = new THREE.Quaternion();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);

  constructor(shots: FilmShot[]) {
    for (const s of shots) {
      const pPts = s.posWaypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const tPts = s.targetWaypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      this.posCurves.set(s.id, new THREE.CatmullRomCurve3(pPts, false, 'centripetal', 0.5));
      this.tgtCurves.set(s.id, new THREE.CatmullRomCurve3(tPts, false, 'centripetal', 0.5));
    }
  }

  public evaluate(
    shot: FilmShot,
    rawU: number,
    simSec: number,
    thrustKN: number,
    camera: THREE.PerspectiveCamera,
    outTarget: THREE.Vector3,
  ): void {
    const posCurve = this.posCurves.get(shot.id);
    const tgtCurve = this.tgtCurves.get(shot.id);
    if (!posCurve || !tgtCurve) return;

    const u = smootherstep(rawU);
    posCurve.getPoint(u, this.posOut);
    tgtCurve.getPoint(u, this.tgtOut);

    // Optical FOV interpolation
    let fov = THREE.MathUtils.lerp(shot.fovStart, shot.fovEnd, u);

    // True Vertigo Dolly-Zoom optical coupling: d(u) * tan(fov(u)/2) = const = d0 * tan(fov0/2)
    if (shot.dollyZoom) {
      const p0 = posCurve.getPoint(0);
      const t0 = tgtCurve.getPoint(0);
      const d0 = Math.max(0.5, p0.distanceTo(t0));
      const halfTan0 = Math.tan(THREE.MathUtils.degToRad(shot.fovStart * 0.5));
      const halfTanCur = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
      const desiredDist = Math.max(1.2, (d0 * halfTan0) / Math.max(0.05, halfTanCur));
      this.dirTmp.subVectors(this.posOut, this.tgtOut).normalize();
      this.posOut.copy(this.tgtOut).addScaledVector(this.dirTmp, desiredDist);
    }

    // Continuous multi-frequency harmonic thrust vibration scaled by live thrustKN
    const shakeNorm = Math.min(1.4, Math.max(0, thrustKN / 320)) * (shot.shakeScale ?? 1.0);
    if (shakeNorm > 0.005) {
      const vibAmp = 0.0068 * shakeNorm;
      const hx = Math.sin(simSec * 31.0) * 0.5 + Math.sin(simSec * 47.0) * 0.3 + Math.cos(simSec * 61.0) * 0.2;
      const hy = Math.cos(simSec * 37.0) * 0.5 + Math.sin(simSec * 53.0) * 0.3 + Math.sin(simSec * 67.0) * 0.2;
      const hz = Math.sin(simSec * 29.0) * 0.5 + Math.cos(simSec * 43.0) * 0.3 + Math.sin(simSec * 59.0) * 0.2;
      this.posOut.x += hx * vibAmp;
      this.posOut.y += hy * vibAmp;
      this.posOut.z += hz * vibAmp * 0.65;
    }

    camera.position.copy(this.posOut);
    outTarget.copy(this.tgtOut);

    // Quaternion orientation from lookAt matrix + smooth local Z Dutch roll
    this.lookMat.lookAt(this.posOut, this.tgtOut, this.worldUp);
    this.baseQuat.setFromRotationMatrix(this.lookMat);

    const rollDeg = THREE.MathUtils.lerp(shot.rollStartDeg ?? 0, shot.rollEndDeg ?? 0, u);
    if (Math.abs(rollDeg) > 1e-4) {
      this.rollQuat.setFromAxisAngle(this.zAxis, THREE.MathUtils.degToRad(rollDeg));
      this.baseQuat.multiply(this.rollQuat);
    }

    camera.quaternion.copy(this.baseQuat);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

export class FilmDirector {
  public playing = false;
  public paused = false;
  public elapsedSec = 0;
  public currentShotIndex = -1;
  public readonly currentLookTarget = new THREE.Vector3(0.35, -0.04, 0);

  private readonly rail = new CameraRail(FILM_SHOTS);
  private lastCallbacks: FilmDirectorCallbacks | null = null;

  public start(fromSec = 0, cb?: FilmDirectorCallbacks): void {
    this.playing = true;
    this.paused = false;
    this.elapsedSec = Math.max(0, Math.min(FILM_TOTAL_DURATION, fromSec));
    this.currentShotIndex = -1;
    if (cb) this.lastCallbacks = cb;
    this.lastCallbacks?.onPlaybackStateChange?.(true, false);
  }

  public stop(): void {
    const wasPlaying = this.playing;
    this.playing = false;
    this.paused = false;
    this.currentShotIndex = -1;
    if (wasPlaying) {
      this.lastCallbacks?.onApplyFade(0);
      this.lastCallbacks?.onPlaybackStateChange?.(false, false);
    }
  }

  public togglePause(): boolean {
    if (!this.playing) return false;
    this.paused = !this.paused;
    this.lastCallbacks?.onPlaybackStateChange?.(true, this.paused);
    return this.paused;
  }

  public seekTo(sec: number): void {
    this.elapsedSec = Math.max(0, Math.min(FILM_TOTAL_DURATION - 0.01, sec));
    this.currentShotIndex = -1; // Force full shot cue re-application on next tick
  }

  public jumpToShot(shotIndex: number, cb?: FilmDirectorCallbacks): void {
    const clamped = Math.max(0, Math.min(FILM_SHOTS.length - 1, shotIndex));
    const shot = FILM_SHOTS[clamped];
    this.start(shot.startSec + 0.01, cb);
  }

  public prevShot(): void {
    const cur = this.getShotAt(this.elapsedSec);
    const idx = Math.max(0, cur.id - 2);
    this.seekTo(FILM_SHOTS[idx].startSec + 0.01);
  }

  public nextShot(): void {
    const cur = this.getShotAt(this.elapsedSec);
    const idx = Math.min(FILM_SHOTS.length - 1, cur.id);
    this.seekTo(FILM_SHOTS[idx].startSec + 0.01);
  }

  public restart(): void {
    this.seekTo(0);
    this.paused = false;
    this.playing = true;
    this.lastCallbacks?.onPlaybackStateChange?.(true, false);
  }

  public getShotAt(sec: number): FilmShot {
    const t = Math.max(0, Math.min(FILM_TOTAL_DURATION, sec));
    for (let i = 0; i < FILM_SHOTS.length; i++) {
      const s = FILM_SHOTS[i];
      if (t >= s.startSec && t < s.endSec) return s;
    }
    return FILM_SHOTS[FILM_SHOTS.length - 1];
  }

  /**
   * Evaluates deterministic camera rail, quaternion orientation, fade overlay, and all engine/CAD/optics cues
   * at any exact timestamp `simSec`. Shared identically by real-time cinema playback and WebCodecs offline export!
   */
  public evaluateAtTime(
    simSec: number,
    camera: THREE.PerspectiveCamera,
    outTarget: THREE.Vector3,
    physics: TurbofanPhysicsEngine,
    cb: FilmDirectorCallbacks,
  ): FilmShot {
    this.lastCallbacks = cb;
    const clampedSec = Math.max(0, Math.min(FILM_TOTAL_DURATION, simSec));
    const shot = this.getShotAt(clampedSec);
    const shotDuration = Math.max(0.05, shot.endSec - shot.startSec);
    const rawU = Math.max(0, Math.min(1, (clampedSec - shot.startSec) / shotDuration));

    // Apply discrete shot-entry cues whenever crossing into a new shot (or seeking)
    if (shot.id !== this.currentShotIndex) {
      this.currentShotIndex = shot.id;

      if (shot.engineMode !== undefined && physics.mode !== shot.engineMode) {
        physics.setMode(shot.engineMode, shot.engineMode === 'COMBUSTION');
      }
      if (shot.viewMode !== undefined) {
        cb.onApplyViewMode(shot.viewMode, shot.cutWidthDeg ?? 115);
      }
      if (shot.studioTheme !== undefined) {
        cb.onApplyTheme(shot.studioTheme);
      }
      cb.onApplyCfdSmoke(Boolean(shot.cfdSmoke));
      cb.onApplySchlieren(Boolean(shot.schlieren));
      cb.onApplyFlir(Boolean(shot.flir));
      cb.onApplyBorescope(shot.borescopePort ?? null);
      cb.onApplyVectors(Boolean(shot.vectors));
      cb.onApplyExplode(shot.explode ?? 0);

      if (shot.afterburner !== undefined) physics.afterburnerEnabled = shot.afterburner;
      else physics.afterburnerEnabled = false;

      if (shot.reverser !== undefined) physics.reverserCmd = shot.reverser;
      else physics.reverserCmd = false;

      if (shot.continuousIgn !== undefined) physics.continuousIgn = shot.continuousIgn;
      else physics.continuousIgn = false;

      if (shot.triggerSparks) physics.triggerTestSparks(4.5);
      if (shot.triggerSurge) physics.triggerSurge();

      if (shot.dofFocus !== undefined && shot.dofAperture !== undefined) {
        cb.onApplyDof(shot.dofFocus, shot.dofAperture);
      }
      cb.onShotChange(shot);
    }

    // Continuous per-frame interpolated propulsion cues
    if (shot.throttleStart !== undefined && shot.throttleEnd !== undefined) {
      physics.throttle = THREE.MathUtils.lerp(shot.throttleStart, shot.throttleEnd, rawU);
    }
    if (shot.timeScaleStart !== undefined && shot.timeScaleEnd !== undefined) {
      physics.timeScale = THREE.MathUtils.lerp(shot.timeScaleStart, shot.timeScaleEnd, rawU);
    } else if (shot.timeScaleStart === undefined && shot.timeScaleEnd === undefined && physics.timeScale !== 1.0) {
      physics.timeScale = 1.0;
    }

    // Compute prologue fade-from-black & eclipse finale fade-to-black overlay opacity
    let fadeOpacity = 0.0;
    if (shot.fadeInFrac && rawU < shot.fadeInFrac) {
      fadeOpacity = Math.max(fadeOpacity, 1.0 - smootherstep(rawU / shot.fadeInFrac));
    }
    if (shot.fadeOutFrac && rawU > 1.0 - shot.fadeOutFrac) {
      fadeOpacity = Math.max(fadeOpacity, smootherstep((rawU - (1.0 - shot.fadeOutFrac)) / shot.fadeOutFrac));
    }
    cb.onApplyFade(fadeOpacity);

    // Evaluate multi-point spline rail + Vertigo Dolly-Zoom + Quaternion roll + thrust vibration
    this.rail.evaluate(shot, rawU, clampedSec, physics.thrustKN, camera, this.currentLookTarget);
    outTarget.copy(this.currentLookTarget);
    return shot;
  }

  public update(
    dtReal: number,
    camera: THREE.PerspectiveCamera,
    outTarget: THREE.Vector3,
    physics: TurbofanPhysicsEngine,
    cb: FilmDirectorCallbacks,
  ): void {
    if (!this.playing) return;
    if (!this.paused) {
      this.elapsedSec += dtReal;
    }
    if (this.elapsedSec >= FILM_TOTAL_DURATION) {
      this.stop();
      cb.onFinish();
      return;
    }
    this.evaluateAtTime(this.elapsedSec, camera, outTarget, physics, cb);
  }
}
