// Things you press with a finger, made of the same fluid as the orb.
// A button is a dome of gel. A fingertip sinks into it and the gel rises round the finger; pushed further, the
// whole dome squashes and spreads; let go, it springs back and wobbles. It fires only when it has been pushed
// well in, never on a graze, and the ones that matter (approve) have to be held down.
import * as THREE from '../vendor/three.module.js';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=10';

const FINGER = 0.0085;                      // a fingertip's radius, metres
const FIRE = 0.5, REARM = 0.2;              // how far in it must go to fire, and how far out before it can fire again

const domeVertex = /* glsl */`
  uniform vec2 uSize;        // half width and half depth of the footprint (m)
  uniform float uH;          // height at rest (m)
  uniform float uPress;      // 0 at rest .. 1 pushed right in (below 0 it bulges out as it springs back)
  uniform vec2 uSway;        // the crown leaning sideways (m)
  uniform vec3 uFinger[2];   // fingertips in this dome's own space (m)
  uniform float uTime;
  uniform float uGrow;       // 0..1: it rises out of nothing when it appears
  varying vec3 vView;
  varying vec2 vUv;
  varying float vDent;
  void main() {
    vec3 u = position;                                   // a unit half ball, y up
    float prof = pow(max(u.y, 0.0), 0.72);               // fuller than a ball: a flat crown and steep sides
    float squash = (1.0 - 0.62 * uPress) * uGrow;
    float spread = 1.0 + 0.20 * uPress;                  // what is pushed down goes out sideways
    vec3 p = vec3(u.x * uSize.x * spread, prof * uH * squash, u.z * uSize.y * spread);
    p.y += 0.0005 * sin(uTime * 2.1 + u.x * 9.0 + u.z * 7.0) * prof;
    p.xz += uSway * prof;
    float dent = 0.0, top = uH * squash;
    for (int i = 0; i < 2; i++) {
      vec3 f = uFinger[i];
      float d = length(p.xz - f.xz);
      float under = f.y - ${FINGER} + d * d / 0.027;      // the underside of a ball the size of a fingertip
      float over = smoothstep(1.12, 0.8, length(f.xz / uSize));
      float pen = max(0.0, top - (f.y - ${FINGER})) * over;
      p.y += 0.30 * min(pen, uH) * smoothstep(0.005, 0.016, d) * smoothstep(0.044, 0.016, d) * prof;   // gel rising round the finger
      float push = max(0.0, p.y - max(under, 0.0004));
      p.y -= push; dent = max(dent, push);
    }
    vDent = dent / max(uH, 1e-4);
    vUv = u.xz * 0.5 + 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const domeFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform sampler2D uLabel;  // the legend, set inside the gel so it stretches and sinks with it
  uniform vec3 uInk;
  uniform float uLit;        // 0..1 a flash when it fires
  uniform float uFill;       // 0..1 how far a hold has got
  uniform float uDim;        // 1 = nothing to do with it right now
  varying vec3 vView;
  varying vec2 vUv;
  varying float vDent;
  ${GOO_SHADE}
  void main() {
    vec3 col = gooShade(vView, uRim, uGlow + vDent * 0.9 + uLit * 0.8, 0.0);
    vec2 uv = (vUv - 0.5) * 1.22 + 0.5;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    float ink = texture2D(uLabel, clamp(vec2(uv.x, 1.0 - uv.y), 0.0, 1.0)).a * inside;
    col += uInk * ink * (0.9 + 0.7 * uLit) * (1.0 - 0.72 * uDim);
    vec2 c = vUv - 0.5;
    float rr = length(c) * 2.0, ang = fract(atan(c.x, -c.y) / 6.2831853 + 1.0);
    float ring = smoothstep(0.78, 0.83, rr) * smoothstep(0.97, 0.92, rr);
    col += uRim * ring * (step(ang, uFill) * step(0.001, uFill) * 1.7 + 0.05);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const domeGeometry = new THREE.SphereGeometry(1, 56, 22, 0, Math.PI * 2, 0, Math.PI / 2);
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;

function legend(text, small) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 4;
  const draw = (t, s) => {
    const c = canvas.getContext('2d'); c.clearRect(0, 0, 256, 256);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    let size = 58; c.font = `700 ${size}px system-ui, sans-serif`;
    while (c.measureText(t).width > 212 && size > 26) { size -= 4; c.font = `700 ${size}px system-ui, sans-serif`; }
    c.fillText(t, 128, s ? 112 : 128);
    if (s) { c.font = '600 26px system-ui, sans-serif'; c.fillText(s, 128, 164); }
    tex.needsUpdate = true;
  };
  draw(text, small);
  return { tex, draw };
}

function dome(rim, time, size, height, label) {
  const uniforms = { uSize: { value: new THREE.Vector2(size[0], size[1]) }, uH: { value: height }, uPress: { value: 0 }, uSway: { value: new THREE.Vector2() },
    uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] }, uTime: time, uGrow: { value: 0 },
    uRim: rim, uGlow: { value: 0.05 }, uLabel: { value: label || blank }, uInk: { value: new THREE.Color(0xd8fff0) }, uLit: { value: 0 }, uFill: { value: 0 }, uDim: { value: 0 }, uTint: TINT };
  const mesh = new THREE.Mesh(domeGeometry, new THREE.ShaderMaterial({ vertexShader: domeVertex, fragmentShader: domeFragment, uniforms, defines: TINTED }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// Where every gel button sends its sounds, name ('press', 'fire', 'release') and world position: main.js sets it once.
export const SOFT = { sound: null };

// A pad of gel with a row of buttons on it, and optionally a card of text behind them.
// spec.buttons: [{ id, label, small, radius, hold (seconds it must be held), ink }]   spec.onPress(id)
// Build 7 (the wrist lays its buttons out itself): spec.pad === false leaves out the pad, spec.bloom === false keeps
// the group at full size while it appears (the buttons still rise out of nothing).
export function createPanel(scene, rimUniform, spec) {
  const time = { value: 0 };
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const _snd = new THREE.Vector3(), sfx = (name, b) => { const f = spec.onSound || SOFT.sound; if (f) f(name, b.mesh.getWorldPosition(_snd)); };
  const P = { group, buttons: [], shown: false, age: 0, grow: 0, growVel: 0, anchor: new THREE.Vector3(), aim: new THREE.Quaternion(), placed: false, away: 0 };
  const radii = spec.buttons.map((b) => b.radius || 0.027), gap = 0.012;
  const span = radii.reduce((s, r) => s + 2 * r, 0) + gap * (radii.length - 1);
  const wide = span + 0.05, deep = 2 * Math.max(...radii, 0.02) + 0.046;
  const pad = spec.pad === false ? null : dome(rimUniform, time, [wide / 2, deep / 2], 0.011, null); if (pad) group.add(pad.mesh);
  let x = -span / 2;
  spec.buttons.forEach((b, i) => {
    const r = radii[i], text = legend(b.label, b.small), d = dome(rimUniform, time, [r, r], r * 0.72, text.tex);
    d.mesh.position.set(x + r, 0.0065, 0); x += 2 * r + gap; group.add(d.mesh);
    if (b.ink) d.uniforms.uInk.value.set(b.ink);
    P.buttons.push({ id: b.id, ...d, text, radius: r, height: r * 0.72, hold: b.hold || 0, press: 0, vel: 0, armed: true, fired: false, fill: 0, lit: 0,
      sway: new THREE.Vector2(), swayVel: new THREE.Vector2(), last: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)], virtual: 0, enabled: true, label: b.label, small: b.small || '' });
  });
  // the card: a few lines of text standing behind the pad, leaning toward you
  let card = null;
  if (spec.card) {
    const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 320;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const w = Math.max(wide, 0.30), h = w * (320 / 768);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    mesh.position.set(0, 0.03 + h * 0.2, -(deep / 2 + h / 2 + 0.012)); mesh.rotation.x = -Math.PI / 2 + 0.5; group.add(mesh);
    card = { canvas, tex, mesh };
  }
  // lines: [{ text, size, colour, weight }]
  P.setCard = (lines) => {
    if (!card) return; const c = card.canvas.getContext('2d'); c.clearRect(0, 0, 768, 320);
    c.fillStyle = 'rgba(4, 12, 9, 0.86)'; c.beginPath(); c.roundRect(4, 4, 760, 312, 28); c.fill();
    c.lineWidth = 3; c.strokeStyle = 'rgba(125, 255, 190, 0.55)'; c.stroke();
    let y = 34; c.textBaseline = 'top'; c.textAlign = 'left';
    for (const line of lines) {
      const size = line.size || 34; c.font = `${line.weight || 500} ${size}px system-ui, sans-serif`; c.fillStyle = line.colour || '#d8fff0';
      const words = String(line.text).split(/\s+/); let row = '';
      for (const word of words) {                                   // wrap to the card
        const next = row ? row + ' ' + word : word;
        if (c.measureText(next).width > 700 && row) { c.fillText(row, 34, y); y += size * 1.25; row = word; } else row = next;
        if (y > 270) break;
      }
      if (row && y <= 280) { c.fillText(row, 34, y); y += size * 1.25; }
      y += 8;
    }
    card.tex.needsUpdate = true;
  };
  P.button = (id) => P.buttons.find((b) => b.id === id);
  P.label = (id, label, small) => { const b = P.button(id); if (b && (b.label !== label || b.small !== (small || ''))) { b.label = label; b.small = small || ''; b.text.draw(label, small); } };
  P.enable = (id, on) => { const b = P.button(id); if (b) b.enabled = !!on; };
  P.show = () => { if (!P.shown) { P.shown = true; P.age = 0; group.visible = true; for (const b of P.buttons) { b.armed = false; b.fired = false; b.fill = 0; } } };
  P.hide = () => { P.shown = false; };
  P.dispose = () => {                                                 // gone for good: its meshes, materials and legends
    scene.remove(group);
    for (const b of P.buttons) { b.mesh.material.dispose(); b.text.tex.dispose(); }
    if (pad) pad.mesh.material.dispose();
    if (card) { card.tex.dispose(); card.mesh.material.dispose(); card.mesh.geometry.dispose(); }
  };

  // Where it sits: within easy reach in front of you and below your eyes, tilted up to face you. It stays where it
  // is while you work at it, and only comes after you when you have walked or turned well away from it.
  const _f = new THREE.Vector3(), _t = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  // lowest(x, z): the least height it may sit at over that spot, so it rests on a desk and never sinks into one.
  P.follow = (eye, forward, dt, { ahead = 0.42, below = 0.33, jump = false, lowest = null } = {}) => {
    _f.copy(forward).setY(0); if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1); _f.normalize();
    _t.copy(eye).addScaledVector(_f, ahead); _t.y = eye.y - below;
    if (lowest) _t.y = Math.max(_t.y, lowest(_t.x, _t.z));
    const toIt = _z.subVectors(P.anchor, eye).setY(0), far = toIt.length(), off = far > 1e-3 ? toIt.normalize().dot(_f) : 1;
    P.away = far > 0.85 || off < 0.35 || Math.abs(P.anchor.y - _t.y) > 0.4 ? P.away + dt : 0;
    if (!P.placed || jump || P.away > 1.6) {
      P.anchor.copy(_t); P.away = 0;
      _f.negate();                                                    // from it toward you
      _r.crossVectors(UP, _f).normalize(); _n.copy(UP).multiplyScalar(0.8).addScaledVector(_f, 0.6).normalize(); _z.crossVectors(_r, _n);
      P.aim.setFromRotationMatrix(_m.makeBasis(_r, _n, _z));
      if (!P.placed || jump) { group.position.copy(P.anchor); group.quaternion.copy(P.aim); }
      P.placed = true;
    }
    const k = 1 - Math.exp(-5 * dt); group.position.lerp(P.anchor, k); group.quaternion.slerp(P.aim, k);
  };

  // A pointer standing in for a finger (the flat preview): press whatever button the ray passes through.
  const _c = new THREE.Vector3();
  P.pointer = (ray, down) => {
    let hit = null;
    if (down && P.shown) for (const b of P.buttons) { b.mesh.getWorldPosition(_c); const r = b.radius * group.scale.x; if (ray.distanceSqToPoint(_c) < r * r) hit = b; }
    for (const b of P.buttons) b.virtual = b === hit ? 1 : 0;
    return !!hit;
  };

  const _local = new THREE.Vector3();
  P.update = (hands, dt) => {
    dt = Math.min(dt, 0.05); time.value += dt; P.age += dt;
    // it blooms when it appears and sinks away when it goes
    const want = P.shown ? 1 : 0;
    P.growVel += ((want - P.grow) * 190 - P.growVel * (P.shown ? 15 : 26)) * dt; P.grow = Math.max(0, P.grow + P.growVel * dt);
    if (!P.shown && P.grow < 0.01) { P.grow = 0; P.growVel = 0; group.visible = false; return P; }
    if (spec.bloom !== false) group.scale.setScalar(0.55 + 0.45 * Math.min(P.grow, 1.15));
    group.updateMatrixWorld(true);
    if (pad) {
      pad.uniforms.uGrow.value = Math.min(P.grow, 1.3);
      for (let i = 0; i < 2; i++) {                                   // the pad itself gives under a finger too
        const h = hands[i], f = pad.uniforms.uFinger.value[i];
        if (h && h.seen) pad.mesh.worldToLocal(f.copy(h.tip)); else f.set(9, 9, 9);
      }
    }
    const live = P.shown && P.age > 0.55;                             // a hand that happens to be there when it appears presses nothing
    for (const b of P.buttons) {
      const u = b.uniforms; u.uGrow.value = Math.min(P.grow, 1.3); u.uDim.value += ((b.enabled ? 0 : 1) - u.uDim.value) * (1 - Math.exp(-8 * dt));
      let target = b.virtual, touching = b.virtual > 0;
      for (let i = 0; i < 2; i++) {
        const h = hands[i], f = u.uFinger.value[i];
        if (!h || !h.seen) { f.set(9, 9, 9); b.last[i].set(9, 9, 9); continue; }
        b.mesh.worldToLocal(_local.copy(h.tip)); f.copy(_local);
        const over = Math.hypot(f.x, f.z) < b.radius * 1.12 && f.y > -0.02 && f.y < b.height + 0.05;
        if (over) {
          const pen = b.height - (f.y - FINGER);                      // how far the fingertip is below the crown at rest
          if (pen > 0) {
            target = Math.max(target, Math.min(1, pen / (b.height * 0.9))); touching = true;
            if (b.last[i].x < 8) b.swayVel.x += THREE.MathUtils.clamp((f.x - b.last[i].x) * 1.6, -0.02, 0.02), b.swayVel.y += THREE.MathUtils.clamp((f.z - b.last[i].z) * 1.6, -0.02, 0.02);
          }
        }
        b.last[i].copy(f);
      }
      if (touching) {                                                 // the finger is in charge: it follows closely
        const before = b.press; b.press += (target * 0.85 - b.press) * (1 - Math.exp(-30 * dt)); b.vel = (b.press - before) / Math.max(dt, 1e-3);
      } else {                                                        // let go: a spring with too little damping, so it wobbles
        b.vel += (-300 * b.press - 8.5 * b.vel) * dt; b.press = Math.max(-0.35, b.press + b.vel * dt);
        if (b.wasTouching) { b.swayVel.x += (Math.random() - 0.5) * 0.03; b.swayVel.y += (Math.random() - 0.5) * 0.03; }
      }
      if (touching && !b.wasTouching && live) { b.squished = true; sfx('press', b); }            // the finger sinks in
      else if (!touching && b.wasTouching && b.squished) { b.squished = false; sfx('release', b); }   // it springs back
      b.wasTouching = touching;
      b.swayVel.x += (-240 * b.sway.x - 7 * b.swayVel.x) * dt; b.swayVel.y += (-240 * b.sway.y - 7 * b.swayVel.y) * dt;
      b.sway.x = THREE.MathUtils.clamp(b.sway.x + b.swayVel.x * dt, -0.006, 0.006); b.sway.y = THREE.MathUtils.clamp(b.sway.y + b.swayVel.y * dt, -0.006, 0.006);
      // firing
      const deep = b.press > FIRE * 0.85;
      if (b.press < REARM) { b.armed = true; b.fired = false; }
      if (live && b.enabled && deep && b.armed) {
        if (!b.hold) { b.armed = false; b.lit = 1; sfx('fire', b); spec.onPress && spec.onPress(b.id); }
        else if (!b.fired) { b.fill += dt / b.hold; if (b.fill >= 1) { b.fired = true; b.armed = false; b.lit = 1; sfx('fire', b); spec.onPress && spec.onPress(b.id); } }
      }
      if (!deep || !b.enabled) b.fill = Math.max(0, b.fill - dt * 2.5);
      b.lit = Math.max(0, b.lit - dt * 2.2);
      u.uPress.value = b.press; u.uSway.value.copy(b.sway); u.uLit.value = b.lit; u.uFill.value = b.fired ? 1 : b.fill;
    }
    return P;
  };
  return P;
}
