import { clamp, computeISAAtmosphere, lerp, safeNum, smoothstep } from './aerodynamics';

export type EngineMode = 'OFF' | 'DRY' | 'START' | 'COMBUSTION';

export interface StationPoint {
  station: string;
  T_K: number;
  P_kPa: number;
  s_JkgK: number;
}

export interface AxialForceBreakdown {
  fanKN: number;
  lpcKN: number;
  hpcKN: number;
  combustorKN: number;
  hptKN: number;
  lptKN: number;
  nozzleKN: number;
  netKN: number;
}

export class TurbofanPhysicsEngine {
  // Operating controls
  public mode: EngineMode = 'COMBUSTION';
  public throttle = 0.78;
  public altitudeM = 0;
  public dT_ISA = 0;
  public mach0 = 0.0;
  public timeScale = 1.0;
  public paused = false;
  public ambientWindmill = true;

  // Combustion & Fuel Trim
  public fuelTrimPhi = 1.0; // 0.75 (lean) .. 1.35 (rich)
  public waterMethEnabled = false;
  public afterburnerEnabled = false;

  // Igniter & Reverser controls
  public continuousIgn = false;
  public testSparksTimer = 0;
  public reverserCmd = false;
  public reverserAmt = 0;

  // Surge & Failure Lab states
  public surgeTimer = 0;
  public surgeIntensity = 0;
  public hotStartActive = false;
  public hotStartTimer = 0;
  public hotStartTorch = 0;
  public flameoutActive = false;
  public flameoutTimer = 0;
  public nozzleClogActive = false;
  public egtAsymmetryC = 0;

  // Spool states
  public n1Pct = 81.4;
  public n2Pct = 93.8;
  public n1Cmd = 81.4;
  public n2Cmd = 93.8;
  public n1RadS = 248.0;
  public n2RadS = 1140.0;
  public n1Angle = 0;
  public n2Angle = 0;

  // Auto-Start sequence state (16 seconds)
  public startElapsed = 0;
  public startPhase = 'RUN';

  // Fuel staging & ignition wave
  public combIntensity = 0.82;
  public pilotFuelFrac = 0.85;
  public secondaryFuelFrac = 0.68;
  public fuelPressureBar = 46.0;
  public fuelPrimingMist = 0.0;
  public ignitionWave = 1.0;
  public sparkActive = false;
  public sparkPulse = 0.0;
  public sparkClock = 0;

  // Afterburner staging (Zone 1..5)
  public afterburnerZone = 0;
  public afterburnerAmt = 0;

  // 10-Station Brayton Thermodynamic Outputs
  public T0_K = 288.15;
  public P0_Pa = 101325.0;
  public rho0 = 1.225;
  public T2_K = 288.15;
  public P2_Pa = 101325.0;
  public T25_K = 395.0;
  public P25_Pa = 265000.0;
  public T3_K = 810.0;
  public P3_Pa = 3250000.0;
  public T4_K = 1580.0;
  public P4_Pa = 3100000.0;
  public T45_K = 1230.0;
  public P45_Pa = 980000.0;
  public T49_K = 980.0; // EGT station
  public P49_Pa = 360000.0;
  public T8_K = 890.0;
  public P8_Pa = 245000.0;

  // EICAS & Performance Telemetry
  public egtC = 707.0;
  public tetC = 1307.0;
  public opr = 32.0;
  public epr = 1.62;
  public bpr = 8.0;
  public mCoreKgS = 98.0;
  public mBypassKgS = 784.0;
  public fuelFlowKgS = 2.45;
  public thrustKN = 315.0;
  public coreThrustKN = 68.0;
  public bypassThrustKN = 247.0;
  public ramDragKN = 0.0;
  public tsfc = 7.78;
  public etaThermal = 47.0;
  public etaProp = 76.0;
  public m8 = 0.94;
  public v8 = 548.0;
  public v19 = 322.0;
  public vsvDeg = 6.2;
  public vbvPct = 4.0;
  public accPct = 62.0;
  public a8Pct = 82.0;
  public irisOpen = 0.35;
  public oilPsi = 62.0;
  public oilTempC = 92.0;
  public evmuVib = 0.42;
  public dnValueM = 1.85;
  public surgeMarginPct = 21.5;

  // Diagnostic Regime / Annunciator
  public regimeLabel = 'CRZ';
  public annunText = 'NORMAL';
  public annunSeverity: 'normal' | 'caution' | 'warning' = 'normal';

