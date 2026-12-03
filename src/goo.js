// The fluid outside the orb's body. It drips, lands and pools on the real surfaces of the room, takes the shape of
// whatever it lies on, runs off the edge of a table onto the floor, and can be called back.
// The amount is conserved: what lies in a pool is missing from the orb, and returns to it.
import * as THREE from '../vendor/three.module.js';
import { RADIUS, GOO_SHADE, TINT, TINTED } from './orb.js?v=10';

export const V0 = (4 / 3) * Math.PI * RADIUS ** 3;      // the orb's whole volume in cubic metres (about 2.6 litres)
const N = 24;                                            // directions in which the edge of a pool is tracked
const RINGS = 14, SEGS = 96;
const STEP = (Math.PI * 2) / N, SIN = Math.sin(STEP);
const FILL = 0.725;                                      // share of (area x middle height) a pool's profile holds
const POUR_S = 2.8;                                      // seconds for the whole orb to run out into a pool
const FINGER = 0.0085;                                   // a fingertip's radius

// Draw as if a little nearer than it is. The headset's picture of the real room is a few centimetres rough, so a
// pool lying exactly on a table would be cut into by the table. With this the table loses, while a hand held
// above the pool still hides it. It is a fixed distance in metres, so it does not depend on the depth buffer.
export const NEARER = /* glsl */`
  vec4 nearer(vec4 mv, float bias) {
    vec4 clip = projectionMatrix * mv;
    vec4 b = projectionMatrix * vec4(mv.xyz * (1.0 - bias / max(length(mv.xyz), 0.05)), 1.0);
    clip.z = b.z / b.w * clip.w;
    return clip;
  }
`;

const poolVertex = /* glsl */`
  #define N ${N}
  uniform float uRad[N];     // how far the edge reaches in each of N directions (m)
  uniform float uThick;      // height in the middle (m)
  uniform float uTime;
  uniform float uSeed;
  uniform float uVoice;      // 0..1: it shivers with Aevren's voice
  uniform vec3 uFinger[2];   // fingertips, relative to the middle of the pool (y = height above the surface)
  uniform vec4 uRipple;      // x, z of the last touch, its age in seconds, its strength
  varying vec3 vView;
  ${NEARER}
  float radiusAt(float a) {
    float x = fract(a) * float(N);
    float i0 = floor(x), f = x - i0; f = f * f * (3.0 - 2.0 * f);
    int i = int(mod(i0, float(N))), j = int(mod(i0 + 1.0, float(N)));
    return mix(uRad[i], uRad[j], f);
  }
  void main() {
    float s = position.x, a = position.y;                 // how far out (0 middle, 1 edge) and which way round
    float R = radiusAt(a), ang = a * 6.2831853;
    vec2 xz = vec2(cos(ang), sin(ang)) * (s * R);
    float body = 1.0 - s * s;
    float h = uThick * pow(max(body, 0.0), 0.38);         // a drop lying on a table: flat on top, a steep round lip
    h *= 1.0 + 0.07 * sin(uTime * 1.3 + ang * 3.0 + uSeed) * (1.0 - s) + uVoice * 0.22 * sin(uTime * 11.0 + s * 14.0 + ang * 2.0) * (1.0 - s);
    float dR = length(xz - uRipple.xy);
    h += uRipple.w * 0.0045 * sin(dR * 80.0 - uRipple.z * 13.0) * exp(-dR * 8.0 - uRipple.z * 2.0) * body;
    for (int i = 0; i < 2; i++) {                         // a fingertip pushes a hollow, and what it moves rises round it
      vec3 f = uFinger[i];
      float d = length(xz - f.xz);
      float under = f.y - ${FINGER} + d * d / 0.027;
      float pen = max(0.0, uThick - (f.y - ${FINGER})) * smoothstep(R * 1.05, R * 0.8, length(f.xz));
      h += 0.30 * min(pen, uThick) * smoothstep(0.006, 0.018, d) * smoothstep(0.050, 0.018, d) * body;
      h = min(h, max(under, 0.0006 * (1.0 - s)));
    }
    vec4 mv = modelViewMatrix * vec4(xz.x, max(h, 0.0), xz.y, 1.0);
    vView = mv.xyz;
    gl_Position = nearer(mv, 0.03);
  }
`;
const plainVertex = /* glsl */`
  uniform float uBias;
  varying vec3 vView;
  ${NEARER}
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = nearer(mv, uBias); }
`;
const gooFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  varying vec3 vView;
  ${GOO_SHADE}
  void main() { gl_FragColor = vec4(gooShade(vView, uRim, uGlow, 0.0), 1.0); }
