import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';
import {
  CameraRail,
  FILM_SHOTS,
  FILM_TOTAL_DURATION,
  FilmDirector,
  type FilmDirectorCallbacks,
} from './FilmDirector';

function createNoopCallbacks(): FilmDirectorCallbacks {
  return {
    onApplyViewMode: () => {},
    onApplyTheme: () => {},
    onApplyCfdSmoke: () => {},
    onApplySchlieren: () => {},
    onApplyFlir: () => {},
    onApplyBorescope: () => {},
    onApplyVectors: () => {},
    onApplyExplode: () => {},
    onApplyDof: () => {},
    onApplyFade: () => {},
    onShotChange: () => {},
    onFinish: () => {},
  };
}

describe('FilmDirector — 28-Shot / 105-Second IMAX Choreography & CameraRail', () => {
  it('defines exactly 28 contiguous shots covering 0.0s .. 105.0s with zero gaps', () => {
    assert.equal(FILM_SHOTS.length, 28);
    assert.equal(FILM_SHOTS[0].startSec, 0.0);
    assert.equal(FILM_SHOTS[FILM_SHOTS.length - 1].endSec, FILM_TOTAL_DURATION);
    for (let i = 0; i < FILM_SHOTS.length; i++) {
      const s = FILM_SHOTS[i];
      assert.equal(s.id, i + 1);
      assert.ok(s.endSec > s.startSec, `Shot ${s.id} must have positive duration`);
      assert.ok(s.posWaypoints.length >= 3, `Shot ${s.id} must have >=3 spline position waypoints`);
      assert.ok(s.targetWaypoints.length >= 3, `Shot ${s.id} must have >=3 spline target waypoints`);
      if (i > 0) {
        assert.ok(
          Math.abs(s.startSec - FILM_SHOTS[i - 1].endSec) < 1e-6,
          `Gap detected between shot ${i} and ${i + 1}`,
        );
      }
    }
  });

  it('CameraRail produces finite positions, targets, and unit quaternions across all 28 shots', () => {
    const rail = new CameraRail(FILM_SHOTS);
    const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 120);
    const target = new THREE.Vector3();

    for (const shot of FILM_SHOTS) {
      for (const u of [0, 0.25, 0.5, 0.75, 1]) {
        const simSec = shot.startSec + u * (shot.endSec - shot.startSec);
        rail.evaluate(shot, u, simSec, 320, cam, target);
        assert.ok(Number.isFinite(cam.position.x) && Number.isFinite(cam.position.y) && Number.isFinite(cam.position.z));
        assert.ok(Number.isFinite(target.x) && Number.isFinite(target.y) && Number.isFinite(target.z));
        assert.ok(Math.abs(cam.quaternion.length() - 1) < 1e-4);
        assert.ok(cam.fov >= 18 && cam.fov <= 60);
      }
    }
  });

  it('Shot 15 Vertigo Dolly-Zoom couples FOV narrowing with camera pullback distance', () => {
    const rail = new CameraRail(FILM_SHOTS);
    const shot15 = FILM_SHOTS[14];
    assert.equal(shot15.dollyZoom, true);

    const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 120);
    const tgt0 = new THREE.Vector3();
    const tgt1 = new THREE.Vector3();

    rail.evaluate(shot15, 0, shot15.startSec, 0, cam, tgt0);
    const d0 = cam.position.distanceTo(tgt0);
    const fov0 = cam.fov;

    rail.evaluate(shot15, 1, shot15.endSec, 0, cam, tgt1);
    const d1 = cam.position.distanceTo(tgt1);
    const fov1 = cam.fov;

    assert.ok(fov1 < fov0, 'Dolly-zoom FOV should narrow from 40 to 22 deg');
    assert.ok(d1 > d0, 'Camera distance should pull back as FOV narrows');
    const h0 = d0 * Math.tan(THREE.MathUtils.degToRad(fov0 * 0.5));
    const h1 = d1 * Math.tan(THREE.MathUtils.degToRad(fov1 * 0.5));
    assert.ok(Math.abs(h1 - h0) < 0.05, `Vertigo dolly-zoom constant frustum height violated: ${h0} vs ${h1}`);
  });

  it('supports seekTo, prevShot, nextShot, togglePause, and prologue/finale fade opacity', () => {
    const director = new FilmDirector();
    const physics = new TurbofanPhysicsEngine();
    const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.05, 120);
    const target = new THREE.Vector3();
    let lastFade = -1;
    const cb: FilmDirectorCallbacks = {
      ...createNoopCallbacks(),
      onApplyFade: (op) => {
        lastFade = op;
      },
    };

    director.start(0, cb);
    director.evaluateAtTime(0.01, cam, target, physics, cb);
    assert.ok(lastFade > 0.9, 'Shot 01 start should fade in from black');

    director.seekTo(104.9);
    director.evaluateAtTime(director.elapsedSec, cam, target, physics, cb);
    assert.ok(lastFade > 0.9, 'Shot 28 end should fade out to black');

    director.seekTo(15.0);
    assert.equal(director.getShotAt(director.elapsedSec).id, 5);
    director.nextShot();
    assert.equal(director.getShotAt(director.elapsedSec).id, 6);
    director.prevShot();
    assert.equal(director.getShotAt(director.elapsedSec).id, 5);

    assert.equal(director.togglePause(), true);
    const before = director.elapsedSec;
    director.update(0.5, cam, target, physics, cb);
    assert.equal(director.elapsedSec, before, 'Paused director must not advance elapsedSec');
  });
});
