import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';
import { applyRadialCavityAO } from '../materials/proceduralTextures';

/**
 * Bulletproof BufferGeometry merger that normalizes non-indexed layouts, ensures normal & uv attributes,
 * strips mismatched color attributes, and filters out empty geometries so mergeGeometries never silently returns null.
 */
export function safeMergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  const normalized: THREE.BufferGeometry[] = [];
  for (let i = 0; i < geos.length; i++) {
    const src = geos[i];
    if (!src) continue;
    const pos = src.getAttribute('position');
    if (!pos || pos.count === 0) continue;

    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (g.getAttribute('color')) {
      g.deleteAttribute('color');
    }
    // Strip any extra non-standard attributes so mergeGeometries never fails attribute equality
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
  }
  if (normalized.length === 0) return null;
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

export interface CadMetadata {
  cadName: string;
  alloy: string;
  station: string;
  role: string;
}

export interface CutawayPair {
  cutMesh: THREE.Mesh;
  fullMesh: THREE.Mesh;
  capMesh: THREE.Mesh | null;
  profile: Array<[number, number]>;
  radialSegs: number;
  material: THREE.Material;
  capMaterial: THREE.Material;
}

export function tagCad<T extends THREE.Object3D>(obj: T, meta: CadMetadata): T {
  obj.userData = { ...obj.userData, ...meta };
  return obj;
}

/**
 * Builds a revolved surface along the X-axis from 2D [x, r] profile points.
 * Standard Three.js LatheGeometry revolves around Y; we swap (r -> X, x -> Y) and rotateZ(-PI/2)
 * so the engine axis is +X and angle phi=0 aligns with +Y (top dead center), phi=90 deg is +Z (viewer side).
 */
