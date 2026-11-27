import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyWeightedHardSurfaceNormals,
  computeSignedVolume,
  createAnalyticSphereGeo,
  createBeveledBoxGeo,
  createBishopTubeGeo,
  createChamferedCutawayCaps,
  createDoubleWalledScallopedMixerGeo,
  createHyperbolicLavalDiscGeo,
  createLogSpiralVoluteGeo,
  createMathCutawayRevolve,
  createSolidSculptedBladeGeo,
  createSupercriticalBladeGeo,
  createSuperellipsoidGeo,
  createVerifiedAxialLathe,
  createVonKarmanOgiveGeo,
} from './mathCadKernel';

function assertFiniteGeometry(geo: THREE.BufferGeometry, label: string): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  assert.ok(pos && pos.count > 0, `${label}: missing position attribute`);
  assert.ok(norm && norm.count === pos.count, `${label}: missing/mismatched normal attribute`);
  assert.ok(uv && uv.count === pos.count, `${label}: missing/mismatched uv attribute`);

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    assert.ok(Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz), `${label}: non-finite position at ${i}`);

    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    assert.ok(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz), `${label}: non-finite normal at ${i}`);
    const len = Math.hypot(nx, ny, nz);
    assert.ok(len > 0.95 && len < 1.05, `${label}: non-unit normal length ${len} at ${i}`);
  }
}

