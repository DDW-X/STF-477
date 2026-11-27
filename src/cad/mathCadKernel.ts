import * as THREE from 'three';
import { applyRadialCavityAO } from '../materials/proceduralTextures';

const EPS = 1e-6;

function signedPow(val: number, exp: number): number {
  const a = Math.abs(val);
  if (a < EPS) return 0;
  return Math.sign(val) * Math.pow(a, exp);
}

function safeNormalize3(x: number, y: number, z: number, fx = 0, fy = 1, fz = 0): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len < 1e-7) return [fx, fy, fz];
  return [x / len, y / len, z / len];
}

/**
 * Computes the exact signed 3D volume of a closed triangle mesh:
 * V = sum_tri (1/6) * v0 . (v1 x v2).
 * Strictly positive (> 0) for outward-facing right-handed CCW triangles; negative (< 0) if inside-out.
 */
export function computeSignedVolume(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 3) return 0;
  const idx = geo.getIndex();
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  let vol6 = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

    const x0 = pos.getX(i0);
    const y0 = pos.getY(i0);
    const z0 = pos.getZ(i0);
    const x1 = pos.getX(i1);
    const y1 = pos.getY(i1);
    const z1 = pos.getZ(i1);
    const x2 = pos.getX(i2);
    const y2 = pos.getY(i2);
    const z2 = pos.getZ(i2);

    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;
    vol6 += x0 * cx + y0 * cy + z0 * cz;
  }
  return vol6 / 6;
}

/**
 * Guarantees a closed solid BufferGeometry has outward-facing CCW triangle winding (signed volume > 0)
 * so WebGL FrontSide rendering NEVER turns rotor discs, rings, blades, or drums inside-out / invisible.
 */
export function ensureOutwardSolidWinding(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const vol = computeSignedVolume(geo);
  if (vol >= -1e-12) return geo;

  const idx = geo.getIndex();
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  } else {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const triCount = Math.floor(pos.count / 3);
    for (let t = 0; t < triCount; t++) {
      const b = t * 3 + 1;
      const c = t * 3 + 2;
      const bx = pos.getX(b);
      const by = pos.getY(b);
      const bz = pos.getZ(b);
      pos.setXYZ(b, pos.getX(c), pos.getY(c), pos.getZ(c));
      pos.setXYZ(c, bx, by, bz);
      if (norm) {
        const nbx = norm.getX(b);
        const nby = norm.getY(b);
        const nbz = norm.getZ(b);
        norm.setXYZ(b, norm.getX(c), norm.getY(c), norm.getZ(c));
        norm.setXYZ(c, nbx, nby, nbz);
      }
      if (uv) {
        const ubx = uv.getX(b);
        const uby = uv.getY(b);
        uv.setXY(b, uv.getX(c), uv.getY(c));
        uv.setXY(c, ubx, uby);
      }
    }
    pos.needsUpdate = true;
    if (norm) norm.needsUpdate = true;
    if (uv) uv.needsUpdate = true;
  }

  const norm = geo.getAttribute('normal');
  if (norm) {
    for (let i = 0; i < norm.count; i++) {
      norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i));
    }
    norm.needsUpdate = true;
  } else {
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * 1. Analytic Sphere with EXACT radial mathematical normals N(P) = normalize(P).
 * Eliminates faceted low-poly shading and polar pinching on chrome bearing balls,
 * spherical VSV/VBV rod-end clevis bearings, and igniter electrode tips.
 */
export function createAnalyticSphereGeo(radius: number, segU = 28, segV = 18): THREE.BufferGeometry {
  const r = Math.max(1e-4, radius);
  const uSegs = Math.max(8, segU);
  const vSegs = Math.max(6, segV);
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let pIdx = 0;
  let uvIdx = 0;
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const theta = u * Math.PI * 2;
      const nx = sinP * Math.cos(theta);
      const ny = cosP;
      const nz = sinP * Math.sin(theta);

      positions[pIdx] = nx * r;
      positions[pIdx + 1] = ny * r;
      positions[pIdx + 2] = nz * r;

      // Exact analytic radial normal N = normalize(P)
      normals[pIdx] = nx;
      normals[pIdx + 1] = ny;
      normals[pIdx + 2] = nz;

      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = 1 - v;
      pIdx += 3;
      uvIdx += 2;
    }
  }

  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (iv > 0) indices.push(a, b, c);
      if (iv < vSegs - 1) indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 2. Face-Area & Angle-Weighted Hard-Surface Vertex Normals (Blender / AAA CAD standard).
 * Splits creases sharper than `creaseAngleDeg`, then weights each contributing triangle normal
 * by `(area^1.5) * cornerAngle` so machined flat faces remain mirror-flat while chamfered bevels
 * catch liquid-metal rim highlights without shading warps.
 */
export function applyWeightedHardSurfaceNormals(
  srcGeo: THREE.BufferGeometry,
  creaseAngleDeg = 32,
): THREE.BufferGeometry {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return geo;

  const vertCount = posAttr.count;
  const triCount = Math.floor(vertCount / 3);
  const cosCrease = Math.cos(THREE.MathUtils.degToRad(Math.max(1, Math.min(179, creaseAngleDeg))));

  // Precompute face normals, areas, and corner angles
  const faceNx = new Float32Array(triCount);
  const faceNy = new Float32Array(triCount);
  const faceNz = new Float32Array(triCount);
  const faceAreaPow = new Float32Array(triCount);
  const cornerAngles = new Float32Array(vertCount);

  // Spatial hash bucket per quantized position to group shared vertices cleanly
  const posBuckets = new Map<string, number[]>();
  const quantScale = 1e4;

  const ax = new THREE.Vector3();
  const bx = new THREE.Vector3();
  const cx = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const bc = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    ax.fromBufferAttribute(posAttr, i0);
    bx.fromBufferAttribute(posAttr, i1);
    cx.fromBufferAttribute(posAttr, i2);

    ab.subVectors(bx, ax);
    ac.subVectors(cx, ax);
    cross.crossVectors(ab, ac);
    const dblArea = cross.length();
    const area = Math.max(1e-9, dblArea * 0.5);
    const [nx, ny, nz] = safeNormalize3(cross.x, cross.y, cross.z, 0, 1, 0);
    faceNx[t] = nx;
    faceNy[t] = ny;
    faceNz[t] = nz;
    faceAreaPow[t] = Math.pow(area, 1.5);

    // Corner angles at vertices 0, 1, 2
    const lenAB = Math.max(1e-7, ab.length());
    const lenAC = Math.max(1e-7, ac.length());
    bc.subVectors(cx, bx);
    const lenBC = Math.max(1e-7, bc.length());

    const cos0 = THREE.MathUtils.clamp(ab.dot(ac) / (lenAB * lenAC), -1, 1);
    const cos1 = THREE.MathUtils.clamp((-ab.dot(bc)) / (lenAB * lenBC), -1, 1);
    const cos2 = THREE.MathUtils.clamp(ac.dot(bc) / (lenAC * lenBC), -1, 1);
    cornerAngles[i0] = Math.max(0.01, Math.acos(cos0));
    cornerAngles[i1] = Math.max(0.01, Math.acos(cos1));
    cornerAngles[i2] = Math.max(0.01, Math.acos(cos2));

    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const key = `${Math.round(posAttr.getX(vi) * quantScale)},${Math.round(posAttr.getY(vi) * quantScale)},${Math.round(posAttr.getZ(vi) * quantScale)}`;
      let bucket = posBuckets.get(key);
      if (!bucket) {
        bucket = [];
        posBuckets.set(key, bucket);
      }
      bucket.push(vi);
    }
  }

  const outNormals = new Float32Array(vertCount * 3);

  for (const bucket of posBuckets.values()) {
    const m = bucket.length;
    for (let a = 0; a < m; a++) {
      const vi = bucket[a];
      const ti = Math.floor(vi / 3);
      const n0x = faceNx[ti];
      const n0y = faceNy[ti];
      const n0z = faceNz[ti];

      let sx = 0;
      let sy = 0;
      let sz = 0;

      for (let b = 0; b < m; b++) {
        const vj = bucket[b];
        const tj = Math.floor(vj / 3);
        const dot = n0x * faceNx[tj] + n0y * faceNy[tj] + n0z * faceNz[tj];
        if (dot >= cosCrease) {
          const w = faceAreaPow[tj] * cornerAngles[vj];
          sx += faceNx[tj] * w;
          sy += faceNy[tj] * w;
          sz += faceNz[tj] * w;
        }
      }

      const [fnx, fny, fnz] = safeNormalize3(sx, sy, sz, n0x, n0y, n0z);
      outNormals[vi * 3] = fnx;
      outNormals[vi * 3 + 1] = fny;
      outNormals[vi * 3 + 2] = fnz;
    }
  }

  geo.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2));
  }
  return geo;
}

