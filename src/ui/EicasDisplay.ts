import type { PlotTab } from '../config/state';
import type { TurbofanPhysicsEngine } from '../physics/TurbofanPhysicsEngine';
import type { TurbofanAudioEngine } from '../audio/TurbofanAudioEngine';

function buildDialTicks(groupId: string): void {
  const g = document.getElementById(groupId);
  if (!g) return;
  g.innerHTML = '';
  const ns = 'http://www.w3.org/2000/svg';
  for (let i = 0; i <= 10; i++) {
    const deg = -128 + (i / 10) * 256;
    const rad = ((deg - 90) * Math.PI) / 180;
    const r0 = i % 2 === 0 ? 25.5 : 27.5;
    const r1 = 31.0;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', (42 + Math.cos(rad) * r0).toFixed(1));
    line.setAttribute('y1', (40 + Math.sin(rad) * r0).toFixed(1));
    line.setAttribute('x2', (42 + Math.cos(rad) * r1).toFixed(1));
    line.setAttribute('y2', (40 + Math.sin(rad) * r1).toFixed(1));
    g.appendChild(line);
  }
}

function setDial(idSuffix: string, value: number, cmdValue: number, minV: number, maxV: number, formatted: string): void {
  const frac = Math.max(0, Math.min(1, (value - minV) / Math.max(1e-5, maxV - minV)));
  const cmdFrac = Math.max(0, Math.min(1, (cmdValue - minV) / Math.max(1e-5, maxV - minV)));
  const deg = -128 + frac * 256;
  const cmdDeg = -128 + cmdFrac * 256;

  const arc = document.getElementById(`arc-${idSuffix}`);
  if (arc) arc.setAttribute('stroke-dashoffset', (146 * (1 - frac)).toFixed(1));

  const needle = document.getElementById(`needle-${idSuffix}`);
  if (needle) needle.setAttribute('transform', `translate(42,40) rotate(${deg.toFixed(1)})`);

  const bug = document.getElementById(`bug-${idSuffix}`);
  if (bug) bug.setAttribute('transform', `translate(42,40) rotate(${cmdDeg.toFixed(1)})`);

  const txt = document.getElementById(`val-${idSuffix}`);
  if (txt) txt.textContent = formatted;
}

export class EicasDisplay {
  private plotCanvas: HTMLCanvasElement | null;
  private plotCtx: CanvasRenderingContext2D | null;
  private lastPlotTime = 0;

  constructor() {
    buildDialTicks('ticks-n1');
    buildDialTicks('ticks-n2');
    buildDialTicks('ticks-egt');
    this.plotCanvas = document.getElementById('plot-canvas') as HTMLCanvasElement | null;
    this.plotCtx = this.plotCanvas ? this.plotCanvas.getContext('2d') : null;
  }