`;

function poolGeometry() {
  const pos = [], idx = [];
  for (let r = 0; r <= RINGS; r++) {
    const s = 1 - Math.pow(1 - r / RINGS, 1.8);          // more rings toward the edge, where the lip is steep
    for (let k = 0; k <= SEGS; k++) pos.push(s, k / SEGS, 0);
  }
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < SEGS; k++) {
    const a = r * (SEGS + 1) + k, b = a + SEGS + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);              // wound so the top faces up: the other way round, only the far lip was ever drawn
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

// How thick a pool of this volume stands, and the area it wants to cover.
const thickOf = (vol) => 0.008 + 0.016 * Math.cbrt(Math.min(1, Math.max(vol, 0) / V0));
const areaOf = (vol) => Math.max(vol, 0) / (thickOf(vol) * FILL);
export const radiusOf = (vol) => Math.sqrt(areaOf(vol) / Math.PI);

export function createGoo(scene, orbUniforms) {
  const G = { pools: [], drops: [], mode: 'whole', orbVol: V0, time: 0, floorY: 0, woke: false, main: null, scale: 1 };
  const root = new THREE.Group(); scene.add(root);
  G.onSound = null; const _snd = new THREE.Vector3();                   // build 7: (name, position, volume) for src/sound.js
  const sfx = (name, x, y, z, k) => { if (G.onSound) G.onSound(name, _snd.set(x, y, z), k); };
  const rim = orbUniforms.uRim, time = { value: 0 };     // the pools share the orb's mood colour, live
  const geometry = poolGeometry();
  const dropGeometry = new THREE.SphereGeometry(1, 18, 12);
  const plain = (bias) => new THREE.ShaderMaterial({ vertexShader: plainVertex, fragmentShader: gooFragment, defines: TINTED,
    uniforms: { uRim: rim, uGlow: { value: 0.15 }, uBias: { value: bias }, uTint: TINT } });
  const dropMaterial = plain(0);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 6, true), plain(0)); stream.visible = false; stream.frustumCulled = false; root.add(stream);
  const _a = new THREE.Vector3();

  function makePool(x, y, z, box, vol, life) {
    const uniforms = { uRad: { value: new Float32Array(N).fill(0.006) }, uThick: { value: 0.008 }, uTime: time, uSeed: { value: Math.random() * 40 },
      uVoice: { value: 0 }, uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] }, uRipple: { value: new THREE.Vector4(0, 0, 99, 0) },
      uRim: rim, uGlow: { value: 0.1 }, uTint: TINT };
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader: poolVertex, fragmentShader: gooFragment, uniforms, defines: TINTED }));
    mesh.frustumCulled = false; mesh.position.set(x, y + 0.0015, z); root.add(mesh);
    const lean = new Float32Array(N), p1 = Math.random() * 6.28, p2 = Math.random() * 6.28;          // no pool is a perfect circle
    for (let i = 0; i < N; i++) lean[i] = 1 + 0.13 * Math.sin(i * STEP * 2 + p1) + 0.08 * Math.sin(i * STEP * 3 + p2);
    const pool = { mesh, uniforms, x, y, z, box: box || null, vol: vol || 0, life: life ?? Infinity, rad: uniforms.uRad.value,
      vel: new Float32Array(N), clip: new Float32Array(N).fill(0.8), over: new Float32Array(N), lean, clipStamp: null, touching: [false, false], main: false, leaving: false };
    G.pools.push(pool); return pool;
  }
  function dropPool(pool) { root.remove(pool.mesh); pool.mesh.material.dispose(); G.pools.splice(G.pools.indexOf(pool), 1); if (G.main === pool) G.main = null; }

  // How far the pool may reach in each direction: to the edge of the furniture it lies on, or across the floor to a
  // wall or to the foot of something standing there.
  function reclip(pool, room) {
    const stamp = room && room.known ? room.stamp : 'none';
    if (pool.clipStamp === stamp) return; pool.clipStamp = stamp;
    for (let i = 0; i < N; i++) {
      const dx = Math.cos(i * STEP), dz = Math.sin(i * STEP), b = pool.box;
      if (b) {
        const tx = dx > 1e-6 ? (b.maxX - pool.x) / dx : dx < -1e-6 ? (b.minX - pool.x) / dx : 1e9;
        const tz = dz > 1e-6 ? (b.maxZ - pool.z) / dz : dz < -1e-6 ? (b.minZ - pool.z) / dz : 1e9;
        pool.clip[i] = Math.max(0.012, Math.min(tx, tz) - 0.004);
      } else if (room && room.known) {
        let t = 0; while (t < 0.8 && room.free(pool.x + dx * (t + 0.025), pool.z + dz * (t + 0.025), 0)) t += 0.025;
        pool.clip[i] = Math.max(0.012, t);
      } else pool.clip[i] = 0.8;
    }
  }

  // A blob in the air. It falls, and where it lands it becomes a pool or joins one.
  G.spit = (pos, vel, vol, life) => {
    const mesh = new THREE.Mesh(dropGeometry, dropMaterial); mesh.frustumCulled = false; root.add(mesh);
    const drop = { mesh, pos: pos.clone(), vel: vel.clone(), vol, r: Math.cbrt((3 * vol) / (4 * Math.PI)), life: life ?? 22 };
    G.drops.push(drop); return drop;
  };
  // Fluid arriving on a surface at (x, z).
  function land(x, y, z, box, vol, life) {
    sfx('splat', x, y, z, Math.min(1, 0.35 + vol / (0.03 * V0)));
    for (const p of G.pools) {
      if (p.box !== box || Math.abs(p.y - y) > 0.03 || p.leaving) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < radiusOf(p.vol) + 0.05) {                  // into a pool that is already there
        p.vol += vol; if (!p.main) p.life = Math.max(p.life, life);
        p.uniforms.uRipple.value.set(x - p.x, z - p.z, 0, Math.min(1.4, 0.5 + vol / (0.02 * V0)));
        return p;
      }
    }
    return makePool(x, y, z, box, vol, life);
  }

  // The orb runs out onto whatever is underneath it.
  G.melt = (orbPos, room) => {
    if (G.mode !== 'whole') return false;
    const box = room && room.known ? room.obstacleAt(orbPos.x, orbPos.z, 0) : null;
    const y = box ? box.top : (room && room.known ? room.floorY : G.floorY);
    if (orbPos.y - y < 0.06) return false;               // nothing under it to pour onto
    G.main = makePool(orbPos.x, y, orbPos.z, box, 0, Infinity); G.main.main = true;
    G.mode = 'pouring'; sfx('pour', orbPos.x, orbPos.y, orbPos.z); return true;
  };
  // Call it back up into one body.
  G.gather = () => {
    for (const p of G.pools) if (!p.main) p.life = 0;     // every splash and drip comes home too
    if (G.mode === 'pouring' || G.mode === 'pooled') { G.mode = 'gathering'; if (G.main) sfx('gather', G.main.x, G.main.y, G.main.z); return true; }
    return false;
  };

  // hands: the orb's hand records. orbPos: where the body is (or would be). voice: 0..1 while Aevren speaks.
  G.update = (dt, { hands, orbPos, room, voice }) => {
    dt = Math.min(dt, 0.05); G.time += dt; time.value = G.time; G.woke = false;
    if (room && room.known) G.floorY = room.floorY;
    const rate = (V0 / POUR_S) * dt;

    // ---- the body and its main pool
    if (G.mode === 'pouring' && G.main) {
      const dv = Math.min(rate, G.orbVol); G.orbVol -= dv; G.main.vol += dv;
      if (G.orbVol <= V0 * 0.012) { G.main.vol += G.orbVol; G.orbVol = 0; G.mode = 'pooled'; sfx('spread', G.main.x, G.main.y, G.main.z); }
    } else if (G.mode === 'gathering' && G.main) {
      const dv = Math.min(rate * 1.25, G.main.vol); G.main.vol -= dv; G.orbVol += dv;
      if (G.main.vol <= V0 * 0.004) { G.orbVol += G.main.vol; dropPool(G.main); G.mode = 'whole'; }
    } else if ((G.mode === 'pouring' || G.mode === 'gathering' || G.mode === 'pooled') && !G.main) G.mode = 'whole';
    G.scale = Math.cbrt(Math.max(G.orbVol, 0) / V0);
    const flowing = (G.mode === 'pouring' || G.mode === 'gathering') && G.main;
    stream.visible = !!flowing && G.scale > 0.1;
    if (stream.visible) {                                // the thread of fluid between the body and the pool
      const top = orbPos.y - RADIUS * G.scale * 0.7, bottom = G.main.y + G.main.uniforms.uThick.value * 0.5;
      const r = (0.009 + 0.004 * Math.sin(G.time * 9) + 0.004 * G.scale) * (top > bottom ? 1 : 0);
      stream.position.set(G.main.x, (top + bottom) / 2, G.main.z); stream.scale.set(r, Math.max(top - bottom, 0.001), r);
    }

    // ---- blobs in the air
    for (let i = G.drops.length - 1; i >= 0; i--) {
      const d = G.drops[i];
      d.vel.y -= 5.5 * dt; d.pos.addScaledVector(d.vel, dt);
      const box = room && room.known ? room.obstacleAt(d.pos.x, d.pos.z, 0) : null;
      const surface = box ? box.top : G.floorY;
      const fromSide = box && d.pos.y < box.top - 0.03 && d.vel.y < 0;        // beside a table, not over it: it goes on down
      if (!fromSide && d.pos.y - d.r * 0.6 <= surface) {
        land(d.pos.x, surface, d.pos.z, box, d.vol, d.life); root.remove(d.mesh); G.drops.splice(i, 1); continue;
      }
      if (d.pos.y < G.floorY - 0.5) { G.orbVol += d.vol; root.remove(d.mesh); G.drops.splice(i, 1); continue; }   // lost: it finds its way home
      const speed = d.vel.length(), stretch = 1 + Math.min(speed * 0.22, 0.9);
      d.mesh.position.copy(d.pos); d.mesh.scale.set(d.r / Math.sqrt(stretch), d.r * stretch, d.r / Math.sqrt(stretch));
      if (speed > 1e-3) d.mesh.quaternion.setFromUnitVectors(_a.set(0, 1, 0), d.vel.clone().normalize());
    }

    // ---- every pool: spread, hold its shape, run over the edge, feel a fingertip
    for (let p = G.pools.length - 1; p >= 0; p--) {
      const pool = G.pools[p]; reclip(pool, room);
      if (!pool.main) {                                  // a splash does not stay: after a while it creeps back to the body
        pool.life -= dt;
        if (pool.life <= 0) { pool.leaving = true; const dv = Math.min(pool.vol, V0 * 0.012 * dt + pool.vol * dt * 0.8); pool.vol -= dv; G.orbVol += dv; }
        if (pool.leaving && pool.vol < V0 * 1e-4) { G.orbVol += pool.vol; dropPool(pool); continue; }
      }
      const thick = thickOf(pool.vol), want = areaOf(pool.vol), rad = pool.rad, vel = pool.vel, lean = pool.lean;
      let area = 0; for (let i = 0; i < N; i++) area += 0.5 * rad[i] * rad[(i + 1) % N] * SIN;
      const pressure = Math.max(-1.5, Math.min(1.5, (want - area) / Math.max(want, 1e-6)));   // above zero: it wants to spread
      for (let i = 0; i < N; i++) {
        const l = (i + N - 1) % N, r = (i + 1) % N;
        const tension = (0.5 * (rad[l] / lean[l] + rad[r] / lean[r]) - rad[i] / lean[i]) * lean[i];   // the edge evens itself out
        vel[i] += (pressure * 1.8 + tension * 60 - vel[i] * 7) * dt;
        let next = rad[i] + vel[i] * dt;
        if (next > pool.clip[i]) {                       // at the edge of the table, or against a wall
          if (pool.box && pressure > 0.03) pool.over[i] += pressure * dt; else pool.over[i] = 0;
          next = pool.clip[i]; vel[i] = Math.min(vel[i], 0);
        } else pool.over[i] = Math.max(0, pool.over[i] - dt * 0.3);
        if (next < 0.004) { next = 0.004; vel[i] = Math.max(vel[i], 0); }
        rad[i] = next;
        if (pool.over[i] > 0.3 && pool.vol > V0 * 0.03) {                // it runs over: a drip falls from that edge
          const dv = Math.min(pool.vol * 0.3, Math.max(V0 * 0.05, (want - area) * thick * FILL * 0.6));
          pool.vol -= dv; pool.over[i] = 0; pool.over[l] = 0; pool.over[r] = 0;
          const dx = Math.cos(i * STEP), dz = Math.sin(i * STEP);
          G.spit(_a.set(pool.x + dx * (pool.clip[i] + 0.03), pool.y - 0.01, pool.z + dz * (pool.clip[i] + 0.03)),
            new THREE.Vector3(dx * 0.12, -0.1, dz * 0.12), dv, pool.main ? 1e9 : pool.life);
          sfx('drip', pool.x + dx * pool.clip[i], pool.y, pool.z + dz * pool.clip[i]);
        }
      }
      pool.uniforms.uThick.value += (thick * Math.min(1, 0.25 + pool.vol / (V0 * 0.002)) - pool.uniforms.uThick.value) * (1 - Math.exp(-8 * dt));
      pool.uniforms.uVoice.value = pool.main && G.mode === 'pooled' ? voice || 0 : 0;
      pool.uniforms.uGlow.value = pool.main ? 0.18 + 0.12 * Math.sin(G.time * 1.1) : 0.1;
      pool.uniforms.uRipple.value.z += dt;
      // fingertips, in the pool's own space
      const reach = radiusOf(pool.vol) + 0.06, h = pool.uniforms.uThick.value;
      for (let i = 0; i < 2; i++) {
        const hand = hands[i], f = pool.uniforms.uFinger.value[i];
        if (hand && hand.seen) f.set(hand.tip.x - pool.x, hand.tip.y - pool.y, hand.tip.z - pool.z); else f.set(9, 9, 9);
        const inside = Math.hypot(f.x, f.z) < reach - 0.05 && f.y - FINGER < h * 0.9 && f.y > -0.04;
        if (inside && !pool.touching[i]) {               // first contact: a ripple, and it knows it was touched
          pool.uniforms.uRipple.value.set(f.x, f.z, 0, 1); sfx('press', hand.tip.x, hand.tip.y, hand.tip.z, 0.7);
          if (pool.main && G.mode === 'pooled') G.woke = true;
        }
        pool.touching[i] = inside;
      }
    }
    return G;
  };
  // Everything back into the body at once (leaving the room, or a reset).
  G.reset = () => { while (G.pools.length) dropPool(G.pools[0]); for (const d of G.drops) root.remove(d.mesh); G.drops.length = 0; G.orbVol = V0; G.mode = 'whole'; G.scale = 1; stream.visible = false; };
  // For checks: all of the fluid, wherever it is. It should always come to V0.
  G.total = () => G.orbVol + G.pools.reduce((s, p) => s + p.vol, 0) + G.drops.reduce((s, d) => s + d.vol, 0);
  return G;
}
