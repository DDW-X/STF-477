import * as THREE from 'three';
import type { ViewMode } from '../config/state';
import type { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';

export interface FilmShot {
  id: number;
  act: string;
  title: string;
  subtitle: string;
  startSec: number;
  endSec: number;
  camStart: [number, number, number];
  camEnd: [number, number, number];
  targetStart: [number, number, number];
  targetEnd: [number, number, number];
  fov?: number;
  dofFocus?: number;
  dofAperture?: number;
  viewMode?: ViewMode;
  cutWidthDeg?: number;
  throttle?: number;
  afterburner?: boolean;
  reverser?: boolean;
  sparkTest?: boolean;
  cfdSmoke?: boolean;
  flir?: boolean;
  explode?: number;
  timeScale?: number;
}

/**
 * 105-Second 28-Shot IMAX Film Choreography across Acts I–VI.
 */
export const FILM_SHOTS: FilmShot[] = [
  // ACT I — PROLOGUE & COLD SECTION (0-20s)
  { id: 1, act: 'ACT I', title: 'ECLIPSE PROLOGUE', subtitle: '20 DEG MACRO // CARBON SCIMITAR FAN', startSec: 0, endSec: 4, camStart: [-3.4, 0.35, 2.8], camEnd: [-2.6, 0.15, 2.2], targetStart: [-1.4, 0, 0], targetEnd: [-1.25, 0, 0], viewMode: 'cutaway', cutWidthDeg: 115, throttle: 0.45, dofFocus: 2.9, dofAperture: 2.2 },
  { id: 2, act: 'ACT I', title: 'NACA-1 HEATED LIP', subtitle: 'TAI PICCOLO ANTI-ICE // ACOUSTIC HONEYCOMB', startSec: 4, endSec: 7.5, camStart: [-2.7, 0.65, 1.9], camEnd: [-1.9, 0.45, 2.1], targetStart: [-1.8, 0.25, 0], targetEnd: [-1.4, 0.1, 0], throttle: 0.55 },
  { id: 3, act: 'ACT I', title: '24 WIDE-CHORD CDA BLADES', subtitle: '2x2 TWILL CFRP // TITANIUM LEADING EDGE', startSec: 7.5, endSec: 11.5, camStart: [-2.2, -0.1, 1.75], camEnd: [-1.6, 0.35, 1.95], targetStart: [-1.25, 0.1, 0], targetEnd: [-1.1, 0.05, 0], throttle: 0.62, timeScale: 0.25 },
  { id: 4, act: 'ACT I', title: '44 BYPASS OGVS & SPLITTER', subtitle: '8.0:1 HIGH-BYPASS FLOW DIVIDER', startSec: 11.5, endSec: 15.5, camStart: [-1.4, 0.55, 1.95], camEnd: [-0.85, 0.48, 1.85], targetStart: [-0.85, 0.1, 0], targetEnd: [-0.65, 0.08, 0], throttle: 0.65, timeScale: 1.0 },
  { id: 5, act: 'ACT I', title: '3-STAGE LPC & 12 VBV DOORS', subtitle: '8-STRUT CAST TITANIUM INTERMEDIATE CASE', startSec: 15.5, endSec: 20, camStart: [-1.05, 0.45, 1.75], camEnd: [-0.55, 0.52, 1.7], targetStart: [-0.62, 0.06, 0], targetEnd: [-0.42, 0.04, 0], throttle: 0.52 },

  // ACT II — HIGH-PRESSURE COMPRESSOR & AGB GEAR TRAIN (20-38s)
  { id: 6, act: 'ACT II', title: '10-STAGE HPC BLISKS', subtitle: '45.0:1 OPR // LIVE PITCHING STAGE 1-5 VSV', startSec: 20, endSec: 24, camStart: [-0.35, 0.42, 1.55], camEnd: [0.35, 0.38, 1.48], targetStart: [0.0, 0.05, 0], targetEnd: [0.25, 0.05, 0], throttle: 0.72 },
  { id: 7, act: 'ACT II', title: 'ARTICULATED VSV LINKAGES', subtitle: 'INSTANCED CLEVIS LEVERS & TORQUE-STRIPE FLANGES', startSec: 24, endSec: 28, camStart: [0.15, 0.62, 1.35], camEnd: [0.45, 0.48, 1.25], targetStart: [0.12, 0.12, 0], targetEnd: [0.28, 0.08, 0], throttle: 0.32 },
  { id: 8, act: 'ACT II', title: 'RADIAL TOWER & AGB TRAIN', subtitle: '6-GEAR METRIC m=4.4mm INVOLUTE SPUR TRAIN', startSec: 28, endSec: 33, camStart: [-0.55, -0.95, 1.45], camEnd: [-0.35, -0.82, 1.32], targetStart: [-0.58, -0.88, 0], targetEnd: [-0.52, -0.86, 0], throttle: 0.68 },
  { id: 9, act: 'ACT II', title: '6 WINDOWED EPICYCLIC BEARINGS', subtitle: 'COAXIAL N1/N2 SHAFTS // BRONZE CAGES', startSec: 33, endSec: 38, camStart: [-0.25, 0.15, 1.55], camEnd: [0.55, 0.18, 1.52], targetStart: [0.0, 0, 0], targetEnd: [0.42, 0, 0], throttle: 0.74 },

  // ACT III — 20kV IGNITION, PRESSURIZED FUEL SPRAY & CONTINUOUS FIRE (38-60s)
  { id: 10, act: 'ACT III', title: 'DUAL-ORIFICE AIRSPRAY ATOMIZERS', subtitle: '24 SWIRL CUPS // 45 DEG PILOT + 72 DEG MAIN CONES', startSec: 38, endSec: 42.5, camStart: [0.68, 0.18, 1.24], camEnd: [0.95, 0.06, 1.16], targetStart: [0.82, 0.04, 0.05], targetEnd: [0.92, 0.02, 0.04], throttle: 0.78, sparkTest: true, timeScale: 0.35 },
  { id: 11, act: 'ACT III', title: '20,000V PLASMA ARC LIGHT-OFF', subtitle: '4x CNC SPARK IGNITERS // 360 DEG IGNITION WAVE', startSec: 42.5, endSec: 47, camStart: [0.92, -0.08, 1.12], camEnd: [1.14, 0.12, 1.18], targetStart: [0.88, 0.05, 0.06], targetEnd: [1.0, 0.02, 0.04], throttle: 0.88, sparkTest: true, timeScale: 0.15 },
  { id: 12, act: 'ACT III', title: 'CONTINUOUS CORE-TO-TURBINE FIRE', subtitle: 'BACKSIDE DEPTH-OCCLUDED PLASMA THROUGH HPT & LPT', startSec: 47, endSec: 52, camStart: [1.05, 0.16, 1.48], camEnd: [1.72, 0.22, 1.54], targetStart: [1.15, 0.02, 0], targetEnd: [1.58, 0.02, 0], throttle: 0.94, timeScale: 1.0 },
  { id: 13, act: 'ACT III', title: 'SINGLE-CRYSTAL FILM-COOLED HPT', subtitle: 'EXPOSED STAGE-1 NGV SERPENTINE COOLING PASSAGE', startSec: 52, endSec: 56, camStart: [1.18, 0.24, 1.18], camEnd: [1.46, 0.18, 1.24], targetStart: [1.26, 0.06, 0], targetEnd: [1.38, 0.04, 0], throttle: 0.96 },
  { id: 14, act: 'ACT III', title: '5-STAGE Z-SHROUD LPT & 7 ACC RINGS', subtitle: '10 RADIAL EGT THERMOCOUPLE PROBES', startSec: 56, endSec: 60, camStart: [1.62, 0.38, 1.56], camEnd: [2.14, 0.34, 1.62], targetStart: [1.74, 0.02, 0], targetEnd: [1.96, 0.02, 0], throttle: 0.92 },

  // ACT IV — STAGED AFTERBURNER & SUPERSONIC MACH DIAMONDS (60-76s)
  { id: 15, act: 'ACT IV', title: '16-LOBE MIXER & V-GUTTER RINGS', subtitle: '12 RADIAL AUGMENTOR FUEL SPRAYBARS', startSec: 60, endSec: 64, camStart: [2.22, 0.34, 1.62], camEnd: [2.75, 0.28, 1.72], targetStart: [2.35, 0, 0], targetEnd: [2.58, 0, 0], throttle: 0.96, afterburner: true },
  { id: 16, act: 'ACT IV', title: 'STAGED AFTERBURNER ZONE 5', subtitle: '18-PETAL VARIABLE IRIS A8 EXPANSION', startSec: 64, endSec: 68, camStart: [3.25, 0.42, 2.25], camEnd: [4.25, 0.52, 2.65], targetStart: [2.85, 0, 0], targetEnd: [3.45, 0, 0], throttle: 1.0, afterburner: true },
  { id: 17, act: 'ACT IV', title: '8 STANDING MACH DIAMONDS', subtitle: '56-STEP BEER-LAMBERT SUPERSONIC PLUME', startSec: 68, endSec: 72, camStart: [4.85, 0.68, 3.15], camEnd: [5.45, 0.32, 2.45], targetStart: [3.5, 0, 0], targetEnd: [3.95, 0, 0], throttle: 1.0, afterburner: true },
  { id: 18, act: 'ACT IV', title: 'FULL THRUST PROFILE', subtitle: 'CONTINUOUS COMBUSTOR-TO-MACH PLASMA STREAM', startSec: 72, endSec: 76, camStart: [1.65, 0.65, 4.95], camEnd: [0.45, 0.72, 5.15], targetStart: [1.1, 0, 0], targetEnd: [0.65, 0, 0], throttle: 1.0, afterburner: true },

  // ACT V — DIAGNOSTICS: FLIR, CFD WIND TUNNEL & CASCADE REVERSER (76-94s)
  { id: 19, act: 'ACT V', title: 'FLIR IRONBOW THERMAL IR', subtitle: 'LWIR 8-14 UM // LIVE BLACKBODY SIGNATURE', startSec: 76, endSec: 80, camStart: [0.95, 0.58, 4.45], camEnd: [1.95, 0.48, 4.15], targetStart: [0.85, 0, 0], targetEnd: [1.35, 0, 0], throttle: 0.9, afterburner: false, flir: true },
  { id: 20, act: 'ACT V', title: '96-RIBBON CFD WIND TUNNEL', subtitle: 'WALL-CONTAINED NASA SMOKE STREAMLINES', startSec: 80, endSec: 84, camStart: [-0.85, 0.85, 4.85], camEnd: [0.55, 0.72, 4.75], targetStart: [0.2, 0, 0], targetEnd: [0.4, 0, 0], throttle: 0.82, flir: false, cfdSmoke: true },
  { id: 21, act: 'ACT V', title: 'CASCADE THRUST REVERSER', subtitle: 'TRANSLATING COWL +0.56m // 108 TURNING VANES', startSec: 84, endSec: 88, camStart: [1.15, 0.68, 3.35], camEnd: [0.45, 0.55, 3.15], targetStart: [0.55, 0, 0], targetEnd: [0.35, 0, 0], throttle: 0.72, reverser: true, cfdSmoke: true },
  { id: 22, act: 'ACT V', title: '45 DEG FORWARD DEFLECTION', subtitle: '12 FOLDING 68 DEG BLOCKER DOORS', startSec: 88, endSec: 91, camStart: [-0.65, 0.48, 3.25], camEnd: [0.25, 0.82, 3.55], targetStart: [0.25, 0, 0], targetEnd: [0.3, 0, 0], throttle: 0.72, reverser: true, cfdSmoke: true },
  { id: 23, act: 'ACT V', title: 'GLASS X-RAY TRANSPARENCY', subtitle: 'FULL INTERNAL COAXIAL ARCHITECTURE', startSec: 91, endSec: 94, camStart: [0.4, 0.65, 4.6], camEnd: [1.4, 0.55, 4.4], targetStart: [0.35, 0, 0], targetEnd: [0.65, 0, 0], viewMode: 'xray', reverser: false, cfdSmoke: false, throttle: 0.84 },

  // ACT VI — EXPLODED TEARDOWN & HERO FINALE (94-105s)
  { id: 24, act: 'ACT VI', title: 'MODULAR AXIAL TEARDOWN', subtitle: '12 INDEPENDENT PROPULSION SUB-ASSEMBLIES', startSec: 94, endSec: 97, camStart: [0.6, 0.95, 5.8], camEnd: [0.8, 1.15, 6.4], targetStart: [0.45, 0, 0], targetEnd: [0.55, 0, 0], viewMode: 'cutaway', cutWidthDeg: 115, explode: 0.88, throttle: 0.65 },
  { id: 25, act: 'ACT VI', title: 'PRECISION RE-INTEGRATION', subtitle: 'TORQUE-STRIPE FLANGES & SEAL LOCK', startSec: 97, endSec: 99.5, camStart: [0.8, 1.1, 6.2], camEnd: [0.55, 0.68, 4.95], targetStart: [0.55, 0, 0], targetEnd: [0.4, 0, 0], explode: 0.0, throttle: 0.82 },
  { id: 26, act: 'ACT VI', title: '58 DEG MAINTENANCE COWLS', subtitle: 'WING PYLON MOUNTS & SERVICING ACCESS', startSec: 99.5, endSec: 101.5, camStart: [-1.45, 0.72, 4.45], camEnd: [-0.35, 0.62, 4.55], targetStart: [0.1, 0.1, 0], targetEnd: [0.25, 0.05, 0], viewMode: 'cowls', throttle: 0.55 },
  { id: 27, act: 'ACT VI', title: 'WIDE CUTAWAY MASTER', subtitle: '160 DEG OPEN SECTOR // LIVE COMBUSTION', startSec: 101.5, endSec: 103.5, camStart: [0.35, 0.48, 4.65], camEnd: [1.15, 0.42, 4.55], targetStart: [0.55, 0, 0], targetEnd: [0.75, 0, 0], viewMode: 'cutaway', cutWidthDeg: 155, throttle: 0.92, afterburner: true },
  { id: 28, act: 'ACT VI', title: 'STF-477 V11 TITAN', subtitle: 'MODULAR TWIN-SPOOL DIGITAL TWIN', startSec: 103.5, endSec: 105.0, camStart: [1.15, 0.42, 4.55], camEnd: [0.42, 0.56, 5.25], targetStart: [0.75, 0, 0], targetEnd: [0.45, 0, 0], viewMode: 'cutaway', cutWidthDeg: 115, throttle: 0.88, afterburner: false },
];

export const FILM_TOTAL_DURATION = 105.0;

export interface FilmDirectorCallbacks {
  onApplyViewMode: (mode: ViewMode, cutWidthDeg: number) => void;
  onApplyCfdSmoke: (enabled: boolean) => void;
  onApplyFlir: (enabled: boolean) => void;
  onApplyExplode: (factor: number) => void;
  onApplyDof: (focusDist: number, aperture: number) => void;
  onShotChange: (shot: FilmShot) => void;
  onFinish: () => void;
}

export class FilmDirector {
  public playing = false;
  public elapsedSec = 0;
  public currentShotIdx = -1;

  private tmpPos = new THREE.Vector3();
  private tmpTarget = new THREE.Vector3();

  public start(atSec = 0): void {
    this.playing = true;
    this.elapsedSec = Math.max(0, Math.min(FILM_TOTAL_DURATION - 0.05, atSec));
    this.currentShotIdx = -1;
  }

  public stop(): void {
    this.playing = false;
  }

  public jumpToShot(shotIndex: number): void {
    const idx = Math.max(0, Math.min(FILM_SHOTS.length - 1, shotIndex));
    this.start(FILM_SHOTS[idx].startSec + 0.01);
  }

  public getShotAt(sec: number): FilmShot {
    for (let i = 0; i < FILM_SHOTS.length; i++) {
      if (sec >= FILM_SHOTS[i].startSec && sec < FILM_SHOTS[i].endSec) {
        return FILM_SHOTS[i];
      }
    }
    return FILM_SHOTS[FILM_SHOTS.length - 1];
  }

  public update(
    dtReal: number,
    camera: THREE.PerspectiveCamera,
    orbitTarget: THREE.Vector3,
    physics: TurbofanPhysicsEngine,
    cb: FilmDirectorCallbacks,
  ): void {
    if (!this.playing) return;
    this.elapsedSec += Math.min(0.05, Math.max(0, dtReal));
    if (this.elapsedSec >= FILM_TOTAL_DURATION) {
      this.playing = false;
      this.elapsedSec = 0;
      cb.onFinish();
      return;
    }
    this.evaluateAtTime(this.elapsedSec, camera, orbitTarget, physics, cb);
  }

  public evaluateAtTime(
    sec: number,
    camera: THREE.PerspectiveCamera,
    orbitTarget: THREE.Vector3,
    physics: TurbofanPhysicsEngine,
    cb: FilmDirectorCallbacks,
  ): FilmShot {
    let idx = FILM_SHOTS.length - 1;
    for (let i = 0; i < FILM_SHOTS.length; i++) {
      if (sec >= FILM_SHOTS[i].startSec && sec < FILM_SHOTS[i].endSec) {
        idx = i;
        break;
      }
    }
    const shot = FILM_SHOTS[idx];
    const uRaw = (sec - shot.startSec) / Math.max(0.01, shot.endSec - shot.startSec);
    const u = uRaw * uRaw * (3 - 2 * uRaw); // Smooth Hermite ease

    this.tmpPos.set(
      THREE.MathUtils.lerp(shot.camStart[0], shot.camEnd[0], u),
      THREE.MathUtils.lerp(shot.camStart[1], shot.camEnd[1], u),
      THREE.MathUtils.lerp(shot.camStart[2], shot.camEnd[2], u),
    );
    this.tmpTarget.set(
      THREE.MathUtils.lerp(shot.targetStart[0], shot.targetEnd[0], u),
      THREE.MathUtils.lerp(shot.targetStart[1], shot.targetEnd[1], u),
      THREE.MathUtils.lerp(shot.targetStart[2], shot.targetEnd[2], u),
    );
    camera.position.copy(this.tmpPos);
    orbitTarget.copy(this.tmpTarget);
    camera.lookAt(orbitTarget);

    if (idx !== this.currentShotIdx) {
      this.currentShotIdx = idx;
      if (shot.viewMode !== undefined) {
        cb.onApplyViewMode(shot.viewMode, shot.cutWidthDeg ?? 115);
      }
      if (shot.throttle !== undefined) physics.throttle = shot.throttle;
      if (shot.afterburner !== undefined) physics.afterburnerEnabled = shot.afterburner;
      if (shot.reverser !== undefined) physics.reverserCmd = shot.reverser;
      if (shot.sparkTest) physics.triggerTestSparks(4.5);
      if (shot.cfdSmoke !== undefined) cb.onApplyCfdSmoke(shot.cfdSmoke);
      if (shot.flir !== undefined) cb.onApplyFlir(shot.flir);
      if (shot.explode !== undefined) cb.onApplyExplode(shot.explode);
      if (shot.timeScale !== undefined) physics.timeScale = shot.timeScale;
      if (shot.dofFocus !== undefined && shot.dofAperture !== undefined) {
        cb.onApplyDof(shot.dofFocus, shot.dofAperture);
      }
      cb.onShotChange(shot);
    }

    return shot;
  }
}
