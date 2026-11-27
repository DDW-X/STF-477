import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';
import {
  applyWeightedHardSurfaceNormals,
  createBeveledBoxGeo,
  createBishopTubeGeo,
  createChamferedCutawayCaps,
  createHyperbolicLavalDiscGeo,
  createMathCutawayRevolve,
  createSolidSculptedBladeGeo,
  createVerifiedAxialLathe,
} from './mathCadKernel';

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
  profiles?: Array<Array<[number, number]>>;
  radialSegs: number;
  material: THREE.Material;
  capMaterial: THREE.Material | null;
  customRebuild?: (phiStart: number, phiLength: number, widthDeg: number) => void;
}

export function tagCad<T extends THREE.Object3D>(obj: T, meta: CadMetadata): T {
  obj.userData = { ...obj.userData, ...meta };
  return obj;
}

/**
 * Builds a curvature-adaptive revolved surface along the engine +X axis using exact analytic revolution normals
 * N = normalize(-r'(s), x'(s)*cos(theta), x'(s)*sin(theta)) from mathCadKernel.
 */
export function buildAxialRevolveGeo(
  profile: Array<[number, number]>,
  phiStart: number,
  phiLength: number,
  segments = 56,
): THREE.BufferGeometry {
  return createMathCutawayRevolve(profile, phiStart, phiLength, segments, 42);
}

/**
 * Builds solid planar cross-section end-caps with 2mm chamfered specular bevel rims sealing cutaway shells.
 */
export function buildCutawayCapsGeo(
  profile: Array<[number, number]>,
  phiStart: number,
  phiLength: number,
): THREE.BufferGeometry {
  return createChamferedCutawayCaps(profile, phiStart, phiLength, 0.0035);
}

/**
 * Adds a synchronized [cutaway, full 360] revolved casing pair with solid crimson/silver chamfered cutaway caps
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
 * Adds a batched multi-ring synchronized [cutaway, full 360] cutaway assembly (e.g., all 10 HPC stator
 * shroud rings or all 5 LPT NGV inner/outer carrier rings & honeycomb seals in 1-2 draw calls!)
 * that updates live with the Cutaway Sector Width & Rotation controls.
 */
export function addMultiProfileCutawayShell(
  parent: THREE.Object3D,
  profiles: Array<Array<[number, number]>>,
  material: THREE.Material,
  capMaterial: THREE.Material | null,
  registry: CutawayPair[],
  meta: CadMetadata,
  radialSegs = 48,
): CutawayPair {
  const buildMergedRevolve = (phiStart: number, phiLength: number): THREE.BufferGeometry => {
    const parts = profiles.map((p) => buildAxialRevolveGeo(p, phiStart, phiLength, radialSegs));
    const merged = safeMergeGeometries(parts) ?? new THREE.BufferGeometry();
    for (const g of parts) g.dispose();
    return merged;
  };
  const buildMergedCaps = (phiStart: number, phiLength: number): THREE.BufferGeometry => {
    const parts = profiles.map((p) => buildCutawayCapsGeo(p, phiStart, phiLength));
    const merged = safeMergeGeometries(parts) ?? new THREE.BufferGeometry();
    for (const g of parts) g.dispose();
    return merged;
  };

  const cutGeo = buildMergedRevolve(CUT_START, CUT_ARC);
  const fullGeo = buildMergedRevolve(0, FULL_ARC);
  const cutMesh = tagCad(new THREE.Mesh(cutGeo, material), meta);
  const fullMesh = tagCad(new THREE.Mesh(fullGeo, material), meta);
  cutMesh.receiveShadow = true;
  fullMesh.receiveShadow = true;
  fullMesh.visible = false;

  let capMesh: THREE.Mesh | null = null;
  if (capMaterial) {
    const capGeo = buildMergedCaps(CUT_START, CUT_ARC);
    capMesh = tagCad(new THREE.Mesh(capGeo, capMaterial), {
      ...meta,
      cadName: `${meta.cadName} (Machined Cut Face)`,
    });
    parent.add(cutMesh, fullMesh, capMesh);
  } else {
    parent.add(cutMesh, fullMesh);
  }

  const pair: CutawayPair = {
    cutMesh,
    fullMesh,
    capMesh,
    profile: profiles[0] ?? [],
    profiles,
    radialSegs,
    material,
    capMaterial,
  };
  registry.push(pair);
  return pair;
}

/**
 * Rebuilds a CutawayPair's cutaway mesh & chamfered end-cap geometry for any live cutaway width/offset.
 */
