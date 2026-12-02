// The wrist: a bracer of the orb's own goo, worn round the left wrist (?hand=right puts it on the right) two
// centimetres toward the elbow from the wrist joint, like a watch. A bead on top of the ring opens and closes a gel
// display that flows out of the ring along the back of the forearm toward the elbow. Only the other hand presses it.
// The display is a small set of pages (the controls, the words, a question from Aevren, the room). Each page lays out
// its own gel buttons and draws its own face; a later build adds a page with W.addPage() and its tab appears by itself.
//
// The display, as a page sees it: u runs along the forearm the way you read (metres, 0 at the left end), v across it
// (metres, 0 in the middle, up as you read: away from you when you look at it like a watch). W.zone(name) gives the
// parts of it (u0, u1, v0, v1): 'face' next to the ring, 'main' beyond it, 'body' both. The tab column sits at the far
// end and belongs to the wrist.
import * as THREE from '../vendor/three.module.js';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=7';
import { createPanel } from './soft.js?v=7';

const FINGER = 0.0085;
// The bracer (m): how far toward the elbow the ring sits, its half width across the wrist and half depth through it,
// the thickness of its tube, the bead's radius.
export const BRACER = { back: 0.02, across: 0.031, deep: 0.0235, tube: 0.0052, bead: 0.0085 };
// The display (m): its length along the forearm and width across it, how thick the gel is, the radius it is bent to
// round the arm, how much it rises toward the elbow (the arm gets thicker), and how far it floats over the ring.
export const SLAB = { L: 0.17, W: 0.078, H: 0.0042, bend: 0.06, rise: 0.06, lift: 0.0022, from: 0.006 };
const ZONES = { face: [0.018, 0.064], main: [0.067, 0.144], body: [0.018, 0.144] };   // distances from the ring (m)
const TAB_D = 0.1585, TAB_R = 0.0085, TAB_STEP = 0.0195;
const CW = 1024, CH = Math.round(CW * SLAB.W / SLAB.L);   // the face canvas: square pixels on the display
const AMBER = new THREE.Color(0xffb347);

// ---------------------------------------------------------------- shaders
const ringVertex = /* glsl */`
  uniform vec2 uAxes;      // the ring's centre line: half width across the wrist, half depth through it (m)
  uniform float uTube;     // thickness of the goo (m)
  uniform float uTime;
  uniform float uOpen;     // 0..1 the display is out: the top swells where it leaves the ring
  uniform float uShiver;   // 0..1 a touch on the bead sends a shiver round the ring
  varying vec3 vView;
  varying vec3 vNormal;
  vec3 ring(float th, float ph) {
    vec2 c = vec2(cos(th) * uAxes.x, sin(th) * uAxes.y);
    vec2 n = normalize(vec2(cos(th) * uAxes.y, sin(th) * uAxes.x));
    float top = max(sin(th), 0.0);
    float t = uTube * (1.0 + 0.16 * sin(3.0 * th + uTime * 0.8) + 0.09 * sin(7.0 * th - uTime * 1.3 + 1.7)
                     + 0.45 * pow(top, 5.0) + 0.35 * uOpen * pow(top, 14.0));
    t *= 1.0 + 0.22 * uShiver * sin(11.0 * th - uTime * 24.0);
    return vec3(c + n * cos(ph) * t, sin(ph) * t * 1.3);
  }
  void main() {
    float th = position.x * 6.2831853, ph = position.y * 6.2831853;
    vec3 p = ring(th, ph), a = ring(th + 0.01, ph) - p, b = ring(th, ph + 0.01) - p;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz; vNormal = normalize(normalMatrix * cross(a, b));
    gl_Position = projectionMatrix * mv;
  }
`;
const gooFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  varying vec3 vView;
  varying vec3 vNormal;
  ${GOO_SHADE}
  void main() { gl_FragColor = vec4(gooShadeN(vView, normalize(vNormal), uRim, uGlow, 0.0), 1.0); }
`;
const beadVertex = /* glsl */`
  varying vec3 vView;
  varying vec3 vNormal;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
