import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
  aniso = 8,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a height/grayscale canvas into a tangent-space normal map via a 3x3 Sobel operator.
 */
export function createSobelNormalMap(
  heightCanvas: HTMLCanvasElement,
  strength = 2.4,
  repeatX = 1,
  repeatY = 1,
  aniso = 8,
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
    const i = (yy * w + xx) * 4;
    return (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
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

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);
      const nx = -dX * strength;
      const ny = -dY * strength;
      const nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return finalizeTex(outCanvas, repeatX, repeatY, false, aniso);
}

/**
 * Adds subtle baked vertex crevice ambient occlusion to a BufferGeometry based on radial proximity.
 */
export function applyRadialCavityAO(
  geo: THREE.BufferGeometry,
  innerR: number,
  outerR: number,
  minAO = 0.62,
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
  inconelAlbedo: THREE.CanvasTexture;
  inconelNormal: THREE.CanvasTexture;
  filmCooledAlbedo: THREE.CanvasTexture;
  filmCooledNormal: THREE.CanvasTexture;
  carbonTwillAlbedo: THREE.CanvasTexture;
  carbonTwillNormal: THREE.CanvasTexture;
  flameLinerTbcAlbedo: THREE.CanvasTexture;
  flameLinerTbcNormal: THREE.CanvasTexture;
  acousticHoneycombAlbedo: THREE.CanvasTexture;
  acousticHoneycombNormal: THREE.CanvasTexture;
  dimpledBlanketAlbedo: THREE.CanvasTexture;
  dimpledBlanketNormal: THREE.CanvasTexture;
  braidedSteelAlbedo: THREE.CanvasTexture;
  braidedSteelNormal: THREE.CanvasTexture;
  castGrainNormal: THREE.CanvasTexture;
  nacellePanelAlbedo: THREE.CanvasTexture;
  nacellePanelNormal: THREE.CanvasTexture;
  spinnerSpiralAlbedo: THREE.CanvasTexture;
  dataPlateAlbedo: THREE.CanvasTexture;
  exciterStencilAlbedo: THREE.CanvasTexture;
  softParticleTex: THREE.CanvasTexture;
  dispose: () => void;
}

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

  // 1. Brushed CNC Titanium / Aerospace Aluminum
  const [brushedC, bCtx] = mkCanvas(512, 512);
  bCtx.fillStyle = '#aeb6c2';
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) {
    const y = (i * 19.37) % 512;
    const shade = 152 + ((i * 53) % 56);
    bCtx.fillStyle = `rgba(${shade},${shade + 3},${shade + 8},0.22)`;
    bCtx.fillRect(0, y, 512, 1 + (i % 2));
  }
  for (let p = 0; p < 512; p += 128) {
    bCtx.fillStyle = 'rgba(40,46,56,0.34)';
    bCtx.fillRect(0, p, 512, 2);
  }
  const brushedAlbedo = track(finalizeTex(brushedC, 3, 2, true, aniso));
  const brushedNormal = track(createSobelNormalMap(brushedC, 1.4, 3, 2, aniso));

  const [brRoughC, brRCtx] = mkCanvas(256, 256);
  brRCtx.fillStyle = '#5a5a5a';
  brRCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    const v = 64 + ((i * 37) % 68);
    brRCtx.fillStyle = `rgba(${v},${v},${v},0.28)`;
    brRCtx.fillRect(0, (i * 11) % 256, 256, 1.5);
  }
  const brushedRough = track(finalizeTex(brRoughC, 3, 2, false, aniso));

  // 2. Heat-Tempered Inconel 718 / Ti-6242 Exhaust & Hot Section
  const [incC, incCtx] = mkCanvas(512, 512);
  const incGrad = incCtx.createLinearGradient(0, 0, 512, 0);
  incGrad.addColorStop(0.0, '#726a62');
  incGrad.addColorStop(0.26, '#877664');
  incGrad.addColorStop(0.52, '#696678');
  incGrad.addColorStop(0.74, '#7d6957');
  incGrad.addColorStop(1.0, '#625c58');
  incCtx.fillStyle = incGrad;
  incCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) {
    const y = (i * 23.1) % 512;
    incCtx.fillStyle = i % 2 === 0 ? 'rgba(255,214,165,0.08)' : 'rgba(28,24,32,0.16)';
    incCtx.fillRect(0, y, 512, 1.5);
  }
  const inconelAlbedo = track(finalizeTex(incC, 2, 2, true, aniso));
  const inconelNormal = track(createSobelNormalMap(incC, 1.8, 2, 2, aniso));

  // 3. Laser-Drilled Film-Cooled Single-Crystal CMSX-4 HPT Blades
  const [fcC, fcCtx] = mkCanvas(512, 512);
  fcCtx.fillStyle = '#9b8f80';
  fcCtx.fillRect(0, 0, 512, 512);
  // Subtle ceramic wash & longitudinal cooling rows
  for (let i = 0; i < 650; i++) {
    fcCtx.fillStyle = 'rgba(235,222,204,0.08)';
    fcCtx.fillRect((i * 41) % 512, (i * 19) % 512, 34, 2);
  }
  for (let col = 28; col < 512; col += 48) {
    for (let row = 18; row < 512; row += 22) {
      fcCtx.fillStyle = '#1b1714';
      fcCtx.beginPath();
      fcCtx.ellipse(col + (row % 44 === 18 ? 0 : 4), row, 3.2, 1.9, 0.25, 0, Math.PI * 2);
      fcCtx.fill();
      fcCtx.strokeStyle = 'rgba(230,210,185,0.45)';
      fcCtx.lineWidth = 0.8;
      fcCtx.stroke();
    }
  }
  const filmCooledAlbedo = track(finalizeTex(fcC, 2, 2, true, aniso));
  const filmCooledNormal = track(createSobelNormalMap(fcC, 3.6, 2, 2, aniso));

  // 4. 2x2 Twill CFRP Carbon Fiber (Scimitar Wide-Chord Fan Blades)
  const [cfC, cfCtx] = mkCanvas(256, 256);
  cfCtx.fillStyle = '#191d24';
  cfCtx.fillRect(0, 0, 256, 256);
  const cell = 8;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const phase = ((x / cell) + (y / cell)) % 4;
      const bright = phase < 2;
      const g = cfCtx.createLinearGradient(x, y, x + cell, y + cell);
      if (bright) {
        g.addColorStop(0, '#2e3540');
        g.addColorStop(0.5, '#414a59');
        g.addColorStop(1, '#232831');
      } else {
        g.addColorStop(0, '#14181e');
        g.addColorStop(0.5, '#252b35');
        g.addColorStop(1, '#101318');
      }
      cfCtx.fillStyle = g;
      cfCtx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    }
  }
  const carbonTwillAlbedo = track(finalizeTex(cfC, 6, 4, true, aniso));
  const carbonTwillNormal = track(createSobelNormalMap(cfC, 2.2, 6, 4, aniso));

  // 5. Thermal Barrier Coating (YSZ Ceramic) Combustor Flame Liner with Effusion Holes & Louvers
  const [tbcC, tbcCtx] = mkCanvas(512, 512);
  tbcCtx.fillStyle = '#a89f92';
  tbcCtx.fillRect(0, 0, 512, 512);
  // Soot & thermal patina bands
  for (let y = 0; y < 512; y += 102) {
    const band = tbcCtx.createLinearGradient(0, y, 0, y + 102);
    band.addColorStop(0, 'rgba(32,26,22,0.52)');
    band.addColorStop(0.18, 'rgba(182,168,150,0.16)');
    band.addColorStop(0.82, 'rgba(84,68,56,0.22)');
    band.addColorStop(1, 'rgba(24,20,18,0.62)');
    tbcCtx.fillStyle = band;
    tbcCtx.fillRect(0, y, 512, 102);
  }
  // Micro effusion cooling holes + primary dilution ports
  for (let y = 16; y < 512; y += 20) {
    for (let x = 12; x < 512; x += 18) {
      tbcCtx.fillStyle = '#181412';
      tbcCtx.beginPath();
      tbcCtx.arc(x + ((y / 20) % 2) * 9, y, 2.2, 0, Math.PI * 2);
      tbcCtx.fill();
    }
  }
  for (let x = 21; x < 512; x += 64) {
    tbcCtx.fillStyle = '#0d0a09';
    tbcCtx.beginPath();
    tbcCtx.arc(x, 220, 11, 0, Math.PI * 2);
    tbcCtx.fill();
    tbcCtx.strokeStyle = '#c8bfb2';
    tbcCtx.lineWidth = 2.2;
    tbcCtx.stroke();
  }
  const flameLinerTbcAlbedo = track(finalizeTex(tbcC, 4, 1, true, aniso));
  const flameLinerTbcNormal = track(createSobelNormalMap(tbcC, 3.5, 4, 1, aniso));

  // 6. Perforated Acoustic Honeycomb Liner (Inlet & Bypass Duct)
  const [hcC, hcCtx] = mkCanvas(256, 256);
  hcCtx.fillStyle = '#505865';
  hcCtx.fillRect(0, 0, 256, 256);
  for (let y = 6; y < 256; y += 12) {
    for (let x = 6; x < 256; x += 12) {
      hcCtx.fillStyle = '#191d24';
      hcCtx.beginPath();
      hcCtx.arc(x + ((y / 12) % 2) * 6, y, 3.2, 0, Math.PI * 2);
      hcCtx.fill();
    }
  }
  const acousticHoneycombAlbedo = track(finalizeTex(hcC, 12, 4, true, aniso));
  const acousticHoneycombNormal = track(createSobelNormalMap(hcC, 2.8, 12, 4, aniso));

  // 7. Dimpled Inconel Thermal Blanket (Exhaust & Core Cowling)
  const [dbC, dbCtx] = mkCanvas(256, 256);
  dbCtx.fillStyle = '#9aa1ab';
  dbCtx.fillRect(0, 0, 256, 256);
  for (let y = 10; y < 256; y += 20) {
    for (let x = 10; x < 256; x += 20) {
      const cx = x + ((y / 20) % 2) * 10;
      const g = dbCtx.createRadialGradient(cx - 2, y - 2, 1, cx, y, 7);
      g.addColorStop(0, '#d8dee6');
      g.addColorStop(0.65, '#89919c');
      g.addColorStop(1, '#585f68');
      dbCtx.fillStyle = g;
      dbCtx.beginPath();
      dbCtx.arc(cx, y, 6.5, 0, Math.PI * 2);
      dbCtx.fill();
    }
  }
  const dimpledBlanketAlbedo = track(finalizeTex(dbC, 6, 3, true, aniso));
  const dimpledBlanketNormal = track(createSobelNormalMap(dbC, 3.2, 6, 3, aniso));

  // 8. Braided Stainless Steel Flex Hose
  const [brsC, brsCtx] = mkCanvas(128, 128);
  brsCtx.fillStyle = '#737a84';
  brsCtx.fillRect(0, 0, 128, 128);
  brsCtx.strokeStyle = '#c4cbd6';
  brsCtx.lineWidth = 3;
  for (let i = -128; i < 256; i += 12) {
    brsCtx.beginPath();
    brsCtx.moveTo(i, 0);
    brsCtx.lineTo(i + 128, 128);
    brsCtx.stroke();
    brsCtx.beginPath();
    brsCtx.moveTo(i + 128, 0);
    brsCtx.lineTo(i, 128);
    brsCtx.stroke();
  }
  const braidedSteelAlbedo = track(finalizeTex(brsC, 10, 2, true, aniso));
  const braidedSteelNormal = track(createSobelNormalMap(brsC, 3.0, 10, 2, aniso));

  // 9. Sand-Cast Magnesium / Titanium Grain Normal Map
  const [cgC, cgCtx] = mkCanvas(256, 256);
  const img = cgCtx.createImageData(cgC.width, cgC.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 105 + (((i * 1103515245 + 12345) >>> 16) % 48);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  cgCtx.putImageData(img, 0, 0);
  const castGrainNormal = track(createSobelNormalMap(cgC, 1.35, 5, 5, aniso));

  // 10. Laminar Nacelle Composite Skin (Panel Lines + Flush Rivets)
  const [nacC, nacCtx] = createCanvas(512, 512);
  nacCtx.fillStyle = '#d9dee6';
  nacCtx.fillRect(0, 0, 512, 512);
  nacCtx.strokeStyle = 'rgba(65,75,88,0.42)';
  nacCtx.lineWidth = 2;
  for (let x = 0; x < 512; x += 128) {
    nacCtx.beginPath();
    nacCtx.moveTo(x, 0);
    nacCtx.lineTo(x, 512);
    nacCtx.stroke();
  }
  for (let y = 0; y < 512; y += 128) {
    nacCtx.beginPath();
    nacCtx.moveTo(0, y);
    nacCtx.lineTo(512, y);
    nacCtx.stroke();
    for (let x = 12; x < 512; x += 24) {
      nacCtx.fillStyle = 'rgba(92,102,116,0.45)';
      nacCtx.beginPath();
      nacCtx.arc(x, y + 8, 1.5, 0, Math.PI * 2);
      nacCtx.fill();
    }
  }
  // Subtle aero livery stripe
  nacCtx.fillStyle = '#1e2836';
  nacCtx.fillRect(0, 220, 512, 16);
  nacCtx.fillStyle = '#c4512b';
  nacCtx.fillRect(0, 238, 512, 5);
  const nacellePanelAlbedo = track(finalizeTex(nacC, 2, 1, true, aniso));
  const nacellePanelNormal = track(createSobelNormalMap(nacC, 1.4, 2, 1, aniso));

  // 11. Aviation Spinner Rotation Spiral
  const [spC, spCtx] = createCanvas(512, 512);
  spCtx.fillStyle = '#15181e';
  spCtx.fillRect(0, 0, 512, 512);
  spCtx.strokeStyle = '#f2f5fa';
  spCtx.lineWidth = 34;
  spCtx.lineCap = 'round';
  spCtx.beginPath();
  for (let i = 0; i < 160; i++) {
    const t = i / 160;
    const x = t * 512;
    const y = (t * 2.2 * 512) % 512;
    if (i === 0) spCtx.moveTo(x, y);
    else spCtx.lineTo(x, y);
  }
  spCtx.stroke();
  const spinnerSpiralAlbedo = track(finalizeTex(spC, 1, 1, true, aniso));

  // 12. NASA / GE90-Class Engraved Data Plate
  const [dpC, dpCtx] = createCanvas(512, 256);
  dpCtx.fillStyle = '#1b1f26';
  dpCtx.fillRect(0, 0, 512, 256);
  dpCtx.strokeStyle = '#cfd6e0';
  dpCtx.lineWidth = 6;
  dpCtx.strokeRect(10, 10, 492, 236);
  dpCtx.fillStyle = '#edf0f5';
  dpCtx.font = 'bold 34px monospace';
  dpCtx.fillText('STF-477 V11 TITAN', 30, 62);
  dpCtx.font = '20px monospace';
  dpCtx.fillStyle = '#c4ccd8';
  dpCtx.fillText('HIGH-BYPASS TWIN-SPOOL TURBOFAN', 30, 102);
  dpCtx.fillText('OPR 45.0:1  |  BPR 8.0:1  |  512 kN', 30, 140);
  dpCtx.fillText('SER NO: TF-477-0011  |  FADEC EEC-IV', 30, 178);
  dpCtx.fillStyle = '#d49b35';
  dpCtx.fillText('CAUTION: 20,000V DUAL IGNITION SYSTEM', 30, 218);
  const dataPlateAlbedo = track(finalizeTex(dpC, 1, 1, true, aniso));

  // 13. 20kV High-Voltage Ignition Exciter Stencil
  const [exC, exCtx] = createCanvas(256, 128);
  exCtx.fillStyle = '#c98f22';
  exCtx.fillRect(0, 0, 256, 128);
  exCtx.fillStyle = '#15181d';
  exCtx.fillRect(8, 8, 240, 112);
  exCtx.fillStyle = '#f2b83e';
  exCtx.font = 'bold 26px monospace';
  exCtx.fillText('DANGER 20,000V', 18, 52);
  exCtx.fillStyle = '#dfe5ee';
  exCtx.font = '16px monospace';
  exCtx.fillText('IGNITION EXCITER BOX', 24, 92);
  const exciterStencilAlbedo = track(finalizeTex(exC, 1, 1, true, aniso));

  // 14. Soft Radial Sprite Texture for Droplets, Smoke & Streaks
  const [ptC, ptCtx] = createCanvas(128, 128);
  const pg = ptCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  pg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  pg.addColorStop(0.28, 'rgba(255,255,255,0.72)');
  pg.addColorStop(0.65, 'rgba(255,255,255,0.18)');
  pg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ptCtx.fillStyle = pg;
  ptCtx.fillRect(0, 0, 128, 128);
  const softParticleTex = track(finalizeTex(ptC, 1, 1, true, 1));
  softParticleTex.wrapS = THREE.ClampToEdgeWrapping;
  softParticleTex.wrapT = THREE.ClampToEdgeWrapping;

  return {
    brushedAlbedo,
    brushedNormal,
    brushedRough,
    inconelAlbedo,
    inconelNormal,
    filmCooledAlbedo,
    filmCooledNormal,
    carbonTwillAlbedo,
    carbonTwillNormal,
    flameLinerTbcAlbedo,
    flameLinerTbcNormal,
    acousticHoneycombAlbedo,
    acousticHoneycombNormal,
    dimpledBlanketAlbedo,
    dimpledBlanketNormal,
    braidedSteelAlbedo,
    braidedSteelNormal,
    castGrainNormal,
    nacellePanelAlbedo,
    nacellePanelNormal,
    spinnerSpiralAlbedo,
    dataPlateAlbedo,
    exciterStencilAlbedo,
    softParticleTex,
    dispose: () => {
      for (const t of allTex) t.dispose();
    },
  };
}
