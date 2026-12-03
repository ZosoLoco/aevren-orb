// Light and goo on the glass (build 7): a ring of light where a creature taps a screen, dives in, climbs out or lands,
// a soft glow where one peers in, the gooey strand that stretches out of a screen when you pull a creature from it,
// and the outline you draw when you mark a screen by hand. All of it in the colour of the screens' frames.
// The rings and glows share one instanced quad: one draw call, and none at all while nothing is lit.
import * as THREE from '../vendor/three.module.js';
import { GOO_SHADE } from './orb.js?v=10';

// Drawn as if a little nearer than it is, so the headset's rough picture of the real glass does not cut into it
// (the same trick the pools use in goo.js). A hand in front still hides it.
export const NEARER = /* glsl */`
  vec4 nearer(vec4 mv, float bias) {
    vec4 clip = projectionMatrix * mv;
    vec4 b = projectionMatrix * vec4(mv.xyz * (1.0 - bias / max(length(mv.xyz), 0.05)), 1.0);
    clip.z = b.z / b.w * clip.w;
    return clip;
  }
`;
const MAX = 24, GLOWS = 8;
const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);

const lightVertex = /* glsl */`
  attribute vec4 aLook;          // x: age 0..1, y: strength, z: 0 a ring, 1 a soft glow
  varying vec2 vUv;
  varying vec4 vLook;
  ${NEARER}
  void main() {
    vUv = uv * 2.0 - 1.0; vLook = aLook;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = nearer(mv, 0.012);
  }
`;
const lightFragment = /* glsl */`
  uniform vec3 uRim;
  varying vec2 vUv;
  varying vec4 vLook;
  void main() {
    float r = length(vUv), t = vLook.x, a;
    if (vLook.z < 0.5) {                                   // a ring running outward, thinning as it goes
      float R = 0.12 + 0.86 * sqrt(t), w = 0.07 + 0.10 * t, fade = (1.0 - t) * (1.0 - t);
      a = smoothstep(w, 0.0, abs(r - R)) * fade + 0.45 * smoothstep(0.6 * R, 0.0, r) * fade * (1.0 - t);
    } else { a = smoothstep(1.0, 0.0, r); a *= a; }
    a *= vLook.y;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uRim, min(a, 1.0));
  }
`;

// The strand: a tube from the glass (s = 0) to the pinch (s = 1), in two halves that part when it snaps.
const strandVertex = /* glsl */`
  attribute float aHalf;
  uniform float uLen, uThin, uSnap, uBack, uTime, uFoot, uTip;
  uniform vec3 uDown;            // gravity in the strand's own frame, already scaled by how much it sags
  varying vec3 vView;
  ${NEARER}
  void main() {
    float s = position.y, sv = s, k = uSnap;
    if (k > 0.0) {                                                    // snapped: each half springs back to its own end, wobbling
      float back = 1.0 - k, wob = 1.0 + 0.45 * sin(k * 14.0) * back;
      sv = aHalf < 0.5 ? s * back * back * wob : 1.0 - (1.0 - s) * back * back * back;
    }
    sv *= 1.0 - uBack;                                                // let go too soon: it all goes back into the glass
    float len = max(uLen, 0.002);
    float neck = mix(0.0075, 0.0014, uThin);                          // the middle thins as it is drawn out
    float foot = uFoot * (1.0 + 0.5 * (1.0 - uThin));                 // a broad, low foot on the glass that will not let go
    float d0 = sv * len, d1 = (1.0 - sv) * len;
    float r = neck + (foot - neck) * exp(-d0 / 0.0055) + (0.6 * foot - neck) * exp(-d0 / 0.018) * (1.0 - 0.6 * uThin) + (uTip - neck) * exp(-d1 / 0.009);
    r *= 1.0 + 0.14 * sin(d0 * 160.0 - uTime * 11.0) * uThin;         // a slow pulse runs along it
    if (k > 0.0) { float e = aHalf < 0.5 ? (0.5 - s) * 2.0 : (s - 0.5) * 2.0; r *= smoothstep(0.0, 0.5, e) * (aHalf < 0.5 ? sqrt(1.0 - k) * (1.0 + 0.35 * sin(k * 14.0) * (1.0 - k)) : 1.0 - 0.6 * k); }
    r *= smoothstep(1.0, 0.93, sv) * (1.0 - 0.8 * uBack);
    vec3 p = vec3(position.x * r, sv * len, position.z * r) + uDown * sin(3.14159 * sv);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz;
    gl_Position = nearer(mv, 0.008);
  }
`;
const strandFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  varying vec3 vView;
  ${GOO_SHADE}
  void main() { gl_FragColor = vec4(gooShade(vView, uRim, uGlow, 0.0), 1.0); }