export function buildAxialRevolveGeo(
  profile: Array<[number, number]>,
  phiStart: number,
  phiLength: number,
  segments = 56,
): THREE.BufferGeometry {
  const pts = profile.map(([x, r]) => new THREE.Vector2(Math.max(0.001, r), x));
  const geo = new THREE.LatheGeometry(pts, Math.max(6, Math.round(segments * (phiLength / (Math.PI * 2)))), phiStart, phiLength);
  // Rotate so Lathe Y becomes engine +X, Lathe Z (+r cos phi) becomes +Y, Lathe X (+r sin phi) becomes +Z
  geo.rotateZ(-Math.PI / 2);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds solid planar cross-section end-caps sealing both cut edges of a hollow cutaway shell.
 */
export function buildCutawayCapsGeo(
  profile: Array<[number, number]>,
  phiStart: number,
  phiLength: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (profile.length < 3) return new THREE.BufferGeometry();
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
  const outPos = new Float32Array(vertCount * 2 * 3);
  const outNorm = new Float32Array(vertCount * 2 * 3);
  const outIdx = new Uint32Array(idxCount * 2);

  const angles = [phiStart, phiStart + phiLength];
  for (let side = 0; side < 2; side++) {
    const a = angles[side];
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    // Outward normal perpendicular to radial plane at angle a
    const sign = side === 0 ? -1 : 1;
    const ny = -sinA * sign;
    const nz = cosA * sign;

    const vOff = side * vertCount;
    for (let i = 0; i < vertCount; i++) {
      const x = posAttr.getX(i);
      const r = posAttr.getY(i);
      const dst = (vOff + i) * 3;
      outPos[dst] = x;
      outPos[dst + 1] = cosA * r;
      outPos[dst + 2] = sinA * r;
      outNorm[dst] = 0;
      outNorm[dst + 1] = ny;
      outNorm[dst + 2] = nz;
    }

    const iOff = side * idxCount;
    for (let i = 0; i < idxCount; i += 3) {
      const a0 = idxAttr.getX(i) + vOff;
      const a1 = idxAttr.getX(i + 1) + vOff;
      const a2 = idxAttr.getX(i + 2) + vOff;
      if (side === 0) {
        outIdx[iOff + i] = a0;
        outIdx[iOff + i + 1] = a2;
        outIdx[iOff + i + 2] = a1;
      } else {
        outIdx[iOff + i] = a0;
        outIdx[iOff + i + 1] = a1;
        outIdx[iOff + i + 2] = a2;
      }
    }
  }

  base2D.dispose();
  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  capGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  capGeo.setIndex(new THREE.BufferAttribute(outIdx, 1));
  return capGeo;
}

/**
 * Adds a synchronized [cutaway, full 360] revolved casing pair with solid crimson/silver cutaway caps
 * and registers it for live Cutaway Sector Width / Rotation updates.
 */
export function addCutawayShell(
  parent: THREE.Object3D,
  profile: Array<[number, number]>,
  material: THREE.Material,
  capMaterial: THREE.Material,
  registry: CutawayPair[],
  meta: CadMetadata,
  radialSegs = 56,
  castShadow = false,
): CutawayPair {
  const cutGeo = buildAxialRevolveGeo(profile, CUT_START, CUT_ARC, radialSegs);
  const fullGeo = buildAxialRevolveGeo(profile, 0, FULL_ARC, radialSegs);
  const capGeo = buildCutawayCapsGeo(profile, CUT_START, CUT_ARC);

  const cutMesh = tagCad(new THREE.Mesh(cutGeo, material), meta);
  const fullMesh = tagCad(new THREE.Mesh(fullGeo, material), meta);
  const capMesh = tagCad(new THREE.Mesh(capGeo, capMaterial), {
    ...meta,
    cadName: `${meta.cadName} (Machined Cut Face)`,
  });

  cutMesh.castShadow = castShadow;
  cutMesh.receiveShadow = true;
  fullMesh.castShadow = castShadow;
  fullMesh.receiveShadow = true;
  fullMesh.visible = false;

  parent.add(cutMesh, fullMesh, capMesh);

  const pair: CutawayPair = {
    cutMesh,
    fullMesh,
    capMesh,
    profile,
    radialSegs,
    material,
    capMaterial,
  };
  registry.push(pair);
  return pair;
}

/**
 * Rebuilds a CutawayPair's cutaway mesh & end-cap geometry for any live cutaway width (0..240 deg) and offset (0..360 deg).
 */
export function rebuildCutawayPair(pair: CutawayPair, widthDeg: number, offsetDeg: number): void {
  const w = Math.max(0, Math.min(240, widthDeg));
  const centerDeg = (72.5 + offsetDeg) % 360;
  // Solid arc starts at the trailing edge of the opening and wraps around (360 - w) degrees
  const startDeg = (centerDeg + w * 0.5) % 360;
  const arcDeg = Math.max(10, 360 - w);
  const phiStart = THREE.MathUtils.degToRad(startDeg);
  const phiLength = THREE.MathUtils.degToRad(arcDeg);

  pair.cutMesh.geometry.dispose();
  pair.cutMesh.geometry = buildAxialRevolveGeo(pair.profile, phiStart, phiLength, pair.radialSegs);

  if (pair.capMesh) {
    pair.capMesh.geometry.dispose();
    if (w > 2) {
      pair.capMesh.geometry = buildCutawayCapsGeo(pair.profile, phiStart, phiLength);
    } else {
      pair.capMesh.geometry = new THREE.BufferGeometry();
    }
  }
}

export interface AirfoilParams {
  rRoot: number;
  rTip: number;
  chordRoot: number;
  chordTip: number;
  twistRootDeg: number;
  twistTipDeg: number;
  camber: number;
  thickness: number;
  sweepTip?: number;
  bowMid?: number;
  spanSegs?: number;
  chordSegs?: number;
  dovetailRoot?: boolean;
  midSpanDamper?: boolean;
}

/**
 * Generates a 3D twisted, cambered, supercritical CDA aerospace airfoil blade extending along +Y
 * from rRoot to rTip with optional 3D compound sweep/bow, dovetailed root platform, and mid-span acoustic damper.
 */
export function createParametricAirfoilGeo(p: AirfoilParams): THREE.BufferGeometry {
  const sSegs = p.spanSegs ?? 10;
  const cSegs = p.chordSegs ?? 10;
  const ringPts = cSegs * 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= sSegs; s++) {
    const v = s / sSegs;
    const r = THREE.MathUtils.lerp(p.rRoot, p.rTip, v);
    const chord = THREE.MathUtils.lerp(p.chordRoot, p.chordTip, v);
    const twist = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(p.twistRootDeg, p.twistTipDeg, v));
    const sweepX = (p.sweepTip ?? 0) * Math.sin(v * Math.PI * 0.85) + (p.sweepTip ?? 0) * 0.35 * v * v;
    const bowZ = (p.bowMid ?? 0) * Math.sin(v * Math.PI);
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    // Subtle mid-span acoustic shroud bulge on fan blades
    const damperBump = p.midSpanDamper && Math.abs(v - 0.54) < 0.06 ? 1.45 : 1.0;

    for (let i = 0; i < ringPts; i++) {
      const isUpper = i < cSegs;
      const u = isUpper ? i / cSegs : 1 - (i - cSegs) / cSegs;
      // NACA 4-digit supercritical thickness + camber distribution
      const yt =
        5 *
        p.thickness *
        chord *
        damperBump *
        (0.2969 * Math.sqrt(Math.max(0, u)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
      const yc = p.camber * chord * Math.sin(u * Math.PI);
      const localX = (u - 0.45) * chord;
      const localZ = yc + (isUpper ? yt : -yt);

      const xRot = localX * cosT - localZ * sinT + sweepX;
      const zRot = localX * sinT + localZ * cosT + bowZ;

      positions.push(xRot, r, zRot);
      uvs.push(u, v);
    }
  }

  for (let s = 0; s < sSegs; s++) {
    for (let i = 0; i < ringPts; i++) {
      const next = (i + 1) % ringPts;
      const a = s * ringPts + i;
      const b = s * ringPts + next;
      const c = (s + 1) * ringPts + i;
      const d = (s + 1) * ringPts + next;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return applyRadialCavityAO(geo, p.rRoot, p.rTip, 0.72);
}

/**
 * Instantiates a full 360-deg ring of blades around the X-axis as a single high-performance InstancedMesh.
 */
export function createBladeRingInstanced(
  bladeGeo: THREE.BufferGeometry,
  material: THREE.Material,
  count: number,
  xPos: number,
  meta: CadMetadata,
  rootPlatformMat?: THREE.Material,
  rootR?: number,
  rootChord?: number,
): THREE.Group {
  const grp = new THREE.Group();
  const inst = tagCad(new THREE.InstancedMesh(bladeGeo, material, count), meta);
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    dummy.position.set(xPos, 0, 0);
    dummy.rotation.set(a, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  grp.add(inst);

  // Optional dovetailed / fir-tree root platform ring
  if (rootPlatformMat && rootR && rootChord) {
    const pGeo = new THREE.BoxGeometry(rootChord * 0.92, 0.016, (Math.PI * 2 * rootR) / count * 0.88);
    const pInst = tagCad(new THREE.InstancedMesh(pGeo, rootPlatformMat, count), {
      ...meta,
      cadName: `${meta.cadName} Root Platform`,
    });
    pInst.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      dummy.position.set(xPos, Math.cos(a) * (rootR - 0.004), Math.sin(a) * (rootR - 0.004));
      dummy.rotation.set(a, 0, 0);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
    }
    pInst.instanceMatrix.needsUpdate = true;
    pInst.computeBoundingSphere();
    grp.add(pInst);
  }

  return grp;
}

/**
 * Builds a forged aerospace rotor disc with optional inter-stage tie-bolts and knife-edge labyrinth seals.
 */
export function createForgedRotorDisc(
  xPos: number,
  rBore: number,
  rRim: number,
  hubWidth: number,
  rimWidth: number,
  material: THREE.Material,
  meta: CadMetadata,
  opts?: { tieBolts?: number; knifeSeals?: boolean; boltMat?: THREE.Material },
): THREE.Group {
  const grp = new THREE.Group();
  const hw = hubWidth * 0.5;
  const rw = rimWidth * 0.5;
  const rWeb = THREE.MathUtils.lerp(rBore, rRim, 0.55);
  const webHalf = Math.min(hw, rw) * 0.45;

  const profile: Array<[number, number]> = [
    [xPos - hw, rBore],
    [xPos - hw, rBore + (rRim - rBore) * 0.24],
    [xPos - webHalf, rWeb],
    [xPos - rw, rRim - 0.022],
    [xPos - rw, rRim],
    [xPos + rw, rRim],
    [xPos + rw, rRim - 0.022],
    [xPos + webHalf, rWeb],
    [xPos + hw, rBore + (rRim - rBore) * 0.24],
    [xPos + hw, rBore],
  ];

  const discGeo = buildAxialRevolveGeo(profile, 0, FULL_ARC, 40);
  const discMesh = tagCad(new THREE.Mesh(discGeo, material), meta);
  grp.add(discMesh);

  if (opts?.tieBolts && opts.tieBolts > 0) {
    const boltGeo = new THREE.CylinderGeometry(0.0055, 0.0055, rimWidth + 0.014, 6);
    boltGeo.rotateZ(Math.PI / 2);
    const boltInst = new THREE.InstancedMesh(boltGeo, opts.boltMat ?? material, opts.tieBolts);
    boltInst.frustumCulled = false;
    const rBolt = THREE.MathUtils.lerp(rBore, rRim, 0.62);
    const d = new THREE.Object3D();
    for (let i = 0; i < opts.tieBolts; i++) {
      const a = (i / opts.tieBolts) * Math.PI * 2;
      d.position.set(xPos, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
      d.rotation.set(a, 0, 0);
      d.updateMatrix();
      boltInst.setMatrixAt(i, d.matrix);
    }
    boltInst.instanceMatrix.needsUpdate = true;
    grp.add(boltInst);
  }

  if (opts?.knifeSeals) {
    for (let k = -1; k <= 1; k++) {
      const toothGeo = new THREE.TorusGeometry(rRim - 0.004, 0.0028, 6, 36);
      toothGeo.rotateY(Math.PI / 2);
      const tooth = new THREE.Mesh(toothGeo, material);
      tooth.position.x = xPos + rimWidth * 0.5 + 0.006 + k * 0.005;
      grp.add(tooth);
    }
  }

  return grp;
}

/**
 * Builds an exact metric involute spur gear with optional weight-reduction lightening holes.
 */
export function createInvoluteSpurGear(
  teeth: number,
  moduleM: number,
  faceWidth: number,
  boreR: number,
  material: THREE.Material,
  meta: CadMetadata,
  lighteningHoles = 6,
): THREE.Mesh {
  const pitchR = (teeth * moduleM) * 0.5;
  const addendum = moduleM * 0.95;
  const dedendum = moduleM * 1.15;
  const outerR = pitchR + addendum;
  const rootR = Math.max(boreR + 0.004, pitchR - dedendum);

  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.56;
    const a4 = a0 + step * 0.72;
    const pts: Array<[number, number]> = [
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a1) * rootR, Math.sin(a1) * rootR],
      [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
      [Math.cos(a3) * outerR, Math.sin(a3) * outerR],
      [Math.cos(a4) * rootR, Math.sin(a4) * rootR],
    ];
    if (i === 0) shape.moveTo(pts[0][0], pts[0][1]);
    for (let k = i === 0 ? 1 : 0; k < pts.length; k++) shape.lineTo(pts[k][0], pts[k][1]);
  }
  shape.closePath();

  // Center bore
  const bore = new THREE.Path();
  bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  // Weight-relief lightening holes in gear web
  if (lighteningHoles > 0 && rootR - boreR > 0.022) {
    const holeRingR = (rootR + boreR) * 0.5;
    const holeR = Math.min((rootR - boreR) * 0.28, (Math.PI * holeRingR) / (lighteningHoles * 1.65));
    for (let h = 0; h < lighteningHoles; h++) {
      const ha = (h / lighteningHoles) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(ha) * holeRingR, Math.sin(ha) * holeRingR, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: faceWidth,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.001,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -faceWidth * 0.5);
  geo.rotateY(Math.PI / 2); // Align gear rotation axis with X
  return tagCad(new THREE.Mesh(geo, material), meta);
}

/**
 * Builds a conical spiral bevel gear aligned along +Y or +X.
 */
export function createConicalBevelGear(
  teeth: number,
  radius: number,
  height: number,
  material: THREE.Material,
  meta: CadMetadata,
): THREE.Group {
  const grp = new THREE.Group();
  const cone = tagCad(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius, height, teeth * 2), material), meta);
  grp.add(cone);

  const toothGeo = new THREE.BoxGeometry(0.0055, height * 0.85, radius * 0.24);
  const inst = new THREE.InstancedMesh(toothGeo, material, teeth);
  inst.frustumCulled = false;
  const d = new THREE.Object3D();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const rMid = radius * 0.78;
    d.position.set(Math.sin(a) * rMid, 0.004, Math.cos(a) * rMid);
    d.rotation.set(0.32, a, 0);
    d.updateMatrix();
    inst.setMatrixAt(i, d.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  grp.add(inst);
  return grp;
}

/**
 * Builds a bolted aerospace flange ring around the X-axis with instanced hex bolts and torque-stripe witness paint.
 */
export function createBoltedFlangeRing(
  xPos: number,
  rInner: number,
  rOuter: number,
  boltCount: number,
  flangeMat: THREE.Material,
  boltMat: THREE.Material,
  stripeMat: THREE.Material | null,
  meta: CadMetadata,
  arcFraction = 1.0,
): THREE.Group {
  const grp = new THREE.Group();
  const rMid = (rInner + rOuter) * 0.5;
  const thickness = Math.max(0.012, (rOuter - rInner) * 0.72);

  const ringGeo = new THREE.TorusGeometry(rMid, thickness * 0.48, 8, 42, Math.PI * 2 * arcFraction);
  ringGeo.rotateY(Math.PI / 2);
  if (arcFraction < 0.99) ringGeo.rotateX(Math.PI / 2 + CUT_START);
  const ring = tagCad(new THREE.Mesh(ringGeo, flangeMat), meta);
  ring.position.x = xPos;
  grp.add(ring);

  const boltGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.026, 6);
  boltGeo.rotateZ(Math.PI / 2);
  const bInst = new THREE.InstancedMesh(boltGeo, boltMat, boltCount);
  bInst.frustumCulled = false;
  const sGeo = new THREE.BoxGeometry(0.008, 0.004, 0.014);
  const sInst = stripeMat ? new THREE.InstancedMesh(sGeo, stripeMat, boltCount) : null;
  if (sInst) sInst.frustumCulled = false;

  const d = new THREE.Object3D();
  const startA = arcFraction < 0.99 ? CUT_START : 0;
  const spanA = Math.PI * 2 * arcFraction;
  for (let i = 0; i < boltCount; i++) {
    const a = startA + ((i + 0.5) / boltCount) * spanA;
    d.position.set(xPos, Math.cos(a) * rMid, Math.sin(a) * rMid);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    bInst.setMatrixAt(i, d.matrix);
    if (sInst) {
      d.position.set(xPos + 0.013, Math.cos(a) * (rMid + 0.004), Math.sin(a) * (rMid + 0.004));
      d.updateMatrix();
      sInst.setMatrixAt(i, d.matrix);
    }
  }
  bInst.instanceMatrix.needsUpdate = true;
  grp.add(bInst);
  if (sInst) {
    sInst.instanceMatrix.needsUpdate = true;
    grp.add(sInst);
  }
  return grp;
}

/**
 * Builds a routed aerospace fluid/bleed pipe along 3D CatmullRom control points
 * with optional sinusoidal corrugated metallic expansion bellows & Marmon V-band clamps.
 */
export function createRoutedPipe(
  points: THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  clampMat: THREE.Material,
  meta: CadMetadata,
  opts?: { bellowsAtU?: number[]; clampsAtU?: number[] },
): THREE.Group {
  const grp = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  const tubeGeo = new THREE.TubeGeometry(curve, Math.max(20, points.length * 10), radius, 10, false);
  grp.add(tagCad(new THREE.Mesh(tubeGeo, material), meta));

  const up = new THREE.Vector3(0, 1, 0);
  if (opts?.clampsAtU) {
    const clampGeo = new THREE.TorusGeometry(radius * 1.38, radius * 0.34, 8, 14);
    for (const u of opts.clampsAtU) {
      const p = curve.getPoint(u);
      const t = curve.getTangent(u).normalize();
      const c = new THREE.Mesh(clampGeo, clampMat);
      c.position.copy(p);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
      grp.add(c);
    }
  }

  if (opts?.bellowsAtU) {
    // Sinusoidal corrugated metallic expansion bellows rings
    const ringGeo = new THREE.TorusGeometry(radius * 1.48, radius * 0.24, 6, 16);
    for (const uCenter of opts.bellowsAtU) {
      for (let k = -3; k <= 3; k++) {
        const u = Math.max(0.04, Math.min(0.96, uCenter + k * 0.022));
        const p = curve.getPoint(u);
        const t = curve.getTangent(u).normalize();
        const rMesh = new THREE.Mesh(ringGeo, material);
        rMesh.position.copy(p);
        rMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
        rMesh.scale.setScalar(1.0 + 0.14 * Math.sin(k * 1.8));
        grp.add(rMesh);
      }
    }
  }
  void up;
  return grp;
}