  public update(physics: TurbofanPhysicsEngine, audio: TurbofanAudioEngine, plotTab: PlotTab, nowMs: number): void {
    // Top Command Bar Annunciator & LED
    const annun = document.getElementById('eicas-annun');
    if (annun) {
      annun.textContent = physics.annunText;
      annun.className = `eicas-annun${physics.annunSeverity === 'normal' ? '' : ` ${physics.annunSeverity}`}`;
    }
    const led = document.getElementById('status-dot');
    if (led) {
      led.className =
        physics.annunSeverity === 'warning'
          ? 'status-led warn'
          : physics.combIntensity > 0.1
            ? 'status-led hot'
            : 'status-led';
    }

    const regimeEl = document.getElementById('hud-regime');
    if (regimeEl) regimeEl.textContent = physics.regimeLabel;

    // 3 Primary Boeing 787 SVG Aviation Dials
    setDial('n1', physics.n1Pct, physics.n1Cmd, 0, 110, physics.n1Pct.toFixed(1));
    setDial('n2', physics.n2Pct, physics.n2Cmd, 0, 110, physics.n2Pct.toFixed(1));
    const egtDisplay =
      physics.egtAsymmetryC > 1
        ? `${Math.round(physics.egtC)}±${Math.round(physics.egtAsymmetryC * 0.5)}`
        : `${Math.round(physics.egtC)}`;
    setDial('egt', physics.egtC, physics.egtC, 0, 1150, egtDisplay);

    // Secondary EICAS 10-Cell Matrix
    const setTxt = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setTxt('val-thrust', physics.thrustKN.toFixed(1));
    setTxt('val-epr', physics.epr.toFixed(2));
    setTxt('val-opr', physics.opr.toFixed(1));
    setTxt('val-ff', physics.fuelFlowKgS.toFixed(2));
    setTxt('val-tsfc', `S2 ${Math.round(physics.secondaryFuelFrac * 100)}%`);
    setTxt('val-etath', Math.round(physics.etaThermal).toString());
    setTxt('val-etap', Math.round(physics.etaProp).toString());
    setTxt('val-vsv', physics.vsvDeg.toFixed(1));
    setTxt('val-vbv', `${Math.round(physics.vbvPct)}%`);
    setTxt('val-acc', `${Math.round(physics.accPct)}%`);
    setTxt('val-a8', `${Math.round(physics.a8Pct)}%`);
    setTxt('val-oilp', Math.round(physics.oilPsi).toString());
    setTxt('val-oilt', `${Math.round(physics.oilTempC)}C`);
    setTxt('val-vib', physics.evmuVib.toFixed(2));
    setTxt('val-dn', `${physics.dnValueM.toFixed(2)}M`);
    setTxt('val-sm', `${Math.round(physics.surgeMarginPct)}%`);
    setTxt('val-m8', physics.m8.toFixed(2));
    setTxt('val-t4', `${Math.round(physics.tetC)}C`);
    setTxt('val-v8', Math.round(physics.v8).toString());

    // Throttle oscilloscope redraw to ~20 Hz for crisp CPU budget
    if (nowMs - this.lastPlotTime > 48) {
      this.lastPlotTime = nowMs;
      this.drawOscilloscope(physics, audio, plotTab);
    }
  }

