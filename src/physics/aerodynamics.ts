export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function safeNum(x: number, fb = 0): number {
  return Number.isFinite(x) ? x : fb;
}

/**
 * Shared exact nozzle petal inner radius helper (matches CAD & GLSL3 volumetric exhaust shader).
 */
export function getNozzlePetalRadius(x: number, irisOpen: number): number {
  const tilt = lerp(-0.18, 0.14, clamp(irisOpen, 0, 1));
  return 0.468 + Math.max(0, x - 2.48) * Math.sin(tilt);
}

/**
 * Exact annular gas-path radial bounds for CFD ribbons and core-to-turbine streamlines.
 */
export function getExactAnnularBounds(x: number, isCore: boolean, irisOpen = 0): [number, number] {
  if (x < -2.3) {
    const d = clamp((-2.3 - x) / 2.2, 0, 1);
    return isCore ? [0.06, 0.44 + d * 0.22] : [0.52 + d * 0.14, 0.94 + d * 0.42];
  }
  if (x < -1.16) {
    const t = clamp((x + 1.8) / 0.64, 0, 1);
    const rSpin = x < -1.8 ? 0.02 : 0.295 * Math.pow(t, 0.72) + 0.025;
    return isCore ? [rSpin, 0.51] : [0.55, 0.935];
  }
  if (!isCore) {
    if (x < 0.28) return [0.585, 0.945];
    if (x < 1.44) {
      const u = (x - 0.28) / 1.16;
      return [lerp(0.575, 0.645, u), lerp(1.02, 1.015, u)];
    }
    const ex = clamp((x - 1.44) / 3.8, 0, 1);
    return [0.58 - ex * 0.12, 1.02 + ex * 0.28];
  }
  if (x < -0.44) {
    const u = clamp((x + 1.16) / 0.72, 0, 1);
    return [lerp(0.315, 0.305, u), lerp(0.515, 0.448, u)];
  }
  if (x < 0.64) {
    const u = (x + 0.44) / 1.08;
    return [lerp(0.285, 0.332, u), lerp(0.442, 0.372, u)];
  }
  if (x < 1.18) return [0.288, 0.402];
  if (x < 1.46) {
    const u = (x - 1.18) / 0.28;
    return [0.285, lerp(0.43, 0.456, u)];
  }
  if (x < 2.06) {
    const u = (x - 1.46) / 0.6;
    return [lerp(0.262, 0.226, u), lerp(0.46, 0.588, u)];
  }
  if (x < 2.48) {
    const u = (x - 2.06) / 0.42;
    return [lerp(0.226, 0.16, u), lerp(0.588, 0.465, u)];
  }
  if (x < 2.82) {
    const rPlug = x < 2.92 ? Math.max(0.02, lerp(0.228, 0.015, clamp((x - 2.04) / 0.88, 0, 1))) : 0.015;
    const rNoz = getNozzlePetalRadius(x, irisOpen) - 0.025;
    return [rPlug, Math.max(rPlug + 0.05, rNoz)];
  }
  const ex = clamp((x - 2.82) / 3.6, 0, 1);
  return [0.02, 0.45 + ex * 0.24];
}

/**
 * Computes ISA atmospheric temperature (K), pressure (Pa), and density (kg/m^3).
 */
export function computeISAAtmosphere(altitudeM: number, dT_ISA = 0, R_air = 287.05) {
  const h = clamp(altitudeM, 0, 15000);
  const T_isa = h <= 11000 ? 288.15 - 0.0065 * h : 216.65;
  const P_tp = 101325.0 * Math.pow(216.65 / 288.15, 5.25588);
  const P0_Pa =
    h <= 11000
      ? 101325.0 * Math.pow(T_isa / 288.15, 5.25588)
      : P_tp * Math.exp((-9.80665 * (h - 11000)) / (R_air * 216.65));
  const T0_K = Math.max(180.0, T_isa + dT_ISA);
  const rho0 = P0_Pa / (R_air * T0_K);
  return { T0_K, P0_Pa, rho0 };
}

/**
 * Evaluates whether an angle in degrees lies inside the active cutaway opening sector.
 * Base cutaway opening is centered around 72.5 deg (16..129 deg for 115 deg width).
 */
export function getCutawaySectorDegrees(widthDeg: number, offsetDeg: number): [number, number] {
  const w = clamp(widthDeg, 0, 240);
  const center = (72.5 + offsetDeg) % 360;
  const half = w * 0.5;
  const start = ((center - half) % 360 + 360) % 360;
  const end = ((center + half) % 360 + 360) % 360;
  return [start, end];
}

export function isAngleInCutawayGap(angDeg: number, widthDeg: number, offsetDeg: number): boolean {
  if (widthDeg <= 0.5) return false;
  const norm = ((angDeg % 360) + 360) % 360;
  const center = ((72.5 + offsetDeg) % 360 + 360) % 360;
  let diff = Math.abs(norm - center);
  if (diff > 180) diff = 360 - diff;
  return diff < widthDeg * 0.5;
}
