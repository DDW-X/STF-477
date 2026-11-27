import * as THREE from 'three';
import { BORESCOPE_PORTS, type BorescopePortKey } from '../config/constants';
import type { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';

export interface CadInspectorController {
  setInspectorEnabled: (v: boolean) => void;
  setBorescopeActive: (active: boolean, port?: BorescopePortKey) => void;
  setBorescopePort: (port: BorescopePortKey) => void;
  update: (
    camera: THREE.PerspectiveCamera,
    engineRoot: THREE.Object3D,
    physics: TurbofanPhysicsEngine,
    flirEnabled: boolean,
    borescopeLight: THREE.PointLight,
    nowMs: number,
  ) => void;
  dispose: () => void;
}

function getStationTelemetry(station: string, p: TurbofanPhysicsEngine): { temp: string; press: string; rpm: string } {
  switch (station) {
    case 'inlet':
    case 'fan':
      return {
        temp: `${Math.round(p.T2_K - 273.15)} C`,
        press: `${(p.P2_Pa / 1000).toFixed(1)} kPa`,
        rpm: `N1 ${p.n1Pct.toFixed(1)}% (${Math.round(p.n1Pct * 25.5)} RPM)`,
      };
    case 'lpc':
    case 'intercase':
      return {
        temp: `${Math.round(p.T25_K - 273.15)} C`,
        press: `${(p.P25_Pa / 1000).toFixed(0)} kPa`,
        rpm: `N1 ${p.n1Pct.toFixed(1)}% | VBV ${Math.round(p.vbvPct)}%`,
      };
    case 'hpc':
    case 'compressor':
      return {
        temp: `${Math.round(p.T3_K - 273.15)} C`,
        press: `${(p.P3_Pa / 100000).toFixed(1)} bar`,
        rpm: `N2 ${p.n2Pct.toFixed(1)}% | VSV ${p.vsvDeg.toFixed(1)} deg`,
      };
    case 'combustor':
      return {
        temp: `${Math.round(p.T4_K - 273.15)} C`,
        press: `${(p.P4_Pa / 100000).toFixed(1)} bar`,
        rpm: `FF ${p.fuelFlowKgS.toFixed(2)} kg/s | ${p.fuelPressureBar.toFixed(0)} bar`,
      };
    case 'hpt':
      return {
        temp: `${Math.round(p.T45_K - 273.15)} C`,
        press: `${(p.P45_Pa / 100000).toFixed(1)} bar`,
        rpm: `N2 ${p.n2Pct.toFixed(1)}% | HPTACC ${Math.round(p.accPct)}%`,
      };
    case 'lpt':
    case 'turbine':
      return {
        temp: `EGT ${Math.round(p.egtC)} C`,
        press: `${(p.P45_Pa / 100000).toFixed(1)} bar`,
        rpm: `N1 ${p.n1Pct.toFixed(1)}% | LPTACC ${Math.round(p.accPct)}%`,
      };
    case 'exhaust':
      return {
        temp: `${Math.round(p.T8_K - 273.15)} C`,
        press: `EPR ${p.epr.toFixed(2)}`,
        rpm: `M8 ${p.m8.toFixed(2)} | V8 ${Math.round(p.v8)} m/s`,
      };
    case 'reverser':
    case 'nacelle':
      return {
        temp: `${Math.round(p.T2_K - 273.15)} C`,
        press: `BPR ${p.bpr.toFixed(1)}:1`,
        rpm: `REV ${Math.round(p.reverserAmt * 100)}% DEPLOY`,
      };
    case 'shafts':
      return {
        temp: `OIL ${Math.round(p.oilTempC)} C`,
        press: `${Math.round(p.oilPsi)} PSI`,
        rpm: `N1 ${p.n1Pct.toFixed(1)}% / N2 ${p.n2Pct.toFixed(1)}%`,
      };
    default:
      return {
        temp: `OIL ${Math.round(p.oilTempC)} C`,
        press: `${Math.round(p.oilPsi)} PSI`,
        rpm: `AGB / N2 ${p.n2Pct.toFixed(1)}%`,
      };
  }
}

export function createCadInspector(
  domElement: HTMLElement,
  camera: THREE.PerspectiveCamera,
  orbitTarget: THREE.Vector3,
): CadInspectorController {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(-10, -10);
  const centerNdc = new THREE.Vector2(0, 0);

  let enabled = true;
  let borescopeActive = false;
  let currentPort: BorescopePortKey = 'hpc';
  let pointerInside = false;
  let clientX = 0;
  let clientY = 0;
  let lastRayMs = 0;

  const savedCamPos = new THREE.Vector3();
  const savedTarget = new THREE.Vector3();

  const tooltip = document.getElementById('cad-tooltip');
  const ctName = document.getElementById('ct-name');
  const ctAlloy = document.getElementById('ct-alloy');
  const ctTemp = document.getElementById('ct-temp');
  const ctPress = document.getElementById('ct-press');
  const ctRpm = document.getElementById('ct-rpm');
  const flirSpot = document.getElementById('flir-spot-readout');
  const bsTelemetry = document.getElementById('bs-telemetry');

  const onMove = (e: PointerEvent) => {
    const rect = domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    clientX = e.clientX;
    clientY = e.clientY;
    pointerInside = true;
  };
  const onLeave = () => {
    pointerInside = false;
    if (tooltip) tooltip.style.display = 'none';
  };

  domElement.addEventListener('pointermove', onMove);
  domElement.addEventListener('pointerleave', onLeave);

  const isInspectableHit = (obj: THREE.Object3D): boolean => {
    if (
      obj instanceof THREE.Points ||
      obj instanceof THREE.Line ||
      obj instanceof THREE.LineSegments ||
      obj instanceof THREE.Sprite
    ) {
      return false;
    }
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      if (cur.userData?.excludeFromFit || cur.userData?.excludeFromInspect) return false;
      cur = cur.parent;
    }
    return true;
  };

  const findCadMeta = (obj: THREE.Object3D | null): Record<string, string> | null => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData && typeof cur.userData.cadName === 'string') {
        return cur.userData as Record<string, string>;
      }
      cur = cur.parent;
    }
    return null;
  };

  const pickFirstVisibleMeta = (hits: THREE.Intersection[]): Record<string, string> | null => {
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (!isInspectableHit(obj)) continue;
      const meta = findCadMeta(obj);
      if (meta) return meta;
    }
    return null;
  };

  const applyBorescopePose = (port: BorescopePortKey) => {
    currentPort = port;
    const cfg = BORESCOPE_PORTS[port];
    camera.position.copy(cfg.pos);
    orbitTarget.copy(cfg.look);
    camera.lookAt(orbitTarget);
    if (bsTelemetry) {
      bsTelemetry.textContent = `BORESCOPE // PORT: ${cfg.label} // LED RING: 100%`;
    }
  };

  return {
    setInspectorEnabled(v: boolean) {
      enabled = v;
      if (!v && tooltip) tooltip.style.display = 'none';
    },
    setBorescopeActive(active: boolean, port?: BorescopePortKey) {
      if (active && !borescopeActive) {
        savedCamPos.copy(camera.position);
        savedTarget.copy(orbitTarget);
      } else if (!active && borescopeActive) {
        camera.position.copy(savedCamPos);
        orbitTarget.copy(savedTarget);
        camera.lookAt(orbitTarget);
      }
      borescopeActive = active;
      document.body.classList.toggle('borescope-active', active);
      if (active) {
        applyBorescopePose(port ?? currentPort);
      }
    },
    setBorescopePort(port: BorescopePortKey) {
      if (borescopeActive) applyBorescopePose(port);
      else currentPort = port;
    },
    update(cam, engineRoot, physics, flirEnabled, borescopeLight, nowMs) {
      // Position endoscopic LED ring right at borescope lens
      borescopeLight.intensity = borescopeActive ? 4.2 : 0.0;
      if (borescopeActive) {
        borescopeLight.position.copy(cam.position);
      }

      if (nowMs - lastRayMs < 85) return;
      lastRayMs = nowMs;

      // FLIR Center-Spot Temperature Readout
      if (flirEnabled && flirSpot) {
        raycaster.setFromCamera(centerNdc, cam);
        const hits = raycaster.intersectObject(engineRoot, true);
        const meta = pickFirstVisibleMeta(hits);
        if (meta) {
          const tel = getStationTelemetry(meta.station ?? 'fan', physics);
          flirSpot.textContent = `SPOT: ${tel.temp}`;
        } else {
          flirSpot.textContent = `SPOT: ${Math.round(physics.T0_K - 273.15)} C`;
        }
      }

      // Hover CAD Inspector Tooltip
      if (!enabled || !pointerInside || borescopeActive || !tooltip) {
        if (tooltip) tooltip.style.display = 'none';
        return;
      }

      raycaster.setFromCamera(pointer, cam);
      const hits = raycaster.intersectObject(engineRoot, true);
      const meta = pickFirstVisibleMeta(hits);

      if (!meta) {
        tooltip.style.display = 'none';
        return;
      }

      const tel = getStationTelemetry(meta.station || 'fan', physics);
      if (ctName) ctName.textContent = meta.cadName || 'STF-477 Aerospace Assembly';
      if (ctAlloy) ctAlloy.textContent = meta.alloy || 'Ti-6Al-4V / Inconel 718';
      if (ctTemp) ctTemp.textContent = tel.temp;
      if (ctPress) ctPress.textContent = tel.press;
      if (ctRpm) ctRpm.textContent = tel.rpm;

      tooltip.style.display = 'block';
      const ttW = tooltip.offsetWidth || 260;
      const ttH = tooltip.offsetHeight || 120;
      let left = clientX + 16;
      if (left + ttW > window.innerWidth - 14) {
        left = Math.max(12, clientX - ttW - 14);
      }
      left = Math.max(12, Math.min(window.innerWidth - ttW - 14, left));
      let top = clientY + 14;
      if (top + ttH > window.innerHeight - 14) {
        top = Math.max(12, clientY - ttH - 14);
      }
      top = Math.max(12, Math.min(window.innerHeight - ttH - 14, top));
      tooltip.style.left = `${Math.round(left)}px`;
      tooltip.style.top = `${Math.round(top)}px`;
    },
    dispose() {
      domElement.removeEventListener('pointermove', onMove);
      domElement.removeEventListener('pointerleave', onLeave);
    },
  };
}