  private drawOscilloscope(physics: TurbofanPhysicsEngine, audio: TurbofanAudioEngine, tab: PlotTab): void {
    const canvas = this.plotCanvas;
    const ctx = this.plotCtx;
    if (!canvas || !ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070a0f';
    ctx.fillRect(0, 0, w, h);

    // Engineering grid
    ctx.strokeStyle = 'rgba(130, 150, 180, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 44; x < w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 12);
      ctx.lineTo(x, h - 22);
      ctx.stroke();
    }
    for (let y = 24; y < h - 20; y += 36) {
      ctx.beginPath();
      ctx.moveTo(38, y);
      ctx.lineTo(w - 12, y);
      ctx.stroke();
    }

    if (tab === 'ts') {
      // 10-Station Brayton Temperature-Entropy (T-s) Cycle Diagram
      const pts = physics.stations;
      if (pts.length < 2) return;
      const minS = -80;
      const maxS = 1450;
      const minT = 200;
      const maxT = 2300;
      const mapX = (s: number) => 42 + ((s - minS) / (maxS - minS)) * (w - 58);
      const mapY = (t: number) => h - 24 - ((t - minT) / (maxT - minT)) * (h - 42);

      ctx.strokeStyle = '#68a8e6';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = mapX(pts[i].s_JkgK);
        const py = mapY(pts[i].T_K);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.font = '600 13px "JetBrains Mono", monospace';
      for (let i = 0; i < pts.length; i++) {
        const px = mapX(pts[i].s_JkgK);
        const py = mapY(pts[i].T_K);
        ctx.fillStyle = pts[i].station === '4' ? '#ff9d3b' : '#edf0f4';
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fill();
        if (i === 0 || i === 3 || i === 4 || i === 7) {
          ctx.fillStyle = '#9aa4b2';
          ctx.fillText(`S${pts[i].station}`, Math.min(w - 36, px + 6), Math.max(16, py - 6));
        }
      }
      ctx.fillStyle = '#7e8999';
      ctx.fillText('T (K) vs ENTROPY s (J/kg-K)', 44, h - 6);
    } else if (tab === 'map') {
      // HPC Compressor Operating Map + Surge Line
      const mapX = (f: number) => 42 + Math.max(0, Math.min(1.2, f)) / 1.2 * (w - 58);
      const mapY = (pr: number) => h - 24 - Math.max(0, Math.min(50, pr)) / 50 * (h - 42);

      // Surge Boundary Line
      ctx.strokeStyle = '#d94848';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(mapX(0.1), mapY(6));
      ctx.quadraticCurveTo(mapX(0.55), mapY(34), mapX(1.05), mapY(48));
      ctx.stroke();
      ctx.setLineDash([]);

      // Operating Trail
      ctx.strokeStyle = '#6cc29b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const tr = physics.compMapTrail;
      for (let i = 0; i < tr.length; i++) {
        const px = mapX(tr[i].flow);
        const py = mapY(tr[i].pr);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      if (tr.length > 0) {
        const cur = tr[tr.length - 1];
        ctx.fillStyle = physics.surgeIntensity > 0.1 ? '#ff5444' : '#f2c36b';
        ctx.beginPath();
        ctx.arc(mapX(cur.flow), mapY(cur.pr), 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#7e8999';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText('OPR vs CORR FLOW (SURGE LINE RED)', 44, h - 6);
    } else if (tab === 'thrust') {
      // Part 20 Station Axial Force Bar Chart (kN)
      const f = physics.axialForces;
      const bars = [
        { lbl: 'FAN', val: f.fanKN, col: '#4cc9ff' },
        { lbl: 'LPC', val: f.lpcKN, col: '#62d9b8' },
        { lbl: 'HPC', val: f.hpcKN, col: '#8ce884' },
        { lbl: 'CMB', val: f.combustorKN, col: '#ffa438' },
        { lbl: 'HPT', val: f.hptKN, col: '#ff5444' },
        { lbl: 'LPT', val: f.lptKN, col: '#e64a66' },
        { lbl: 'NOZ', val: f.nozzleKN, col: '#ffcc44' },
      ];
      const zeroY = h * 0.56;
      ctx.strokeStyle = 'rgba(220,230,245,0.32)';
      ctx.beginPath();
      ctx.moveTo(36, zeroY);
      ctx.lineTo(w - 10, zeroY);
      ctx.stroke();

      const slotW = (w - 56) / bars.length;
      ctx.font = '600 12px "JetBrains Mono", monospace';
      for (let i = 0; i < bars.length; i++) {
        const bx = 42 + i * slotW + 6;
        const bw = slotW - 14;
        const bh = Math.max(-74, Math.min(92, (bars[i].val / 280) * 86));
        ctx.fillStyle = bars[i].col;
        if (bh >= 0) ctx.fillRect(bx, zeroY - bh, bw, bh);
        else ctx.fillRect(bx, zeroY, bw, -bh);
        ctx.fillStyle = '#9aa4b2';
        ctx.fillText(bars[i].lbl, bx + 4, h - 6);
      }
    } else {
      // Acoustic Live FFT Spectrum (or deterministic physics-synthesized preview when audio muted)
      const bins = audio.getFftBins();
      const count = 48;
      const bw = (w - 56) / count;
      for (let i = 0; i < count; i++) {
        let v = audio.enabled ? bins[i] / 255 : 0;
        if (!audio.enabled) {
          // Synthesize representative acoustic spectral curve from live N1/N2/Afterburner state
          const fNorm = i / count;
          const fanPeak = Math.exp(-Math.pow((fNorm - 0.14 * (physics.n1Pct / 100) - 0.04) / 0.06, 2)) * (physics.n1Pct / 100);
          const hpcPeak = Math.exp(-Math.pow((fNorm - 0.55 * (physics.n2Pct / 100) - 0.18) / 0.08, 2)) * (physics.n2Pct / 100) * 0.6;
          const jetLow = Math.exp(-fNorm * 3.8) * (physics.combIntensity * 0.65 + physics.afterburnerAmt * 0.55);
          v = Math.min(1, fanPeak * 0.72 + hpcPeak + jetLow * 0.85);
        }
        const barH = Math.max(2, v * (h - 44));
        ctx.fillStyle = i < 12 ? '#ffa438' : i < 28 ? '#68a8e6' : '#6cc29b';
        ctx.fillRect(42 + i * bw, h - 24 - barH, Math.max(2, bw - 2), barH);
      }
      ctx.fillStyle = '#7e8999';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(audio.enabled ? 'LIVE WEB-AUDIO 8-LAYER FFT' : 'SPECTRUM PREVIEW (UNMUTE AUDIO FOR LIVE FFT)', 44, h - 6);
    }
  }
}
