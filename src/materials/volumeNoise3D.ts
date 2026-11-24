import * as THREE from 'three';

function hash3(x: number, y: number, z: number, period: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const pz = ((z % period) + period) % period;
  let n = Math.imul(px, 374761393) + Math.imul(py, 668265263) + Math.imul(pz, 2147483647);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableValueNoise3D(x: number, y: number, z: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);

  const n000 = hash3(xi, yi, zi, period);
  const n100 = hash3(xi + 1, yi, zi, period);
  const n010 = hash3(xi, yi + 1, zi, period);
  const n110 = hash3(xi + 1, yi + 1, zi, period);
  const n001 = hash3(xi, yi, zi + 1, period);
  const n101 = hash3(xi + 1, yi, zi + 1, period);
  const n011 = hash3(xi, yi + 1, zi + 1, period);
  const n111 = hash3(xi + 1, yi + 1, zi + 1, period);

  const nx00 = n000 + (n100 - n000) * u;
  const nx10 = n010 + (n110 - n010) * u;
  const nx01 = n001 + (n101 - n001) * u;
  const nx11 = n011 + (n111 - n011) * u;
  const nxy0 = nx00 + (nx10 - nx00) * v;
  const nxy1 = nx01 + (nx11 - nx01) * v;
  return nxy0 + (nxy1 - nxy0) * w;
}

function tileableWorley3D(x: number, y: number, z: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  let minDist = 10.0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = xi + dx;
        const cy = yi + dy;
        const cz = zi + dz;
        const jx = cx + hash3(cx * 3 + 11, cy * 5 + 7, cz * 7 + 3, period * 7);
        const jy = cy + hash3(cx * 7 + 19, cy * 3 + 23, cz * 5 + 13, period * 7);
        const jz = cz + hash3(cx * 5 + 29, cy * 7 + 31, cz * 3 + 17, period * 7);
        const ddx = jx - x;
        const ddy = jy - y;
        const ddz = jz - z;
        const d = ddx * ddx + ddy * ddy + ddz * ddz;
        if (d < minDist) minDist = d;
      }
    }
  }
  return Math.max(0, 1 - Math.sqrt(minDist));
}

/**
 * Generates a seamless 64^3 tileable Perlin-Worley Data3DTexture for volumetric combustor & exhaust fire.
 */
export function createVolumeNoise3D(size = 48): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size * 4);
  let idx = 0;

  for (let z = 0; z < size; z++) {
    const fz = z / size;
    for (let y = 0; y < size; y++) {
      const fy = y / size;
      for (let x = 0; x < size; x++) {
        const fx = x / size;
        // R: 3-octave tileable FBM value noise
        const n1 = tileableValueNoise3D(fx * 4, fy * 4, fz * 4, 4);
        const n2 = tileableValueNoise3D(fx * 8, fy * 8, fz * 8, 8);
        const n3 = tileableValueNoise3D(fx * 16, fy * 16, fz * 16, 16);
        const fbm = n1 * 0.54 + n2 * 0.30 + n3 * 0.16;

        // G: Cellular Worley turbulence (billowy fire eddies)
        const w1 = tileableWorley3D(fx * 4, fy * 4, fz * 4, 4);
        const w2 = tileableWorley3D(fx * 8, fy * 8, fz * 8, 8);
        const worley = w1 * 0.65 + w2 * 0.35;

        // B: High-frequency wispy curl filament
        const wisp = Math.abs(n2 * 2 - 1) * 0.65 + n3 * 0.35;

        // A: Combined Perlin-Worley plasma density
        const combined = Math.min(1, Math.max(0, fbm * 0.58 + worley * 0.42));

        data[idx++] = Math.round(fbm * 255);
        data[idx++] = Math.round(worley * 255);
        data[idx++] = Math.round(wisp * 255);
        data[idx++] = Math.round(combined * 255);
      }
    }
  }

  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
