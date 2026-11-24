import * as THREE from 'three';

export interface StudioFloorRig {
  mesh: THREE.Mesh;
  update: (combIntensity: number, afterburnerAmt: number, studioTheme: 'obsidian' | 'imax' | 'pearl') => void;
  dispose: () => void;
}

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform float uFireGlow;
uniform float uAfterburner;
uniform vec3 uBaseColor;
uniform vec3 uGridColor;

void main() {
  float dist = length(vWorld.xz);
  float fade = smoothstep(14.0, 2.2, dist);
  if (fade < 0.005) discard;

  // Crisp subtle aerospace engineering floor grid (strictly guarded against fwidth == 0 NaN/Inf!)
  vec2 fw = max(vec2(1e-4), fwidth(vWorld.xz * 1.0));
  vec2 g = abs(fract(vWorld.xz * 1.0 - 0.5) - 0.5) / fw;
  float line = 1.0 - clamp(min(g.x, g.y), 0.0, 1.0);

  // Soft elliptical contact shadow under engine centerline
  vec2 sd = vec2((vWorld.x - 0.35) / 3.1, vWorld.z / 1.35);
  float shadow = 1.0 - 0.65 * exp(-dot(sd, sd) * 2.2);

  // Dynamic orange/amber bounce light from combustor and exhaust plume
  vec2 fd1 = vec2((vWorld.x - 1.1) / 1.25, vWorld.z / 1.15);
  vec2 fd2 = vec2((vWorld.x - 3.6) / 2.2, vWorld.z / 1.5);
  float bounce1 = exp(-dot(fd1, fd1) * 1.8) * max(0.0, uFireGlow) * 0.24;
  float bounce2 = exp(-dot(fd2, fd2) * 1.4) * (max(0.0, uFireGlow) * 0.20 + max(0.0, uAfterburner) * 0.38);

  vec3 col = mix(uBaseColor, uGridColor, line * 0.18) * shadow;
  col += vec3(1.0, 0.44, 0.12) * bounce1 + mix(vec3(1.0, 0.48, 0.14), vec3(0.45, 0.68, 1.0), clamp(uAfterburner, 0.0, 1.0) * 0.45) * bounce2;
  if (any(isnan(col)) || any(isinf(col))) col = uBaseColor;
  col = clamp(col, vec3(0.0), vec3(6.0));

  gl_FragColor = vec4(col, clamp(fade * 0.92, 0.0, 1.0));
}
`;

export function createStudioFloor(): StudioFloorRig {
  const geo = new THREE.PlaneGeometry(32, 32);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uFireGlow: { value: 0.7 },
      uAfterburner: { value: 0.0 },
      uBaseColor: { value: new THREE.Color(0x090c12) },
      uGridColor: { value: new THREE.Color(0x283344) },
    },
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -1.62;
  mesh.name = 'StudioCycloramaFloor';
  mesh.userData.excludeFromFit = true;

  return {
    mesh,
    update(combIntensity, afterburnerAmt, theme) {
      mat.uniforms.uFireGlow.value = Number.isFinite(combIntensity) ? Math.max(0, combIntensity) : 0;
      mat.uniforms.uAfterburner.value = Number.isFinite(afterburnerAmt) ? Math.max(0, afterburnerAmt) : 0;
      if (theme === 'pearl') {
        mat.uniforms.uBaseColor.value.setHex(0xc8d0dc);
        mat.uniforms.uGridColor.value.setHex(0x8c98ab);
      } else if (theme === 'imax') {
        mat.uniforms.uBaseColor.value.setHex(0x030508);
        mat.uniforms.uGridColor.value.setHex(0x18212e);
      } else {
        mat.uniforms.uBaseColor.value.setHex(0x090c12);
        mat.uniforms.uGridColor.value.setHex(0x283344);
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