`;
const beadVertex = /* glsl */`
  varying vec3 vView;
  ${NEARER}
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = nearer(mv, 0.004); }
`;
function strandGeometry(rings = 12, seg = 18) {
  const pos = [], half = [], idx = [];
  for (let h = 0; h < 2; h++) {
    const base = pos.length / 3;
    for (let r = 0; r <= rings; r++) {
      const s = h * 0.5 + (r / rings) * 0.5;
      for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; pos.push(Math.cos(a), s, Math.sin(a)); half.push(h); }
    }
    for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) {
      const a = base + r * seg + k, b = base + r * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aHalf', new THREE.Float32BufferAttribute(half, 1)); g.setIndex(idx);
  return g;
}

export function createGlass(parent) {
  const G = { rings: [], glows: [], strands: [] };
  const rim = { value: new THREE.Color(0x4dffc3) }, time = { value: 0 };
  // ---- rings and glows
  const quad = new THREE.PlaneGeometry(1, 1), look = new Float32Array(MAX * 4), lookAttr = new THREE.InstancedBufferAttribute(look, 4);
  lookAttr.setUsage(THREE.DynamicDrawUsage); quad.setAttribute('aLook', lookAttr);
  const lights = new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({ vertexShader: lightVertex, fragmentShader: lightFragment, uniforms: { uRim: rim },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), MAX);
  lights.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lights.count = 0; lights.visible = false; lights.frustumCulled = false; parent.add(lights);
  for (let i = 0; i < MAX; i++) G.rings.push({ on: false, pos: new THREE.Vector3(), q: new THREE.Quaternion(), size: 0, life: 1, age: 0, strength: 1 });
  for (let i = 0; i < GLOWS; i++) G.glows.push({ pos: new THREE.Vector3(), q: new THREE.Quaternion(), size: 0, strength: 0 });
  let glowN = 0;
  const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3();
  // A ring of light lying on a surface (normal: the way the surface faces), growing to size metres across.
  G.ring = (pos, normal, size, life, strength) => {
    let slot = null;
    for (const r of G.rings) if (!r.on) { slot = r; break; }
    if (!slot) { slot = G.rings[0]; for (const r of G.rings) if (r.age / r.life > slot.age / slot.life) slot = r; }
    slot.on = true; slot.pos.copy(pos); slot.q.setFromUnitVectors(Z, _n.copy(normal).normalize()); slot.size = size; slot.life = life; slot.age = 0; slot.strength = strength;
    return slot;
  };
  // A soft glow for this frame only.
  G.glow = (pos, normal, size, strength) => {
    if (glowN >= GLOWS || strength < 0.01) return;
    const g = G.glows[glowN++]; g.pos.copy(pos); g.q.setFromUnitVectors(Z, _n.copy(normal).normalize()); g.size = size; g.strength = strength;
  };

  // ---- strands (one per hand)
  const strandGeo = strandGeometry();
  function makeStrand() {
    const uniforms = { uLen: { value: 0.01 }, uThin: { value: 0 }, uSnap: { value: 0 }, uBack: { value: 0 }, uTime: time, uFoot: { value: 0.018 }, uTip: { value: 0.008 },
      uDown: { value: new THREE.Vector3() }, uRim: rim, uGlow: { value: 0.25 } };
    const mesh = new THREE.Mesh(strandGeo, new THREE.ShaderMaterial({ vertexShader: strandVertex, fragmentShader: strandFragment, uniforms, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; mesh.visible = false; parent.add(mesh);
    const S = { mesh, uniforms, _q: new THREE.Quaternion(), _d: new THREE.Vector3() };
    // from: on the glass; to: the pinch. stretch 0..1 (1: about to come free), snap and back 0..1.
    S.set = (from, to, stretch, snap, back, blob) => {
      const d = S._d.subVectors(to, from), len = d.length();
      mesh.position.copy(from);
      if (len > 1e-5) mesh.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / len));
      uniforms.uLen.value = len; uniforms.uThin.value = Math.min(1, Math.max(0, stretch)); uniforms.uSnap.value = snap; uniforms.uBack.value = back;
      uniforms.uTip.value = blob ? 0.013 : 0.008; uniforms.uGlow.value = 0.25 + 0.75 * stretch * stretch + 0.4 * snap * (1 - snap);
      S._q.copy(mesh.quaternion).invert();
      uniforms.uDown.value.set(0, -1, 0).applyQuaternion(S._q).multiplyScalar(0.022 * (1 - 0.75 * stretch) * Math.min(1, len / 0.08));
      mesh.visible = true;
    };
    S.hide = () => { mesh.visible = false; };
    return S;
  }
  G.strand = (i) => G.strands[i] || (G.strands[i] = makeStrand());

  // ---- beads of goo thrown off when a strand snaps; they fly a little way and are gone
  const beadMat = new THREE.ShaderMaterial({ vertexShader: beadVertex, fragmentShader: strandFragment, uniforms: { uRim: rim, uGlow: { value: 0.6 } } });
  const beadGeo = new THREE.IcosahedronGeometry(1, 1), beads = [];
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(beadGeo, beadMat); m.visible = false; m.frustumCulled = false; parent.add(m); beads.push({ m, vel: new THREE.Vector3(), r: 0, age: 0, life: 0 }); }
  G.splash = (pos, dir, n) => {
    for (let k = 0; k < n; k++) {
      const b = beads.find((x) => !x.m.visible) || beads[k % beads.length];
      b.m.position.copy(pos); b.m.visible = true; b.age = 0; b.life = 0.55 + Math.random() * 0.35; b.r = 0.0045 + Math.random() * 0.003;
      b.vel.set(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(0.3).addScaledVector(dir, 0.12 + Math.random() * 0.15);
    }
  };

  // ---- the outline drawn while a screen is being marked
  const bandPos = new Float32Array(12), bandGeo = new THREE.BufferGeometry();
  bandGeo.setAttribute('position', new THREE.BufferAttribute(bandPos, 3));
  const band = new THREE.LineLoop(bandGeo, new THREE.LineBasicMaterial({ color: 0x4dffc3, transparent: true, opacity: 0.85 }));
  band.visible = false; band.frustumCulled = false; parent.add(band);
  // An upright rectangle with corners a and b (opposite corners), or hidden.
  G.band = (a, b) => {
    if (!a || !b) { band.visible = false; return; }
    bandPos[0] = a.x; bandPos[1] = a.y; bandPos[2] = a.z; bandPos[3] = b.x; bandPos[4] = a.y; bandPos[5] = b.z;
    bandPos[6] = b.x; bandPos[7] = b.y; bandPos[8] = b.z; bandPos[9] = a.x; bandPos[10] = b.y; bandPos[11] = a.z;
    bandGeo.attributes.position.needsUpdate = true; band.visible = true;
  };

  // The first two frames draw each kind once, out of sight and at no size, so their shaders are built while the page
  // starts and not at the first tap (a hitch in the headset).
  let warm = 2; const strand0 = G.strand(0);
  // Once a frame, after everything has asked for its light.
  G.update = (dt, colour) => {
    time.value += dt;
    if (warm > 0) {
      warm--;
      lights.setMatrixAt(0, _m.makeScale(0, 0, 0)); lights.count = 1; lights.visible = true; lights.instanceMatrix.needsUpdate = true;
      strand0.mesh.position.set(0, -50, 0); strand0.uniforms.uLen.value = 0.002; strand0.mesh.visible = warm > 0;
      beads[0].m.position.set(0, -50, 0); beads[0].m.scale.setScalar(0.0001); beads[0].m.visible = warm > 0;
      band.visible = false;
      if (warm > 0) return;
      lights.count = 0; lights.visible = false;
    }
    for (const b of beads) {
      if (!b.m.visible) continue;
      b.age += dt; if (b.age >= b.life) { b.m.visible = false; continue; }
      b.vel.y -= 3.5 * dt; b.m.position.addScaledVector(b.vel, dt); b.m.scale.setScalar(b.r * (1 - (b.age / b.life) ** 2));
    }
    if (colour) rim.value.copy(colour);
    band.material.color.copy(rim.value);
    let n = 0;
    for (const r of G.rings) {
      if (!r.on) continue;
      r.age += dt; if (r.age >= r.life) { r.on = false; continue; }
      _p.set(0, 0, 0.0015).applyQuaternion(r.q).add(r.pos);
      lights.setMatrixAt(n, _m.compose(_p, r.q, _s.set(r.size, r.size, 1)));
      look[n * 4] = r.age / r.life; look[n * 4 + 1] = r.strength; look[n * 4 + 2] = 0; look[n * 4 + 3] = 0; n++;
    }
    for (let i = 0; i < glowN && n < MAX; i++) {
      const g = G.glows[i];
      _p.set(0, 0, 0.001).applyQuaternion(g.q).add(g.pos);
      lights.setMatrixAt(n, _m.compose(_p, g.q, _s.set(g.size, g.size, 1)));
      look[n * 4] = 0; look[n * 4 + 1] = g.strength; look[n * 4 + 2] = 1; look[n * 4 + 3] = 0; n++;
    }
    glowN = 0;
    lights.count = n; lights.visible = n > 0;
    if (n) { lights.instanceMatrix.needsUpdate = true; lookAttr.needsUpdate = true; }
  };
  G.active = () => { let n = 0; for (const r of G.rings) if (r.on) n++; return n; };
  return G;
}
