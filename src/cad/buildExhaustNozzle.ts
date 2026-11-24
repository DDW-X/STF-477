import * as THREE from 'three';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import { createExhaustPlumeRig, type ExhaustPlumeRig } from '../shaders/exhaustPlumeShader';
import { addCutawayShell, tagCad, type CutawayPair } from './cadPrimitives';

export interface ExhaustNozzleModule {
  root: THREE.Group;
  centerPlugGroup: THREE.Group;
  irisGroup: THREE.Group;
  chevronGroup: THREE.Group;
  afterburnerHardwareGroup: THREE.Group;
  plumeRig: ExhaustPlumeRig;
  updateIrisPetals: (irisOpen: number) => void;
  setHardwareMode: (augmentedIris: boolean) => void;
  dispose: () => void;
}

/**
 * Stations 6-8:
 * - Turbine Rear Frame (TRF) Struts & 16-Lobe Forced Acoustic Mixer
 * - Dimpled Inconel Thermal Acoustic Blanket Shroud
 * - 12 Commercial Acoustic Core Chevrons (toggleable with 18-Petal Variable Iris)
 * - 18-Petal Variable Convergent-Divergent Iris Nozzle (synchronized with getNozzlePetalRadius)
 * - Staged Afterburner Hardware: 12 Radial Spraybars + Dual Concentric V-Gutter Flameholder Rings + Perforated Anti-Screech Liner
 * - Acoustic Center Plug
 * - Nozzle-Conformal 56-Step GLSL3 Volumetric Exhaust Plume + 8 Mach Diamonds + Augmentor Fire
 */