/**
 * 3. Barr's Parametric Superellipsoid with exact analytic implicit-gradient normals.
 * Replaces crude BoxGeometry on FADEC, 20kV Exciters, HMU, FOHE, Fuel Distributor,
 * Junction Boxes, Valve Manifolds, and Pylon Mount Yokes with CNC-beveled industrial housings.
 *
 * Half-extents: (ax, ay, az). Exponents e1 (north-south), e2 (east-west) in [0.16, 1.0].
 * Lower exponents produce tighter CNC-chamfered machined boxes with continuous curvature.
 */
export function createSuperellipsoidGeo(
  ax: number,
  ay: number,
  az: number,
  e1 = 0.26,
  e2 = 0.26,
  segU = 28,
  segV = 18,
): THREE.BufferGeometry {
  const rx = Math.max(1e-4, ax);
  const ry = Math.max(1e-4, ay);
  const rz = Math.max(1e-4, az);
  const exp1 = THREE.MathUtils.clamp(e1, 0.14, 1.8);
  const exp2 = THREE.MathUtils.clamp(e2, 0.14, 1.8);

  const uSegs = Math.max(10, segU);
  const vSegs = Math.max(8, segV);
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let pIdx = 0;
  let uvIdx = 0;

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    // Latitude eta in [-PI/2, +PI/2], nudged very slightly away from exact pole for finite gradient
    const eta = THREE.MathUtils.lerp(-Math.PI * 0.5 + 1e-4, Math.PI * 0.5 - 1e-4, v);
    const cosE = Math.cos(eta);
    const sinE = Math.sin(eta);
    const cE1 = signedPow(cosE, exp1);
    const sE1 = signedPow(sinE, exp1);

    // Dual-exponent terms for Barr's exact analytic normal formula:
    // N = ( (1/rx)*cos^(2-e1)(eta)*cos^(2-e2)(omega), (1/ry)*sin^(2-e1)(eta), (1/rz)*cos^(2-e1)(eta)*sin^(2-e2)(omega) )
    const nCE1 = signedPow(cosE, 2 - exp1);
    const nSE1 = signedPow(sinE, 2 - exp1);

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const omega = -Math.PI + u * Math.PI * 2;
      const cosO = Math.cos(omega);
      const sinO = Math.sin(omega);

      const x = rx * cE1 * signedPow(cosO, exp2);
      const y = ry * sE1;
      const z = rz * cE1 * signedPow(sinO, exp2);

      const gx = (nCE1 * signedPow(cosO, 2 - exp2)) / rx;
      const gy = nSE1 / ry;
      const gz = (nCE1 * signedPow(sinO, 2 - exp2)) / rz;
      const [nx, ny, nz] = safeNormalize3(gx, gy, gz, 0, Math.sign(sinE) || 1, 0);

      positions[pIdx] = x;
      positions[pIdx + 1] = y;
      positions[pIdx + 2] = z;
      normals[pIdx] = nx;
      normals[pIdx + 1] = ny;
      normals[pIdx + 2] = nz;

      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = v;
      pIdx += 3;
      uvIdx += 2;
    }
  }

  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Outward CCW winding
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 4. Bishop Parallel-Transport Frame Swept Tube with Variable Radius & Analytic Normals.
 * Eliminates Frenet-Serret twist flips at 3D inflection points and supports continuous
 * analytical sinusoidal corrugated expansion bellows r(u) = r0 + A*sin(2*PI*N*u) with
 * slope-corrected analytic surface normals (dP/du x dP/dv).
 */