  // Plot history buffers & cycle stations
  public stations: StationPoint[] = [];
  public compMapTrail: Array<{ flow: number; pr: number }> = [];
  public axialForces: AxialForceBreakdown = {
    fanKN: 215,
    lpcKN: 24,
    hpcKN: 78,
    combustorKN: 182,
    hptKN: -96,
    lptKN: -112,
    nozzleKN: 24,
    netKN: 315,
  };

  constructor() {
    this.setMode('COMBUSTION', true);
    this.step(0.016);
  }

  public setMode(newMode: EngineMode, immediate = false): void {
    this.mode = newMode;
    this.flameoutActive = false;
    this.flameoutTimer = 0;

    if (newMode === 'OFF') {
      this.startPhase = 'OFF';
      this.afterburnerEnabled = false;
      this.hotStartActive = false;
      this.hotStartTimer = 0;
      if (immediate) {
        this.n1Pct = this.ambientWindmill ? 3.2 : 0;
        this.n2Pct = this.ambientWindmill ? 1.8 : 0;
        this.combIntensity = 0;
        this.ignitionWave = 0;
      }
    } else if (newMode === 'DRY') {
      this.startPhase = 'DRY MOTOR';
      this.combIntensity = 0;
      this.ignitionWave = 0;
      this.hotStartActive = false;
    } else if (newMode === 'START') {
      this.startElapsed = 0;
      this.startPhase = 'ATS CRANK';
      this.ignitionWave = 0;
      this.combIntensity = 0;
      if (this.n2Pct > 35) {
        this.n2Pct = 8;
        this.n1Pct = 4;
      }
    } else if (newMode === 'COMBUSTION') {
      this.startPhase = 'RUN';
      if (immediate) {
        const t = clamp(this.throttle, 0, 1);
        this.n1Pct = lerp(22.5, 102.0, Math.pow(t, 0.88));
        this.n2Pct = lerp(61.5, 103.5, Math.pow(t, 0.72));
        this.combIntensity = clamp(0.28 + t * 0.72, 0.25, 1.0);
        this.ignitionWave = 1.0;
      }
    }
  }

  public triggerSurge(): void {
    if (this.mode === 'OFF') return;
    this.surgeTimer = 3.2;
    this.surgeIntensity = 1.0;
  }

  public triggerTestSparks(durationSec = 2.6): void {
    this.testSparksTimer = Math.max(this.testSparksTimer, durationSec);
  }

  public triggerHotStart(): void {
    this.hotStartActive = true;
    this.hotStartTimer = 8.5;
    this.flameoutActive = false;
    if (this.mode === 'OFF' || this.mode === 'DRY') {
      this.mode = 'START';
      this.startElapsed = 3.8;
      this.n2Pct = Math.max(this.n2Pct, 24);
      this.n1Pct = Math.max(this.n1Pct, 9);
    }
  }

  public triggerFlameout(): void {
    if (this.mode === 'OFF') {
      this.setMode('COMBUSTION', true);
    }
    this.flameoutActive = true;
    this.flameoutTimer = 9.0;
    this.hotStartActive = false;
    this.hotStartTimer = 0;
    this.combIntensity = 0.0;
    this.ignitionWave = 0.0;
  }

  public toggleNozzleClog(): boolean {
    this.nozzleClogActive = !this.nozzleClogActive;
    return this.nozzleClogActive;
  }