export function buildExhaustNozzle(
  mats: EngineMaterialLibrary,
  noise3D: THREE.Data3DTexture,
  cutawayRegistry: CutawayPair[],
): ExhaustNozzleModule {
  const root = new THREE.Group();
  root.name = 'Module_ExhaustNozzle';

  // 1. Turbine Rear Frame (TRF) & Core Exhaust Outer Duct (X = 2.08..2.52)
  const trfProfile: Array<[number, number]> = [
    [2.08, 0.594],
    [2.48, 0.472],
    [2.52, 0.472],
    [2.52, 0.515],
    [2.08, 0.636],
  ];
  addCutawayShell(
    root,
    trfProfile,
    mats.dimpledBlanket,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'TRF Dimpled Thermal-Blanket Core Exhaust Case',
      alloy: 'Inconel 625 Dimpled Foil / Ceramic Insulation',
      station: 'exhaust',
      role: 'Thermal & Acoustic Core Exhaust Shroud',
    },
    52,
    true,
  );

  // 12 Turbine Rear Frame Deswirl Struts
  const trfStrutGeo = new THREE.BoxGeometry(0.16, 0.28, 0.022);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const s = tagCad(new THREE.Mesh(trfStrutGeo, mats.inconelHot), {
      cadName: `TRF Deswirl Structural Strut #${i + 1}`,
      alloy: 'Inconel 718 Cast Strut',
      station: 'exhaust',
      role: 'Supports Rear LPT Bearing & Straightens Exhaust Swirl',
    });
    s.position.set(2.18, Math.cos(a) * 0.36, Math.sin(a) * 0.36);
    s.rotation.set(a, 0, 0);
    root.add(s);
  }

  // 16-Lobe Forced Mixer Ring (X = 2.24..2.48)
  const lobePts: THREE.Vector3[] = [];
  const mixerGeo = new THREE.CylinderGeometry(0.455, 0.52, 0.28, 64, 6, true);
  mixerGeo.rotateZ(-Math.PI / 2);
  mixerGeo.translate(2.35, 0, 0);
  const mPos = mixerGeo.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const x = mPos.getX(i);
    const y = mPos.getY(i);
    const z = mPos.getZ(i);
    const ang = Math.atan2(z, y);
    const r = Math.hypot(y, z);
    const u = Math.max(0, Math.min(1, (x - 2.21) / 0.28));
    const lobeAmp = 0.056 * u * Math.cos(ang * 16);
    const rNew = r + lobeAmp;
    mPos.setY(i, Math.cos(ang) * rNew);
    mPos.setZ(i, Math.sin(ang) * rNew);
  }
  mixerGeo.computeVertexNormals();
  const mixerMesh = tagCad(new THREE.Mesh(mixerGeo, mats.exhaustIridescent), {
    cadName: '16-Lobe Forced Core/Bypass Acoustic Mixer',
    alloy: 'Inconel 625 Hydroformed Lobed Chute',
    station: 'exhaust',
    role: 'Blends Hot Core Plasma with Bypass Jet to Cut Jet Noise',
  });
  root.add(mixerMesh);
  void lobePts;

  // 2. Staged Afterburner Augmentor Hardware (X = 2.32..2.82):
  //    12 Radial Fuel Spraybars + Dual Concentric V-Gutter Flameholder Rings + Perforated Anti-Screech Liner
  const afterburnerHardwareGroup = new THREE.Group();
  afterburnerHardwareGroup.name = 'StagedAfterburnerHardware';

  // Perforated Anti-Screech Liner inside augmentor tailpipe
  const linerProfile: Array<[number, number]> = [
    [2.44, 0.458],
    [2.80, 0.458],
    [2.80, 0.472],
    [2.44, 0.472],
  ];
  addCutawayShell(
    afterburnerHardwareGroup,
    linerProfile,
    mats.afterburnerLiner,
    mats.cutCapMat,
    cutawayRegistry,
    {
      cadName: 'Perforated Anti-Screech Afterburner Liner',
      alloy: 'Haynes 230 Acoustic-Damped Liner',
      station: 'exhaust',
      role: 'Suppresses High-Frequency Augmentor Combustion Screech',
    },
    48,
  );

  // Dual Concentric V-Gutter Flameholder Rings (R=0.25 and R=0.37 at X=2.44)
  for (const rGutter of [0.25, 0.37]) {
    const ring = tagCad(new THREE.Mesh(new THREE.TorusGeometry(rGutter, 0.014, 6, 40), mats.exhaustIridescent), {
      cadName: `Afterburner V-Gutter Flameholder Ring (R=${rGutter.toFixed(2)}m)`,
      alloy: 'Haynes 188 Recirculation Flame Stabilizer',
      station: 'exhaust',
      role: 'Anchors Staged Zone 1-5 Augmentor Flame Front',
    });
    ring.rotation.y = Math.PI / 2;
    ring.position.x = 2.44;
    afterburnerHardwareGroup.add(ring);
  }

  // 12 Radial Augmentor Fuel Spraybars (X = 2.36)
  const sprayBarGeo = new THREE.CylinderGeometry(0.006, 0.008, 0.24, 8);
  const sprayInst = tagCad(new THREE.InstancedMesh(sprayBarGeo, mats.fuelTubeXrayMat, 12), {
    cadName: '12 Radial Afterburner Fuel Spraybars (Zones 1-5)',
    alloy: 'Inconel 625 Multi-Orifice Spray Tube',
    station: 'exhaust',
    role: 'Injects Staged Augmentor Jet-A1 Ahead of V-Gutters',
  });
  const d = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    d.position.set(2.36, Math.cos(a) * 0.34, Math.sin(a) * 0.34);
    d.rotation.set(a, 0, 0);
    d.updateMatrix();
    sprayInst.setMatrixAt(i, d.matrix);
  }
  sprayInst.instanceMatrix.needsUpdate = true;
  afterburnerHardwareGroup.add(sprayInst);
  root.add(afterburnerHardwareGroup);

  // 3. 18-Petal Variable Convergent-Divergent Iris Nozzle (Augmented Mode)
  const irisGroup = new THREE.Group();
  irisGroup.name = 'VariableIrisNozzle_18Petals';

  const petalCount = 18;
  const petalPivots: THREE.Group[] = [];
  const petalGeo = new THREE.BoxGeometry(0.42, 0.018, 0.145);
  petalGeo.translate(0.21, 0, 0); // Pivot at leading hinge X=2.48

  const actuatorGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.22, 8);
  actuatorGeo.rotateZ(Math.PI / 2);

  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.position.set(2.48, Math.cos(a) * 0.468, Math.sin(a) * 0.468);
    holder.rotation.set(a, 0, 0);

    const petal = tagCad(new THREE.Mesh(petalGeo, mats.exhaustIridescent), {
      cadName: `Variable Iris Nozzle Petal #${i + 1} (A8 Throat Control)`,
      alloy: 'Ti-6Al-4V Heat-Tempered Iridescent Petal',
      station: 'exhaust',
      role: 'Modulates Exhaust Area A8 for Dry & Afterburner Regimes',
    });
    holder.add(petal);

    // Synchronizing hydraulic actuator rod on every 3rd petal
    if (i % 3 === 0) {
      const act = new THREE.Mesh(actuatorGeo, mats.alMachined);
      act.position.set(-0.08, 0.042, 0);
      holder.add(act);
    }

    irisGroup.add(holder);
    petalPivots.push(holder);
  }
  root.add(irisGroup);

  // 4. 12 Commercial Acoustic Core Chevrons (Commercial Mode alternative to 18-petal iris)
  const chevronGroup = new THREE.Group();
  chevronGroup.name = 'CommercialCoreChevrons_12';
  chevronGroup.visible = false;

  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, -0.11);
  chevShape.lineTo(0.36, 0);
  chevShape.lineTo(0, 0.11);
  chevShape.closePath();
  const chevGeo = new THREE.ExtrudeGeometry(chevShape, { depth: 0.012, bevelEnabled: false });
  chevGeo.rotateX(Math.PI / 2);
  chevGeo.translate(0, 0.006, 0);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.position.set(2.48, Math.cos(a) * 0.468, Math.sin(a) * 0.468);
    holder.rotation.set(a, 0, -0.1);
    const chev = tagCad(new THREE.Mesh(chevGeo, mats.exhaustIridescent), {
      cadName: `Acoustic Serrated Core Chevron #${i + 1}`,
      alloy: 'Ti-6242 Noise-Attenuating Sawtooth Nozzle',
      station: 'exhaust',
      role: 'Generates Streamwise Vortices Reducing Jet Mixing Noise',
    });
    holder.add(chev);
    chevronGroup.add(holder);
  }
  root.add(chevronGroup);

  // 5. Acoustic Exhaust Center Plug (independent sub-group for Exploded Teardown)
  const centerPlugGroup = new THREE.Group();
  centerPlugGroup.name = 'Module_CenterPlug';
  const plugGeo = new THREE.ConeGeometry(0.228, 0.92, 40, 4);
  plugGeo.rotateZ(-Math.PI / 2);
  plugGeo.translate(2.50, 0, 0);
  centerPlugGroup.add(
    tagCad(new THREE.Mesh(plugGeo, mats.exhaustIridescent), {
      cadName: 'Perforated Acoustic Exhaust Center Plug',
      alloy: 'Inconel 625 Honeycomb Acoustic Tailcone',
      station: 'exhaust',
      role: 'Guides Annular Core Jet & Suppresses Low-Frequency Rumble',
    }),
  );

  // 6. Nozzle-Conformal 56-Step GLSL3 Supersonic Exhaust Plume + Mach Diamonds + Afterburner Fire
  const plumeRig = createExhaustPlumeRig(noise3D);
  root.add(plumeRig.mesh);

  const updateIrisPetals = (irisOpen: number) => {
    const tilt = THREE.MathUtils.lerp(-0.18, 0.14, Math.max(0, Math.min(1, irisOpen)));
    for (let i = 0; i < petalPivots.length; i++) {
      // Child 0 is the hinged petal mesh; tilt matches getNozzlePetalRadius(x, irisOpen)
      petalPivots[i].children[0].rotation.z = tilt;
    }
  };
  updateIrisPetals(0.35);

  return {
    root,
    centerPlugGroup,
    irisGroup,
    chevronGroup,
    afterburnerHardwareGroup,
    plumeRig,
    updateIrisPetals,
    setHardwareMode(augmentedIris: boolean) {
      irisGroup.visible = augmentedIris;
      chevronGroup.visible = !augmentedIris;
    },
    dispose() {
      plumeRig.dispose();
    },
  };
}
