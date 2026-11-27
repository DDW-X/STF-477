import { STAGE_CALLOUTS, type BorescopePortKey } from '../config/constants';
import { appState, type PlotTab, type QualityTier, type StudioTheme, type ViewMode } from '../config/state';
import type { TurbofanPhysicsEngine, EngineMode } from '../physics/TurbofanPhysicsEngine';
import type { AssembledTurbofan } from '../cad/EngineAssembler';
import type { EngineMaterialLibrary } from '../materials/materialLibrary';
import type { StudioLightingRig } from '../materials/studioIBL';
import type { RenderPipeline } from '../rendering/RenderPipeline';
import type { CfdWindTunnelRig } from '../effects/CfdWindTunnel';
import type { ForceVectorsRig } from '../effects/ForceVectorsOverlay';
import type { TurbofanAudioEngine } from '../audio/TurbofanAudioEngine';
import { FILM_SHOTS, FILM_TOTAL_DURATION, type FilmDirector, type FilmShot } from '../cinema/FilmDirector';
import type { CadInspectorController } from './CadInspector';
import {
  exportHighResPng,
  probeWebCodecsSupport,
  renderWebCodecsMaster,
  startLiveAudioVideoCapture,
  type ExportConfig,
} from '../cinema/WebCodecsExporter';

export interface HudControllerDeps {
  physics: TurbofanPhysicsEngine;
  engine: AssembledTurbofan;
  mats: EngineMaterialLibrary;
  studio: StudioLightingRig;
  pipeline: RenderPipeline;
  cfd: CfdWindTunnelRig;
  vectors: ForceVectorsRig;
  audio: TurbofanAudioEngine;
  director: FilmDirector;
  inspector: CadInspectorController;
  flyToStage: (stage: string) => void;
  resetCameraFit: () => void;
  startCinemaFilm: (fromSec?: number) => void;
  stopCinemaFilm: () => void;
  stepFilmFrameForExport: (simSec: number, dt: number) => FilmShot;
  renderExportSourceCanvas: (w: number, h: number) => HTMLCanvasElement;
  restoreExportViewport: () => void;
}

export interface HudControllerHandle {
  showToast: (msg: string) => void;
  syncUiFromState: () => void;
  updateCinemaHud: (shot: FilmShot, elapsedSec: number, paused?: boolean) => void;
  setCinemaUiMode: (active: boolean) => void;
}

