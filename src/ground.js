// What the orb casts on whatever is under it: a soft contact shadow and a faint glow in its mood colour, on the floor or
// on the top of the bed or table it is over, both fading as it rises. The same under every pool of it. One flat quad
// each, drawn as premultiplied colour (the glow adds light, the alpha darkens the passthrough), so it is nearly free.
import * as THREE from '../vendor/three.module.js';
import { RADIUS } from './orb.js?v=10';
import { NEARER } from './goo.js?v=10';

const MAX_POOLS = 8;
const vertexShader = /* glsl */`
  varying vec2 vUv;
  ${NEARER}
  void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = nearer(mv, 0.02); }   // nearer than the real surface, not than a pool
`;
const fragmentShader = /* glsl */`
  uniform vec3 uRim;
  uniform float uShadow;     // how dark the middle is (0..1)
  uniform float uCore;       // the shadow's radius, as a share of the quad's half width
  uniform float uGlow;       // how bright the ring of light around it is
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float shadow = uShadow * (1.0 - smoothstep(uCore * 0.25, uCore, r));
    float glow = uGlow * exp(-pow(max(r - uCore * 0.55, 0.0) / max(0.62 - uCore * 0.4, 0.05), 2.0) * 3.0) * (1.0 - smoothstep(0.8, 1.0, r));
    gl_FragColor = vec4(uRim * glow, shadow);
  }
`;

export function createGround(scene, rimUniform) {
  const geometry = new THREE.PlaneGeometry(1, 1); geometry.rotateX(-Math.PI / 2);
  const make = () => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, premultipliedAlpha: true,
      uniforms: { uRim: rimUniform, uShadow: { value: 0 }, uCore: { value: 0.4 }, uGlow: { value: 0 } } }));
    mesh.renderOrder = 2; mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh); return mesh;
  };
  const G = { orb: make(), pools: Array.from({ length: MAX_POOLS }, make), height: 0 };
  // room: where the surfaces are; floorY: the floor when the room is not known. scale: how much of the body is in it.
  G.update = (dt, { orbPos, scale, pools, room, floorY, voice }) => {
    const box = room && room.known ? room.obstacleAt(orbPos.x, orbPos.z, 0) : null;
    const surface = box ? box.top : room && room.known ? room.floorY : floorY;
    const h = Math.max(0, orbPos.y - RADIUS * scale - surface), u = G.orb.material.uniforms;
    G.height = h;
    const near = Math.exp(-h / 0.45) * Math.min(1, scale * 1.5);
    G.orb.visible = near > 0.01 && scale > 0.05;
    if (G.orb.visible) {
      const core = RADIUS * scale * 1.1 + h * 0.18, outer = core + 0.06 + h * 0.3;
      G.orb.position.set(orbPos.x, surface + 0.002, orbPos.z); G.orb.scale.setScalar(outer * 2);
      u.uCore.value = core / outer; u.uShadow.value = 0.5 * near; u.uGlow.value = (0.2 + 0.2 * (voice || 0)) * Math.exp(-h / 0.7) * Math.min(1, scale * 1.5);
    }
    for (let i = 0; i < MAX_POOLS; i++) {
      const m = G.pools[i], p = pools[i];
      m.visible = !!p && p.vol > 0;
      if (!m.visible) continue;
      let mean = 0; for (const r of p.rad) mean += r; mean /= p.rad.length;
      const outer = mean * 1.35 + 0.03, pu = m.material.uniforms;
      m.position.set(p.x, p.y + 0.001, p.z); m.scale.setScalar(outer * 2);
      pu.uCore.value = (mean * 1.08) / outer; pu.uShadow.value = 0.42; pu.uGlow.value = p.main ? 0.14 : 0.08;
    }
    return G;
  };
  return G;
}
