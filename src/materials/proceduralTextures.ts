import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
  aniso = 8,
  clampT = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * V11 Golden-Master 3x3 Sobel Tangent-Space RGB Normal Map Converter.
 */
export function createSobelNormalMap(
  heightCanvas: HTMLCanvasElement,
  strength = 2.0,
  repeatX = 1,
  repeatY = 1,
  aniso = 8,
  clampT = false,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = createCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const xx = ((x % w) + w) % w;
    const yy = ((y % h) + h) % h;
    return src[(yy * w + xx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2.0 * r + br - (tl + 2.0 * l + bl);
      const dY = bl + 2.0 * b + br - (tl + 2.0 * t + tr);
      const nx = -dX * strength;
      const ny = -dY * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return finalizeTex(outCanvas, repeatX, repeatY, false, aniso, clampT);
}

/**
 * Adds subtle baked vertex crevice ambient occlusion to a BufferGeometry based on radial proximity.
 */
export function applyRadialCavityAO(
  geo: THREE.BufferGeometry,
  innerR: number,
  outerR: number,
  minAO = 0.66,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (!pos) return geo;
  const colors = new Float32Array(pos.count * 3);
  const span = Math.max(0.001, outerR - innerR);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(y, z);
    const t = Math.max(0, Math.min(1, (r - innerR) / span));
    const ao = minAO + (1 - minAO) * Math.pow(t, 0.55);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export interface ProceduralTexturePack {
  brushedAlbedo: THREE.CanvasTexture;
  brushedNormal: THREE.CanvasTexture;
  brushedRough: THREE.CanvasTexture;
  brushedAlAlbedo: THREE.CanvasTexture;
  brushedAlNormal: THREE.CanvasTexture;
  brushedAlRough: THREE.CanvasTexture;
  inconelAlbedo: THREE.CanvasTexture;
  inconelNormal: THREE.CanvasTexture;
  inconelRough: THREE.CanvasTexture;
  filmCooledAlbedo: THREE.CanvasTexture;
  filmCooledNormal: THREE.CanvasTexture;
  fanBladeAlbedo: THREE.CanvasTexture;
  fanBladeMetalness: THREE.CanvasTexture;
  fanBladeRoughness: THREE.CanvasTexture;
  fanBladeNormal: THREE.CanvasTexture;
  carbonTwillAlbedo: THREE.CanvasTexture;
  carbonTwillNormal: THREE.CanvasTexture;
  flameLinerTbcAlbedo: THREE.CanvasTexture;
  flameLinerTbcNormal: THREE.CanvasTexture;
  flameLinerOuterAlbedo: THREE.CanvasTexture;
  flameLinerOuterNormal: THREE.CanvasTexture;
  acousticHoneycombAlbedo: THREE.CanvasTexture;
  acousticHoneycombNormal: THREE.CanvasTexture;
  dimpledBlanketAlbedo: THREE.CanvasTexture;
  dimpledBlanketNormal: THREE.CanvasTexture;
  braidedSteelAlbedo: THREE.CanvasTexture;
  braidedSteelNormal: THREE.CanvasTexture;
  castGrainNormal: THREE.CanvasTexture;
  castGrainRough: THREE.CanvasTexture;
  nacellePanelAlbedo: THREE.CanvasTexture;
  nacellePanelNormal: THREE.CanvasTexture;
  nacellePanelRough: THREE.CanvasTexture;
  nacellePanelMetal: THREE.CanvasTexture;
  spinnerSpiralAlbedo: THREE.CanvasTexture;
  dataPlateAlbedo: THREE.CanvasTexture;
  exciterStencilAlbedo: THREE.CanvasTexture;
  softParticleTex: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Deterministic PRNG so procedural aerospace textures look identical across reloads.
 */
function createSeededRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * V11 Golden-Master Procedural PBR Texture Pack:
 * Ports EVERY texture factory verbatim from STF-477 V11 TITAN Edition including the unified
 * single-mesh 1024x1024 Carbon-Twill + Brushed Titanium Leading-Edge Fan Blade maps.
 */
export function createProceduralTexturePack(aniso = 8, texScale = 1): ProceduralTexturePack {
  const allTex: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTex.push(t);
    return t;
  };
  const sc = (n: number) => Math.max(64, Math.round(n * texScale));
  const mkCanvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const [c, ctx] = createCanvas(sc(w), sc(h));
    if (texScale !== 1) ctx.scale(texScale, texScale);
    return [c, ctx];
  };

  // 1. V11 Brushed Metal Maps (Titanium #8f98a6 + Machined Aluminum #bfc7d1)
  const buildBrushedMetal = (baseHex: string, streakContrast: number, seed: number) => {
    const rand = createSeededRand(seed);
    const size = 1024;
    const [cA, ctxA] = mkCanvas(size, size);
    const [cR, ctxR] = mkCanvas(size, size);
    const [cH, ctxH] = mkCanvas(size, size);
    ctxA.fillStyle = baseHex;
    ctxA.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#5c5c5c';
    ctxR.fillRect(0, 0, size, size);
    ctxH.fillStyle = '#808080';
    ctxH.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const delta = Math.round((rand() - 0.5) * streakContrast);
      const alpha = 0.06 + rand() * 0.12;
      ctxA.fillStyle = delta > 0 ? `rgba(255,255,255,${alpha * 0.5})` : `rgba(0,0,0,${alpha * 0.6})`;
      ctxA.fillRect(0, y, size, 1 + (rand() > 0.72 ? 1 : 0));
      const rv = clampVal(Math.round(90 + delta * 2), 38, 175);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.fillRect(0, y, size, 2);
      const hv = clampVal(Math.round(128 + delta * 2.1), 78, 182);
      ctxH.fillStyle = `rgb(${hv},${hv},${hv})`;
      ctxH.fillRect(0, y, size, 2);
    }

    return {
      map: track(finalizeTex(cA, 3, 3, true, aniso)),
      roughnessMap: track(finalizeTex(cR, 3, 3, false, aniso)),
      normalMap: track(createSobelNormalMap(cH, 1.4, 3, 3, aniso)),
    };
  };

  const brushedTi = buildBrushedMetal('#8f98a6', 20, 1011);
  const brushedAl = buildBrushedMetal('#bfc7d1', 16, 2022);

  // 2. V11 Heat-Tempered Inconel Maps (Real Straw/Copper/Indigo Oxide Bands + Weld Seams)
  const buildHeatInconel = () => {
    const rand = createSeededRand(3033);
    const w = 512;
    const h = 512;
    const [cA, ctxA] = mkCanvas(w, h);
    const [cR, ctxR] = mkCanvas(w, h);
    const [cH, ctxH] = mkCanvas(w, h);

    const g = ctxA.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#5a606c');
    g.addColorStop(0.24, '#7a6d58');
    g.addColorStop(0.48, '#7e6050');
    g.addColorStop(0.68, '#585c76');
    g.addColorStop(0.86, '#6b625a');
    g.addColorStop(1.0, '#525862');
    ctxA.fillStyle = g;
    ctxA.fillRect(0, 0, w, h);

    ctxR.fillStyle = '#626262';
    ctxR.fillRect(0, 0, w, h);
    ctxH.fillStyle = '#808080';
    ctxH.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y += 2) {
      const d = (rand() - 0.5) * 18;
      ctxA.fillStyle = d > 0 ? 'rgba(255,248,235,0.06)' : 'rgba(10,12,18,0.07)';
      ctxA.fillRect(0, y, w, 1);
      const rv = clampVal(Math.round(94 + d * 1.8), 52, 152);
      ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctxR.fillRect(0, y, w, 2);
      const hv = clampVal(Math.round(128 + d * 1.6), 92, 166);
      ctxH.fillStyle = `rgb(${hv},${hv},${hv})`;
      ctxH.fillRect(0, y, w, 2);
    }
    for (const vf of [0.24, 0.52, 0.78]) {
      const wy = Math.round(vf * h);
      ctxA.fillStyle = 'rgba(116, 98, 138, 0.24)';
      ctxA.fillRect(0, wy - 6, w, 12);
      ctxH.fillStyle = '#a4a4a4';
      ctxH.fillRect(0, wy - 2, w, 4);
    }

    return {
      map: track(finalizeTex(cA, 1, 1, true, aniso, true)),
      roughnessMap: track(finalizeTex(cR, 1, 1, false, aniso, true)),
      normalMap: track(createSobelNormalMap(cH, 1.8, 1, 1, aniso, true)),
    };
  };
  const heatInc = buildHeatInconel();

  // 3. V11 Film-Cooled Single-Crystal CMSX-4 HPT Blade Maps
  const [fcC, fcCtx] = mkCanvas(512, 512);
  const [fcH, fcHCtx] = mkCanvas(512, 512);
  const fcG = fcCtx.createLinearGradient(0, 0, 0, 512);
  fcG.addColorStop(0.0, '#726a62');
  fcG.addColorStop(0.5, '#948b80');
  fcG.addColorStop(1.0, '#7e766e');
  fcCtx.fillStyle = fcG;
  fcCtx.fillRect(0, 0, 512, 512);
  fcHCtx.fillStyle = '#909090';
  fcHCtx.fillRect(0, 0, 512, 512);
  for (const uf of [0.03, 0.06, 0.09, 0.22, 0.34, 0.45, 0.91, 0.95]) {
    const cx = uf * 512;
    for (let r = 0; r < 26; r++) {
      const cy = (0.06 + (r / 25) * 0.88) * 512;
      fcCtx.fillStyle = '#14110f';
      fcCtx.beginPath();
      fcCtx.ellipse(cx, cy, 2.8, 1.9, 0.2, 0, Math.PI * 2);
      fcCtx.fill();
      fcHCtx.fillStyle = '#121212';
      fcHCtx.beginPath();
      fcHCtx.ellipse(cx, cy, 3.2, 2.2, 0.2, 0, Math.PI * 2);
      fcHCtx.fill();
    }
  }
  const filmCooledAlbedo = track(finalizeTex(fcC, 1, 1, true, aniso));
  const filmCooledNormal = track(createSobelNormalMap(fcH, 2.6, 1, 1, aniso));

  // 4. V11 UNIFIED SINGLE-MESH FAN BLADE MAPS (1024x1024):
  //    2x2 Twill Carbon-Fiber Body (#2e3746 / #191f2a) + Flush Brushed Ti-6Al-4V Leading Edge
  //    baked directly into UV bands u in [0, 0.115] AND u in [0.885, 1.0]! ZERO peeling seams!
  const buildUnifiedFanBladeMaps = () => {
    const w = 1024;
    const h = 1024;
    const [cA, ctxA] = mkCanvas(w, h);
    const [cM, ctxM] = mkCanvas(w, h);
    const [cR, ctxR] = mkCanvas(w, h);
    const [cH, ctxH] = mkCanvas(w, h);

    ctxA.fillStyle = '#1f2632';
    ctxA.fillRect(0, 0, w, h);
    ctxM.fillStyle = '#343434';
    ctxM.fillRect(0, 0, w, h);
    ctxR.fillStyle = '#5a5a5a';
    ctxR.fillRect(0, 0, w, h);
    ctxH.fillStyle = '#808080';
    ctxH.fillRect(0, 0, w, h);

    // 2x2 twill carbon-fiber weave across the main blade body
    const step = 8;
    for (let y = 0; y < h; y += step) {
      const row = y / step;
      for (let x = 0; x < w; x += step) {
        const col = x / step;
        const twill = ((col + row) % 4) < 2;
        ctxA.fillStyle = twill ? '#2e3746' : '#191f2a';
        ctxA.fillRect(x, y, step - 1, step - 1);
        ctxH.fillStyle = twill ? '#a4a4a4' : '#626262';
        ctxH.fillRect(x, y, step - 1, step - 1);
      }
    }

    // Gleaming brushed Ti-6Al-4V leading-edge bird-strike sheath wrapped flush around u=0 & u=1
    const leW = Math.round(w * 0.115);
    const rand = createSeededRand(4044);
    const drawTiBand = (x0: number, bw: number, flipGrad: boolean) => {
      const g = ctxA.createLinearGradient(flipGrad ? x0 + bw : x0, 0, flipGrad ? x0 : x0 + bw, 0);
      g.addColorStop(0.0, '#d6dee8');
      g.addColorStop(0.5, '#b8c2ce');
      g.addColorStop(0.92, '#929ca8');
      g.addColorStop(1.0, '#727c88');
      ctxA.fillStyle = g;
      ctxA.fillRect(x0, 0, bw, h);
      ctxM.fillStyle = '#f0f0f0';
      ctxM.fillRect(x0, 0, bw, h);
      ctxR.fillStyle = '#323232';
      ctxR.fillRect(x0, 0, bw, h);
      ctxH.fillStyle = '#929292';
      ctxH.fillRect(x0, 0, bw, h);

      // Subtle chordwise brushed titanium micro-grain + crisp diffusion-bond seam line
      for (let y = 0; y < h; y += 3) {
        const d = rand() - 0.5;
        ctxA.fillStyle = d > 0 ? 'rgba(255,255,255,0.07)' : 'rgba(10,14,20,0.06)';
        ctxA.fillRect(x0, y, bw, 1.5);
      }
      const seamX = flipGrad ? x0 : x0 + bw - 3;
      ctxH.fillStyle = '#4c4c4c';
      ctxH.fillRect(seamX, 0, 3, h);
    };

    drawTiBand(0, leW, false);
    drawTiBand(w - leW, leW, true);

    return {
      map: track(finalizeTex(cA, 1, 1, true, aniso, true)),
      metalnessMap: track(finalizeTex(cM, 1, 1, false, aniso, true)),
      roughnessMap: track(finalizeTex(cR, 1, 1, false, aniso, true)),
      normalMap: track(createSobelNormalMap(cH, 1.8, 1, 1, aniso, true)),
    };
  };
  const fanMaps = buildUnifiedFanBladeMaps();

  // Standalone 2x2 twill CFRP (for composite shrouds/strakes if needed)
  const [cfC, cfCtx] = mkCanvas(256, 256);
  const [cfH, cfHCtx] = mkCanvas(256, 256);
  cfCtx.fillStyle = '#1f2632';
  cfCtx.fillRect(0, 0, 256, 256);
  cfHCtx.fillStyle = '#808080';
  cfHCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      const twill = ((x / 8 + y / 8) % 4) < 2;
      cfCtx.fillStyle = twill ? '#2e3746' : '#191f2a';
      cfCtx.fillRect(x, y, 7, 7);
      cfHCtx.fillStyle = twill ? '#a0a0a0' : '#646464';
      cfHCtx.fillRect(x, y, 7, 7);
    }
  }
  const carbonTwillAlbedo = track(finalizeTex(cfC, 6, 4, true, aniso));
  const carbonTwillNormal = track(createSobelNormalMap(cfH, 2.0, 6, 4, aniso));

  // 5. V11 Stepped 5-Louver Combustor Flame Liner Maps (Outer Inconel + Inner Cream YSZ TBC)
  const buildFlameLiner = (isInnerTBC: boolean) => {
    const w = 1024;
    const h = 512;
    const [cA, ctxA] = mkCanvas(w, h);
    const [cH, ctxH] = mkCanvas(w, h);
    ctxA.fillStyle = isInnerTBC ? '#c8c0b4' : '#675f58';
    ctxA.fillRect(0, 0, w, h);
    ctxH.fillStyle = '#888888';
    ctxH.fillRect(0, 0, w, h);

    for (let band = 0; band < 5; band++) {
      const y0 = Math.round((band / 5) * h);
      const bh = Math.round(h / 5);
      const g = ctxA.createLinearGradient(0, y0, 0, y0 + bh);
      if (isInnerTBC) {
        g.addColorStop(0, '#aba296');
        g.addColorStop(0.25, '#d4ccc1');
        g.addColorStop(1, '#968d80');
      } else {
        g.addColorStop(0, '#463f39');
        g.addColorStop(0.25, '#72685f');
        g.addColorStop(1, '#38322d');
      }
      ctxA.fillStyle = g;
      ctxA.fillRect(0, y0, w, bh);
      ctxH.fillStyle = '#323232';
      ctxH.fillRect(0, y0, w, 6);

      ctxA.fillStyle = '#14100d';
      ctxH.fillStyle = '#141414';
      for (let k = 0; k < 72; k++) {
        const cx = (k + 0.5) * (w / 72);
        ctxA.beginPath();
        ctxA.arc(cx, y0 + 20, 3.0, 0, Math.PI * 2);
        ctxA.fill();
        ctxH.beginPath();
        ctxH.arc(cx, y0 + 20, 3.2, 0, Math.PI * 2);
        ctxH.fill();
      }
      if (band >= 1 && band <= 3) {
        for (let k = 0; k < 24; k++) {
          const cx = (k + 0.5) * (w / 24);
          const r = band === 2 ? 9.5 : 7.0;
          ctxA.fillStyle = '#0d0907';
          ctxA.beginPath();
          ctxA.arc(cx, y0 + bh * 0.58, r, 0, Math.PI * 2);
          ctxA.fill();
          ctxH.fillStyle = '#080808';
          ctxH.beginPath();
          ctxH.arc(cx, y0 + bh * 0.58, r, 0, Math.PI * 2);
          ctxH.fill();
        }
      }
    }

    return {
      map: track(finalizeTex(cA, 2, 1, true, aniso, true)),
      normalMap: track(createSobelNormalMap(cH, 2.2, 2, 1, aniso, true)),
    };
  };
  const flameInnerTBC = buildFlameLiner(true);
  const flameOuter = buildFlameLiner(false);

  // 6. V11 Perforated Acoustic Honeycomb Liner Maps
  const [hcC, hcCtx] = mkCanvas(512, 512);
  const [hcH, hcHCtx] = mkCanvas(512, 512);
  hcCtx.fillStyle = '#3e4755';
  hcCtx.fillRect(0, 0, 512, 512);
  hcHCtx.fillStyle = '#909090';
  hcHCtx.fillRect(0, 0, 512, 512);
  for (let y = 6; y < 512; y += 12) {
    for (let x = 6; x < 512; x += 12) {
      const ox = x + ((y / 12) % 2) * 6;
      hcCtx.fillStyle = '#141820';
      hcCtx.beginPath();
      hcCtx.arc(ox, y, 2.8, 0, Math.PI * 2);
      hcCtx.fill();
      hcHCtx.fillStyle = '#181818';
      hcHCtx.beginPath();
      hcHCtx.arc(ox, y, 3.0, 0, Math.PI * 2);
      hcHCtx.fill();
    }
  }
  const acousticHoneycombAlbedo = track(finalizeTex(hcC, 12, 3, true, aniso));
  const acousticHoneycombNormal = track(createSobelNormalMap(hcH, 2.4, 12, 3, aniso));

  // 7. V11 Dimpled Inconel Thermal Blanket Maps
  const [dbC, dbCtx] = mkCanvas(512, 512);
  const [dbH, dbHCtx] = mkCanvas(512, 512);
  dbCtx.fillStyle = '#858b94';
  dbCtx.fillRect(0, 0, 512, 512);
  dbHCtx.fillStyle = '#808080';
  dbHCtx.fillRect(0, 0, 512, 512);
  for (let y = 12; y < 512; y += 24) {
    for (let x = 12; x < 512; x += 24) {
      const ox = x + ((y / 24) % 2) * 12;
      dbCtx.strokeStyle = 'rgba(255,255,255,0.22)';
      dbCtx.lineWidth = 2;
      dbCtx.beginPath();
      dbCtx.arc(ox, y, 7.5, 0, Math.PI * 2);
      dbCtx.stroke();
      dbHCtx.fillStyle = '#c8c8c8';
      dbHCtx.beginPath();
      dbHCtx.arc(ox, y, 7.5, 0, Math.PI * 2);
      dbHCtx.fill();
      dbHCtx.fillStyle = '#484848';
      dbHCtx.beginPath();
      dbHCtx.arc(ox + 2, y + 2, 4.5, 0, Math.PI * 2);
      dbHCtx.fill();
    }
  }
  const dimpledBlanketAlbedo = track(finalizeTex(dbC, 5, 2, true, aniso));
  const dimpledBlanketNormal = track(createSobelNormalMap(dbH, 2.4, 5, 2, aniso));

  // 8. V11 Braided Stainless Steel Flex Hose Maps
  const [brsC, brsCtx] = mkCanvas(256, 256);
  const [brsH, brsHCtx] = mkCanvas(256, 256);
  brsCtx.fillStyle = '#6f7782';
  brsCtx.fillRect(0, 0, 256, 256);
  brsHCtx.fillStyle = '#707070';
  brsHCtx.fillRect(0, 0, 256, 256);
  for (let i = -256; i < 512; i += 14) {
    brsCtx.strokeStyle = '#b4bcc8';
    brsCtx.lineWidth = 4;
    brsCtx.beginPath();
    brsCtx.moveTo(i, 0);
    brsCtx.lineTo(i + 256, 256);
    brsCtx.stroke();
    brsCtx.strokeStyle = '#474e58';
    brsCtx.beginPath();
    brsCtx.moveTo(i + 7, 0);
    brsCtx.lineTo(i + 7 - 256, 256);
    brsCtx.stroke();

    brsHCtx.strokeStyle = '#c8c8c8';
    brsHCtx.lineWidth = 4;
    brsHCtx.beginPath();
    brsHCtx.moveTo(i, 0);
    brsHCtx.lineTo(i + 256, 256);
    brsHCtx.stroke();
    brsHCtx.strokeStyle = '#404040';
    brsHCtx.beginPath();
    brsHCtx.moveTo(i + 7, 0);
    brsHCtx.lineTo(i + 7 - 256, 256);
    brsHCtx.stroke();
  }
  const braidedSteelAlbedo = track(finalizeTex(brsC, 12, 2, true, aniso));
  const braidedSteelNormal = track(createSobelNormalMap(brsH, 2.2, 12, 2, aniso));

  // 9. V11 Cast Grain Normal + Roughness Maps (512x512)
  const castRand = createSeededRand(5055);
  const [cgH, cgHCtx] = mkCanvas(512, 512);
  const [cgR, cgRCtx] = mkCanvas(512, 512);
  const imgH = cgHCtx.createImageData(cgH.width, cgH.height);
  const imgR = cgRCtx.createImageData(cgR.width, cgR.height);
  const pxCount = cgH.width * cgH.height;
  for (let i = 0; i < pxCount; i++) {
    const n = castRand();
    const b = Math.floor(104 + n * 48);
    const r = Math.floor(124 + n * 40);
    const idx = i * 4;
    imgH.data[idx] = imgH.data[idx + 1] = imgH.data[idx + 2] = b;
    imgH.data[idx + 3] = 255;
    imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = r;
    imgR.data[idx + 3] = 255;
  }
  cgHCtx.putImageData(imgH, 0, 0);
  cgRCtx.putImageData(imgR, 0, 0);
  const castGrainNormal = track(createSobelNormalMap(cgH, 1.5, 4, 4, aniso));
  const castGrainRough = track(finalizeTex(cgR, 4, 4, false, aniso));

  // 10. V11 Nacelle Skin Maps (2048x1024 scaled cleanly, double rivet rows + DANGER JET INTAKE placards)
  const nw = 2048;
  const nh = 1024;
  const [nacA, nacACtx] = mkCanvas(nw, nh);
  const [nacH, nacHCtx] = mkCanvas(nw, nh);
  const [nacR, nacRCtx] = mkCanvas(nw, nh);
  const [nacM, nacMCtx] = mkCanvas(nw, nh);
  const nGrad = nacACtx.createLinearGradient(0, 0, 0, nh);
  nGrad.addColorStop(0.0, '#dce2ea');
  nGrad.addColorStop(0.75, '#cfd6df');
  nGrad.addColorStop(1.0, '#bfc8d4');
  nacACtx.fillStyle = nGrad;
  nacACtx.fillRect(0, 0, nw, nh);
  nacHCtx.fillStyle = '#808080';
  nacHCtx.fillRect(0, 0, nw, nh);
  nacRCtx.fillStyle = '#525252';
  nacRCtx.fillRect(0, 0, nw, nh);
  nacMCtx.fillStyle = '#606060';
  nacMCtx.fillRect(0, 0, nw, nh);
  for (const vf of [0.06, 0.24, 0.52, 0.78, 0.92]) {
    const y = Math.round(vf * nh);
    nacACtx.fillStyle = 'rgba(28, 36, 48, 0.44)';
    nacACtx.fillRect(0, y, nw, 3);
    nacHCtx.fillStyle = '#282828';
    nacHCtx.fillRect(0, y, nw, 3);
    for (let x = 14; x < nw; x += 24) {
      nacACtx.fillStyle = 'rgba(48, 60, 78, 0.48)';
      nacACtx.beginPath();
      nacACtx.arc(x, y - 9, 2.2, 0, Math.PI * 2);
      nacACtx.fill();
      nacACtx.beginPath();
      nacACtx.arc(x, y + 11, 2.2, 0, Math.PI * 2);
      nacACtx.fill();
      nacHCtx.fillStyle = '#404040';
      nacHCtx.beginPath();
      nacHCtx.arc(x, y - 9, 2.6, 0, Math.PI * 2);
      nacHCtx.fill();
      nacHCtx.beginPath();
      nacHCtx.arc(x, y + 11, 2.6, 0, Math.PI * 2);
      nacHCtx.fill();
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = Math.round((i / 8) * nw);
    nacACtx.fillStyle = 'rgba(28, 36, 48, 0.36)';
    nacACtx.fillRect(x, 0, 2, nh);
    nacHCtx.fillStyle = '#323232';
    nacHCtx.fillRect(x, 0, 2, nh);
  }
  const drawWarn = (x: number, y: number, text: string) => {
    nacACtx.fillStyle = '#9f1d1d';
    nacACtx.fillRect(x, y, 224, 42);
    nacACtx.strokeStyle = '#d49b35';
    nacACtx.lineWidth = 3;
    nacACtx.strokeRect(x + 3, y + 3, 218, 36);
    nacACtx.fillStyle = '#ffffff';
    nacACtx.font = 'bold 17px "JetBrains Mono", monospace';
    nacACtx.textAlign = 'center';
    nacACtx.textBaseline = 'middle';
    nacACtx.fillText(text, x + 112, y + 21);
  };
  drawWarn(240, 140, 'DANGER JET INTAKE');
  drawWarn(1260, 140, 'DANGER JET INTAKE');
  nacACtx.textAlign = 'left';
  nacACtx.fillStyle = '#9f1d1d';
  nacACtx.font = 'bold 15px "JetBrains Mono", monospace';
  nacACtx.fillText('OIL SERVICING', 428, 424);
  nacACtx.fillText('NO STEP  //  HOIST POINT', 760, 490);
  const nacellePanelAlbedo = track(finalizeTex(nacA, 1, 1, true, aniso, true));
  const nacellePanelNormal = track(createSobelNormalMap(nacH, 2.0, 1, 1, aniso, true));
  const nacellePanelRough = track(finalizeTex(nacR, 1, 1, false, aniso, true));
  const nacellePanelMetal = track(finalizeTex(nacM, 1, 1, false, aniso, true));

  // 11. V11 Aviation Spinner Rotation Spiral
  const [spC, spCtx] = mkCanvas(512, 512);
  spCtx.fillStyle = '#1b2028';
  spCtx.fillRect(0, 0, 512, 512);
  spCtx.strokeStyle = '#e8edf2';
  spCtx.lineWidth = 26;
  spCtx.lineCap = 'round';
  spCtx.beginPath();
  for (let i = 0; i <= 180; i++) {
    const t = i / 180;
    const x = (t * 512 * 1.45) % 512;
    const y = 36 + t * (512 - 72);
    if (i === 0 || x < 18) spCtx.moveTo(x, y);
    else spCtx.lineTo(x, y);
  }
  spCtx.stroke();
  const spinnerSpiralAlbedo = track(finalizeTex(spC, 1, 1, true, aniso, true));

  // 12. V11 NASA Glenn / STF-477 Titanium Identification Data Plate
  const [dpC, dpCtx] = mkCanvas(512, 256);
  dpCtx.fillStyle = '#1b2028';
  dpCtx.fillRect(0, 0, 512, 256);
  dpCtx.strokeStyle = '#cfd6e0';
  dpCtx.lineWidth = 6;
  dpCtx.strokeRect(10, 10, 492, 236);
  dpCtx.strokeStyle = '#8c95a4';
  dpCtx.lineWidth = 1.5;
  dpCtx.strokeRect(18, 18, 476, 220);
  for (const [rx, ry] of [
    [28, 28],
    [484, 28],
    [28, 228],
    [484, 228],
  ]) {
    dpCtx.fillStyle = '#9ea6b3';
    dpCtx.beginPath();
    dpCtx.arc(rx, ry, 6, 0, Math.PI * 2);
    dpCtx.fill();
  }
  dpCtx.fillStyle = '#edf0f4';
  dpCtx.font = 'bold 24px "JetBrains Mono", monospace';
  dpCtx.textAlign = 'center';
  dpCtx.fillText('NASA GLENN / STF-477', 256, 64);
  dpCtx.fillStyle = '#b7bfcc';
  dpCtx.font = 'bold 15px "JetBrains Mono", monospace';
  dpCtx.fillText('TWIN-SPOOL HIGH-BYPASS TURBOFAN', 256, 96);
  dpCtx.strokeStyle = 'rgba(255,255,255,0.25)';
  dpCtx.lineWidth = 1.5;
  dpCtx.beginPath();
  dpCtx.moveTo(42, 114);
  dpCtx.lineTo(470, 114);
  dpCtx.stroke();
  dpCtx.fillStyle = '#e2e6ed';
  dpCtx.font = 'bold 16px "JetBrains Mono", monospace';
  dpCtx.fillText('BPR 8.0:1  |  OPR 45.0:1  |  TET 1700 K', 256, 150);
  dpCtx.fillStyle = '#d49b35';
  dpCtx.font = 'bold 14px "JetBrains Mono", monospace';
  dpCtx.fillText('FPR 1.70:1  |  MDOT 472 kg/s  |  S/N 011', 256, 186);
  dpCtx.fillStyle = '#8c95a4';
  dpCtx.font = '12px "JetBrains Mono", monospace';
  dpCtx.fillText('NASA CR-135002 / PWA-5318  //  V11 TITAN', 256, 222);
  const dataPlateAlbedo = track(finalizeTex(dpC, 1, 1, true, aniso));

  // 13. V11 20kV High-Voltage Ignition Exciter Stencil
  const [exC, exCtx] = mkCanvas(512, 256);
  exCtx.fillStyle = '#252a32';
  exCtx.fillRect(0, 0, 512, 256);
  exCtx.fillStyle = '#b91c1c';
  exCtx.fillRect(16, 16, 480, 64);
  exCtx.strokeStyle = '#d49b35';
  exCtx.lineWidth = 4;
  exCtx.strokeRect(20, 20, 472, 56);
  exCtx.fillStyle = '#ffffff';
  exCtx.font = 'bold 26px "JetBrains Mono", monospace';
  exCtx.textAlign = 'center';
  exCtx.fillText('DANGER 20,000V', 256, 57);
  exCtx.fillStyle = '#e8ecf2';
  exCtx.font = 'bold 20px "JetBrains Mono", monospace';
  exCtx.fillText('HIGH ENERGY IGNITION', 256, 128);
  exCtx.fillStyle = '#a3abb8';
  exCtx.font = '16px "JetBrains Mono", monospace';
  exCtx.fillText('CAPACITIVE DISCHARGE EXCITER', 256, 164);
  exCtx.fillStyle = '#d49b35';
  exCtx.font = 'bold 14px "JetBrains Mono", monospace';
  exCtx.fillText('WAIT 5 MIN BEFORE DISCONNECTING LEAD', 256, 212);
  const exciterStencilAlbedo = track(finalizeTex(exC, 1, 1, true, aniso));

  // 14. Soft Radial Sprite Texture for Droplets, Smoke & Streaks
  const [ptC, ptCtx] = createCanvas(64, 64);
  const pg = ptCtx.createRadialGradient(32, 32, 1, 32, 32, 32);
  pg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  pg.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  pg.addColorStop(0.75, 'rgba(255,255,255,0.12)');
  pg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ptCtx.fillStyle = pg;
  ptCtx.fillRect(0, 0, 64, 64);
  const softParticleTex = track(finalizeTex(ptC, 1, 1, true, 1));
  softParticleTex.wrapS = THREE.ClampToEdgeWrapping;
  softParticleTex.wrapT = THREE.ClampToEdgeWrapping;

  return {
    brushedAlbedo: brushedTi.map,
    brushedNormal: brushedTi.normalMap,
    brushedRough: brushedTi.roughnessMap,
    brushedAlAlbedo: brushedAl.map,
    brushedAlNormal: brushedAl.normalMap,
    brushedAlRough: brushedAl.roughnessMap,
    inconelAlbedo: heatInc.map,
    inconelNormal: heatInc.normalMap,
    inconelRough: heatInc.roughnessMap,
    filmCooledAlbedo,
    filmCooledNormal,
    fanBladeAlbedo: fanMaps.map,
    fanBladeMetalness: fanMaps.metalnessMap,
    fanBladeRoughness: fanMaps.roughnessMap,
    fanBladeNormal: fanMaps.normalMap,
    carbonTwillAlbedo,
    carbonTwillNormal,
    flameLinerTbcAlbedo: flameInnerTBC.map,
    flameLinerTbcNormal: flameInnerTBC.normalMap,
    flameLinerOuterAlbedo: flameOuter.map,
    flameLinerOuterNormal: flameOuter.normalMap,
    acousticHoneycombAlbedo,
    acousticHoneycombNormal,
    dimpledBlanketAlbedo,
    dimpledBlanketNormal,
    braidedSteelAlbedo,
    braidedSteelNormal,
    castGrainNormal,
    castGrainRough,
    nacellePanelAlbedo,
    nacellePanelNormal,
    nacellePanelRough,
    nacellePanelMetal,
    spinnerSpiralAlbedo,
    dataPlateAlbedo,
    exciterStencilAlbedo,
    softParticleTex,
    dispose: () => {
      for (const t of allTex) t.dispose();
    },
  };
}