export function createBishopTubeGeo(
  curve: THREE.Curve<THREE.Vector3>,
  radiusOrFn: number | ((u: number) => number),
  tubularSegs = 32,
  radialSegs = 12,
  closed = false,
): THREE.BufferGeometry {
  const tSegs = Math.max(4, tubularSegs);
  const rSegs = Math.max(6, radialSegs);
  const rFn = typeof radiusOrFn === 'function' ? radiusOrFn : () => radiusOrFn;
  const totalLen = Math.max(1e-4, curve.getLength());

  const points: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  const radii = new Float32Array(tSegs + 1);
  const drds = new Float32Array(tSegs + 1);

  for (let i = 0; i <= tSegs; i++) {
    const u = i / tSegs;
    points.push(curve.getPointAt(u));
    const tan = curve.getTangentAt(u);
    if (tan.lengthSq() < 1e-10) tan.set(1, 0, 0);
    else tan.normalize();
    tangents.push(tan);
    radii[i] = Math.max(1e-4, rFn(u));
  }

  // Central finite difference for dr/ds to tilt analytic surface normals accurately over corrugated bellows
  const duStep = 1 / tSegs;
  for (let i = 0; i <= tSegs; i++) {
    const prev = Math.max(0, i - 1);
    const next = Math.min(tSegs, i + 1);
    const ds = Math.max(1e-5, (next - prev) * duStep * totalLen);
    drds[i] = (radii[next] - radii[prev]) / ds;
  }

  // Initialize orthonormal Bishop frame (N0, B0) perpendicular to T0
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const ref = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  N.crossVectors(tangents[0], ref).normalize();
  B.crossVectors(tangents[0], N).normalize();

  const frameN: THREE.Vector3[] = [N.clone()];
  const frameB: THREE.Vector3[] = [B.clone()];
  const rotQ = new THREE.Quaternion();

  for (let i = 1; i <= tSegs; i++) {
    rotQ.setFromUnitVectors(tangents[i - 1], tangents[i]);
    N.applyQuaternion(rotQ);
    // Gram-Schmidt re-orthonormalize against T[i] to eliminate drift
    N.addScaledVector(tangents[i], -N.dot(tangents[i]));
    if (N.lengthSq() < 1e-10) {
      const alt = Math.abs(tangents[i].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      N.crossVectors(tangents[i], alt);
    }
    N.normalize();
    B.crossVectors(tangents[i], N).normalize();
    frameN.push(N.clone());
    frameB.push(B.clone());
  }

  const vertCount = (tSegs + 1) * (rSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let pIdx = 0;
  let uvIdx = 0;
  for (let i = 0; i <= tSegs; i++) {
    const u = i / tSegs;
    const p = points[i];
    const t = tangents[i];
    const nVec = frameN[i];
    const bVec = frameB[i];
    const r = radii[i];
    const slope = THREE.MathUtils.clamp(drds[i], -3.0, 3.0);

    for (let j = 0; j <= rSegs; j++) {
      const v = j / rSegs;
      const ang = v * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      const radX = cosA * nVec.x + sinA * bVec.x;
      const radY = cosA * nVec.y + sinA * bVec.y;
      const radZ = cosA * nVec.z + sinA * bVec.z;

      positions[pIdx] = p.x + radX * r;
      positions[pIdx + 1] = p.y + radY * r;
      positions[pIdx + 2] = p.z + radZ * r;

      // Exact analytic normal tilted by -dr/ds along tangent
      const [nx, ny, nz] = safeNormalize3(
        radX - slope * t.x,
        radY - slope * t.y,
        radZ - slope * t.z,
        radX,
        radY,
        radZ,
      );
      normals[pIdx] = nx;
      normals[pIdx + 1] = ny;
      normals[pIdx + 2] = nz;

      uvs[uvIdx] = u * Math.max(1, totalLen * 4);
      uvs[uvIdx + 1] = v;
      pIdx += 3;
      uvIdx += 2;
    }
  }

  const stride = rSegs + 1;
  const maxI = closed ? tSegs : tSegs;
  for (let i = 0; i < maxI; i++) {
    for (let j = 0; j < rSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 5. Curvature-Adaptive Axial Surface of Revolution with Exact Analytic Revolution Normals
 * N = normalize(-r'(s), x'(s)*cos(theta), x'(s)*sin(theta)) and Crease-Split Hard Edges.
 * Revolves around engine +X axis where theta=0 aligns with +Y (TDC) and theta=PI/2 aligns with +Z.
 */
export function createMathCutawayRevolve(
  profile: Array<[number, number]>,
  phiStart: number,
  phiLength: number,
  radialSegs = 56,
  creaseDeg = 42,
  openProfile = false,
): THREE.BufferGeometry {
  if (profile.length < 2) return new THREE.BufferGeometry();

  // Sanitize points and strip consecutive duplicates
  const cleanPts: Array<[number, number]> = [];
  for (let i = 0; i < profile.length; i++) {
    const px = profile[i][0];
    const pr = Math.max(0.001, profile[i][1]);
    if (cleanPts.length > 0) {
      const prev = cleanPts[cleanPts.length - 1];
      if (Math.hypot(px - prev[0], pr - prev[1]) < 1e-5) continue;
    }
    cleanPts.push([px, pr]);
  }
  if (cleanPts.length < 2) return new THREE.BufferGeometry();

  const isClosedLoop = cleanPts.length >= 3 && !openProfile;
  if (
    isClosedLoop &&
    Math.hypot(cleanPts[0][0] - cleanPts[cleanPts.length - 1][0], cleanPts[0][1] - cleanPts[cleanPts.length - 1][1]) <
      1e-4
  ) {
    cleanPts.pop();
  }

  // Compute Shoelace signed area in (x, r); normalize EVERY closed polygon to strictly CCW (signedArea > 0)
  // so outward normals (+tr, -tx) and outward triangle winding (a, c, b) / (b, c, d) are 100% consistent!
  let signedArea = 0;
  for (let i = 0; i < cleanPts.length; i++) {
    const [x0, r0] = cleanPts[i];
    const [x1, r1] = cleanPts[(i + 1) % cleanPts.length];
    signedArea += x0 * r1 - x1 * r0;
  }

  const pts: Array<[number, number]> =
    isClosedLoop && signedArea < 0 ? [...cleanPts].reverse() : [...cleanPts];
  if (isClosedLoop) {
    pts.push([pts[0][0], pts[0][1]]);
  }

  // Compute per-segment tangents and split profile vertices cleanly at sharp machined corners (> creaseDeg)
  const cosCrease = Math.cos(THREE.MathUtils.degToRad(creaseDeg));
  const segCount = pts.length - 1;
  const segTx = new Float32Array(segCount);
  const segTr = new Float32Array(segCount);
  const segLen = new Float32Array(segCount);
  for (let s = 0; s < segCount; s++) {
    const dx = pts[s + 1][0] - pts[s][0];
    const dr = pts[s + 1][1] - pts[s][1];
    const l = Math.max(1e-6, Math.hypot(dx, dr));
    segTx[s] = dx / l;
    segTr[s] = dr / l;
    segLen[s] = l;
  }

  // Strictly CCW (orient = +1): outward normal of tangent (tx, tr) in (x, r) is (+tr, -tx)
  const orient = isClosedLoop ? 1 : signedArea >= 0 ? 1 : -1;

  interface ProfNode {
    x: number;
    r: number;
    nx: number;
    nr: number;
    v: number;
    breakAfter: boolean;
  }
  const nodes: ProfNode[] = [];
  let accumS = 0;
  let totalS = 0;
  for (let s = 0; s < segCount; s++) totalS += segLen[s];
  totalS = Math.max(1e-4, totalS);

  for (let s = 0; s < segCount; s++) {
    const nAx = orient * segTr[s];
    const nAr = orient * -segTx[s];

    const prevS = s > 0 ? s - 1 : isClosedLoop ? segCount - 1 : -1;
    let startNx = nAx;
    let startNr = nAr;
    if (prevS >= 0) {
      const dot = segTx[prevS] * segTx[s] + segTr[prevS] * segTr[s];
      if (dot >= cosCrease) {
        const pnX = orient * segTr[prevS];
        const pnR = orient * -segTx[prevS];
        const len = Math.max(1e-6, Math.hypot(nAx + pnX, nAr + pnR));
        startNx = (nAx + pnX) / len;
        startNr = (nAr + pnR) / len;
      }
    }

    const nextS = s + 1 < segCount ? s + 1 : isClosedLoop ? 0 : -1;
    let endNx = nAx;
    let endNr = nAr;
    if (nextS >= 0) {
      const dot = segTx[s] * segTx[nextS] + segTr[s] * segTr[nextS];
      if (dot >= cosCrease) {
        const nnX = orient * segTr[nextS];
        const nnR = orient * -segTx[nextS];
        const len = Math.max(1e-6, Math.hypot(nAx + nnX, nAr + nnR));
        endNx = (nAx + nnX) / len;
        endNr = (nAr + nnR) / len;
      }
    }

    const nDot = THREE.MathUtils.clamp(startNx * endNx + startNr * endNr, -1, 1);
    const angleDiff = Math.acos(nDot);
    const subDivs = angleDiff > 0.14 && segLen[s] > 0.015 ? Math.min(4, Math.ceil(angleDiff / 0.18)) : 1;

    const p0x = pts[s][0];
    const p0r = pts[s][1];
    const p1x = pts[s + 1][0];
    const p1r = pts[s + 1][1];

    const t0x = -orient * startNr * segLen[s];
    const t0r = orient * startNx * segLen[s];
    const t1x = -orient * endNr * segLen[s];
    const t1r = orient * endNx * segLen[s];

    for (let k = 0; k <= subDivs; k++) {
      const f = k / subDivs;
      let px: number;
      let pr: number;
      let pnx: number;
      let pnr: number;
      if (subDivs === 1) {
        px = THREE.MathUtils.lerp(p0x, p1x, f);
        pr = THREE.MathUtils.lerp(p0r, p1r, f);
        pnx = k === 0 ? startNx : endNx;
        pnr = k === 0 ? startNr : endNr;
      } else {
        const f2 = f * f;
        const f3 = f2 * f;
        const h00 = 2 * f3 - 3 * f2 + 1;
        const h10 = f3 - 2 * f2 + f;
        const h01 = -2 * f3 + 3 * f2;
        const h11 = f3 - f2;
        px = h00 * p0x + h10 * t0x + h01 * p1x + h11 * t1x;
        pr = Math.max(0.001, h00 * p0r + h10 * t0r + h01 * p1r + h11 * t1r);
        const dh00 = 6 * f2 - 6 * f;
        const dh10 = 3 * f2 - 4 * f + 1;
        const dh01 = -6 * f2 + 6 * f;
        const dh11 = 3 * f2 - 2 * f;
        const dtx = dh00 * p0x + dh10 * t0x + dh01 * p1x + dh11 * t1x;
        const dtr = dh00 * p0r + dh10 * t0r + dh01 * p1r + dh11 * t1r;
        const dl = Math.max(1e-6, Math.hypot(dtx, dtr));
        pnx = (orient * dtr) / dl;
        pnr = (orient * -dtx) / dl;
      }
      nodes.push({
        x: px,
        r: pr,
        nx: pnx,
        nr: pnr,
        v: (accumS + f * segLen[s]) / totalS,
        breakAfter: k === subDivs,
      });
    }
    accumS += segLen[s];
  }

  const rSegs = Math.max(8, Math.round(radialSegs * (phiLength / (Math.PI * 2))));
  const nodeCount = nodes.length;
  const vertCount = nodeCount * (rSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const isFullCircle = Math.abs(phiLength - Math.PI * 2) < 1e-3;

  for (let ni = 0; ni < nodeCount; ni++) {
    const nd = nodes[ni];
    for (let ri = 0; ri <= rSegs; ri++) {
      const u = ri / rSegs;
      const theta = isFullCircle && ri === rSegs ? phiStart : phiStart + u * phiLength;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const vi = ni * (rSegs + 1) + ri;
      const p3 = vi * 3;
      positions[p3] = nd.x;
      positions[p3 + 1] = nd.r * cosT;
      positions[p3 + 2] = nd.r * sinT;

      const [fnx, fny, fnz] = safeNormalize3(nd.nx, nd.nr * cosT, nd.nr * sinT, nd.nx, cosT, sinT);
      normals[p3] = fnx;
      normals[p3 + 1] = fny;
      normals[p3 + 2] = fnz;

      uvs[vi * 2] = u * (phiLength / (Math.PI * 2));
      uvs[vi * 2 + 1] = nd.v;
    }
  }

  // Exact right-handed outward winding:
  // (c - a) x (b - a) = dS x dTheta = r * (+r', -x' cosT, -x' sinT) == +OUTWARD for CCW (orient > 0)!
  const stride = rSegs + 1;
  for (let ni = 0; ni < nodeCount - 1; ni++) {
    if (nodes[ni].breakAfter) continue;
    for (let ri = 0; ri < rSegs; ri++) {
      const a = ni * stride + ri;
      const b = a + 1;
      const c = (ni + 1) * stride + ri;
      const d = c + 1;
      if (orient > 0) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  if (isFullCircle && isClosedLoop) {
    ensureOutwardSolidWinding(geo);
  }
  return geo;
}

/**
 * 5A. Guaranteed Outward-Wound Solid Axial Lathe Revolution (Rotor Discs, Hub Rings, Spacer Drums,
 * Shroud Rings, Bearing Races, Drive Cones, Spinners & Tailcones).
 * Automatically enforces Shoelace CCW orientation + positive signed 3D volume so NO FrontSide
 * rotor disc or ring can EVER render inside-out or disappear!
 */
export function createVerifiedAxialLathe(
  points2D: Array<[number, number]>,
  radialSegs = 48,
  phiStart = 0,
  phiLength = Math.PI * 2,
  creaseDeg = 42,
): THREE.BufferGeometry {
  return createMathCutawayRevolve(points2D, phiStart, phiLength, radialSegs, creaseDeg, false);
}

/**
 * 5B. Solid Machined Cutaway End-Caps with 2mm Chamfered Bevel Rim along cutaway slice planes.
 */
export function createChamferedCutawayCaps(
  profile: Array<[number, number]>,
  phiStart: number,
  phiLength: number,
  bevelRad = 0.004,
): THREE.BufferGeometry {
  if (profile.length < 3) return new THREE.BufferGeometry();
  const shape = new THREE.Shape();
  shape.moveTo(profile[0][0], profile[0][1]);
  for (let i = 1; i < profile.length; i++) {
    shape.lineTo(profile[i][0], profile[i][1]);
  }
  shape.closePath();

  const base2D = new THREE.ShapeGeometry(shape);
  const posAttr = base2D.attributes.position;
  const idxAttr = base2D.index;
  if (!posAttr || !idxAttr) return base2D;

  const vertCount = posAttr.count;
  const idxCount = idxAttr.count;
  // Plus perimeter chamfer bevel ribbon around both cut planes
  const perimN = profile.length;
  const bevelVertsPerSide = perimN * 2;
  const bevelIdxPerSide = perimN * 6;

  const totalVerts = (vertCount + bevelVertsPerSide) * 2;
  const totalIdx = (idxCount + bevelIdxPerSide) * 2;

  const outPos = new Float32Array(totalVerts * 3);
  const outNorm = new Float32Array(totalVerts * 3);
  const outUv = new Float32Array(totalVerts * 2);
  const outIdx = new Uint32Array(totalIdx);

  // Centroid of 2D profile for slight inward inset of flat cap face
  let cx = 0;
  let cr = 0;
  for (let i = 0; i < profile.length; i++) {
    cx += profile[i][0];
    cr += profile[i][1];
  }
  cx /= profile.length;
  cr /= profile.length;

  const angles = [phiStart, phiStart + phiLength];
  let vCursor = 0;
  let iCursor = 0;

  for (let side = 0; side < 2; side++) {
    const a = angles[side];
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const sign = side === 0 ? -1 : 1;
    const ny = -sinA * sign;
    const nz = cosA * sign;

    // 1. Flat machined cap face
    const capBaseV = vCursor;
    for (let i = 0; i < vertCount; i++) {
      const x = posAttr.getX(i);
      const r = Math.max(0.001, posAttr.getY(i));
      const p3 = vCursor * 3;
      outPos[p3] = x;
      outPos[p3 + 1] = cosA * r;
      outPos[p3 + 2] = sinA * r;
      outNorm[p3] = 0;
      outNorm[p3 + 1] = ny;
      outNorm[p3 + 2] = nz;
      outUv[vCursor * 2] = x;
      outUv[vCursor * 2 + 1] = r;
      vCursor++;
    }

    for (let i = 0; i < idxCount; i += 3) {
      const a0 = idxAttr.getX(i) + capBaseV;
      const a1 = idxAttr.getX(i + 1) + capBaseV;
      const a2 = idxAttr.getX(i + 2) + capBaseV;
      if (side === 0) {
        outIdx[iCursor++] = a0;
        outIdx[iCursor++] = a2;
        outIdx[iCursor++] = a1;
      } else {
        outIdx[iCursor++] = a0;
        outIdx[iCursor++] = a1;
        outIdx[iCursor++] = a2;
      }
    }

    // 2. 45-degree 2mm chamfered specular rim along the perimeter of the cut plane
    const aOuter = a + sign * bevelRad;
    const cosO = Math.cos(aOuter);
    const sinO = Math.sin(aOuter);
    const bevBaseV = vCursor;

    for (let k = 0; k < perimN; k++) {
      const px = profile[k][0];
      const pr = Math.max(0.001, profile[k][1]);
      const dx = px - cx;
      const dr = pr - cr;
      const dLen = Math.max(1e-4, Math.hypot(dx, dr));
      const bx = px - (dx / dLen) * 0.0018;
      const br = Math.max(0.001, pr - (dr / dLen) * 0.0018);

      // 45-deg chamfer highlight normal blending cut plane normal + outward radial edge normal
      const [bnx, bny, bnz] = safeNormalize3(
        (dx / dLen) * 0.65,
        ny * 0.72 + (dr / dLen) * cosA * 0.65,
        nz * 0.72 + (dr / dLen) * sinA * 0.65,
        0,
        ny,
        nz,
      );

      // Inner bevel edge
      let p3 = vCursor * 3;
      outPos[p3] = bx;
      outPos[p3 + 1] = cosA * br;
      outPos[p3 + 2] = sinA * br;
      outNorm[p3] = bnx;
      outNorm[p3 + 1] = bny;
      outNorm[p3 + 2] = bnz;
      outUv[vCursor * 2] = k / perimN;
      outUv[vCursor * 2 + 1] = 0;
      vCursor++;

      // Outer bevel edge meeting casing skin
      p3 = vCursor * 3;
      outPos[p3] = px;
      outPos[p3 + 1] = cosO * pr;
      outPos[p3 + 2] = sinO * pr;
      outNorm[p3] = bnx;
      outNorm[p3 + 1] = bny;
      outNorm[p3 + 2] = bnz;
      outUv[vCursor * 2] = k / perimN;
      outUv[vCursor * 2 + 1] = 1;
      vCursor++;
    }

    for (let k = 0; k < perimN; k++) {
      const kNext = (k + 1) % perimN;
      const v0 = bevBaseV + k * 2;
      const v1 = v0 + 1;
      const v2 = bevBaseV + kNext * 2;
      const v3 = v2 + 1;
      outIdx[iCursor++] = v0;
      outIdx[iCursor++] = v1;
      outIdx[iCursor++] = v2;
      outIdx[iCursor++] = v2;
      outIdx[iCursor++] = v1;
      outIdx[iCursor++] = v3;
    }
  }

  base2D.dispose();
  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  capGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  capGeo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  capGeo.setIndex(new THREE.BufferAttribute(outIdx, 1));
  return capGeo;
}

export interface SupercriticalBladeParams {
  rRoot: number;
  rTip: number;
  chordRoot: number;
  chordTip: number;
  twistRootDeg: number;
  twistTipDeg: number;
  camber: number;
  thickness: number;
  thicknessTip?: number;
  teThickFrac?: number;
  sweepTip?: number;
  bowMid?: number;
  isScimitarFan?: boolean;
  spanSegs?: number;
  chordSegs?: number;
  midSpanDamper?: boolean;
  rootFillet?: boolean;
  tipStyle?: 'flat' | 'chamfer' | 'squealer';
}

/**
 * 6. Watertight Solid 3D Sculpted Aerospace Airfoil Blade Generator (`createSolidSculptedBladeGeo`):
 * - Strictly outward-wound closed solid volume (verified via `ensureOutwardSolidWinding` -> signed volume > 0)
 * - Real tapered airfoil thickness ratio (root -> tip) + finite machined trailing-edge thickness (>= 14%)
 * - Cosine chord clustering (`s = 0.5*(1 - cos(u*PI))`) for mathematically round leading edges
 * - Integral flared root fillet (+45% thickness over v = 0..0.14) blending solidly into root platform/rim
 * - Closed watertight root cap AND closed tip cap (chamfered tip or recessed HPT squealer-tip trench!)
 * - Exact outward finite-difference normals `dP/du x dP/dv` on both suction & pressure faces
 */
export function createSolidSculptedBladeGeo(p: SupercriticalBladeParams): THREE.BufferGeometry {
  const sSegs = Math.max(6, p.spanSegs ?? 12);
  const cSegs = Math.max(8, p.chordSegs ?? 12);
  const ringPts = cSegs * 2 + 1; // 0..cSegs = upper LE->TE, cSegs+1..2*cSegs = lower TE->LE, closing back to 0
  const teFrac = Math.max(0.12, p.teThickFrac ?? 0.16);
  const thickRoot = Math.max(0.04, p.thickness);
  const thickTip = Math.max(0.036, p.thicknessTip ?? p.thickness * 0.72);
  const tipStyle = p.tipStyle ?? 'chamfer';

  const evalCrossSectionPoint = (
    uIdx: number,
    v: number,
    out: THREE.Vector3,
    scaleThick = 1.0,
    rOverride?: number,
  ): void => {
    const r = rOverride !== undefined ? rOverride : THREE.MathUtils.lerp(p.rRoot, p.rTip, v);
    const chord = THREE.MathUtils.lerp(p.chordRoot, p.chordTip, v);
    const endBend = p.isScimitarFan ? 0 : Math.sin(v * Math.PI * 2) * 1.4;
    const twist = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(p.twistRootDeg, p.twistTipDeg, v) + endBend);
    const sweepX = p.isScimitarFan
      ? -0.058 * Math.sin(Math.PI * v) + 0.044 * Math.sin(2 * Math.PI * v)
      : (p.sweepTip ?? 0) * Math.sin(v * Math.PI * 0.85) + (p.sweepTip ?? 0) * 0.35 * v * v;
    const bowZ = p.isScimitarFan
      ? 0.036 * Math.sin(Math.PI * v * 0.92)
      : (p.bowMid ?? 0) * Math.sin(v * Math.PI);
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    const damperBump =
      p.midSpanDamper && Math.abs(v - 0.54) < 0.06
        ? 1.0 + 0.42 * Math.cos(((v - 0.54) / 0.06) * Math.PI * 0.5)
        : 1.0;
    // Integral flared hyperbolic root fillet (+48% thickness over bottom 14% of span)
    const filletMul = p.rootFillet !== false && v < 0.14 ? 1.0 + 0.48 * Math.pow(1 - v / 0.14, 2.0) : 1.0;

    const localThick = THREE.MathUtils.lerp(thickRoot, thickTip, v) * scaleThick;
    const idxMod = ((uIdx % ringPts) + ringPts) % ringPts;

    let s: number;
    let upperSign: number;
    if (idxMod <= cSegs) {
      // Upper surface: LE (0) -> upper TE (cSegs)
      const f = idxMod / cSegs;
      s = 0.5 * (1 - Math.cos(f * Math.PI));
      upperSign = 1;
    } else {
      // Lower surface: lower TE (cSegs+1) -> LE (ringPts === 0)
      const f = (idxMod - (cSegs + 1)) / cSegs; // 0 at lower TE .. (cSegs-1)/cSegs near LE
      s = 0.5 * (1 + Math.cos(f * Math.PI));
      upperSign = -1;
    }

    // Thick supercritical NACA 4/65 airfoil with rounded bull-nose LE & guaranteed finite machined trailing edge
    const nacaT =
      5 *
      localThick *
      chord *
      damperBump *
      filletMul *
      (0.312 * Math.sqrt(Math.max(0, s)) -
        0.118 * s -
        0.342 * s * s +
        0.278 * s * s * s -
        0.098 * s * s * s * s);
    const teFloor = 0.5 * teFrac * localThick * chord * (0.35 + 0.65 * s * s);
    const yt = idxMod === 0 ? 0 : Math.max(nacaT, teFloor);

    const yc = p.camber * chord * Math.sin(Math.pow(Math.max(0, s), 0.92) * Math.PI);
    const localX = (s - 0.45) * chord;
    const localZ = yc + upperSign * yt;

    const xRot = localX * cosT - localZ * sinT + sweepX;
    const zRot = localX * sinT + localZ * cosT + bowZ;
    out.set(xRot, r, zRot);
  };

  // Build span rings: [0..sSegs] main loft, plus optional chamfer or squealer tip rings
  interface SpanRing {
    v: number;
    scaleThick: number;
    rOverride?: number;
  }
  const spanRings: SpanRing[] = [];
  for (let si = 0; si <= sSegs; si++) {
    const v = si / sSegs;
    if (tipStyle === 'chamfer' && si === sSegs) {
      const dr = Math.max(0.001, (p.rTip - p.rRoot) * 0.018);
      spanRings.push({ v: 1 - 0.018, scaleThick: 1.0, rOverride: p.rTip - dr });
      spanRings.push({ v: 1.0, scaleThick: 0.84, rOverride: p.rTip });
    } else {
      spanRings.push({ v, scaleThick: 1.0 });
    }
  }
  if (tipStyle === 'squealer') {
    // Raised squealer rim (+4.5mm), inner lip top, and recessed squealer trench floor (-4mm)
    const rimH = Math.min(0.0055, (p.rTip - p.rRoot) * 0.04);
    spanRings.push({ v: 1.0, scaleThick: 1.04, rOverride: p.rTip + rimH });
    spanRings.push({ v: 1.0, scaleThick: 0.62, rOverride: p.rTip + rimH });
    spanRings.push({ v: 1.0, scaleThick: 0.56, rOverride: p.rTip - rimH * 0.55 });
  }

  const ringCount = spanRings.length;
  const stride = ringPts + 1;
  const sideVertCount = ringCount * stride;

  // Root cap + tip cap use separate flat-normal vertices so end faces shade razor-crisp!
  const capVertsEach = ringPts;
  const totalVerts = sideVertCount + capVertsEach * 2;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices: number[] = [];

  // Cache evaluated ring positions for exact outward cross-product normals
  const ringPos = new Float32Array(ringCount * stride * 3);
  const tmpPt = new THREE.Vector3();
  for (let ri = 0; ri < ringCount; ri++) {
    const sr = spanRings[ri];
    for (let ci = 0; ci <= ringPts; ci++) {
      evalCrossSectionPoint(ci % ringPts, sr.v, tmpPt, sr.scaleThick, sr.rOverride);
      const off = (ri * stride + ci) * 3;
      ringPos[off] = tmpPt.x;
      ringPos[off + 1] = tmpPt.y;
      ringPos[off + 2] = tmpPt.z;
    }
  }

  const pPrevU = new THREE.Vector3();
  const pNextU = new THREE.Vector3();
  const pPrevV = new THREE.Vector3();
  const pNextV = new THREE.Vector3();
  const dU = new THREE.Vector3();
  const dV = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  for (let ri = 0; ri < ringCount; ri++) {
    const rPrev = Math.max(0, ri - 1);
    const rNext = Math.min(ringCount - 1, ri + 1);
    const vUv = spanRings[ri].v;

    for (let ci = 0; ci <= ringPts; ci++) {
      const vi = ri * stride + ci;
      const p3 = vi * 3;
      const px = ringPos[p3];
      const py = ringPos[p3 + 1];
      const pz = ringPos[p3 + 2];

      positions[p3] = px;
      positions[p3 + 1] = py;
      positions[p3 + 2] = pz;

      const cPrev = ci === 0 ? ringPts - 1 : ci - 1;
      const cNext = ci === ringPts ? 1 : ci + 1;
      const oPU = (ri * stride + cPrev) * 3;
      const oNU = (ri * stride + cNext) * 3;
      const oPV = (rPrev * stride + ci) * 3;
      const oNV = (rNext * stride + ci) * 3;

      pPrevU.set(ringPos[oPU], ringPos[oPU + 1], ringPos[oPU + 2]);
      pNextU.set(ringPos[oNU], ringPos[oNU + 1], ringPos[oNU + 2]);
      pPrevV.set(ringPos[oPV], ringPos[oPV + 1], ringPos[oPV + 2]);
      pNextV.set(ringPos[oNV], ringPos[oNV + 1], ringPos[oNV + 2]);

      dU.subVectors(pNextU, pPrevU);
      dV.subVectors(pNextV, pPrevV);
      // Outward normal: dU x dV (+X x +Y = +Z on upper surface, -X x +Y = -Z on lower surface!)
      nVec.crossVectors(dU, dV);
      const [nx, ny, nz] = safeNormalize3(nVec.x, nVec.y, nVec.z, 0, 0, 1);

      normals[p3] = nx;
      normals[p3 + 1] = ny;
      normals[p3 + 2] = nz;

      uvs[vi * 2] = ci / ringPts;
      uvs[vi * 2 + 1] = vUv;
    }
  }

  // Side-wall triangles: (a, b, c) & (b, d, c) => (b-a)x(c-a) = dU x dV = +OUTWARD!
  for (let ri = 0; ri < ringCount - 1; ri++) {
    for (let ci = 0; ci < ringPts; ci++) {
      const a = ri * stride + ci;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Watertight Root Cap (outward normal = -Y) & Tip Cap (outward normal = +Y)
  // Upper surface indices: 0, 1, ..., cSegs
  // Lower surface indices: (0), ringPts-1 (=2*cSegs), ringPts-2, ..., cSegs+1
  const appendChordwiseCap = (srcRingIdx: number, baseVert: number, isTop: boolean) => {
    const ny = isTop ? 1 : -1;
    for (let ci = 0; ci < ringPts; ci++) {
      const srcOff = (srcRingIdx * stride + ci) * 3;
      const dstV = baseVert + ci;
      const dst3 = dstV * 3;
      positions[dst3] = ringPos[srcOff];
      positions[dst3 + 1] = ringPos[srcOff + 1];
      positions[dst3 + 2] = ringPos[srcOff + 2];
      normals[dst3] = 0;
      normals[dst3 + 1] = ny;
      normals[dst3 + 2] = 0;
      uvs[dstV * 2] = ci / ringPts;
      uvs[dstV * 2 + 1] = isTop ? 1 : 0;
    }

    // First triangle at LE nose: (0, 1, 2*cSegs)
    // Upper +X, lower -Z -> (u1 - 0) x (l1 - 0) = (+X, +Z) x (+X, -Z) = -Y!
    // So for bottom cap (-Y): (0, 1, 2*cSegs); for top cap (+Y): (0, 2*cSegs, 1).
    const u0 = baseVert;
    const u1 = baseVert + 1;
    const l1 = baseVert + ringPts - 1;
    if (isTop) {
      indices.push(u0, l1, u1);
    } else {
      indices.push(u0, u1, l1);
    }

    // Chordwise quads from i = 1 .. cSegs - 1 connecting upper(i)->upper(i+1) & lower(ringPts-i)->lower(ringPts-i-1)
    for (let i = 1; i < cSegs; i++) {
      const upA = baseVert + i;
      const upB = baseVert + i + 1;
      const loA = baseVert + (ringPts - i);
      const loB = baseVert + (ringPts - i - 1);
      if (isTop) {
        indices.push(upA, loA, upB, upB, loA, loB);
      } else {
        indices.push(upA, upB, loA, upB, loB, loA);
      }
    }
  };

  appendChordwiseCap(0, sideVertCount, false);
  appendChordwiseCap(ringCount - 1, sideVertCount + capVertsEach, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  ensureOutwardSolidWinding(geo);
  return applyRadialCavityAO(geo, p.rRoot, p.rTip, 0.74);
}

/**
 * Backward-compatible alias backed by the watertight outward-wound solid sculpted blade generator.
 */
export function createSupercriticalBladeGeo(p: SupercriticalBladeParams): THREE.BufferGeometry {
  return createSolidSculptedBladeGeo(p);
}

/**
 * 7A. Hyperbolic Laval Constant-Stress Forged Rotor Disc (Guaranteed Outward-Wound Solid!).
 * Profile thickness w(r) = w_web + (w_hub - w_web) * exp(-k * rNorm^2) with bulbous rim retention flange.
 */
export function createHyperbolicLavalDiscGeo(
  xPos: number,
  rBore: number,
  rRim: number,
  hubWidth: number,
  rimWidth: number,
  radialSegs = 44,
): THREE.BufferGeometry {
  const hw = hubWidth * 0.5;
  const rw = rimWidth * 0.5;
  const webHalf = Math.min(hw, rw) * 0.42;
  const dr = Math.max(0.015, rRim - rBore);

  const profile: Array<[number, number]> = [];
  const webSteps = 7;

  // Front face (bore -> hyperbolic Laval web -> bulbous blade-retention rim)
  profile.push([xPos - hw, rBore]);
  for (let i = 1; i <= webSteps; i++) {
    const f = i / (webSteps + 1);
    const r = rBore + dr * (0.08 + f * 0.74);
    const lavalW = webHalf + (hw - webHalf) * Math.exp(-4.8 * f * f);
    profile.push([xPos - lavalW, r]);
  }
  profile.push([xPos - rw, rRim - dr * 0.12]);
  profile.push([xPos - rw, rRim]);

  // Outer rim + rear face mirrored back to bore
  profile.push([xPos + rw, rRim]);
  profile.push([xPos + rw, rRim - dr * 0.12]);
  for (let i = webSteps; i >= 1; i--) {
    const f = i / (webSteps + 1);
    const r = rBore + dr * (0.08 + f * 0.74);
    const lavalW = webHalf + (hw - webHalf) * Math.exp(-4.8 * f * f);
    profile.push([xPos + lavalW, r]);
  }
  profile.push([xPos + hw, rBore]);

  const geo = createVerifiedAxialLathe(profile, radialSegs, 0, Math.PI * 2, 48);
  return applyRadialCavityAO(geo, rBore, rRim, 0.76);
}

/**
 * 7B. Closed Watertight Von Kármán Parabolic / Haack-Series Aerodynamic Nose Spinner & Exhaust Plug
 * with exact outward analytic revolution normals and positive signed 3D volume for BOTH dirX = -1 & +1.
 */
export function createVonKarmanOgiveGeo(
  length: number,
  baseRadius: number,
  axialSegs = 28,
  radialSegs = 56,
  baseX = 0,
  dirX: 1 | -1 = -1,
): THREE.BufferGeometry {
  const L = Math.max(0.05, length);
  const R = Math.max(0.02, baseRadius);
  const aSegs = Math.max(10, axialSegs);
  const rSegs = Math.max(16, radialSegs);

  const profile: Array<[number, number]> = [];
  // Closed solid profile: nose tip (r=0.002) -> outer Von Kármán curve -> base rim (baseX, R) -> base axis (baseX, 0.002)
  for (let i = 0; i <= aSegs; i++) {
    const t = 0.5 * (1 - Math.cos((i / aSegs) * Math.PI));
    const u = Math.max(0.006, t);
    const theta = Math.acos(1 - 2 * u);
    const r = Math.max(0.002, (R / Math.sqrt(Math.PI)) * Math.sqrt(Math.max(0, theta - Math.sin(2 * theta) * 0.5)));
    const x = baseX + dirX * L * (1 - u);
    profile.push([x, r]);
  }
  profile.push([baseX, R]);
  profile.push([baseX, 0.002]);

  return createVerifiedAxialLathe(profile, rSegs, 0, Math.PI * 2, 72);
}

/**
 * 7D. True Solid Double-Walled Scalloped Forced Exhaust Mixer (ZERO paper-thin single-sided sheets!).
 * Generates outer scalloped skin, inner scalloped skin, closed front mounting annulus, closed scalloped
 * trailing-edge wall cap, and closed cutaway side-wall caps when phiLength < 2*PI.
 */
export function createDoubleWalledScallopedMixerGeo(
  xStart: number,
  xEnd: number,
  rStart: number,
  rEnd: number,
  lobes = 16,
  maxLobeAmp = 0.088,
  wallThickness = 0.010,
  radialSegs = 128,
  axialSegs = 12,
  phiStart = 0,
  phiLength = Math.PI * 2,
): THREE.BufferGeometry {
  const isFullCircle = Math.abs(phiLength - Math.PI * 2) < 1e-3;
  const rS = Math.max(24, Math.round(radialSegs * (phiLength / (Math.PI * 2))));
  const aS = Math.max(6, Math.round(axialSegs));
  const stride = rS + 1;
  const skinVerts = (aS + 1) * stride;
  // Layout: [0 .. skinVerts-1] outer skin, [skinVerts .. 2*skinVerts-1] inner skin
  const totalVerts = skinVerts * 2;
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices: number[] = [];

  const halfT = wallThickness * 0.5;
  for (let ai = 0; ai <= aS; ai++) {
    const v = ai / aS;
    const x = THREE.MathUtils.lerp(xStart, xEnd, v);
    const lobeAmp = maxLobeAmp * Math.pow(v, 1.32);
    const baseR = THREE.MathUtils.lerp(rStart, rEnd, v);

    for (let ri = 0; ri <= rS; ri++) {
      const u = ri / rS;
      const a = isFullCircle && ri === rS ? phiStart : phiStart + u * phiLength;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const rMid = baseR + lobeAmp * Math.cos(a * lobes);

      // Outer skin vertex
      const oIdx = ai * stride + ri;
      const o3 = oIdx * 3;
      const rOut = rMid + halfT;
      positions[o3] = x;
      positions[o3 + 1] = cosA * rOut;
      positions[o3 + 2] = sinA * rOut;
      uvs[oIdx * 2] = u * 4 * (phiLength / (Math.PI * 2));
      uvs[oIdx * 2 + 1] = v;

      // Inner skin vertex
      const iIdx = skinVerts + oIdx;
      const i3 = iIdx * 3;
      const rIn = Math.max(0.05, rMid - halfT);
      positions[i3] = x;
      positions[i3 + 1] = cosA * rIn;
      positions[i3 + 2] = sinA * rIn;
      uvs[iIdx * 2] = u * 4 * (phiLength / (Math.PI * 2));
      uvs[iIdx * 2 + 1] = v;
    }
  }

  for (let ai = 0; ai < aS; ai++) {
    for (let ri = 0; ri < rS; ri++) {
      const a = ai * stride + ri;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);

      const ia = skinVerts + a;
      const ib = skinVerts + b;
      const ic = skinVerts + c;
      const id = skinVerts + d;
      indices.push(ia, ic, ib, ib, ic, id);
    }
  }

  // Front mounting wall cap (ai = 0, normal = -X)
  for (let ri = 0; ri < rS; ri++) {
    const o0 = ri;
    const o1 = ri + 1;
    const i0 = skinVerts + ri;
    const i1 = skinVerts + ri + 1;
    indices.push(o0, i0, o1, o1, i0, i1);
  }

  // Rear scalloped trailing-edge wall cap (ai = aS, normal = +X)
  const aftBase = aS * stride;
  for (let ri = 0; ri < rS; ri++) {
    const o0 = aftBase + ri;
    const o1 = aftBase + ri + 1;
    const i0 = skinVerts + aftBase + ri;
    const i1 = skinVerts + aftBase + ri + 1;
    indices.push(o0, o1, i0, o1, i1, i0);
  }

  // Cutaway side walls closing the 10mm double-walled shell cleanly at phiStart & phiStart+phiLength
  if (!isFullCircle) {
    for (let ai = 0; ai < aS; ai++) {
      // Start edge (ri = 0)
      const oA = ai * stride;
      const oB = (ai + 1) * stride;
      const iA = skinVerts + oA;
      const iB = skinVerts + oB;
      indices.push(oA, oB, iA, oB, iB, iA);

      // End edge (ri = rS)
      const eoA = ai * stride + rS;
      const eoB = (ai + 1) * stride + rS;
      const eiA = skinVerts + eoA;
      const eiB = skinVerts + eoB;
      indices.push(eoA, eiA, eoB, eoB, eiA, eiB);
    }
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  raw.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  raw.setIndex(indices);
  ensureOutwardSolidWinding(raw);
  const weighted = applyWeightedHardSurfaceNormals(raw, 48);
  raw.dispose();
  return weighted;
}

/**
 * 7E. Crimson Cutaway End-Caps for the 10mm Double-Walled Scalloped Exhaust Mixer.
 */
export function createScallopedMixerCutCapsGeo(
  xStart: number,
  xEnd: number,
  rStart: number,
  rEnd: number,
  lobes = 16,
  maxLobeAmp = 0.088,
  wallThickness = 0.010,
  axialSegs = 12,
  phiStart = 0,
  phiLength = Math.PI * 2,
): THREE.BufferGeometry {
  if (Math.abs(phiLength - Math.PI * 2) < 1e-3) return new THREE.BufferGeometry();
  const aS = Math.max(6, Math.round(axialSegs));
  const halfT = wallThickness * 0.52;
  const vertCount = (aS + 1) * 4;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const angles = [phiStart, phiStart + phiLength];
  let vCursor = 0;

  for (let side = 0; side < 2; side++) {
    const a = angles[side];
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const sign = side === 0 ? -1 : 1;
    const ny = -sinA * sign;
    const nz = cosA * sign;
    const baseV = vCursor;

    for (let ai = 0; ai <= aS; ai++) {
      const v = ai / aS;
      const x = THREE.MathUtils.lerp(xStart, xEnd, v);
      const lobeAmp = maxLobeAmp * Math.pow(v, 1.32);
      const rMid = THREE.MathUtils.lerp(rStart, rEnd, v) + lobeAmp * Math.cos(a * lobes);

      for (const rVal of [rMid + halfT, Math.max(0.05, rMid - halfT)]) {
        const p3 = vCursor * 3;
        positions[p3] = x;
        positions[p3 + 1] = cosA * rVal + ny * 0.0006;
        positions[p3 + 2] = sinA * rVal + nz * 0.0006;
        normals[p3] = 0;
        normals[p3 + 1] = ny;
        normals[p3 + 2] = nz;
        uvs[vCursor * 2] = v;
        uvs[vCursor * 2 + 1] = rVal;
        vCursor++;
      }
    }

    for (let ai = 0; ai < aS; ai++) {
      const o0 = baseV + ai * 2;
      const i0 = o0 + 1;
      const o1 = baseV + (ai + 1) * 2;
      const i1 = o1 + 1;
      if (side === 0) {
        indices.push(o0, o1, i0, o1, i1, i0);
      } else {
        indices.push(o0, i0, o1, o1, i0, i1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 7C. Logarithmic-Spiral Volute Scroll Casing R(phi) = R0 + a*phi swept with Bishop Parallel-Transport Frames
 * for the Air Turbine Starter (ATS) and Centrifugal Breather Deoiler.
 */
export function createLogSpiralVoluteGeo(
  r0: number,
  growthA: number,
  turns = 1.15,
  tubeR0 = 0.018,
  tubeR1 = 0.044,
  tubularSegs = 40,
  radialSegs = 14,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const sampleCount = 24;
  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    const phi = u * turns * Math.PI * 2;
    const R = r0 + growthA * phi;
    // Spiral lies in Y-Z plane (engine radial plane), with tangential discharge extension at end
    const xOffset = (u - 0.5) * 0.022;
    pts.push(new THREE.Vector3(xOffset, Math.cos(phi) * R, Math.sin(phi) * R));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return createBishopTubeGeo(curve, (u) => THREE.MathUtils.lerp(tubeR0, tubeR1, Math.pow(u, 0.85)), tubularSegs, radialSegs, false);
}

/**
 * Helper: CNC-Chamfered Hard-Surface Machined Block with Face-Area Weighted Normals.
 * Use for structural brackets, flanges, blocker doors, and mounting plates instead of raw BoxGeometry.
 */
export function createBeveledBoxGeo(
  width: number,
  height: number,
  depth: number,
  bevel = 0.004,
): THREE.BufferGeometry {
  const b = Math.min(bevel, Math.min(width, height, depth) * 0.22);
  const hw = Math.max(1e-4, width * 0.5 - b);
  const hh = Math.max(1e-4, height * 0.5 - b);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const extrudeDepth = Math.max(1e-4, depth - b * 2);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
  });
  raw.translate(0, 0, -extrudeDepth * 0.5);
  const weighted = applyWeightedHardSurfaceNormals(raw, 36);
  raw.dispose();
  return weighted;
}