  public step(rawDt: number): void {
    const dt = this.paused ? 0 : clamp(safeNum(rawDt, 0.016), 0, 0.05) * clamp(this.timeScale, 0.01, 2.0);
    const phi = clamp(safeNum(this.fuelTrimPhi, 1.0), 0.75, 1.35);
    const throttle = clamp(safeNum(this.throttle, 0.5), 0, 1);

    // 1. ISA Atmosphere + Ram Recovery (Stations 0 -> 2)
    const isa = computeISAAtmosphere(this.altitudeM, this.dT_ISA);
    this.T0_K = isa.T0_K;
    this.P0_Pa = isa.P0_Pa;
    this.rho0 = isa.rho0;

    const gammaC = 1.4;
    const m0 = clamp(safeNum(this.mach0, 0), 0, 0.95);
    const ramTempFactor = 1 + 0.5 * (gammaC - 1) * m0 * m0;
    const ramPressFactor = Math.pow(ramTempFactor, gammaC / (gammaC - 1)) * 0.992;
    this.T2_K = this.T0_K * ramTempFactor;
    this.P2_Pa = this.P0_Pa * ramPressFactor;

    // 2. Timers (Surge, Sparks, Hot Start, Flameout)
    if (dt > 0) {
      this.sparkClock += dt;
      if (this.testSparksTimer > 0) this.testSparksTimer = Math.max(0, this.testSparksTimer - dt);
      if (this.surgeTimer > 0) {
        this.surgeTimer = Math.max(0, this.surgeTimer - dt);
        const wave = Math.sin(this.surgeTimer * 24.0) * 0.5 + 0.5;
        this.surgeIntensity = clamp((this.surgeTimer / 3.2) * (0.45 + 0.55 * wave), 0, 1);
      } else {
        this.surgeIntensity = 0;
      }

      if (this.hotStartActive) {
        this.hotStartTimer = Math.max(0, this.hotStartTimer - dt);
        if (this.hotStartTimer <= 0) {
          this.hotStartActive = false;
        }
      }
      this.hotStartTorch = lerp(
        this.hotStartTorch,
        this.hotStartActive ? 0.85 + 0.15 * Math.sin(this.sparkClock * 17.0) : 0,
        clamp(dt * 4.5, 0, 1),
      );

      if (this.flameoutActive) {
        this.flameoutTimer = Math.max(0, this.flameoutTimer - dt);
        if (this.flameoutTimer <= 0) {
          this.flameoutActive = false;
          this.ignitionWave = 0.08;
        }
      }
    }

    // 3. Operating Mode Logic, Auto-Start State Machine, Fuel Staging & Spark Rig
    let targetN1 = 0;
    let targetN2 = 0;
    let targetComb = 0;
    let targetPilot = 0;
    let targetSecondary = 0;
    let targetPriming = 0;
    let autoSpark = false;

    if (this.mode === 'OFF') {
      const windN1 = this.ambientWindmill ? 3.2 + m0 * 24.0 : 0;
      const windN2 = this.ambientWindmill ? 1.8 + m0 * 14.0 : 0;
      targetN1 = windN1;
      targetN2 = windN2;
      targetComb = 0;
      targetPilot = 0;
      targetSecondary = 0;
      this.ignitionWave = Math.max(0, this.ignitionWave - dt * 1.4);
    } else if (this.mode === 'DRY') {
      targetN1 = 7.5;
      targetN2 = 24.5;
      targetComb = 0;
      targetPilot = 0;
      targetSecondary = 0;
      targetPriming = 0.12;
      this.ignitionWave = 0;
    } else if (this.mode === 'START') {
      if (dt > 0) this.startElapsed += dt;
      const s = this.startElapsed;
      if (s < 3.2) {
        this.startPhase = 'ATS CRANK';
        targetN2 = lerp(4, 24, s / 3.2);
        targetN1 = lerp(2, 7.5, s / 3.2);
        targetPriming = smoothstep(2.0, 3.2, s) * 0.55;
      } else if (s < 5.2) {
        this.startPhase = 'FUEL PRIME + 20kV';
        targetN2 = 26.5;
        targetN1 = 9.0;
        targetPriming = 0.95;
        targetPilot = 0.42;
        autoSpark = true;
      } else if (s < 10.5) {
        this.startPhase = 'LIGHT-OFF WAVE';
        const u = (s - 5.2) / 5.3;
        targetN2 = lerp(26.5, 56.0, u);
        targetN1 = lerp(9.0, 19.5, u);
        targetPilot = lerp(0.55, 0.72, u);
        targetComb = lerp(0.28, 0.48, u);
        targetPriming = Math.max(0, 0.6 * (1 - u * 1.6));
        autoSpark = s < 8.5;
        this.ignitionWave = clamp(this.ignitionWave + dt * 0.48, 0, 1);
      } else if (s < 16.0) {
        this.startPhase = 'STABILIZING IDLE';
        const u = (s - 10.5) / 5.5;
        targetN2 = lerp(56.0, 62.5, u);
        targetN1 = lerp(19.5, 22.8, u);
        targetPilot = 0.65;
        targetComb = 0.34;
        this.ignitionWave = 1.0;
      } else {
        this.mode = 'COMBUSTION';
        this.startPhase = 'RUN';
        this.throttle = Math.max(this.throttle, 0.12);
      }
    }

    if (this.mode === 'COMBUSTION') {
      this.startPhase = 'RUN';
      const altSpoolBoost = 1 + (this.altitudeM / 15000) * 0.035;
      const revCap = this.reverserCmd ? Math.min(throttle, 0.76) : throttle;
      targetN1 = clamp(lerp(22.5, 102.4, Math.pow(revCap, 0.88)) * altSpoolBoost, 20, 106.5);
      targetN2 = clamp(lerp(61.5, 103.8, Math.pow(revCap, 0.72)), 58, 105.5);

      if (this.flameoutActive) {
        // Fuel cut during flameout, then continuous 20kV windmill relight during final 3.5s
        targetN1 = 16.0 + m0 * 32.0;
        targetN2 = 34.0 + m0 * 24.0;
        const relighting = this.flameoutTimer < 3.5;
        autoSpark = true;
        targetPriming = relighting ? 0.88 : 0.08;
        targetPilot = relighting ? 0.38 : 0.0;
        targetSecondary = 0.0;
        targetComb = relighting && this.flameoutTimer < 1.1 ? 0.32 : 0.0;
        if (relighting && this.flameoutTimer < 1.1) {
          this.ignitionWave = clamp(this.ignitionWave + dt * 0.7, 0, 1);
        } else {
          this.ignitionWave = 0;
        }
      } else {
        targetPilot = clamp(0.42 + revCap * 0.58, 0.35, 1.0);
        // Main secondary orifice opens smoothly above 35% throttle
        targetSecondary = smoothstep(0.35, 0.88, revCap);
        targetComb = clamp(0.28 + revCap * 0.72, 0.25, 1.0);
        targetPriming = 0.0;
        this.ignitionWave = clamp(this.ignitionWave + dt * 0.95, 0, 1);
      }
    }

    // Hot Start rich overshoot adds excess fuel & flame torching
    if (this.hotStartActive) {
      targetPilot = Math.max(targetPilot, 0.96);
      targetSecondary = Math.max(targetSecondary, 0.72);
      targetComb = Math.max(targetComb, 0.95);
      this.ignitionWave = clamp(this.ignitionWave + dt * 1.2, 0.25, 1.0);
    }

    // Apply surge droop on spools
    if (this.surgeIntensity > 0.01) {
      targetN2 *= 1 - 0.14 * this.surgeIntensity;
      targetN1 *= 1 - 0.08 * this.surgeIntensity;
    }

    // Apply nozzle clog slight spool & thrust penalty
    const clogFactor = this.nozzleClogActive ? 0.94 : 1.0;

    // 4. First-Order Spool Inertia ODEs
    const tauN2 = this.mode === 'OFF' ? 4.8 : 1.55;
    const tauN1 = this.mode === 'OFF' ? 6.2 : 2.35;
    const alphaN2 = dt > 0 ? 1 - Math.exp(-dt / tauN2) : 0;
    const alphaN1 = dt > 0 ? 1 - Math.exp(-dt / tauN1) : 0;

    this.n2Cmd = targetN2;
    this.n1Cmd = targetN1;
    this.n2Pct = clamp(lerp(this.n2Pct, targetN2, alphaN2), 0, 108);
    this.n1Pct = clamp(lerp(this.n1Pct, targetN1, alphaN1), 0, 108);

    // Physical rad/s (GE90 class: N1 max ~2550 RPM = 267 rad/s, N2 max ~11,800 RPM = 1235 rad/s)
    this.n1RadS = (this.n1Pct / 100) * 267.0;
    this.n2RadS = (this.n2Pct / 100) * 1235.0;
    this.n1Angle = (this.n1Angle + this.n1RadS * dt) % (Math.PI * 2000);
    this.n2Angle = (this.n2Angle + this.n2RadS * dt) % (Math.PI * 2000);

    // Smooth fuel staging & combustion intensity (snap cleanly to 0 below 0.001 when commanded off)
    const fAlpha = dt > 0 ? 1 - Math.exp(-dt / 0.24) : 1;
    const nextPilot = clamp(lerp(this.pilotFuelFrac, targetPilot, fAlpha), 0, 1.2);
    this.pilotFuelFrac = targetPilot === 0 && nextPilot < 0.001 ? 0 : nextPilot;
    const nextSec = clamp(lerp(this.secondaryFuelFrac, targetSecondary, fAlpha), 0, 1.0);
    this.secondaryFuelFrac = targetSecondary === 0 && nextSec < 0.001 ? 0 : nextSec;
    const nextPrime = clamp(lerp(this.fuelPrimingMist, targetPriming, fAlpha), 0, 1.0);
    this.fuelPrimingMist = targetPriming === 0 && nextPrime < 0.001 ? 0 : nextPrime;
    const nextComb = clamp(lerp(this.combIntensity, targetComb, fAlpha), 0, 1.2);
    this.combIntensity = targetComb === 0 && nextComb < 0.001 ? 0 : nextComb;

    // High-pressure HMU fuel manifold pressure (bar)
    const activeFuelDemand = this.pilotFuelFrac * 0.45 + this.secondaryFuelFrac * 0.55 + this.fuelPrimingMist * 0.25;
    this.fuelPressureBar = clamp(
      activeFuelDemand * (14.0 + 52.0 * (this.n2Pct / 100)) * phi * (this.hotStartActive ? 1.32 : 1.0),
      0,
      95,
    );

    // 20,000V Spark Exciter pulse (4 Hz staggered discharge)
    this.sparkActive = autoSpark || this.continuousIgn || this.testSparksTimer > 0;
    if (this.sparkActive) {
      const cyc = (this.sparkClock * 4.2) % 1.0;
      this.sparkPulse = cyc < 0.28 ? Math.sin((cyc / 0.28) * Math.PI) : 0.0;
    } else {
      this.sparkPulse = 0.0;
    }

    // Thrust Reverser translation (allowed when throttle <= 78% or commanded)
    const revTarget = this.reverserCmd && this.mode !== 'OFF' ? 1.0 : 0.0;
    this.reverserAmt = clamp(lerp(this.reverserAmt, revTarget, dt > 0 ? 1 - Math.exp(-dt / 0.65) : 0), 0, 1);

    // Staged Afterburner Zone 1..5
    const abAllowed =
      this.afterburnerEnabled &&
      this.mode === 'COMBUSTION' &&
      !this.flameoutActive &&
      !this.reverserCmd &&
      this.combIntensity > 0.22;
    const abTarget = abAllowed ? clamp(0.2 + throttle * 0.8, 0.2, 1.0) : 0.0;
    const nextAb = clamp(lerp(this.afterburnerAmt, abTarget, dt > 0 ? 1 - Math.exp(-dt / 0.38) : 0), 0, 1);
    this.afterburnerAmt = abTarget === 0 && nextAb < 0.001 ? 0 : nextAb;
    this.afterburnerZone = this.afterburnerAmt > 0.05 ? clamp(Math.ceil(this.afterburnerAmt * 5), 1, 5) : 0;

    // 5. 10-Station Compressible Brayton Cycle
    const n1f = this.n1Pct / 100;
    const n2f = this.n2Pct / 100;
    const waterCoolK = this.waterMethEnabled && this.combIntensity > 0.15 ? 48.0 : 0.0;
    const waterMassBoost = this.waterMethEnabled && this.combIntensity > 0.15 ? 1.08 : 1.0;

    // Fan + LPC (Station 2 -> 2.5)
    const fpr = 1.0 + 0.72 * Math.pow(n1f, 1.85);
    const lpcPr = 1.0 + 1.55 * Math.pow(n1f, 1.72);
    const pr25 = fpr * lpcPr;
    const etaLpc = 0.89;
    this.P25_Pa = this.P2_Pa * pr25;
    this.T25_K = this.T2_K * (1 + (Math.pow(pr25, 0.2857) - 1) / etaLpc);

    // 10-Stage HPC (Station 2.5 -> 3)
    const hpcPr = 1.0 + 17.8 * Math.pow(n2f, 2.05) * (1 - 0.32 * this.surgeIntensity);
    const etaHpc = 0.88;
    this.P3_Pa = this.P25_Pa * hpcPr;
    this.T3_K = Math.max(
      this.T25_K,
      this.T25_K * (1 + (Math.pow(hpcPr, 0.2857) - 1) / etaHpc) - waterCoolK * 0.55,
    );
    this.opr = clamp(this.P3_Pa / Math.max(1000, this.P2_Pa), 1.0, 52.0);

    // Combustor (Station 3 -> 4)
    const phiTempFactor = phi <= 1.0 ? 0.78 + 0.22 * ((phi - 0.75) / 0.25) : 1.0 + (phi - 1.0) * 0.24;
    const hotStartBoostK = this.hotStartTorch * 365.0;
    const dT_comb =
      this.combIntensity > 0.01
        ? (340.0 + 625.0 * this.combIntensity) * phiTempFactor * clogFactor - waterCoolK + hotStartBoostK
        : 0;
    this.T4_K = clamp(this.T3_K + dT_comb, this.T3_K, 2240.0);
    this.P4_Pa = this.P3_Pa * 0.955; // 4.5% combustor total pressure loss

    // 2-Stage HPT (Station 4 -> 4.5) extracts work to drive HPC
    const cpC = 1005.0;
    const cpH = 1155.0;
    const gammaH = 1.33;
    const dT_hpt = Math.min((this.T4_K - this.T3_K) * 0.52, (cpC / cpH) * (this.T3_K - this.T25_K) * 1.04);
    this.T45_K = Math.max(this.T0_K, this.T4_K - dT_hpt);
    const hptRatio = clamp(this.T45_K / Math.max(200, this.T4_K), 0.55, 1.0);
    this.P45_Pa = this.P4_Pa * Math.pow(hptRatio, gammaH / ((gammaH - 1) * 0.9));

    // 5-Stage LPT (Station 4.5 -> 4.9 EGT) extracts work to drive Fan + LPC
    const dT_lpt = Math.min((this.T45_K - this.T0_K) * 0.44, (cpC / cpH) * (this.T25_K - this.T2_K) * 2.25);
    this.T49_K = Math.max(this.T0_K, this.T45_K - dT_lpt);
    const lptRatio = clamp(this.T49_K / Math.max(200, this.T45_K), 0.55, 1.0);
    this.P49_Pa = this.P45_Pa * Math.pow(lptRatio, gammaH / ((gammaH - 1) * 0.91));

    // Nozzle / Optional Afterburner (Station 4.9 -> 8)
    const abTempAddK = this.afterburnerAmt * 680.0;
    this.T8_K = clamp(this.T49_K * 0.94 + abTempAddK + this.hotStartTorch * 220.0, this.T0_K, 2320.0);
    this.P8_Pa = Math.max(this.P0_Pa, this.P49_Pa * (0.975 - 0.03 * this.afterburnerAmt));

    // Asymmetric EGT readout when fuel nozzles #6/#7 are clogged
    this.egtAsymmetryC = this.nozzleClogActive && this.combIntensity > 0.1 ? 86.0 : 0.0;
    const rawEgtC = this.T49_K - 273.15 + this.hotStartTorch * 215.0 + this.surgeIntensity * 145.0;
    this.egtC = clamp(safeNum(rawEgtC, 15), -40, 1280);
    this.tetC = clamp(safeNum(this.T4_K - 273.15, 15), -40, 1980);

    // 6. Mass Flow, Fuel Flow, Thrust & Jet Velocities
    const rhoRatio = this.rho0 / 1.225;
    this.mCoreKgS = clamp(128.0 * n2f * rhoRatio * waterMassBoost * (1 + 0.18 * m0), 0.01, 180);
    this.mBypassKgS = clamp(this.mCoreKgS * this.bpr * (n1f / Math.max(0.15, n2f)), 0.01, 1300);

    const hFuel = 43.1e6; // Jet-A1 LHV (J/kg)
    const coreFuel =
      this.combIntensity > 0.01
        ? (this.mCoreKgS * cpH * Math.max(0, this.T4_K - this.T3_K)) / (hFuel * 0.985) * phi
        : this.fuelPrimingMist * 0.18;
    const abFuel = this.afterburnerAmt > 0.01 ? (this.mCoreKgS * cpH * abTempAddK) / (hFuel * 0.89) : 0;
    this.fuelFlowKgS = clamp(safeNum(coreFuel + abFuel, 0), 0, 14.5);

    const npr = clamp(this.P8_Pa / Math.max(1000, this.P0_Pa), 1.0, 5.2);
    this.epr = clamp(npr * 0.88 + fpr * 0.12, 1.0, 3.8);

    const expTerm = Math.max(0, 1 - Math.pow(1 / Math.max(1.0001, npr), (gammaH - 1) / gammaH));
    this.v8 = clamp(Math.sqrt(2 * cpH * this.T8_K * expTerm * 0.96), 0, 1280);
    const a8Sound = Math.sqrt(gammaH * 287.05 * Math.max(200, this.T8_K * (1 - expTerm * 0.45)));
    this.m8 = clamp(this.v8 / Math.max(180, a8Sound) + this.afterburnerAmt * 0.42, 0, 2.35);

    const bprNpr = clamp((this.P2_Pa * fpr) / Math.max(1000, this.P0_Pa), 1.0, 2.4);
    const bprExp = Math.max(0, 1 - Math.pow(1 / Math.max(1.0001, bprNpr), 0.2857));
    this.v19 = clamp(Math.sqrt(2 * cpC * this.T2_K * bprExp * 0.97), 0, 520);

    const v0 = m0 * Math.sqrt(gammaC * 287.05 * this.T0_K);
    this.ramDragKN = ((this.mCoreKgS + this.mBypassKgS) * v0) / 1000;
    const rawCoreKN = ((this.mCoreKgS + this.fuelFlowKgS) * this.v8 - this.mCoreKgS * v0) / 1000;
    const rawBypassKN = (this.mBypassKgS * (this.v19 - v0)) / 1000;
    const revSign = 1 - 1.55 * this.reverserAmt;
    this.coreThrustKN = clamp(safeNum(rawCoreKN * clogFactor, 0), -40, 260);
    this.bypassThrustKN = clamp(safeNum(rawBypassKN * revSign, 0), -220, 420);
    this.thrustKN = clamp(safeNum(this.coreThrustKN + this.bypassThrustKN, 0), -180, 580);

    this.tsfc =
      Math.abs(this.thrustKN) > 4.0 && this.fuelFlowKgS > 0.01
        ? clamp((this.fuelFlowKgS * 1000) / Math.abs(this.thrustKN), 0, 65)
        : 0;

    // Efficiencies
    if (this.combIntensity > 0.05 && this.opr > 1.8) {
      this.etaThermal = clamp((1 - 1 / Math.pow(this.opr, 0.265)) * 84.0 - this.afterburnerAmt * 14.0, 12, 62);
      const vJetEff = (this.v19 * 0.72 + this.v8 * 0.28);
      this.etaProp = v0 > 10 ? clamp((2 / (1 + Math.max(1.05, vJetEff / v0))) * 100, 18, 92) : clamp(64 + n1f * 16, 15, 84);
    } else {
      this.etaThermal = 0;
      this.etaProp = 0;
    }

    // 7. Variable Geometry Schedules (VSV, VBV, ACC, A8 Iris)
    this.vsvDeg = clamp(lerp(34.0, 0.0, smoothstep(55, 96, this.n2Pct)), 0, 34);
    this.vbvPct = clamp(
      lerp(100, 0, smoothstep(48, 86, this.n2Pct)) + this.surgeIntensity * 85,
      0,
      100,
    );
    this.accPct = clamp(smoothstep(58, 95, this.n2Pct) * 100, 0, 100);
    const targetIrisOpen = clamp(
      0.16 + throttle * 0.36 + this.afterburnerAmt * 0.48 - this.reverserAmt * 0.14,
      0.08,
      1.0,
    );
    this.irisOpen = clamp(lerp(this.irisOpen, targetIrisOpen, dt > 0 ? 1 - Math.exp(-dt / 0.35) : 1), 0.08, 1.0);
    this.a8Pct = clamp(62 + this.irisOpen * 48, 55, 118);

    // 8. Lubrication, EVMU Vibration, DN Bearing Index & Surge Margin
    this.oilPsi = clamp(n2f * 68.0, 0, 88);
    this.oilTempC = clamp(lerp(this.oilTempC, 18 + n2f * 78 + this.hotStartTorch * 22, dt > 0 ? dt * 0.5 : 1), 10, 145);
    this.evmuVib = clamp(
      0.08 +
        n1f * 0.32 +
        this.surgeIntensity * 3.4 +
        (this.nozzleClogActive ? 1.15 : 0) +
        this.afterburnerAmt * 0.28,
      0,
      5.5,
    );
    this.dnValueM = clamp((this.n2Pct / 100) * 1.98, 0, 2.4);
    this.surgeMarginPct = clamp(
      26.0 - Math.max(0, n2f - 0.85) * 32.0 - this.surgeIntensity * 26.0 - (this.hotStartActive ? 7.5 : 0),
      -4,
      32,
    );

    // 9. EICAS Regime & Annunciator
    if (this.mode === 'OFF') {
      this.regimeLabel = 'OFF';
    } else if (this.mode === 'DRY') {
      this.regimeLabel = 'DRY';
    } else if (this.mode === 'START') {
      this.regimeLabel = 'START';
    } else if (this.reverserAmt > 0.35) {
      this.regimeLabel = 'REV';
    } else if (this.afterburnerZone > 0) {
      this.regimeLabel = `A/B Z${this.afterburnerZone}`;
    } else if (throttle > 0.92) {
      this.regimeLabel = 'TOGA';
    } else if (throttle > 0.78) {
      this.regimeLabel = 'MCT';
    } else if (throttle > 0.56) {
      this.regimeLabel = 'CRZ';
    } else if (throttle > 0.25) {
      this.regimeLabel = 'CLB';
    } else {
      this.regimeLabel = 'IDLE';
    }

    if (this.surgeIntensity > 0.15) {
      this.annunText = 'WARN: COMP SURGE';
      this.annunSeverity = 'warning';
    } else if (this.hotStartActive || this.egtC > 980) {
      this.annunText = 'WARN: HOT START / EGT OVERLIMIT';
      this.annunSeverity = 'warning';
    } else if (this.flameoutActive) {
      this.annunText = 'WARN: FLAMEOUT // AUTO-RELIGHT';
      this.annunSeverity = 'warning';
    } else if (this.nozzleClogActive) {
      this.annunText = `CAUT: NOZ #6-#7 CLOG (dEGT +${Math.round(this.egtAsymmetryC)}C)`;
      this.annunSeverity = 'caution';
    } else if (this.afterburnerZone > 0) {
      this.annunText = `AUGMENTOR ZONE ${this.afterburnerZone} ACTIVE`;
      this.annunSeverity = 'caution';
    } else if (this.reverserAmt > 0.2) {
      this.annunText = 'REV THRUST DEPLOYED';
      this.annunSeverity = 'caution';
    } else if (this.mode === 'START') {
      this.annunText = `AUTO-START // ${this.startPhase}`;
      this.annunSeverity = 'caution';
    } else {
      this.annunText = 'NORMAL';
      this.annunSeverity = 'normal';
    }

    // 10. Update T-s Station Array, Compressor Map Trail & Axial Force Breakdown
    const s0 = 0;
    const s2 = cpC * Math.log(this.T2_K / Math.max(150, this.T0_K)) - 287.05 * Math.log(this.P2_Pa / Math.max(1000, this.P0_Pa));
    const s25 = s2 + cpC * Math.log(this.T25_K / Math.max(150, this.T2_K)) - 287.05 * Math.log(this.P25_Pa / Math.max(1000, this.P2_Pa));
    const s3 = s25 + cpC * Math.log(this.T3_K / Math.max(150, this.T25_K)) - 287.05 * Math.log(this.P3_Pa / Math.max(1000, this.P25_Pa));
    const s4 = s3 + cpH * Math.log(this.T4_K / Math.max(150, this.T3_K)) - 287.05 * Math.log(this.P4_Pa / Math.max(1000, this.P3_Pa));
    const s45 = s4 + cpH * Math.log(this.T45_K / Math.max(150, this.T4_K)) - 287.05 * Math.log(this.P45_Pa / Math.max(1000, this.P4_Pa));
    const s49 = s45 + cpH * Math.log(this.T49_K / Math.max(150, this.T45_K)) - 287.05 * Math.log(this.P49_Pa / Math.max(1000, this.P45_Pa));
    const s8 = s49 + cpH * Math.log(this.T8_K / Math.max(150, this.T49_K)) - 287.05 * Math.log(this.P8_Pa / Math.max(1000, this.P49_Pa));

    this.stations = [
      { station: '0', T_K: this.T0_K, P_kPa: this.P0_Pa / 1000, s_JkgK: s0 },
      { station: '2', T_K: this.T2_K, P_kPa: this.P2_Pa / 1000, s_JkgK: s2 },
      { station: '2.5', T_K: this.T25_K, P_kPa: this.P25_Pa / 1000, s_JkgK: s25 },
      { station: '3', T_K: this.T3_K, P_kPa: this.P3_Pa / 1000, s_JkgK: s3 },
      { station: '4', T_K: this.T4_K, P_kPa: this.P4_Pa / 1000, s_JkgK: s4 },
      { station: '4.5', T_K: this.T45_K, P_kPa: this.P45_Pa / 1000, s_JkgK: s45 },
      { station: '4.9', T_K: this.T49_K, P_kPa: this.P49_Pa / 1000, s_JkgK: s49 },
      { station: '8', T_K: this.T8_K, P_kPa: this.P8_Pa / 1000, s_JkgK: s8 },
    ];

    const corrFlow = clamp(this.mCoreKgS / 128.0, 0.05, 1.15);
    const lastPt = this.compMapTrail[this.compMapTrail.length - 1];
    if (!lastPt || Math.abs(lastPt.flow - corrFlow) > 0.008 || Math.abs(lastPt.pr - this.opr) > 0.25) {
      this.compMapTrail.push({ flow: corrFlow, pr: this.opr });
      if (this.compMapTrail.length > 40) this.compMapTrail.shift();
    }

    const scale = Math.max(0.05, this.thrustKN / 320.0);
    this.axialForces = {
      fanKN: this.bypassThrustKN * 0.92,
      lpcKN: 26 * n1f * n1f,
      hpcKN: 88 * n2f * n2f,
      combustorKN: 192 * this.combIntensity * (this.opr / 35),
      hptKN: -102 * n2f * n2f,
      lptKN: -118 * n1f * n1f,
      nozzleKN: 28 * scale + this.afterburnerAmt * 95,
      netKN: this.thrustKN,
    };
  }
}