const slabVertex = /* glsl */`
  uniform float uLen;      // how far it reaches from the ring right now (m): it grows when it opens
  uniform float uFull;     // its full length (m)
  uniform float uFrom;     // where it leaves the ring (m)
  uniform float uWid;
  uniform float uH;
  uniform float uBend, uRise, uLift;
  uniform float uSgn;      // +1: it runs to the right of the ring as you read it, -1: to the left
  uniform float uTime;
  uniform float uJiggle;   // 0..1 it wobbles after a page changes
  uniform vec3 uFinger[2]; // fingertips: distance along it, across it, height over its base (m)
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec2 vFace;
  varying float vDent;
  float gA, gB;
  // Where it leaves the ring it is pinched to a neck, as if it were pouring out of it.
  float neck(float d) { return 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.016, d - uFrom)); }
  // The gel's height over its base at (distance along from the ring, distance across), and how far a finger pushed it in.
  float height(vec2 q, out float dent) {
    float s = pow(pow(abs(q.x - uFrom - gA) / gA, 5.0) + pow(abs(q.y) / (gB * neck(q.x)), 5.0), 0.2);   // 0 in the middle, 1 at the edge
    float grow = clamp(uLen / uFull, 0.0, 1.3);
    float h = uH * pow(max(1.0 - pow(min(s, 1.0), 6.0), 0.0), 0.45);            // a flat top and a steep, round lip
    h *= 1.0 + 0.8 * (1.0 - smoothstep(0.15, 1.0, grow)) * smoothstep(0.35, 1.0, (q.x - uFrom) / max(uLen, 1e-3));   // a fat front while it flows out
    h *= 1.0 + uJiggle * 0.3 * sin(uTime * 19.0 - q.x * 70.0);
    h += 0.00035 * sin(uTime * 1.7 + q.x * 60.0 + q.y * 40.0) * (1.0 - min(s, 1.0));
    dent = 0.0;
    for (int i = 0; i < 2; i++) {
      vec3 f = uFinger[i];
      float r = length(q - f.xy);
      float pen = max(0.0, h - (f.z - ${FINGER}));
      h += 0.3 * min(pen, uH) * smoothstep(0.005, 0.016, r) * smoothstep(0.045, 0.016, r) * (1.0 - min(s, 1.0));
      float under = f.z - ${FINGER} + r * r / 0.027;
      float push = max(0.0, h - max(under, 0.0003)); h -= push; dent = max(dent, push);
    }
    return h;
  }
  vec3 surf(vec2 q, out float dent) {
    float h = height(q, dent), rr = uBend + h + uRise * q.x + uLift, th = q.y / uBend;
    return vec3(uSgn * q.x, rr * cos(th) - uBend, -rr * sin(th));
  }
  void main() {
    gA = max(uLen * 0.5, 0.003); gB = uWid * 0.5;
    float s = position.x, a = position.y * 6.2831853, ca = cos(a), sa = sin(a);
    float R = pow(pow(abs(ca) / gA, 5.0) + pow(abs(sa) / gB, 5.0), -0.2);       // a rounded rectangle
    vec2 q = vec2(uFrom + gA + ca * s * R, 0.0); q.y = sa * s * R * neck(q.x);
    float dent, d1, d2;
    vec3 p = surf(q, dent), dx = surf(q + vec2(0.0012, 0.0), d1) - p, dy = surf(q + vec2(0.0, 0.0012), d2) - p;
    vDent = dent / uH;
    vNormal = normalize(normalMatrix * (cross(dx, dy) * uSgn));
    vFace = vec2(uSgn > 0.0 ? q.x / uFull : 1.0 - q.x / uFull, 0.5 + q.y / uWid);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz; gl_Position = projectionMatrix * mv;
  }
`;
const slabFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform sampler2D uFace;   // the page: words and marks, drawn inside the gel
  uniform float uInk;
  uniform sampler2D uSheet;  // a tall sheet of words shown through a window, for pages that scroll
  uniform vec4 uSheetRect;   // the window on the face (u0, v0, u1, v1)
  uniform vec2 uSheetWin;    // how far down the sheet it is, how much of the sheet it shows (0..1 of the sheet)
  uniform float uSheetOn;
  uniform vec4 uGlyph;       // a little drop of goo that shows what Aevren is doing: where (u, v), size (m), on
  uniform vec4 uMood;        // idle, listening, thinking, speaking (0..1 each)
  uniform float uLevel;
  uniform float uTime;
  uniform vec2 uScale;       // metres per face unit, along and across
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec2 vFace;
  varying float vDent;
  ${GOO_SHADE}
  vec4 glyph(vec2 f) {
    vec2 p = (f - uGlyph.xy) * uScale; float s = uGlyph.z;
    if (dot(p, p) > 16.0 * s * s) return vec4(0.0);
    float ang = atan(p.y, p.x);
    float r0 = s * (1.0 + 0.07 * sin(uTime * 1.3) * uMood.x + uLevel * 0.25 * uMood.w);
    r0 *= 1.0 + uMood.w * (0.10 + 0.35 * uLevel) * sin(3.0 * ang + uTime * 9.0) + 0.05 * uMood.y * sin(uTime * 3.0);
    float F = r0 * r0 / max(dot(p, p), 1e-9);
    for (int i = 0; i < 3; i++) {                                           // thinking: three drops go round and merge
      float t = uTime * 2.2 + float(i) * 2.0944;
      vec2 c = vec2(cos(t), sin(t)) * s * 1.55;
      F += uMood.z * (0.42 * s) * (0.42 * s) / max(dot(p - c, p - c), 1e-9);
    }
    float fill = smoothstep(0.9, 1.1, F);
    float rimIn = fill * (1.0 - smoothstep(1.05, 2.4, F));                  // the drop's lit edge, inside it
    float halo = (1.0 - fill) * smoothstep(0.5, 1.0, F) * 0.35;
    float spec = fill * smoothstep(0.36 * s, 0.08 * s, length(p - vec2(-0.3, 0.36) * s));
    float k = fract(uTime * 0.7), ring = uMood.y * (1.0 - k) * exp(-pow((length(p) - s * (1.35 + 1.4 * k)) / (0.12 * s), 2.0));
    return vec4(uRim * (rimIn * 1.25 + halo + ring) + vec3(0.9) * spec, fill);
  }
  void main() {
    vec3 col = gooShadeN(vView, normalize(vNormal), uRim, uGlow + vDent * 0.9, 0.0);
    vec2 f = vFace;
    float inside = step(0.0, f.x) * step(f.x, 1.0);
    vec4 t = texture2D(uFace, clamp(f, 0.0, 1.0)) * inside;
    if (uSheetOn > 0.5) {
      vec2 w = (f - uSheetRect.xy) / (uSheetRect.zw - uSheetRect.xy);
      if (w.x >= 0.0 && w.x <= 1.0 && w.y >= 0.0 && w.y <= 1.0) {
        vec4 s = texture2D(uSheet, vec2(w.x, 1.0 - (uSheetWin.x + (1.0 - w.y) * uSheetWin.y)));
        s.a *= smoothstep(0.0, 0.07, w.y) * smoothstep(1.0, 0.93, w.y);
        t = vec4(t.rgb * t.a + s.rgb * s.a, min(1.0, t.a + s.a));
        t.rgb /= max(t.a, 1e-3);
      }
    }
    // the words sit in front of the gloss: the highlight is damped under them, so a reflection never washes them out
    col = col * (1.0 - 0.7 * t.a) + t.rgb * t.a * uInk;
    if (uGlyph.w > 0.5) { vec4 g = glyph(f); col = mix(col, vec3(0.01, 0.012, 0.014), g.a * 0.8) + g.rgb; }
    gl_FragColor = vec4(col, 1.0);
  }