describe('mathCadKernel — Pure Mathematical Parametric CAD Generators', () => {
  it('createAnalyticSphereGeo produces exact radial normals N = normalize(P)', () => {
    const geo = createAnalyticSphereGeo(0.25, 24, 16);
    assertFiniteGeometry(geo, 'analyticSphere');
    assert.ok(computeSignedVolume(geo) > 0, 'analyticSphere must have positive outward volume');
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      const n = new THREE.Vector3(norm.getX(i), norm.getY(i), norm.getZ(i));
      assert.ok(p.dot(n) > 0.9999, `analytic sphere normal diverged at ${i}`);
    }
    geo.dispose();
  });

  it('createSuperellipsoidGeo produces finite CNC-beveled geometry with outward gradient normals', () => {
    const geo = createSuperellipsoidGeo(0.2, 0.08, 0.14, 0.24, 0.28, 24, 16);
    assertFiniteGeometry(geo, 'superellipsoid');
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    let outwardCount = 0;
    for (let i = 0; i < pos.count; i++) {
      const dot = pos.getX(i) * norm.getX(i) + pos.getY(i) * norm.getY(i) + pos.getZ(i) * norm.getZ(i);
      if (dot > 0) outwardCount++;
    }
    assert.equal(outwardCount, pos.count, 'all superellipsoid gradient normals should point outward');
    geo.dispose();
  });

  it('createBishopTubeGeo handles 3D inflection curves & sinusoidal corrugated bellows cleanly', () => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.4, 0.2, 0.1),
      new THREE.Vector3(0.8, -0.2, 0.3),
      new THREE.Vector3(1.2, 0.1, -0.1),
    ]);
    const geo = createBishopTubeGeo(
      curve,
      (u) => 0.02 + 0.006 * Math.sin(u * Math.PI * 2 * 12),
      48,
      12,
    );
    assertFiniteGeometry(geo, 'bishopBellowsTube');
    geo.dispose();
  });

  it('createMathCutawayRevolve & createChamferedCutawayCaps produce finite analytic shells and caps', () => {
    const profile: Array<[number, number]> = [
      [0.0, 0.4],
      [0.5, 0.45],
      [0.5, 0.49],
      [0.0, 0.44],
    ];
    const shell = createMathCutawayRevolve(profile, 2.2, 4.2, 48, 42);
    assertFiniteGeometry(shell, 'cutawayRevolve');
    const fullShell = createMathCutawayRevolve(profile, 0, Math.PI * 2, 48, 42);
    assertFiniteGeometry(fullShell, 'fullRevolve');
    assert.ok(computeSignedVolume(fullShell) > 0, 'full revolved shell must have positive outward volume');
    const caps = createChamferedCutawayCaps(profile, 2.2, 4.2, 0.0035);
    assertFiniteGeometry(caps, 'chamferedCaps');
    shell.dispose();
    fullShell.dispose();
    caps.dispose();
  });

  it('createVerifiedAxialLathe guarantees positive outward signed volume for both CCW and CW input profiles', () => {
    const ccwProfile: Array<[number, number]> = [
      [0.10, 0.20],
      [0.35, 0.20],
      [0.35, 0.32],
      [0.10, 0.32],
    ];
    const cwProfile: Array<[number, number]> = [...ccwProfile].reverse();

    const gCCW = createVerifiedAxialLathe(ccwProfile, 40);
    assertFiniteGeometry(gCCW, 'verifiedAxialLatheCCW');
    const volCCW = computeSignedVolume(gCCW);
    assert.ok(volCCW > 0.02, `expected positive outward volume for CCW lathe, got ${volCCW}`);

    const gCW = createVerifiedAxialLathe(cwProfile, 40);
    assertFiniteGeometry(gCW, 'verifiedAxialLatheCW');
    const volCW = computeSignedVolume(gCW);
    assert.ok(volCW > 0.02, `expected positive outward volume for CW lathe, got ${volCW}`);
    assert.ok(Math.abs(volCCW - volCW) < 1e-4, 'CCW and CW lathes must produce identical outward volume');

    gCCW.dispose();
    gCW.dispose();
  });

  it('createSolidSculptedBladeGeo produces watertight outward-wound blades for Fan (chamfer) and HPT (squealer)', () => {
    const fanBlade = createSolidSculptedBladeGeo({
      rRoot: 0.34,
      rTip: 1.13,
      chordRoot: 0.25,
      chordTip: 0.34,
      twistRootDeg: 22,
      twistTipDeg: 61,
      camber: 0.075,
      thickness: 0.132,
      thicknessTip: 0.056,
      sweepTip: 0.095,
      bowMid: 0.04,
      midSpanDamper: true,
      tipStyle: 'chamfer',
      rootFillet: true,
    });
    assertFiniteGeometry(fanBlade, 'solidFanBlade');
    assert.ok(computeSignedVolume(fanBlade) > 1e-4, 'fan blade must have strictly positive outward signed volume');
    fanBlade.dispose();

    const hptBlade = createSolidSculptedBladeGeo({
      rRoot: 0.28,
      rTip: 0.43,
      chordRoot: 0.056,
      chordTip: 0.048,
      twistRootDeg: 28,
      twistTipDeg: 52,
      camber: 0.18,
      thickness: 0.24,
      thicknessTip: 0.172,
      tipStyle: 'squealer',
      rootFillet: true,
    });
    assertFiniteGeometry(hptBlade, 'solidHptSquealerBlade');
    assert.ok(computeSignedVolume(hptBlade) > 1e-6, 'HPT squealer blade must have strictly positive outward signed volume');
    hptBlade.dispose();

    const compatBlade = createSupercriticalBladeGeo({
      rRoot: 0.34,
      rTip: 1.13,
      chordRoot: 0.25,
      chordTip: 0.34,
      twistRootDeg: 22,
      twistTipDeg: 61,
      camber: 0.075,
      thickness: 0.068,
    });
    assertFiniteGeometry(compatBlade, 'supercriticalBladeCompat');
    assert.ok(computeSignedVolume(compatBlade) > 1e-4, 'compat supercritical blade must have positive outward volume');
    compatBlade.dispose();
  });

  it('createHyperbolicLavalDiscGeo, createVonKarmanOgiveGeo (+/-X), createDoubleWalledScallopedMixerGeo & others are finite and outward-wound', () => {
    const disc = createHyperbolicLavalDiscGeo(0.2, 0.15, 0.35, 0.08, 0.05, 40);
    assertFiniteGeometry(disc, 'lavalDisc');
    assert.ok(computeSignedVolume(disc) > 0, 'hyperbolic Laval disc must have positive outward volume');
    disc.dispose();

    const fwdSpinner = createVonKarmanOgiveGeo(0.58, 0.35, 24, 48, -1.27, -1);
    assertFiniteGeometry(fwdSpinner, 'vonKarmanSpinnerFwd');
    assert.ok(computeSignedVolume(fwdSpinner) > 0, 'forward Von Karman spinner (dirX=-1) must have positive outward volume');
    fwdSpinner.dispose();

    const aftPlug = createVonKarmanOgiveGeo(0.78, 0.27, 24, 48, 2.28, 1);
    assertFiniteGeometry(aftPlug, 'vonKarmanTailconeAft');
    assert.ok(computeSignedVolume(aftPlug) > 0, 'aft Von Karman tailcone plug (dirX=+1) must have positive outward volume');
    aftPlug.dispose();

    const mixer = createDoubleWalledScallopedMixerGeo(
      2.26, 2.86, 0.56, 0.45, 16, 0.088, 0.0085, 96, 12,
    );
    assertFiniteGeometry(mixer, 'doubleWalledMixer');
    assert.ok(computeSignedVolume(mixer) > 0, 'double-walled 16-lobe mixer must have positive outward volume');
    mixer.dispose();

    const volute = createLogSpiralVoluteGeo(0.05, 0.012, 1.15, 0.02, 0.045, 36, 12);
    assertFiniteGeometry(volute, 'logSpiralVolute');
    volute.dispose();

    const bevBox = createBeveledBoxGeo(0.2, 0.1, 0.05, 0.004);
    assertFiniteGeometry(bevBox, 'beveledBox');
    bevBox.dispose();

    const rawBox = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const weighted = applyWeightedHardSurfaceNormals(rawBox, 32);
    assertFiniteGeometry(weighted, 'weightedHardSurface');
    rawBox.dispose();
    weighted.dispose();
  });
});