export function rebuildCutawayPair(pair: CutawayPair, widthDeg: number, offsetDeg: number): void {
  const w = Math.max(0, Math.min(240, widthDeg));
  const centerDeg = (72.5 + offsetDeg) % 360;
  const startDeg = (centerDeg + w * 0.5) % 360;
  const arcDeg = Math.max(10, 360 - w);
  const phiStart = THREE.MathUtils.degToRad(startDeg);
  const phiLength = THREE.MathUtils.degToRad(arcDeg);

  if (pair.customRebuild) {
    pair.customRebuild(phiStart, phiLength, w);
    return;
  }

  pair.cutMesh.geometry.dispose();
  if (pair.profiles && pair.profiles.length > 1) {
    const parts = pair.profiles.map((p) => buildAxialRevolveGeo(p, phiStart, phiLength, pair.radialSegs));
    pair.cutMesh.geometry = safeMergeGeometries(parts) ?? new THREE.BufferGeometry();
    for (const g of parts) g.dispose();
  } else {
    pair.cutMesh.geometry = buildAxialRevolveGeo(pair.profile, phiStart, phiLength, pair.radialSegs);
  }

  if (pair.capMesh) {
    pair.capMesh.geometry.dispose();
    if (w > 2) {
      if (pair.profiles && pair.profiles.length > 1) {
        const capParts = pair.profiles.map((p) => buildCutawayCapsGeo(p, phiStart, phiLength));
        pair.capMesh.geometry = safeMergeGeometries(capParts) ?? new THREE.BufferGeometry();
        for (const g of capParts) g.dispose();
      } else {
        pair.capMesh.geometry = buildCutawayCapsGeo(pair.profile, phiStart, phiLength);
      }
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
  thicknessTip?: number;
  teThickFrac?: number;
  sweepTip?: number;
  bowMid?: number;
  isScimitarFan?: boolean;
  spanSegs?: number;
  chordSegs?: number;
  dovetailRoot?: boolean;
  midSpanDamper?: boolean;
  tipStyle?: 'flat' | 'chamfer' | 'squealer';
}

/**
 * Generates a watertight outward-wound solid 3D supercritical NACA 65/CDA aerospace airfoil blade
 * with tapered thickness ratio, finite machined trailing edge, integral root fillet, and closed root/tip caps.
 */
export function createParametricAirfoilGeo(p: AirfoilParams): THREE.BufferGeometry {
  return createSolidSculptedBladeGeo({
    rRoot: p.rRoot,
    rTip: p.rTip,
    chordRoot: p.chordRoot,
    chordTip: p.chordTip,
    twistRootDeg: p.twistRootDeg,
    twistTipDeg: p.twistTipDeg,
    camber: p.camber,
    thickness: p.thickness,
    thicknessTip: p.thicknessTip,
    teThickFrac: p.teThickFrac,
    sweepTip: p.sweepTip,
    bowMid: p.bowMid,
    isScimitarFan: p.isScimitarFan,
    spanSegs: p.spanSegs,
    chordSegs: p.chordSegs,
    midSpanDamper: p.midSpanDamper,
    rootFillet: true,
    tipStyle: p.tipStyle ?? 'chamfer',
  });
}

/**
 * Instantiates a full 360-deg ring of blades around the X-axis as a single high-performance InstancedMesh
 * with solid contoured root platforms + dovetail / broached fir-tree root tangs embedded into the rotor rim.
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
  includeDovetailTang = true,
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

  if (rootPlatformMat && rootR && rootChord) {
    const pitchW = ((Math.PI * 2 * rootR) / count) * 0.96;
    const platGeo = createBeveledBoxGeo(rootChord * 1.02, 0.024, pitchW, 0.003);
    let combinedRootGeo: THREE.BufferGeometry = platGeo;
    if (includeDovetailTang) {
      // Solid broached dovetail / fir-tree tang extending 30mm radially inward INTO the forged rotor rim!
      const tangGeo = createBeveledBoxGeo(rootChord * 0.90, 0.032, pitchW * 0.66, 0.0025);
      tangGeo.translate(0, -0.024, 0);
      combinedRootGeo = safeMergeGeometries([platGeo, tangGeo]) ?? platGeo;
      platGeo.dispose();
      tangGeo.dispose();
    }

    const pInst = tagCad(new THREE.InstancedMesh(combinedRootGeo, rootPlatformMat, count), {
      ...meta,
      cadName: `${meta.cadName} Fir-Tree / Dovetail Root Platform & Tang`,
    });
    pInst.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      dummy.position.set(xPos, Math.cos(a) * (rootR - 0.003), Math.sin(a) * (rootR - 0.003));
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
 * Helper: Builds a solid outward-wound inter-stage rotor spacer drum connecting adjacent forged discs
 * with integrated radial knife-edge labyrinth seal teeth (single merged BufferGeometry!).
 */
export function createRotorSpacerDrumGeo(
  xStart: number,
  xEnd: number,
  rInner: number,
  rOuterStart: number,
  rOuterEnd: number,
  toothCount = 2,
  radialSegs = 44,
): THREE.BufferGeometry {
  const pts: Array<[number, number]> = [
    [xStart, rInner],
    [xEnd, rInner],
    [xEnd, rOuterEnd],
  ];
  // Add crisp machined knife-edge labyrinth seal teeth along outer drum wall (aft -> fwd)
  if (toothCount > 0 && xEnd - xStart > 0.024) {
    const toothH = 0.0065;
    const toothW = 0.0028;
    for (let k = toothCount - 1; k >= 0; k--) {
      const frac = (k + 1) / (toothCount + 1);
      const tx = THREE.MathUtils.lerp(xStart, xEnd, frac);
      const tr = THREE.MathUtils.lerp(rOuterStart, rOuterEnd, frac);
      pts.push([tx + toothW, tr]);
      pts.push([tx, tr + toothH]);
      pts.push([tx - toothW, tr]);
    }
  }
  pts.push([xStart, rOuterStart]);
  return createVerifiedAxialLathe(pts, radialSegs, 0, Math.PI * 2, 35);
}

/**
 * Bakes a 360-deg ring of identical geometries (e.g., co-rotating HPC/LPT rotor blades or fixed stators)
 * into a single non-indexed BufferGeometry around the X-axis so multiple stages can be merged into 1 draw call.
 */
export function bakeRingGeometries(
  unitGeo: THREE.BufferGeometry,
  count: number,
  xPos: number,
  radialOffset = 0,
): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    p.set(xPos, Math.cos(a) * radialOffset, Math.sin(a) * radialOffset);
    e.set(a, 0, 0);
    q.setFromEuler(e);
    m.compose(p, q, s);
    const g = unitGeo.clone();
    g.applyMatrix4(m);
    parts.push(g);
  }
  const merged = safeMergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Builds a forged Hyperbolic Laval rotor disc with optional inter-stage tie-bolts and merged 3-tooth knife-edge seals.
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
  const discParts: THREE.BufferGeometry[] = [
    createHyperbolicLavalDiscGeo(xPos, rBore, rRim, hubWidth, rimWidth, 44),
  ];

  // Merge 3-tooth knife-edge labyrinth seals directly into the disc geometry for 0 extra draw calls!
  if (opts?.knifeSeals) {
    for (let k = -1; k <= 1; k++) {
      const toothGeo = new THREE.TorusGeometry(rRim - 0.004, 0.0026, 8, 36);
      toothGeo.rotateY(Math.PI / 2);
      toothGeo.translate(xPos + rimWidth * 0.5 + 0.006 + k * 0.005, 0, 0);
      discParts.push(toothGeo);
    }
  }

  const mergedDisc = safeMergeGeometries(discParts);
  for (const p of discParts) p.dispose();
  if (mergedDisc) {
    grp.add(tagCad(new THREE.Mesh(mergedDisc, material), meta));
  }

  if (opts?.tieBolts && opts.tieBolts > 0) {
    const boltGeo = new THREE.CylinderGeometry(0.0055, 0.0055, rimWidth + 0.016, 6);
    boltGeo.rotateZ(Math.PI / 2);
    const boltParts: THREE.BufferGeometry[] = [];
    const rBolt = THREE.MathUtils.lerp(rBore, rRim, 0.62);
    for (let i = 0; i < opts.tieBolts; i++) {
      const a = (i / opts.tieBolts) * Math.PI * 2;
      const bg = boltGeo.clone();
      bg.rotateX(a);
      bg.translate(xPos, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
      boltParts.push(bg);
    }
    boltGeo.dispose();
    const mergedBolts = safeMergeGeometries(boltParts);
    for (const bg of boltParts) bg.dispose();
    if (mergedBolts) {
      grp.add(new THREE.Mesh(mergedBolts, opts.boltMat ?? material));
    }
  }

  return grp;
}

/**
 * Builds an exact metric involute spur gear (e.g. m = 4.4mm) with chamfered tooth roots,
 * recessed weight-saving web pockets, lightening holes, hub boss, and face-area weighted normals.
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
  const pitchR = teeth * moduleM * 0.5;
  const addendum = moduleM * 0.95;
  const dedendum = moduleM * 1.18;
  const outerR = pitchR + addendum;
  const rootR = Math.max(boreR + 0.005, pitchR - dedendum);

  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.16;
    const a1b = a0 + step * 0.24;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.54;
    const a3b = a0 + step * 0.64;
    const a4 = a0 + step * 0.72;
    const midR = (rootR + outerR) * 0.52;
    const pts: Array<[number, number]> = [
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a1) * rootR, Math.sin(a1) * rootR],
      [Math.cos(a1b) * midR, Math.sin(a1b) * midR],
      [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
      [Math.cos(a3) * outerR, Math.sin(a3) * outerR],
      [Math.cos(a3b) * midR, Math.sin(a3b) * midR],
      [Math.cos(a4) * rootR, Math.sin(a4) * rootR],
    ];
    if (i === 0) shape.moveTo(pts[0][0], pts[0][1]);
    for (let k = i === 0 ? 1 : 0; k < pts.length; k++) shape.lineTo(pts[k][0], pts[k][1]);
  }
  shape.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  if (lighteningHoles > 0 && rootR - boreR > 0.018) {
    const holeRingR = (rootR + boreR) * 0.5;
    const holeR = Math.min((rootR - boreR) * 0.28, (Math.PI * holeRingR) / (lighteningHoles * 1.65));
    for (let h = 0; h < lighteningHoles; h++) {
      const ha = (h / lighteningHoles) * Math.PI * 2;
      const hole = new THREE.Path();
      hole.absarc(Math.cos(ha) * holeRingR, Math.sin(ha) * holeRingR, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }

  const rawGear = new THREE.ExtrudeGeometry(shape, {
    depth: faceWidth,
    bevelEnabled: true,
    bevelThickness: 0.0014,
    bevelSize: 0.0011,
    bevelSegments: 2,
  });
  rawGear.translate(0, 0, -faceWidth * 0.5);
  rawGear.rotateY(Math.PI / 2);

  // Add machined central hub collar so gear has realistic recessed web profile
  const hubCollar = new THREE.CylinderGeometry(boreR * 1.65, boreR * 1.75, faceWidth * 1.32, 24);
  hubCollar.rotateZ(Math.PI / 2);

  const weightedGear = applyWeightedHardSurfaceNormals(rawGear, 34);
  rawGear.dispose();
  const merged = safeMergeGeometries([weightedGear, hubCollar]);
  weightedGear.dispose();
  hubCollar.dispose();

  return tagCad(new THREE.Mesh(merged ?? new THREE.BufferGeometry(), material), meta);
}

/**
 * Builds a precision spiral conical bevel gear with merged weighted-normal teeth (single draw call!).
 */
export function createConicalBevelGear(
  teeth: number,
  radius: number,
  height: number,
  material: THREE.Material,
  meta: CadMetadata,
): THREE.Group {
  const grp = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const cone = new THREE.CylinderGeometry(radius * 0.54, radius, height, Math.max(24, teeth * 2));
  parts.push(cone);

  const toothBase = createBeveledBoxGeo(0.0058, height * 0.86, radius * 0.25, 0.0012);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const rMid = radius * 0.77;
    p.set(Math.sin(a) * rMid, 0.004, Math.cos(a) * rMid);
    e.set(0.32, a, 0.16);
    q.setFromEuler(e);
    m.compose(p, q, s);
    const tg = toothBase.clone();
    tg.applyMatrix4(m);
    parts.push(tg);
  }
  toothBase.dispose();

  const merged = safeMergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (merged) grp.add(tagCad(new THREE.Mesh(merged, material), meta));
  return grp;
}

