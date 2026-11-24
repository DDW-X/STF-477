import test from 'node:test';
import assert from 'node:assert/strict';
import { TurbofanPhysicsEngine } from './TurbofanPhysicsEngine';
import {
  computeISAAtmosphere,
  getCutawaySectorDegrees,
  getExactAnnularBounds,
  getNozzlePetalRadius,
  isAngleInCutawayGap,
} from './aerodynamics';

test('ISA atmosphere computes sea-level and tropopause accurately', () => {
  const sl = computeISAAtmosphere(0, 0);
  assert.ok(Math.abs(sl.T0_K - 288.15) < 0.01);
  assert.ok(Math.abs(sl.P0_Pa - 101325) < 1);

  const tp = computeISAAtmosphere(11000, 0);
  assert.ok(Math.abs(tp.T0_K - 216.65) < 0.05);
  assert.ok(tp.P0_Pa < 23000 && tp.P0_Pa > 22000);
});

test('Exact annular bounds stay continuous from combustor through HPT, LPT, mixer, and iris nozzle', () => {
  const samples = [0.75, 1.15, 1.32, 1.75, 2.25, 2.65];
  for (const x of samples) {
    const [rIn, rOut] = getExactAnnularBounds(x, true, 0.5);
    assert.ok(Number.isFinite(rIn) && Number.isFinite(rOut));
    assert.ok(rOut > rIn + 0.05, `Expected rOut > rIn at x=${x}, got [${rIn}, ${rOut}]`);
  }
  const rClosed = getNozzlePetalRadius(2.8, 0);
  const rOpen = getNozzlePetalRadius(2.8, 1);
  assert.ok(rOpen > rClosed, 'Opening iris petals must increase exit radius');
});

test('Cutaway sector helper handles default 115 deg and arbitrary rotation offsets', () => {
  const [start, end] = getCutawaySectorDegrees(115, 0);
  assert.ok(Math.abs(start - 15) < 0.01);
  assert.ok(Math.abs(end - 130) < 0.01);
  assert.equal(isAngleInCutawayGap(72.5, 115, 0), true);
  assert.equal(isAngleInCutawayGap(250, 115, 0), false);
  assert.equal(isAngleInCutawayGap(72.5, 0, 0), false);
});

test('TurbofanPhysicsEngine reaches healthy TOGA Brayton state without NaNs', () => {
  const engine = new TurbofanPhysicsEngine();
  engine.throttle = 1.0;
  engine.setMode('COMBUSTION', true);
  for (let i = 0; i < 60; i++) engine.step(0.05);

  assert.ok(engine.n1Pct > 98 && engine.n1Pct <= 106.5);
  assert.ok(engine.n2Pct > 100 && engine.n2Pct <= 105.5);
  assert.ok(engine.thrustKN > 300, `Expected high TOGA thrust, got ${engine.thrustKN}`);
  assert.ok(engine.secondaryFuelFrac > 0.9, 'Main secondary fuel manifold must be open at TOGA');
  assert.ok(engine.egtC > 650 && engine.egtC < 1050);
  assert.equal(engine.stations.length, 8);
});

test('Fuel staging opens Main orifice above 35% throttle and responds to phi trim', () => {
  const engine = new TurbofanPhysicsEngine();
  engine.setMode('COMBUSTION', true);
  engine.throttle = 0.15;
  for (let i = 0; i < 60; i++) engine.step(0.05);
  assert.ok(engine.pilotFuelFrac > 0.35);
  assert.equal(engine.secondaryFuelFrac, 0, 'Secondary manifold should stay closed at low idle');

  engine.throttle = 0.85;
  for (let i = 0; i < 60; i++) engine.step(0.05);
  assert.ok(engine.secondaryFuelFrac > 0.85);
  const stoichFF = engine.fuelFlowKgS;

  engine.fuelTrimPhi = 1.3;
  for (let i = 0; i < 20; i++) engine.step(0.05);
  assert.ok(engine.fuelFlowKgS > stoichFF * 1.15, 'Rich equivalence ratio must increase fuel flow');
});

test('Failure Lab triggers Hot Start, Flameout auto-relight, and Nozzle Clog asymmetry', () => {
  const engine = new TurbofanPhysicsEngine();
  engine.setMode('COMBUSTION', true);
  engine.throttle = 0.7;
  for (let i = 0; i < 30; i++) engine.step(0.05);
  const baseEgt = engine.egtC;

  engine.triggerHotStart();
  for (let i = 0; i < 30; i++) engine.step(0.05);
  assert.ok(engine.egtC > baseEgt + 180, 'Hot start must cause major EGT overshoot');
  assert.equal(engine.annunSeverity, 'warning');

  engine.triggerFlameout();
  for (let i = 0; i < 20; i++) engine.step(0.05);
  assert.ok(engine.combIntensity < 0.08, 'Flameout must extinguish combustor');
  assert.equal(engine.sparkActive, true, 'Flameout must activate auto-relight 20kV igniters');

  engine.setMode('COMBUSTION', true);
  engine.toggleNozzleClog();
  engine.step(0.05);
  assert.ok(engine.egtAsymmetryC > 50);
  assert.equal(engine.annunSeverity, 'caution');
});

test('Staged Afterburner Zone 1-5 boosts thrust, A8 iris area, and exhaust Mach number', () => {
  const engine = new TurbofanPhysicsEngine();
  engine.setMode('COMBUSTION', true);
  engine.throttle = 0.95;
  for (let i = 0; i < 60; i++) engine.step(0.05);
  const dryThrust = engine.thrustKN;
  const dryIris = engine.irisOpen;

  engine.afterburnerEnabled = true;
  for (let i = 0; i < 60; i++) engine.step(0.05);
  assert.equal(engine.afterburnerZone, 5);
  assert.ok(engine.thrustKN > dryThrust + 40, 'Afterburner must increase net thrust');
  assert.ok(engine.irisOpen > dryIris + 0.15, 'Afterburner must open variable iris A8 petals');
  assert.ok(engine.m8 > 1.25, 'Afterburner should drive supersonic Mach diamonds');
});

test('OFF mode cleanly extinguishes combustion, fuel flow, staging, and afterburner with finite state', () => {
  const engine = new TurbofanPhysicsEngine();
  engine.setMode('COMBUSTION', true);
  engine.throttle = 0.85;
  engine.afterburnerEnabled = true;
  for (let i = 0; i < 40; i++) engine.step(0.05);

  engine.setMode('OFF', false);
  for (let i = 0; i < 60; i++) engine.step(0.05);

  assert.equal(engine.mode, 'OFF');
  assert.equal(engine.fuelFlowKgS, 0);
  assert.equal(engine.pilotFuelFrac, 0);
  assert.equal(engine.secondaryFuelFrac, 0);
  assert.equal(engine.afterburnerAmt, 0);
  assert.ok(engine.combIntensity < 0.01, `Expected extinguished combIntensity, got ${engine.combIntensity}`);
  assert.ok(Number.isFinite(engine.egtC) && Number.isFinite(engine.n1Pct) && Number.isFinite(engine.thrustKN));
});