`;

function ringGeometry(seg = 72, around = 12) {
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= around; j++) pos.push(i / seg, j / around, 0);
  for (let i = 0; i < seg; i++) for (let j = 0; j < around; j++) {
    const a = i * (around + 1) + j, b = a + around + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function slabGeometry(sgn, rings = 14, seg = 96) {          // wound to face up whichever way it runs
  const pos = [], idx = [];
  for (let r = 0; r <= rings; r++) { const s = 1 - Math.pow(1 - r / rings, 1.7); for (let k = 0; k <= seg; k++) pos.push(s, k / seg, 0); }
  for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) {
    const a = r * (seg + 1) + k, b = a + seg + 1;
    if (sgn < 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

// ---------------------------------------------------------------- the bracer
// side: 'left' or 'right', the wrist it is worn on.
export function createWrist(scene, rimUniform, { side = 'left' } = {}) {
  const ringRight = side === 'left';                 // on the left arm the ring is at the right end as you read
  const sgn = ringRight ? -1 : 1;                    // which way the display runs from the ring, as you read
  const W = { side, open: true, tracked: false, page: null, modal: null, back: null, pages: [], clock: 0, waiting: false, useHands: false,
              on: { press: null, toggle: null, page: null },    // hooks for others (sound, logs): (pageId, buttonId), (open), (pageId)
              grow: 0, growVel: 0, jiggle: 0, beadPress: 0, beadVel: 0, shiver: 0, armed: true, lastTap: -9, taps: 0, closingAt: 0 };
  const time = { value: 0 };
  const root = new THREE.Group(); root.visible = false; scene.add(root);         // the ring and the bead
  W.root = root;                                                                  // where it is (sounds come from it)
  const display = new THREE.Group(); display.visible = false; scene.add(display); // the gel slab
  const ring = new THREE.Mesh(ringGeometry(), new THREE.ShaderMaterial({ vertexShader: ringVertex, fragmentShader: gooFragment, defines: TINTED,
    uniforms: { uAxes: { value: new THREE.Vector2(BRACER.across, BRACER.deep) }, uTube: { value: BRACER.tube }, uTime: time, uOpen: { value: 0 }, uShiver: { value: 0 },
      uRim: rimUniform, uGlow: { value: 0.12 }, uTint: TINT } }));
  ring.frustumCulled = false; root.add(ring);
  const beadRim = { value: new THREE.Color() };
  const bead = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ vertexShader: beadVertex, fragmentShader: gooFragment, defines: TINTED,
    uniforms: { uRim: beadRim, uGlow: { value: 0.3 }, uTint: TINT } }));
  root.add(bead);
  const beadHome = new THREE.Vector3(0, BRACER.deep + BRACER.tube * 1.45 + BRACER.bead * 0.55, 0);
  bead.position.copy(beadHome);

  // the face: one canvas the current page draws on, shown inside the gel
  const canvas = document.createElement('canvas'); canvas.width = CW; canvas.height = CH;
  const faceTex = new THREE.CanvasTexture(canvas); faceTex.anisotropy = 8;
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  const su = {
    uLen: { value: 0 }, uFull: { value: SLAB.L }, uFrom: { value: SLAB.from }, uWid: { value: SLAB.W }, uH: { value: SLAB.H }, uBend: { value: SLAB.bend }, uRise: { value: SLAB.rise }, uLift: { value: SLAB.lift },
    uSgn: { value: sgn }, uTime: time, uJiggle: { value: 0 }, uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] },
    uRim: rimUniform, uGlow: { value: 0.08 }, uTint: TINT, uFace: { value: faceTex }, uInk: { value: 1 },
    uSheet: { value: blank }, uSheetRect: { value: new THREE.Vector4() }, uSheetWin: { value: new THREE.Vector2(0, 1) }, uSheetOn: { value: 0 },
    uGlyph: { value: new THREE.Vector4() }, uMood: { value: new THREE.Vector4(1, 0, 0, 0) }, uLevel: { value: 0 }, uScale: { value: new THREE.Vector2(SLAB.L, SLAB.W) },
  };
  const slab = new THREE.Mesh(slabGeometry(sgn), new THREE.ShaderMaterial({ vertexShader: slabVertex, fragmentShader: slabFragment, uniforms: su, defines: TINTED }));
  slab.frustumCulled = false; display.add(slab);

  // ---- where things are on the display
  const uOf = (d) => (ringRight ? SLAB.L - d : d);               // distance from the ring -> u as you read
  W.zone = (name) => { const z = ZONES[name] || ZONES.body, a = uOf(z[0]), b = uOf(z[1]); return { u0: Math.min(a, b), u1: Math.max(a, b), v0: -SLAB.W / 2, v1: SLAB.W / 2 }; };
  W.u = uOf;
  const view = {                                                  // for a page drawing its face: metres -> canvas pixels
    width: CW, height: CH, ringRight,
    x: (u) => (u / SLAB.L) * CW, y: (v) => (0.5 - v / SLAB.W) * CH, px: (m) => (m / SLAB.L) * CW,
  };
  W.view = view;
  // a point on the gel's top surface, in the display's own space (x along it as you read from the ring, y up, z down the page)
  function surface(u, v, out, over = 0) {
    const d = ringRight ? SLAB.L - u : u, th = v / SLAB.bend, rr = SLAB.bend + SLAB.H + SLAB.rise * d + SLAB.lift + over;
    return out.set(sgn * d, rr * Math.cos(th) - SLAB.bend, -rr * Math.sin(th));
  }
  function place(panel, specs) {                                  // lay a page's buttons on the bent gel
    panel.buttons.forEach((b, i) => {
      const s = specs[i]; b.u = s.u; b.v = s.v;
      surface(s.u, s.v, b.mesh.position, -0.0008); b.mesh.rotation.set(-s.v / SLAB.bend, 0, 0);
    });
  }
  function build(page) {
    if (page.panel) page.panel.dispose();
    page.panel = null;
    if (!page.buttons || !page.buttons.length) return;
    page.panel = createPanel(scene, rimUniform, {
      pad: false, bloom: false,
      buttons: page.buttons.map((b) => ({ id: b.id, label: b.label, small: b.small, radius: b.radius || 0.018, hold: b.hold || 0, ink: b.ink })),
      onPress: (id) => pressed(page, id),
    });
    place(page.panel, page.buttons);
  }

  // ---- pages
  // spec: { id, tab (a short label, or none for a page that only opens itself, like a question), order, modal,
  //         buttons: [{ id, label, small, u, v, radius, hold, ink }], press(id, page), face(g, view, page),
  //         update(dt, page, frame), enter(page), leave(page) }
  W.addPage = (spec) => {
    const page = { order: W.pages.length, ...spec, panel: null, dirty: true };
    W.pages = W.pages.filter((p) => p.id !== page.id).concat(page).sort((a, b) => a.order - b.order);
    build(page); if (page.tab) tabs();
    if (!W.page && !page.modal) W.go(page.id);
    return page;
  };
  W.get = (id) => W.pages.find((p) => p.id === id) || null;
  W.panel = (id) => { const p = W.get(id); return p ? p.panel : null; };
  W.button = (pageId, id) => { const P = W.panel(pageId); return P ? P.button(id) : null; };
  // A page's buttons can change (the lamps that are known): its panel is made again.
  W.setButtons = (id, buttons) => { const p = W.get(id); if (!p) return; p.buttons = buttons; build(p); if (W.page === p && W.open && W.grow > 0.5) p.panel && p.panel.show(); };
  W.redraw = (id) => { const p = id ? W.get(id) : W.page; if (p) p.dirty = true; };
  // A button's own rim colour, instead of the mood's (the scenes wear their colours, the lamps theirs); null: the mood's.
  W.rimOf = (pageId, id, colour) => {
    const b = W.button(pageId, id); if (!b) return;
    if (!colour) { b.uniforms.uRim = rimUniform; return; }
    if (b.uniforms.uRim === rimUniform) b.uniforms.uRim = { value: new THREE.Color() };
    b.uniforms.uRim.value.copy(colour);
  };

  let tabPanel = null, tabPages = [];
  function tabs() {
    if (tabPanel) tabPanel.dispose();
    tabPages = W.pages.filter((p) => p.tab);
    const n = tabPages.length, top = ((n - 1) * TAB_STEP) / 2;
    tabPanel = createPanel(scene, rimUniform, { pad: false, bloom: false,
      buttons: tabPages.map((p) => ({ id: p.id, label: p.tab, radius: TAB_R })), onPress: (id) => { if (W.on.press) W.on.press('tabs', id); W.go(id); } });
    place(tabPanel, tabPages.map((p, i) => ({ u: uOf(TAB_D), v: top - i * TAB_STEP })));
    W.tabs = tabPanel;
    if (W.open && W.grow > 0.5 && !W.modal) tabPanel.show();
  }
  function pressed(page, id) {
    if (!W.open || W.page !== page) return;
    if (W.on.press) W.on.press(page.id, id);
    if (page.press) page.press(id, page, W);
  }
  function switchTo(page) {
    if (W.page === page) return;
    const old = W.page;
    if (old) { if (old.panel) old.panel.hide(); if (old.leave) old.leave(old, W); }
    W.page = page; page.dirty = true; W.jiggle = 1; su.uSheetOn.value = 0; su.uGlyph.value.w = 0;
    if (page.enter) page.enter(page, W);
    if (W.open && W.grow > 0.5 && page.panel) page.panel.show();
    if (W.on.page) W.on.page(page.id);
  }
  // Go to a page. While a question is up, this is where it goes back to afterwards.
  W.go = (id) => {
    const page = W.get(id); if (!page) return;
    if (W.modal && !page.modal) { W.back = page; return; }
    switchTo(page);
  };
  // A page that takes over until it is done (a question from Aevren): it opens the display if it was closed.
  W.interrupt = (id) => {
    const page = W.get(id); if (!page) return;
    if (!W.modal) W.back = W.page;
    W.modal = id; if (tabPanel) tabPanel.hide();
    switchTo(page); W.setOpen(true);
  };
  W.release = (id) => {
    if (W.modal !== id) return;
    W.modal = null;
    switchTo(W.back && W.back !== W.get(id) ? W.back : W.pages.find((p) => !p.modal));
    if (W.open && W.grow > 0.5 && tabPanel) tabPanel.show();
  };
  // A page can show a tall sheet of words through a window and move it: rect in metres on the display.
  W.setSheet = (texture, rect, span) => {
    su.uSheet.value = texture || blank; su.uSheetOn.value = texture ? 1 : 0;
    if (rect) su.uSheetRect.value.set(rect.u0 / SLAB.L, 0.5 + rect.v0 / SLAB.W, rect.u1 / SLAB.L, 0.5 + rect.v1 / SLAB.W);
    if (span !== undefined) su.uSheetWin.value.y = span;
  };
  W.setSheetOffset = (offset) => { su.uSheetWin.value.x = offset; };
  W.setGlyph = (u, v, size) => { su.uGlyph.value.set(u / SLAB.L, 0.5 + v / SLAB.W, size, 1); };

  // ---- opening and closing
  W.setOpen = (on) => {
    on = !!on; if (W.open === on) return;
    W.open = on; W.closingAt = W.clock;
    const panels = [W.page && W.page.panel, W.modal ? null : tabPanel];
    for (const P of panels) if (P && !on) P.hide();
    if (W.page) W.page.dirty = true;
  };
  function tap() {                                                // the bead, touched or clicked
    if (W.clock - W.lastTap < 0.6) return false;                  // a second tap this soon is the same tap
    W.lastTap = W.clock; W.taps++; W.setOpen(!W.open); W.beadVel -= 9; W.shiver = 1;
    if (W.on.toggle) W.on.toggle(W.open);
    return true;
  }
  W.tap = tap;

  // ---- following the wrist: rigid, with only enough smoothing to take out the tracking's tremor. A One Euro filter:
  // at rest it smooths hard (a cut-off of 1.5 Hz), and the faster the wrist moves the less it smooths, so it never trails.
  const pose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), ok: false, vel: new THREE.Vector3(), turn: 0 };
  const _N = new THREE.Vector3(), _U = new THREE.Vector3(), _R = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
  const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);   // ring axes -> display axes
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  // The frame comes from the back of the hand and the way the fingers point, nothing else. (Build 7 first took the
  // across-direction from the thumb, and a real left hand reads the thumb the mirror way from the preview's stand-in arm:
  // on the owner's left wrist the display ran out over the hand, upside down. Owner, 2026-12-02 12:03.)
  const _E = new THREE.Vector3();
  function frameOf(h) {
    _N.copy(h.back).normalize();
    _E.copy(h.toward).addScaledVector(_N, -h.toward.dot(_N)).negate();   // toward the elbow, along the back of the forearm
    if (_E.lengthSq() < 1e-6) return false;                       // the hand seen edge on: keep the last frame
    _E.normalize();
    _R.copy(_E).multiplyScalar(sgn);                              // as you read: on the left arm toward the hand, on the right toward the elbow
    _U.crossVectors(_N, _R).normalize();                          // up as you read: away from you when you look at it like a watch
    _p.copy(h.wrist).addScaledVector(_E, BRACER.back);           // the ring sits a little toward the elbow from the wrist joint
    _q.setFromRotationMatrix(_m.makeBasis(_U, _N, _R));
    return true;
  }
  const _d = new THREE.Vector3();
  function follow(dt) {
    if (!pose.ok) { pose.pos.copy(_p); pose.quat.copy(_q); pose.vel.set(0, 0, 0); pose.turn = 0; pose.ok = true; return; }
    const ad = alpha(2.0, dt);                                     // how fast it is going, itself smoothed: a tremor averages out
    pose.vel.lerp(_d.subVectors(_p, pose.pos).divideScalar(dt), ad);
    pose.turn += (pose.quat.angleTo(_q) / dt - pose.turn) * ad;
    pose.pos.lerp(_p, alpha(1.5 + 60 * pose.vel.length(), dt));
    pose.quat.slerp(_q, alpha(2.0 + 1.5 * pose.turn, dt));
  }
  W.pose = pose;
  W.snap = () => { pose.ok = false; };
  W.parts = { root, ring, bead, display, slab, face: canvas };      // for a console, and checks

  // ---- the preview's pointer: a click on the bead toggles it, a click on a button presses it
  const _c = new THREE.Vector3();
  W.pointer = (ray, down) => {
    const panels = [W.page && W.page.panel, tabPanel];
    if (!down) { for (const P of panels) if (P) P.pointer(ray, false); return false; }
    if (!W.tracked) return false;
    bead.getWorldPosition(_c);
    if (ray.distanceSqToPoint(_c) < (BRACER.bead * 1.7) ** 2) { tap(); return true; }
    if (!W.open) return false;
    for (const P of panels) if (P && P.shown && P.pointer(ray, true)) return true;
    return false;
  };

  // ---- every frame. frame: { wearer (the hand it is worn on, or null), others (the hands that may press it),
  //      phase (Aevren's: idle, listening, thinking, speaking), level (voice 0..1), waiting (a question is up) }
  const _local = new THREE.Vector3(), _inv = new THREE.Matrix4(), mood = new THREE.Vector4(1, 0, 0, 0), _goal = new THREE.Vector4();
  W.update = (dt, frame) => {
    dt = Math.min(dt, 0.05); W.clock += dt; time.value += dt;
    const h = frame.wearer, others = frame.others || [];
    W.tracked = !!(h && h.seen);
    if (W.tracked) { frameOf(h); follow(Math.max(dt, 1e-3)); }
    else pose.ok = false;                                         // found again: it snaps to the wrist, no slide
    root.visible = W.tracked;
    root.position.copy(pose.pos); root.quaternion.copy(pose.quat); root.updateMatrixWorld(true);
    // the display hangs off the top of the ring
    display.position.copy(pose.pos).addScaledVector(_U.set(0, 1, 0).applyQuaternion(pose.quat), BRACER.deep);
    display.quaternion.copy(pose.quat).multiply(TURN); display.updateMatrixWorld(true);

    // ---- the bead: a tap with the other hand's fingertip
    let touch = 0;
    bead.getWorldPosition(_c);
    let nearest = 9;
    for (const o of W.tracked ? others : []) {
      if (!o || !o.seen) continue;
      const d = o.tip.distanceTo(_c); nearest = Math.min(nearest, d);
      touch = Math.max(touch, (BRACER.bead + FINGER - d) / BRACER.bead);
    }
    if (nearest > 0.04) W.armed = true;                           // only a finger that went well away can tap again
    if (touch > 0.12 && W.armed) { W.armed = false; tap(); }
    if (touch > 0) { const goal = Math.min(0.6, touch); W.beadVel = (goal - W.beadPress) / Math.max(dt, 1e-3) * 0.5; W.beadPress += (goal - W.beadPress) * (1 - Math.exp(-30 * dt)); }
    else { W.beadVel += (-260 * W.beadPress - 7 * W.beadVel) * dt; W.beadPress = THREE.MathUtils.clamp(W.beadPress + W.beadVel * dt, -0.4, 0.7); }
    const sq = W.beadPress, pulse = W.waiting ? 0.5 + 0.5 * Math.sin(W.clock * 5.5) : 0;
    bead.scale.set(BRACER.bead * (1 + 0.55 * sq), BRACER.bead * (1 - sq) * (1 + 0.12 * pulse), BRACER.bead * (1 + 0.55 * sq));
    bead.position.copy(beadHome).setY(beadHome.y - BRACER.bead * sq * 0.6);
    beadRim.value.copy(rimUniform.value).lerp(AMBER, W.waiting ? 0.55 + 0.45 * pulse : 0);
    bead.material.uniforms.uGlow.value = 0.25 + (W.waiting ? 0.9 * pulse : 0) + (W.open ? 0.1 : 0.35 * (0.5 + 0.5 * Math.sin(W.clock * 1.6)));
    W.shiver = Math.max(0, W.shiver - dt * 2.2); ring.material.uniforms.uShiver.value = W.shiver;

    // ---- the display flows out of the ring, or back into it, on a spring with a little too little damping
    const want = W.open && W.tracked ? 1 : 0;
    if (!W.open && W.clock - W.closingAt < 0.12) { /* the buttons sink first */ }
    else W.growVel += ((want - W.grow) * (want ? 150 : 260) - W.growVel * (want ? 10 : 25)) * dt;
    W.grow = Math.max(0, W.grow + W.growVel * dt);
    if (W.grow < 0.002 && !want) { W.grow = 0; W.growVel = 0; }
    display.visible = W.tracked && W.grow > 0.004;
    su.uLen.value = (SLAB.L - SLAB.from) * Math.min(W.grow, 1.25);
    ring.material.uniforms.uOpen.value = Math.min(W.grow, 1);
    W.jiggle = Math.max(0, W.jiggle - dt * 2.5); su.uJiggle.value = W.jiggle * W.jiggle;
    if (W.open && W.tracked && W.grow > 0.3) {                     // the buttons rise as the gel reaches each of them (below)
      if (W.page && W.page.panel) W.page.panel.show();
      if (tabPanel && !W.modal) tabPanel.show();
    }
    if (!W.tracked) { if (W.page && W.page.panel) W.page.panel.hide(); if (tabPanel) tabPanel.hide(); }

    // ---- fingertips on the gel: they dent it, and press the buttons
    _inv.copy(display.matrixWorld).invert();
    for (let i = 0; i < 2; i++) {
      const o = others[i], f = su.uFinger.value[i];
      if (!W.tracked || !o || !o.seen) { f.set(9, 9, 9); continue; }
      _local.copy(o.tip).applyMatrix4(_inv);
      const d = sgn * _local.x, th = Math.atan2(-_local.z, _local.y + SLAB.bend), rr = Math.hypot(_local.y + SLAB.bend, _local.z);
      f.set(d, th * SLAB.bend, rr - (SLAB.bend + SLAB.rise * d + SLAB.lift));
    }
    const pressing = W.tracked && W.open ? others : [];
    const front = SLAB.from + (SLAB.L - SLAB.from) * Math.min(W.grow, 1.25);
    const reveal = (P) => {                                       // a button is only there once the gel has flowed past it
      for (const b of P.buttons) {
        const d = ringRight ? SLAB.L - b.u : b.u, k = THREE.MathUtils.clamp((front - d + b.radius * 0.3) / (b.radius * 1.6), 0, 1);
        b.uniforms.uGrow.value *= k; b.mesh.scale.setScalar(0.3 + 0.7 * k); b.mesh.visible = k > 0.01;
      }
    };
    for (const p of W.pages) if (p.panel) {
      p.panel.group.position.copy(display.position); p.panel.group.quaternion.copy(display.quaternion);
      p.panel.update(p === W.page ? pressing : [], dt); reveal(p.panel);
      p.panel.group.visible = W.tracked && (p.panel.shown || p.panel.grow > 0.01);
    }
    if (tabPanel) {
      tabPanel.group.position.copy(display.position); tabPanel.group.quaternion.copy(display.quaternion);
      for (const b of tabPanel.buttons) {                         // the page you are on is lit, and pressing it does nothing
        const here = W.page && b.id === W.page.id;
        b.uniforms.uInk.value.copy(here ? rimUniform.value : _ink); b.uniforms.uGlow.value = here ? 0.55 : 0.05;
      }
      tabPanel.update(W.modal ? [] : pressing, dt); reveal(tabPanel);
      tabPanel.group.visible = W.tracked && (tabPanel.shown || tabPanel.grow > 0.01);
    }

    // ---- the little goo drop on the face follows Aevren's phase
    const ph = frame.phase === 'listening' || frame.phase === 'arming' ? 1 : frame.phase === 'thinking' ? 2 : frame.phase === 'speaking' ? 3 : 0;
    _goal.set(ph === 0 ? 1 : 0, ph === 1 ? 1 : 0, ph === 2 ? 1 : 0, ph === 3 ? 1 : 0);
    mood.lerp(_goal, 1 - Math.exp(-5 * dt)); su.uMood.value.copy(mood); su.uLevel.value = frame.level || 0;

    // ---- the page itself
    if (W.page) {
      if (W.page.update) W.page.update(dt, W.page, frame, W);
      if (W.page.dirty && W.page.face) { W.page.dirty = false; const g = canvas.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, CW, CH); W.page.face(g, view, W.page, W); faceTex.needsUpdate = true; }
    }
    return W;
  };
  const _ink = new THREE.Color(0xd8fff0);
  return W;
}

// ---------------------------------------------------------------- the flat preview's stand-in forearm
// A translucent forearm and hand in front of the camera, angled toward it, wearing the bracer, so the wrist can be seen
// and pressed with the pointer. Its depth hides the far side of the ring, as a real wrist does in the headset.
const ghostVertex = /* glsl */`
  varying vec3 vN; varying vec3 vV;
  void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }
`;
const ghostFragment = /* glsl */`
  varying vec3 vN; varying vec3 vV;
  void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(0.55, 0.85, 0.72) * (0.12 + 0.6 * f), 0.10 + 0.42 * f); }
`;
export function createStandIn(scene, camera, side = 'left') {
  const s = side === 'left' ? -1 : 1;                             // the elbow is to that side of the view
  const hand = { seen: true, side, wrist: new THREE.Vector3(), toward: new THREE.Vector3(), back: new THREE.Vector3(), thumb: new THREE.Vector3(),
                 tip: new THREE.Vector3(9, 9, 9), palm: new THREE.Vector3(), normal: new THREE.Vector3(), pinch: false, pinchAt: new THREE.Vector3() };
  const group = new THREE.Group(); scene.add(group);
  const ghost = new THREE.ShaderMaterial({ vertexShader: ghostVertex, fragmentShader: ghostFragment, transparent: true, depthWrite: false });
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false });
  const parts = [];
  function part(geometry, scale) {
    for (const [m, order] of [[depth, -2], [ghost, 3]]) { const mesh = new THREE.Mesh(geometry, m); mesh.scale.copy(scale); mesh.renderOrder = order; group.add(mesh); parts.push(mesh); }
  }
  // the forearm: a capsule along it, a little flat; the hand: a flattened ellipsoid past the wrist
  const arm = new THREE.CapsuleGeometry(0.028, 0.24, 6, 20); arm.rotateX(Math.PI / 2);
  part(arm, new THREE.Vector3(1.04, 0.8, 1));
  part(new THREE.SphereGeometry(1, 20, 14), new THREE.Vector3(0.043, 0.016, 0.062));
  const E = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
  // Put it in front of the camera: at, where the wrist is; elbow, the way to the elbow; back, the way the back of the hand
  // looks (all in the camera's own space, x right, y up, z toward you). The defaults stand clear of the page's own text.
  function place({ at = [-s * 0.2, -0.004, -0.52], elbow = [s * 1, -0.1, 0.3], back = [-s * 0.08, 0.32, 1] } = {}) {
    camera.updateMatrixWorld(true);
    hand.wrist.set(...at).applyMatrix4(camera.matrixWorld);
    hand.back.set(...back).normalize().applyQuaternion(camera.quaternion);
    E.set(...elbow).normalize().applyQuaternion(camera.quaternion); E.addScaledVector(hand.back, -E.dot(hand.back)).normalize();
    R.copy(E).multiplyScalar(s);                                  // as you read, left to right (see createWrist)
    U.crossVectors(hand.back, R).normalize(); hand.thumb.copy(U);  // toward the thumb
    hand.toward.copy(E).negate();                                 // toward the fingers
    hand.palm.copy(hand.wrist); hand.normal.copy(hand.back).negate();
    q.setFromRotationMatrix(m.makeBasis(U, hand.back, R));
    for (const mesh of parts) mesh.quaternion.copy(q);
    parts[0].position.copy(hand.wrist).addScaledVector(E, 0.15); parts[1].position.copy(parts[0].position);
    parts[2].position.copy(hand.wrist).addScaledVector(hand.toward, 0.058); parts[3].position.copy(parts[2].position);
  }
  place();
  return { hand, group, place, camera };
}