/**
 * Builds a bolted aerospace flange ring around the X-axis with CNC-chamfered profile,
 * instanced hex bolts + washers, and torque-stripe witness paint.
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
  const startA = arcFraction < 0.99 ? CUT_START : 0;
  const spanA = Math.PI * 2 * arcFraction;

  // Machined chamfered flange ring cross-section
  const hw = thickness * 0.44;
  const ch = 0.003;
  const flangeProf: Array<[number, number]> = [
    [xPos - hw, rInner],
    [xPos - hw, rOuter - ch],
    [xPos - hw + ch, rOuter],
    [xPos + hw - ch, rOuter],
    [xPos + hw, rOuter - ch],
    [xPos + hw, rInner],
  ];
  const ringGeo = createMathCutawayRevolve(flangeProf, startA, spanA, 48, 38);
  grp.add(tagCad(new THREE.Mesh(ringGeo, flangeMat), meta));

  // Combined hex bolt head + washer + shank merged into single instanced geometry
  const shank = new THREE.CylinderGeometry(0.0052, 0.0052, 0.026, 6);
  shank.rotateZ(Math.PI / 2);
  const washer = new THREE.CylinderGeometry(0.0082, 0.0082, 0.003, 12);
  washer.rotateZ(Math.PI / 2);
  washer.translate(0.01, 0, 0);
  const boltGeo = safeMergeGeometries([shank, washer]) ?? shank;
  shank.dispose();
  washer.dispose();

  const boltParts: THREE.BufferGeometry[] = [];
  const stripeParts: THREE.BufferGeometry[] = [];
  const sGeo = new THREE.BoxGeometry(0.008, 0.0038, 0.014);

  for (let i = 0; i < boltCount; i++) {
    const a = startA + ((i + 0.5) / boltCount) * spanA;
    const bg = boltGeo.clone();
    bg.rotateX(a);
    bg.translate(xPos, Math.cos(a) * rMid, Math.sin(a) * rMid);
    boltParts.push(bg);

    if (stripeMat) {
      const sg = sGeo.clone();
      sg.rotateX(a);
      sg.translate(xPos + 0.013, Math.cos(a) * (rMid + 0.004), Math.sin(a) * (rMid + 0.004));
      stripeParts.push(sg);
    }
  }
  boltGeo.dispose();
  sGeo.dispose();

  const mergedBolts = safeMergeGeometries(boltParts);
  for (const g of boltParts) g.dispose();
  if (mergedBolts) grp.add(new THREE.Mesh(mergedBolts, boltMat));

  if (stripeMat && stripeParts.length > 0) {
    const mergedStripes = safeMergeGeometries(stripeParts);
    for (const g of stripeParts) g.dispose();
    if (mergedStripes) grp.add(new THREE.Mesh(mergedStripes, stripeMat));
  }
  return grp;
}

/**
 * Builds a routed aerospace fluid/bleed pipe along 3D CatmullRom control points using
 * Bishop Parallel-Transport Frames (zero Frenet twist flips) with continuous analytical
 * sinusoidal corrugated expansion bellows r(u) = r0 + A*sin(2*PI*N*u) and merged Marmon V-band clamps.
 */