export function createHudController(deps: HudControllerDeps): HudControllerHandle {
  const { physics, engine, mats, studio, pipeline, cfd, vectors, audio, director, inspector } = deps;

  let toastTimer: number | null = null;
  const showToast = (msg: string) => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => el.classList.remove('visible'), 2600);
  };

  const setActiveInGroup = (selector: string, activeEl: Element | null) => {
    document.querySelectorAll(selector).forEach((el) => el.classList.remove('active'));
    if (activeEl) activeEl.classList.add('active');
  };

  const setCinemaUiMode = (active: boolean) => {
    document.body.classList.toggle('cinema-mode', active);
    const txt = document.getElementById('btn-film-txt');
    if (txt) txt.textContent = active ? 'STOP FILM' : 'PLAY FILM (105s)';
  };

  const formatTimecode = (sec: number): string => {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const updateCinemaHud = (shot: FilmShot, elapsedSec: number, paused = false) => {
    const kicker = document.getElementById('cinema-kicker');
    const title = document.getElementById('cinema-title');
    const sub = document.getElementById('cinema-sub');
    const fill = document.getElementById('cinema-progress-fill');
    const scr = document.getElementById('shot-scrubber-readout');
    const tc = document.getElementById('cinema-timecode');
    const ppBtn = document.getElementById('btn-cinema-playpause');

    const progressFrac = Math.max(0, Math.min(1, elapsedSec / FILM_TOTAL_DURATION));
    if (kicker) kicker.textContent = `SHOT ${String(shot.id).padStart(2, '0')} / 28 // ${shot.act}`;
    if (title) title.textContent = shot.title;
    if (sub) sub.textContent = shot.subtitle;
    if (fill) fill.style.width = `${(progressFrac * 100).toFixed(2)}%`;
    if (scr) scr.textContent = `${String(shot.id).padStart(2, '0')} / 28`;
    if (tc) tc.textContent = `${formatTimecode(elapsedSec)} / ${formatTimecode(FILM_TOTAL_DURATION)}`;
    if (ppBtn) {
      ppBtn.textContent = paused ? 'PLAY' : 'PAUSE';
      ppBtn.classList.toggle('active', !paused);
    }

    document.querySelectorAll('.shot-item').forEach((el) => {
      const id = Number(el.getAttribute('data-shot-id'));
      el.classList.toggle('active', id === shot.id);
    });
  };

  // 1. Drawer Tab Switching
  document.querySelectorAll('.dtab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      if (!tab) return;
      document.querySelectorAll('.dtab').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      document.querySelectorAll('.tab-pane').forEach((p) => {
        p.classList.toggle('active', p.id === `pane-${tab}`);
      });
    });
  });

  // 2. Top Command Bar Actions & Interactive Cinema Transport Bar
  const toggleFilm = () => {
    if (director.playing) {
      deps.stopCinemaFilm();
      setCinemaUiMode(false);
      showToast('IMAX Film Stopped — Free Orbit Restored');
    } else {
      deps.startCinemaFilm(0);
      setCinemaUiMode(true);
      showToast('Playing 105s 28-Shot IMAX Director Cut');
    }
  };
  document.getElementById('btn-directors-cut')?.addEventListener('click', toggleFilm);
  document.getElementById('btn-play-film-tab')?.addEventListener('click', toggleFilm);
  const exitFilm = () => {
    if (!director.playing) return;
    deps.stopCinemaFilm();
    setCinemaUiMode(false);
    showToast('Exited Cinema Mode');
  };
  document.getElementById('btn-cinema-exit')?.addEventListener('click', exitFilm);
  document.getElementById('btn-cinema-exit-bar')?.addEventListener('click', exitFilm);

  document.getElementById('btn-cinema-playpause')?.addEventListener('click', () => {
    if (!director.playing) return;
    const isPaused = director.togglePause();
    updateCinemaHud(director.getShotAt(director.elapsedSec), director.elapsedSec, isPaused);
  });
  document.getElementById('btn-cinema-prev')?.addEventListener('click', () => {
    if (!director.playing) return;
    director.prevShot();
  });
  document.getElementById('btn-cinema-next')?.addEventListener('click', () => {
    if (!director.playing) return;
    director.nextShot();
  });
  document.getElementById('btn-cinema-restart')?.addEventListener('click', () => {
    director.restart();
  });

  // Clickable Cinema Timeline Seek Scrubber
  const seekRail = document.getElementById('cinema-progress-wrap');
  const seekFromPointer = (clientX: number) => {
    if (!seekRail || !director.playing) return;
    const rect = seekRail.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    director.seekTo(frac * FILM_TOTAL_DURATION);
    updateCinemaHud(director.getShotAt(director.elapsedSec), director.elapsedSec, director.paused);
  };
  let seeking = false;
  seekRail?.addEventListener('pointerdown', (e) => {
    seeking = true;
    seekFromPointer(e.clientX);
  });
  window.addEventListener('pointermove', (e) => {
    if (seeking) seekFromPointer(e.clientX);
  });
  window.addEventListener('pointerup', () => {
    seeking = false;
  });

  document.getElementById('btn-audio')?.addEventListener('click', () => {
    const on = audio.toggle();
    const lbl = document.getElementById('audio-label');
    if (lbl) lbl.textContent = on ? 'ON' : 'OFF';
    showToast(on ? '8-Layer Spatialized Acoustics Active' : 'Audio Muted');
  });

  document.getElementById('vol-slider')?.addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value) / 100;
    audio.setVolume(v);
  });

  document.getElementById('btn-reset-cam')?.addEventListener('click', () => {
    deps.resetCameraFit();
    showToast('Camera Auto-Fit Reset');
  });

  const btnHud = document.getElementById('btn-toggle-hud');
  btnHud?.addEventListener('click', () => {
    const hidden = document.body.classList.toggle('hud-hidden');
    btnHud.classList.toggle('active', !hidden);
  });

  // 3. TAB 1 — PROPULSION, FUEL TRIM, AFTERBURNER & FAILURE LAB
  const phiSlider = document.getElementById('phi-slider') as HTMLInputElement | null;
  const phiVal = document.getElementById('phi-val');
  phiSlider?.addEventListener('input', () => {
    const phi = Number(phiSlider.value) / 100;
    physics.fuelTrimPhi = phi;
    const tag = phi < 0.94 ? 'LEAN' : phi > 1.06 ? 'RICH' : 'STOICH';
    if (phiVal) phiVal.textContent = `${phi.toFixed(2)}x ${tag}`;
  });

  const chkFuelSpray = document.getElementById('chk-fuel-spray') as HTMLInputElement | null;
  chkFuelSpray?.addEventListener('change', () => {
    appState.fuelSprayDetail = chkFuelSpray.checked;
    showToast(appState.fuelSprayDetail ? 'Fuel Spray Cones & Core Streaks ON' : 'Fuel Spray Detail OFF');
  });

  const chkFuelXray = document.getElementById('chk-fuel-xray') as HTMLInputElement | null;
  chkFuelXray?.addEventListener('change', () => {
    appState.fuelXray = chkFuelXray.checked;
    showToast(appState.fuelXray ? 'Fuel Flow X-Ray Pressure Pulse ON' : 'Fuel Flow X-Ray OFF');
  });

  const chkAfterburner = document.getElementById('chk-afterburner') as HTMLInputElement | null;
  chkAfterburner?.addEventListener('change', () => {
    appState.afterburnerMode = chkAfterburner.checked;
    physics.afterburnerEnabled = chkAfterburner.checked;
    if (chkAfterburner.checked && physics.mode !== 'COMBUSTION') {
      physics.setMode('COMBUSTION', true);
    }
    showToast(chkAfterburner.checked ? 'Staged Afterburner (Zones 1-5) ENGAGED' : 'Afterburner Cutoff');
  });

  const altSlider = document.getElementById('alt-slider') as HTMLInputElement | null;
  const altVal = document.getElementById('alt-val');
  altSlider?.addEventListener('input', () => {
    physics.altitudeM = Number(altSlider.value);
    if (altVal) altVal.textContent = physics.altitudeM === 0 ? '0 m (SL)' : `${physics.altitudeM} m`;
  });

  const oatSlider = document.getElementById('oat-slider') as HTMLInputElement | null;
  const oatVal = document.getElementById('oat-val');
  oatSlider?.addEventListener('input', () => {
    physics.dT_ISA = Number(oatSlider.value);
    if (oatVal) oatVal.textContent = physics.dT_ISA === 0 ? '0 C (STD)' : `${physics.dT_ISA > 0 ? '+' : ''}${physics.dT_ISA} C`;
  });

  const machSlider = document.getElementById('mach-slider') as HTMLInputElement | null;
  const machVal = document.getElementById('mach-val');
  machSlider?.addEventListener('input', () => {
    physics.mach0 = Number(machSlider.value) / 100;
    if (machVal) machVal.textContent = `M ${physics.mach0.toFixed(2)}`;
  });

  const tsSlider = document.getElementById('timescale-slider') as HTMLInputElement | null;
  const tsVal = document.getElementById('timescale-val');
  const setTimeScale = (scale: number) => {
    physics.timeScale = scale;
    if (tsSlider) tsSlider.value = String(Math.round(scale * 100));
    if (tsVal) tsVal.textContent = `${scale.toFixed(2)}x`;
    document.getElementById('q-slomo')?.classList.toggle('active', scale < 0.1);
  };
  tsSlider?.addEventListener('input', () => setTimeScale(Number(tsSlider.value) / 100));

  document.getElementById('btn-surge')?.addEventListener('click', () => {
    physics.triggerSurge();
    showToast('WARNING: Compressor Surge / Stall Triggered!');
  });

  const btnWm = document.getElementById('btn-water-boost');
  btnWm?.addEventListener('click', () => {
    physics.waterMethEnabled = !physics.waterMethEnabled;
    btnWm.classList.toggle('active', physics.waterMethEnabled);
    showToast(physics.waterMethEnabled ? 'Water / Methanol Cooling Boost ON' : 'Water / Methanol OFF');
  });

  // Failure & Diagnostic Lab (Stage 4B)
  document.getElementById('btn-fail-hotstart')?.addEventListener('click', () => {
    physics.triggerHotStart();
    showToast('FAILURE LAB: Hot Start Rich Overshoot + Tailpipe Torching!');
  });

  document.getElementById('btn-fail-flameout')?.addEventListener('click', () => {
    physics.triggerFlameout();
    showToast('FAILURE LAB: Combustor Flameout — 20kV Windmill Auto-Relight Active');
  });

  const btnClog = document.getElementById('btn-fail-clog');
  btnClog?.addEventListener('click', () => {
    const clogged = physics.toggleNozzleClog();
    btnClog.classList.toggle('active', clogged);
    showToast(clogged ? 'FAILURE LAB: Fuel Nozzles #6-#7 Clogged (Cold Gap + dEGT)' : 'Fuel Nozzles #6-#7 Cleared');
  });

  const chkWindmill = document.getElementById('chk-windmill') as HTMLInputElement | null;
  chkWindmill?.addEventListener('change', () => {
    physics.ambientWindmill = chkWindmill.checked;
  });

  // 4. TAB 2 — CAD, LIVE CUTAWAY WIDTH/OFFSET & STAGE ISOLATION
  const applyViewMode = (mode: ViewMode) => {
    appState.viewMode = mode;
    engine.setViewMode(mode, appState.cutawayWidthDeg);
    const mapId: Record<ViewMode, string> = {
      cutaway: 'btn-view-cutaway',
      nacelle: 'btn-view-nacelle',
      cowls: 'btn-view-cowls',
      bare: 'btn-view-bare',
      xray: 'btn-view-xray',
    };
    setActiveInGroup('#pane-cad [id^="btn-view-"]', document.getElementById(mapId[mode]));
  };

  document.getElementById('btn-view-cutaway')?.addEventListener('click', () => applyViewMode('cutaway'));
  document.getElementById('btn-view-nacelle')?.addEventListener('click', () => applyViewMode('nacelle'));
  document.getElementById('btn-view-cowls')?.addEventListener('click', () => applyViewMode('cowls'));
  document.getElementById('btn-view-bare')?.addEventListener('click', () => applyViewMode('bare'));
  document.getElementById('btn-view-xray')?.addEventListener('click', () => applyViewMode('xray'));

  // Live Cutaway Sector Width (0..240 deg) & Rotation Offset (0..360 deg) (Stage 4A)
  const cutWSlider = document.getElementById('cutwidth-slider') as HTMLInputElement | null;
  const cutWVal = document.getElementById('cutwidth-val');
  const cutRSlider = document.getElementById('cutrot-slider') as HTMLInputElement | null;
  const cutRVal = document.getElementById('cutrot-val');

  const applyCutawayGeometry = () => {
    const w = cutWSlider ? Number(cutWSlider.value) : appState.cutawayWidthDeg;
    const o = cutRSlider ? Number(cutRSlider.value) : appState.cutawayOffsetDeg;
    appState.cutawayWidthDeg = w;
    appState.cutawayOffsetDeg = o;
    if (cutWVal) cutWVal.textContent = `${w} DEG`;
    if (cutRVal) cutRVal.textContent = `${o} DEG`;
    engine.updateCutawaySector(w, o, appState.viewMode);
  };
  cutWSlider?.addEventListener('input', applyCutawayGeometry);
  cutRSlider?.addEventListener('input', applyCutawayGeometry);

  const explodeSlider = document.getElementById('explode-slider') as HTMLInputElement | null;
  const explodeVal = document.getElementById('explode-val');
  explodeSlider?.addEventListener('input', () => {
    const pct = Number(explodeSlider.value);
    appState.explodeTarget = pct / 100;
    if (explodeVal) explodeVal.textContent = `${pct}%`;
  });

  // 8 Stage Isolation Camera Buttons + Engineering Callout Card
  const calloutCard = document.getElementById('callout-card');
  const showCallout = (stage: string) => {
    const info = STAGE_CALLOUTS[stage];
    if (!info || !calloutCard) {
      calloutCard?.classList.remove('visible');
      return;
    }
    const stEl = document.getElementById('callout-station');
    const tEl = document.getElementById('callout-title');
    const dEl = document.getElementById('callout-desc');
    const spEl = document.getElementById('callout-specs');
    if (stEl) stEl.textContent = info.station;
    if (tEl) tEl.textContent = info.title;
    if (dEl) dEl.textContent = info.desc;
    if (spEl) spEl.innerHTML = info.specs.map((s) => `<span>${s}</span>`).join('');
    calloutCard.classList.add('visible');
  };
  document.getElementById('callout-close')?.addEventListener('click', () => calloutCard?.classList.remove('visible'));

  document.querySelectorAll('.stage-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stage = btn.getAttribute('data-stage') || 'all';
      appState.stage = stage;
      setActiveInGroup('.stage-btn', btn);
      engine.setStageIsolation(stage);
      deps.flyToStage(stage);
      showCallout(stage);
    });
  });

  // Exhaust Hardware & Cut Cap Toggles
  const btnIris = document.getElementById('btn-fire-aug');
  const btnChev = document.getElementById('btn-fire-comm');
  btnIris?.addEventListener('click', () => {
    appState.fireModeAugmented = true;
    engine.exhaust.setHardwareMode(true);
    btnIris.classList.add('active');
    btnChev?.classList.remove('active');
  });
  btnChev?.addEventListener('click', () => {
    appState.fireModeAugmented = false;
    engine.exhaust.setHardwareMode(false);
    btnChev.classList.add('active');
    btnIris?.classList.remove('active');
  });

  const btnCapC = document.getElementById('btn-cap-crimson');
  const btnCapS = document.getElementById('btn-cap-silver');
  btnCapC?.addEventListener('click', () => {
    mats.setCutCapStyle('crimson');
    btnCapC.classList.add('active');
    btnCapS?.classList.remove('active');
  });
  btnCapS?.addEventListener('click', () => {
    mats.setCutCapStyle('silver');
    btnCapS.classList.add('active');
    btnCapC?.classList.remove('active');
  });

  // 5. TAB 3 — OPTICS, QUALITY TIERS, CFD, SCHLIEREN, FLIR & BORESCOPE
  const setTier = (tier: QualityTier, btnId: string) => {
    appState.qualityTier = tier;
    pipeline.setQualityTier(tier);
    setActiveInGroup('#pane-optics [id^="btn-tier-"]', document.getElementById(btnId));
    showToast(`Graphics Tier: ${tier}`);
  };
  document.getElementById('btn-tier-ultra')?.addEventListener('click', () => setTier('ULTRA', 'btn-tier-ultra'));
  document.getElementById('btn-tier-high')?.addEventListener('click', () => setTier('HIGH', 'btn-tier-high'));
  document.getElementById('btn-tier-perf')?.addEventListener('click', () => setTier('PERF', 'btn-tier-perf'));

  const chkDof = document.getElementById('chk-dof') as HTMLInputElement | null;
  chkDof?.addEventListener('change', () => {
    appState.dofEnabled = chkDof.checked;
  });

  const dofFocusSlider = document.getElementById('dof-focus-slider') as HTMLInputElement | null;
  const dofFocusVal = document.getElementById('dof-focus-val');
  dofFocusSlider?.addEventListener('input', () => {
    appState.dofFocusDist = Number(dofFocusSlider.value) / 100;
    if (dofFocusVal) dofFocusVal.textContent = `${appState.dofFocusDist.toFixed(1)} m`;
  });

  const dofApSlider = document.getElementById('dof-ap-slider') as HTMLInputElement | null;
  const dofApVal = document.getElementById('dof-ap-val');
  dofApSlider?.addEventListener('input', () => {
    appState.dofAperture = Number(dofApSlider.value) / 10;
    if (dofApVal) dofApVal.textContent = `f/${appState.dofAperture.toFixed(1)}`;
  });

  const toggleCfd = () => {
    const next = !cfd.enabled;
    cfd.setEnabled(next);
    document.getElementById('btn-cfd-smoke')?.classList.toggle('active', next);
    document.getElementById('q-cfd')?.classList.toggle('active', next);
  };
  document.getElementById('btn-cfd-smoke')?.addEventListener('click', toggleCfd);
  document.getElementById('q-cfd')?.addEventListener('click', toggleCfd);

  const btnCfdPal = document.getElementById('btn-cfd-palette');
  btnCfdPal?.addEventListener('click', () => {
    const next = !cfd.nasaPalette;
    cfd.setNasaPalette(next);
    btnCfdPal.textContent = next ? 'NASA SMOKE' : 'THERMAL CFD';
    btnCfdPal.classList.toggle('active', !next);
  });

  const btnSch = document.getElementById('btn-schlieren');
  btnSch?.addEventListener('click', () => {
    const next = !cfd.schlierenEnabled;
    cfd.setSchlierenEnabled(next);
    btnSch.classList.toggle('active', next);
  });

  const toggleFlir = () => {
    appState.flirEnabled = !appState.flirEnabled;
    document.body.classList.toggle('flir-active', appState.flirEnabled);
    document.getElementById('btn-flir')?.classList.toggle('active', appState.flirEnabled);
    document.getElementById('q-flir')?.classList.toggle('active', appState.flirEnabled);
  };
  document.getElementById('btn-flir')?.addEventListener('click', toggleFlir);
  document.getElementById('q-flir')?.addEventListener('click', toggleFlir);

  const toggleBorescope = () => {
    appState.borescopeActive = !appState.borescopeActive;
    inspector.setBorescopeActive(appState.borescopeActive, appState.borescopePort);
    document.getElementById('btn-borescope')?.classList.toggle('active', appState.borescopeActive);
    document.getElementById('q-scope')?.classList.toggle('active', appState.borescopeActive);
  };
  document.getElementById('btn-borescope')?.addEventListener('click', toggleBorescope);
  document.getElementById('q-scope')?.addEventListener('click', toggleBorescope);
  document.getElementById('btn-bs-exit')?.addEventListener('click', () => {
    if (appState.borescopeActive) toggleBorescope();
  });

  document.querySelectorAll('#bs-port-bar [data-bs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const port = btn.getAttribute('data-bs') as BorescopePortKey;
      appState.borescopePort = port;
      inspector.setBorescopePort(port);
      setActiveInGroup('#bs-port-bar [data-bs]', btn);
    });
  });

  const chkVec = document.getElementById('chk-vectors') as HTMLInputElement | null;
  chkVec?.addEventListener('change', () => {
    appState.vectorsEnabled = chkVec.checked;
    vectors.setVisible(chkVec.checked);
  });

  const chkInsp = document.getElementById('chk-inspector') as HTMLInputElement | null;
  chkInsp?.addEventListener('change', () => {
    appState.inspectorEnabled = chkInsp.checked;
    inspector.setInspectorEnabled(chkInsp.checked);
  });

  const setStudio = (theme: StudioTheme, btnId: string) => {
    appState.studioTheme = theme;
    studio.applyTheme(theme);
    setActiveInGroup('#pane-optics [id^="btn-studio-"]', document.getElementById(btnId));
  };
  document.getElementById('btn-studio-obsidian')?.addEventListener('click', () => setStudio('obsidian', 'btn-studio-obsidian'));
  document.getElementById('btn-studio-imax')?.addEventListener('click', () => setStudio('imax', 'btn-studio-imax'));
  document.getElementById('btn-studio-pearl')?.addEventListener('click', () => setStudio('pearl', 'btn-studio-pearl'));

  // 6. TAB 4 — 28-SHOT TIMELINE SCRUBBER
  const shotList = document.getElementById('shot-list');
  if (shotList) {
    shotList.innerHTML = '';
    for (let i = 0; i < FILM_SHOTS.length; i++) {
      const s = FILM_SHOTS[i];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'shot-item';
      b.setAttribute('data-shot-id', String(s.id));
      b.innerHTML = `<span>${String(s.id).padStart(2, '0')} · ${s.title}</span><span>${s.startSec.toFixed(0)}s</span>`;
      b.addEventListener('click', () => {
        deps.startCinemaFilm(s.startSec + 0.01);
        setCinemaUiMode(true);
      });
      shotList.appendChild(b);
    }
  }

  const btnScore = document.getElementById('btn-imax-score');
  btnScore?.addEventListener('click', () => {
    audio.imaxScoreEnabled = !audio.imaxScoreEnabled;
    btnScore.textContent = audio.imaxScoreEnabled ? 'SCORE: ON' : 'SCORE: OFF';
    btnScore.classList.toggle('active', audio.imaxScoreEnabled);
  });

  // 7. RIGHT EICAS ANALYZER TABS
  document.querySelectorAll('.an-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const plot = (btn.getAttribute('data-plot') || 'ts') as PlotTab;
      appState.plotTab = plot;
      setActiveInGroup('.an-tab', btn);
    });
  });

  // 8. BOTTOM THRUST QUADRANT
  const syncModeButtons = (m: EngineMode) => {
    const bOff = document.getElementById('btn-mode-off');
    const bDry = document.getElementById('btn-mode-dry');
    const bStart = document.getElementById('btn-mode-start');
    const bRun = document.getElementById('btn-mode-comb');
    [bOff, bDry, bStart, bRun].forEach((b) => b?.classList.remove('active-off', 'active-dry', 'active-start', 'active-run'));
    if (m === 'OFF') bOff?.classList.add('active-off');
    else if (m === 'DRY') bDry?.classList.add('active-dry');
    else if (m === 'START') bStart?.classList.add('active-start');
    else bRun?.classList.add('active-run');
  };

  const setEngineMode = (m: EngineMode) => {
    physics.setMode(m, false);
    syncModeButtons(m);
    showToast(`FADEC Mode: ${m}`);
  };
  document.getElementById('btn-mode-off')?.addEventListener('click', () => setEngineMode('OFF'));
  document.getElementById('btn-mode-dry')?.addEventListener('click', () => setEngineMode('DRY'));
  document.getElementById('btn-mode-start')?.addEventListener('click', () => setEngineMode('START'));
  document.getElementById('btn-mode-comb')?.addEventListener('click', () => setEngineMode('COMBUSTION'));

  const thrSlider = document.getElementById('throttle-slider') as HTMLInputElement | null;
  const thrVal = document.getElementById('throttle-val');
  thrSlider?.addEventListener('input', () => {
    const pct = Number(thrSlider.value);
    physics.throttle = pct / 100;
    if (thrVal) thrVal.textContent = `${pct}%`;
  });

  const btnRev = document.getElementById('btn-reverser');
  const toggleReverser = () => {
    physics.reverserCmd = !physics.reverserCmd;
    btnRev?.classList.toggle('active', physics.reverserCmd);
    showToast(physics.reverserCmd ? 'Cascade Thrust Reverser DEPLOYED' : 'Thrust Reverser STOWED');
  };
  btnRev?.addEventListener('click', toggleReverser);

  const btnContIgn = document.getElementById('btn-cont-ign');
  const toggleContIgn = () => {
    physics.continuousIgn = !physics.continuousIgn;
    btnContIgn?.classList.toggle('active', physics.continuousIgn);
    showToast(physics.continuousIgn ? 'Continuous 20,000V Plasma Ignition ON' : 'Continuous Ignition OFF');
  };
  btnContIgn?.addEventListener('click', toggleContIgn);

  document.getElementById('btn-test-sparks')?.addEventListener('click', () => {
    physics.triggerTestSparks(3.2);
    showToast('Testing 4x 20,000V Plasma Igniter Arcs');
  });

  document.getElementById('q-slomo')?.addEventListener('click', () => {
    setTimeScale(physics.timeScale < 0.1 ? 1.0 : 0.03);
  });

  // 9. WEBCODECS 8K/144 EXPORT STUDIO MODAL
  const expCfg: ExportConfig = {
    width: 3840,
    height: 2160,
    fps: 60,
    format: 'mp4',
    mbps: 60,
    clip: 'full105',
    burnIn: true,
  };

  const modal = document.getElementById('export-modal-backdrop');
  const progHud = document.getElementById('export-progress-hud');
  const gpuBadge = document.getElementById('gpu-limit-badge');
  if (gpuBadge) gpuBadge.textContent = `GPU MAX: ${pipeline.maxTextureSize}PX`;

  const refreshCodecProbe = async () => {
    const res = await probeWebCodecsSupport(expCfg);
    const el = document.getElementById('exp-codec-verified');
    if (el) {
      el.textContent = res.label;
      el.style.color = res.supported ? '#8ad6b1' : '#f2b866';
    }
  };

  const openExportModal = () => {
    modal?.classList.add('open');
    void refreshCodecProbe();
  };
  document.getElementById('btn-open-export')?.addEventListener('click', openExportModal);
  document.getElementById('btn-open-export-tab')?.addEventListener('click', openExportModal);
  document.getElementById('btn-export-close')?.addEventListener('click', () => modal?.classList.remove('open'));

  document.querySelectorAll('[data-res]').forEach((b) => {
    b.addEventListener('click', () => {
      const [w, h] = (b.getAttribute('data-res') || '3840x2160').split('x').map(Number);
      expCfg.width = w;
      expCfg.height = h;
      const rd = document.getElementById('exp-res-readout');
      if (rd) rd.textContent = `${w} x ${h}`;
      setActiveInGroup('[data-res]', b);
      void refreshCodecProbe();
    });
  });

  document.querySelectorAll('[data-fps]').forEach((b) => {
    b.addEventListener('click', () => {
      expCfg.fps = Number(b.getAttribute('data-fps') || 60);
      const rd = document.getElementById('exp-fps-readout');
      if (rd) rd.textContent = `${expCfg.fps} FPS`;
      setActiveInGroup('[data-fps]', b);
      void refreshCodecProbe();
    });
  });

  document.querySelectorAll('[data-fmt]').forEach((b) => {
    b.addEventListener('click', () => {
      expCfg.format = (b.getAttribute('data-fmt') || 'mp4') as 'mp4' | 'webm';
      setActiveInGroup('[data-fmt]', b);
      void refreshCodecProbe();
    });
  });

  document.querySelectorAll('[data-mbps]').forEach((b) => {
    b.addEventListener('click', () => {
      expCfg.mbps = Number(b.getAttribute('data-mbps') || 60);
      const rd = document.getElementById('exp-bit-readout');
      if (rd) rd.textContent = `${expCfg.mbps} MBPS`;
      setActiveInGroup('[data-mbps]', b);
    });
  });

  document.querySelectorAll('[data-clip]').forEach((b) => {
    b.addEventListener('click', () => {
      expCfg.clip = (b.getAttribute('data-clip') || 'full105') as ExportConfig['clip'];
      setActiveInGroup('[data-clip]', b);
    });
  });

  const chkBurn = document.getElementById('chk-burnin') as HTMLInputElement | null;
  chkBurn?.addEventListener('change', () => {
    expCfg.burnIn = chkBurn.checked;
  });

  document.getElementById('btn-export-png')?.addEventListener('click', () => {
    modal?.classList.remove('open');
    const maxDim = Math.min(pipeline.maxTextureSize, expCfg.width);
    const h = Math.round(maxDim * (expCfg.height / expCfg.width));
    exportHighResPng(maxDim, h, deps.renderExportSourceCanvas, deps.restoreExportViewport);
    showToast(`Saved ${maxDim}x${h} Master PNG`);
  });

  let liveRec: { stop: () => void } | null = null;
  document.getElementById('btn-export-realtime')?.addEventListener('click', () => {
    modal?.classList.remove('open');
    if (liveRec) {
      liveRec.stop();
      liveRec = null;
      return;
    }
    if (!audio.enabled) audio.toggle();
    liveRec = startLiveAudioVideoCapture(pipeline.renderer.domElement, audio.getAudioStream(), () => {
      showToast('Live Real-Time + 8-Layer Audio Video Saved');
    });
    if (liveRec) {
      showToast('Recording Live Canvas + 8-Layer Audio (Click button again to stop)');
    }
  });

  document.getElementById('btn-export-cancel')?.addEventListener('click', () => {
    appState.exportCancelled = true;
  });

  document.getElementById('btn-export-webcodecs')?.addEventListener('click', async () => {
    if (appState.exportActive) return;
    modal?.classList.remove('open');
    progHud?.classList.add('open');
    appState.exportActive = true;
    appState.exportCancelled = false;

    const preview = document.getElementById('exp-preview-canvas') as HTMLCanvasElement;
    const resEl = document.getElementById('exp-prog-res');
    const frEl = document.getElementById('exp-prog-frame');
    const barEl = document.getElementById('exp-prog-bar');
    const cdEl = document.getElementById('exp-prog-codec');
    const mbEl = document.getElementById('exp-prog-mb');
    const spEl = document.getElementById('exp-prog-speed');
    const etaEl = document.getElementById('exp-prog-eta');

    if (resEl) resEl.textContent = `${expCfg.width}x${expCfg.height} @ ${expCfg.fps}FPS`;

    await renderWebCodecsMaster(expCfg, preview, {
      onStatus: (m) => showToast(m),
      onFrameProgress: (f, tot, mb, fps, eta, codec) => {
        if (frEl) frEl.textContent = `Encoding Frame ${f} / ${tot}`;
        if (barEl) barEl.style.width = `${((f / Math.max(1, tot)) * 100).toFixed(1)}%`;
        if (cdEl) cdEl.textContent = `Codec: ${codec}`;
        if (mbEl) mbEl.textContent = `Encoded: ${mb.toFixed(2)} MB`;
        if (spEl) spEl.textContent = `Speed: ${fps.toFixed(1)} fps`;
        if (etaEl) etaEl.textContent = `ETA: ${Math.round(eta)}s`;
      },
      stepSimulationAt: deps.stepFilmFrameForExport,
      renderToSourceCanvas: deps.renderExportSourceCanvas,
      restoreViewport: deps.restoreExportViewport,
      getPhysics: () => physics,
      isCancelled: () => appState.exportCancelled,
    });

    appState.exportActive = false;
    progHud?.classList.remove('open');
  });

  // 10. KEYBOARD SHORTCUTS
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && director.playing) {
      exitFilm();
      return;
    }
    if (k === 'c') toggleFilm();
    else if (k === 'i') toggleContIgn();
    else if (k === 't') toggleFlir();
    else if (k === 'b') toggleBorescope();
    else if (k === 's') setTimeScale(physics.timeScale < 0.1 ? 1.0 : 0.03);
    else if (k === 'v') toggleReverser();
    else if (k === 'h') btnHud?.click();
    else if (k === 'r') deps.resetCameraFit();
    else if (k === ' ') {
      e.preventDefault();
      if (director.playing) {
        const p = director.togglePause();
        updateCinemaHud(director.getShotAt(director.elapsedSec), director.elapsedSec, p);
      } else {
        physics.paused = !physics.paused;
        showToast(physics.paused ? 'Simulation Paused' : 'Simulation Resumed');
      }
    } else if (k === '1') setEngineMode('OFF');
    else if (k === '2') setEngineMode('DRY');
    else if (k === '3') setEngineMode('START');
    else if (k === '4') setEngineMode('COMBUSTION');
  });

  const syncUiFromState = () => {
    syncModeButtons(physics.mode);

    // Throttle & Propulsion Sliders
    if (thrSlider) thrSlider.value = String(Math.round(physics.throttle * 100));
    if (thrVal) thrVal.textContent = `${Math.round(physics.throttle * 100)}%`;

    if (phiSlider) phiSlider.value = String(Math.round(physics.fuelTrimPhi * 100));
    if (phiVal) {
      const tag = physics.fuelTrimPhi < 0.94 ? 'LEAN' : physics.fuelTrimPhi > 1.06 ? 'RICH' : 'STOICH';
      phiVal.textContent = `${physics.fuelTrimPhi.toFixed(2)}x ${tag}`;
    }

    if (altSlider) altSlider.value = String(Math.round(physics.altitudeM));
    if (altVal) altVal.textContent = physics.altitudeM === 0 ? '0 m (SL)' : `${physics.altitudeM} m`;

    if (oatSlider) oatSlider.value = String(Math.round(physics.dT_ISA));
    if (oatVal) {
      oatVal.textContent =
        physics.dT_ISA === 0 ? '0 C (STD)' : `${physics.dT_ISA > 0 ? '+' : ''}${physics.dT_ISA} C`;
    }

    if (machSlider) machSlider.value = String(Math.round(physics.mach0 * 100));
    if (machVal) machVal.textContent = `M ${physics.mach0.toFixed(2)}`;

    if (tsSlider) tsSlider.value = String(Math.round(physics.timeScale * 100));
    if (tsVal) tsVal.textContent = `${physics.timeScale.toFixed(2)}x`;

    // Checkboxes & Toggles
    if (chkFuelSpray) chkFuelSpray.checked = appState.fuelSprayDetail;
    if (chkFuelXray) chkFuelXray.checked = appState.fuelXray;
    if (chkAfterburner) chkAfterburner.checked = physics.afterburnerEnabled;
    if (chkWindmill) chkWindmill.checked = physics.ambientWindmill;
    if (chkDof) chkDof.checked = appState.dofEnabled;
    if (chkVec) chkVec.checked = appState.vectorsEnabled;
    if (chkInsp) chkInsp.checked = appState.inspectorEnabled;

    // CAD Cutaway, Explode & DoF Sliders
    if (cutWSlider) cutWSlider.value = String(Math.round(appState.cutawayWidthDeg));
    if (cutWVal) cutWVal.textContent = `${Math.round(appState.cutawayWidthDeg)} DEG`;
    if (cutRSlider) cutRSlider.value = String(Math.round(appState.cutawayOffsetDeg));
    if (cutRVal) cutRVal.textContent = `${Math.round(appState.cutawayOffsetDeg)} DEG`;
    if (explodeSlider) explodeSlider.value = String(Math.round(appState.explodeTarget * 100));
    if (explodeVal) explodeVal.textContent = `${Math.round(appState.explodeTarget * 100)}%`;
    if (dofFocusSlider) dofFocusSlider.value = String(Math.round(appState.dofFocusDist * 100));
    if (dofFocusVal) dofFocusVal.textContent = `${appState.dofFocusDist.toFixed(1)} m`;
    if (dofApSlider) dofApSlider.value = String(Math.round(appState.dofAperture * 10));
    if (dofApVal) dofApVal.textContent = `f/${appState.dofAperture.toFixed(1)}`;

    // Active View Mode, Studio Theme & Reverser
    applyViewMode(appState.viewMode);
    const themeBtnMap: Record<StudioTheme, string> = {
      obsidian: 'btn-studio-obsidian',
      imax: 'btn-studio-imax',
      pearl: 'btn-studio-pearl',
    };
    setStudio(appState.studioTheme, themeBtnMap[appState.studioTheme]);
    btnRev?.classList.toggle('active', physics.reverserCmd);
    btnContIgn?.classList.toggle('active', physics.continuousIgn);
  };

  syncUiFromState();

  return {
    showToast,
    syncUiFromState,
    updateCinemaHud,
    setCinemaUiMode,
  };
}
