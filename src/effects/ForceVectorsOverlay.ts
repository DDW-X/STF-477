import * as THREE from 'three';
import type { AxialForceBreakdown } from '../physics/TurbofanPhysicsEngine';

export interface ForceVectorsRig {
  group: THREE.Group;
  setVisible: (v: boolean) => void;
  update: (forces: AxialForceBreakdown) => void;
  dispose: () => void;
}

interface ForceArrowEntry {
  key: keyof AxialForceBreakdown;
  arrow: THREE.ArrowHelper;
  basePos: THREE.Vector3;
}

/**
 * Part 20 3D Axial Thrust & Reaction Force Vectors along each thermodynamic station.
 */
export function createForceVectorsOverlay(): ForceVectorsRig {
  const group = new THREE.Group();
  group.name = 'Part20ForceVectors';
  group.visible = false;
  group.userData.excludeFromFit = true;

  const defs: Array<{ key: keyof AxialForceBreakdown; x: number; y: number; color: number }> = [
    { key: 'fanKN', x: -1.35, y: 1.16, color: 0x4cc9ff },
    { key: 'lpcKN', x: -0.68, y: 0.72, color: 0x62d9b8 },
    { key: 'hpcKN', x: 0.12, y: 0.68, color: 0x8ce884 },
    { key: 'combustorKN', x: 0.96, y: 0.72, color: 0xffa438 },
    { key: 'hptKN', x: 1.34, y: 0.72, color: 0xff5444 },
    { key: 'lptKN', x: 1.78, y: 0.76, color: 0xe64a66 },
    { key: 'nozzleKN', x: 2.68, y: 0.72, color: 0xffcc44 },
    { key: 'netKN', x: 0.0, y: 1.48, color: 0xf4f7fc },
  ];

  const entries: ForceArrowEntry[] = [];
  const dirPos = new THREE.Vector3(-1, 0, 0); // Forward thrust acts toward -X (nose)
  const dirNeg = new THREE.Vector3(1, 0, 0);

  for (const d of defs) {
    const pos = new THREE.Vector3(d.x, d.y, 0.25);
    const arrow = new THREE.ArrowHelper(dirPos, pos, 0.5, d.color, 0.12, 0.06);
    group.add(arrow);
    entries.push({ key: d.key, arrow, basePos: pos });
  }

  return {
    group,
    setVisible(v: boolean) {
      group.visible = v;
    },
    update(forces: AxialForceBreakdown) {
      if (!group.visible) return;
      for (const e of entries) {
        const kn = forces[e.key];
        const mag = Math.abs(kn);
        const len = Math.max(0.14, Math.min(1.45, mag / 220));
        e.arrow.setDirection(kn >= 0 ? dirPos : dirNeg);
        e.arrow.setLength(len, Math.min(0.18, len * 0.28), Math.min(0.085, len * 0.14));
      }
    },
    dispose() {
      for (const e of entries) {
        e.arrow.dispose();
      }
    },
  };
}