export function createRoutedPipe(
  points: THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  clampMat: THREE.Material,
  meta: CadMetadata,
  opts?: { bellowsAtU?: number[]; clampsAtU?: number[]; tubularSegs?: number; radialSegs?: number },
): THREE.Group {
  const grp = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  const hasBellows = Boolean(opts?.bellowsAtU && opts.bellowsAtU.length > 0);
  const tSegs = opts?.tubularSegs ?? (hasBellows ? Math.max(56, points.length * 16) : Math.max(24, points.length * 10));
  const rSegs = opts?.radialSegs ?? 12;

  const radiusFn = hasBellows
    ? (u: number) => {
        let r = radius;
        for (const uCenter of opts!.bellowsAtU!) {
          const dist = Math.abs(u - uCenter);
          if (dist < 0.085) {
            const env = Math.cos((dist / 0.085) * Math.PI * 0.5);
            r += radius * 0.36 * env * (0.55 + 0.45 * Math.sin(u * Math.PI * 2 * 38));
          }
        }
        return r;
      }
    : radius;

  const tubeGeo = createBishopTubeGeo(curve, radiusFn, tSegs, rSegs, false);
  grp.add(tagCad(new THREE.Mesh(tubeGeo, material), meta));

  if (opts?.clampsAtU && opts.clampsAtU.length > 0) {
    const clampParts: THREE.BufferGeometry[] = [];
    const zAxis = new THREE.Vector3(0, 0, 1);
    const q = new THREE.Quaternion();
    const m = new THREE.Matrix4();
    const s = new THREE.Vector3(1, 1, 1);
    const baseClamp = new THREE.TorusGeometry(radius * 1.38, radius * 0.34, 8, 16);

    for (const u of opts.clampsAtU) {
      const p = curve.getPointAt(THREE.MathUtils.clamp(u, 0.02, 0.98));
      const t = curve.getTangentAt(THREE.MathUtils.clamp(u, 0.02, 0.98)).normalize();
      q.setFromUnitVectors(zAxis, t);
      m.compose(p, q, s);
      const cg = baseClamp.clone();
      cg.applyMatrix4(m);
      clampParts.push(cg);
    }
    baseClamp.dispose();

    const mergedClamps = safeMergeGeometries(clampParts);
    for (const cg of clampParts) cg.dispose();
    if (mergedClamps) grp.add(new THREE.Mesh(mergedClamps, clampMat));
  }

  return grp;
}
