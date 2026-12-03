// The menu (build 8). A palm press calls it: hold your left hand open and press the middle of the palm with your right
// thumb (a fingertip works too). A piece of the orb flies over and spreads into a sheet of gel that floats in front of
// you; press again and it gathers back into a drop and flies home. It stays where it opened (it follows neither your
// arm nor your head), so it never waits on a tracked wrist and never sinks into your arm. Turn or walk away and the next
// press brings it in front of you again. Either hand's fingertip presses its gel buttons. ?hand=right swaps the hands.
// (Build 7 wore these pages on a goo bracer round the wrist: it occluded into the arm and lost the wrist too often.
// Owner, 2026-12-02 12:59.)
//
// The pages (src/wrist-pages.js) see the sheet as they saw the bracer's display: u runs along it the way you read
// (metres, 0 at the left end), v up it (metres, 0 in the middle). W.zone(name) gives the parts of it (u0, u1, v0, v1):
// 'face' at the right, 'main' in the middle, 'body' both; the tab column at the left end belongs to the menu.
// Those are page metres: the sheet is drawn SCALE times larger, so its buttons are big enough to hit in the air.
import * as THREE from '../vendor/three.module.js';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=10';
import { createPanel } from './soft.js?v=10';

const FINGER = 0.0085;
export const SCALE = 1.6;
// The sheet, in page metres: the page's length and width, the gel's margin round it, its thickness, how far the
// buttons sit over it, and the radius of the drop it starts from and ends as.
export const SHEET = { L: 0.17, W: 0.078, M: 0.012, H: 0.0042, lift: 0.0022, drop: 0.012 };
// Where it opens (m): how far ahead of your eyes; upright, how far below them; lying back, how far below the middle
// of your view.
export const PLACE = { ahead: 0.42, below: 0.16, tilt: 0.08 };
// The palm press (m, s). skin: from the palm's joints out to its skin. A thumb or fingertip of the other hand within
// lateral of the middle of the palm and between under and over it (along the palm's normal, from the skin) presses
// it, for dwell; the palm has to face your eyes at least this much (a cosine). It presses again only after the finger
// was rearm away and cooldown has passed. busy: a finger this near makes the orb leave that palm alone.
export const PALM = { skin: 0.012, lateral: 0.035, under: -0.012, over: 0.035, facing: 0.25, dwell: 0.05, rearm: 0.07, cooldown: 0.7, busy: 0.14 };
const ZONES = { face: [0.018, 0.064], main: [0.067, 0.144], body: [0.018, 0.144] };   // distances from the right end (m)
const TAB_D = 0.1585, TAB_R = 0.0085, TAB_STEP = 0.0195;
const CW = 1024, CH = Math.round(CW * SHEET.W / SHEET.L);   // the face canvas: square pixels on the page
const AMBER = new THREE.Color(0xffb347);
const WORLD_UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- shaders
export const gooFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  varying vec3 vView;
  varying vec3 vNormal;
  ${GOO_SHADE}
  void main() { gl_FragColor = vec4(gooShadeN(vView, normalize(vNormal), uRim, uGlow, 0.0), 1.0); }
`;
export const dropVertex = /* glsl */`
  uniform float uTime;
  uniform float uWobble;
  varying vec3 vView;
  varying vec3 vNormal;
  void main() {
    vec3 p = position * (1.0 + uWobble * 0.08 * sin(uTime * 23.0 + position.y * 5.0 + position.x * 3.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0); vView = mv.xyz; vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv;
  }
`;
// The sheet: a rounded slab of gel in its own space (x along it as you read, y out of its face toward you, z down
// the page), page metres. At spread 0 it is a round drop, at 1 the whole sheet; it spreads from the middle.
export const sheetVertex = /* glsl */`
  uniform float uSpread;
  uniform vec2 uHalf;      // its half length and half width when spread
  uniform float uDrop;     // the drop's radius
  uniform float uH;        // the gel's thickness when spread
  uniform vec2 uPage;      // the page's length and width: where the face is drawn
  uniform float uTime;
  uniform float uJiggle;   // 0..1 it wobbles after a page changes
  uniform vec3 uFinger[2]; // fingertips: along from its middle, up it, height over its back
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec2 vFace;
  varying float vDent;
  float gA, gB, gH, gK, gE;
  float height(vec2 q, out float dent) {
    float s = pow(pow(abs(q.x) / gA, 5.0) + pow(abs(q.y) / gB, 5.0), 0.2), e = min(s, 1.0);   // 0 in the middle, 1 at the edge
    float h = gH * pow(max(1.0 - pow(e, gK), 0.0), gE);              // a drop's dome, then a flat top with a round lip
    h *= 1.0 + uJiggle * 0.3 * sin(uTime * 19.0 - q.x * 70.0);
    h += 0.00035 * sin(uTime * 1.7 + q.x * 60.0 + q.y * 40.0) * (1.0 - e);
    dent = 0.0;
    for (int i = 0; i < 2; i++) {
      vec3 f = uFinger[i];
      float r = length(q - f.xy);
      float pen = max(0.0, h - (f.z - ${FINGER}));
      h += 0.3 * min(pen, uH) * smoothstep(0.005, 0.016, r) * smoothstep(0.045, 0.016, r) * (1.0 - e);
      float under = f.z - ${FINGER} + r * r / 0.027;
      float push = max(0.0, h - max(under, 0.0003)); h -= push; dent = max(dent, push);
    }
    return h;
  }
  vec3 surf(vec2 q, out float dent) { return vec3(q.x, height(q, dent), -q.y); }
  void main() {
    float g = max(uSpread, 0.0), k = smoothstep(0.0, 0.85, g);
    gA = uDrop + (uHalf.x - uDrop) * g; gB = uDrop + (uHalf.y - uDrop) * g;
    gH = mix(uDrop * 0.85, uH, k); gK = mix(2.0, 6.0, smoothstep(0.1, 0.8, g)); gE = mix(0.5, 0.45, k);
    float s = position.x, a = position.y * 6.2831853, ca = cos(a), sa = sin(a);
    float R = pow(pow(abs(ca) / gA, 5.0) + pow(abs(sa) / gB, 5.0), -0.2);   // a rounded rectangle
    vec2 q = vec2(ca, sa) * s * R;
    float dent, d1, d2;
    vec3 p = surf(q, dent), dx = surf(q + vec2(0.0012, 0.0), d1) - p, dy = surf(q + vec2(0.0, 0.0012), d2) - p;
    vDent = dent / uH;
    vNormal = normalize(normalMatrix * cross(dx, dy));
    vFace = vec2(q.x / uPage.x + 0.5, 0.5 + q.y / uPage.y);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz; gl_Position = projectionMatrix * mv;
  }
`;
export const sheetFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform sampler2D uFace;   // the page: words and marks, drawn inside the gel
  uniform float uInk;        // 0..1: the words come up as it spreads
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
    float rimIn = fill * (1.0 - smoothstep(1.05, 2.4, F));
    float halo = (1.0 - fill) * smoothstep(0.5, 1.0, F) * 0.35;
    float spec = fill * smoothstep(0.36 * s, 0.08 * s, length(p - vec2(-0.3, 0.36) * s));
    float k = fract(uTime * 0.7), ring = uMood.y * (1.0 - k) * exp(-pow((length(p) - s * (1.35 + 1.4 * k)) / (0.12 * s), 2.0));
    return vec4(uRim * (rimIn * 1.25 + halo + ring) + vec3(0.9) * spec, fill);
  }
  void main() {
    vec3 col = gooShadeN(vView, normalize(vNormal), uRim, uGlow + vDent * 0.9, 0.0);
    vec2 f = vFace;
    float inside = step(0.0, f.x) * step(f.x, 1.0) * step(0.0, f.y) * step(f.y, 1.0);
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
    col = col * (1.0 - 0.7 * t.a * uInk) + t.rgb * t.a * uInk;
    if (uGlyph.w > 0.5) { vec4 g = glyph(f); col = mix(col, vec3(0.01, 0.012, 0.014), g.a * 0.8 * uInk) + g.rgb * uInk; }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function sheetGeometry(rings = 16, seg = 112) {                // rings out from the middle, wound to face +y (toward you)
  const pos = [], idx = [];
  for (let r = 0; r <= rings; r++) { const s = 1 - Math.pow(1 - r / rings, 1.7); for (let k = 0; k <= seg; k++) pos.push(s, k / seg, 0); }
  for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) { const a = r * (seg + 1) + k, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

// ---------------------------------------------------------------- the menu
// side: 'left' or 'right', the palm that is pressed to call it.
export function createMenu(scene, rimUniform, { side = 'left' } = {}) {
  const W = { side, open: false, tracked: false, page: null, modal: null, back: null, pages: [], clock: 0, waiting: false, useHands: false,
              on: { press: null, toggle: null, page: null, sound: null, gesture: null },   // hooks for others (sound, logs)
              grow: 0, growVel: 0, jiggle: 0, taps: 0, lastTap: -9, presses: 0, mode: 'none', moving: false, placed: false, live: false,
              preview: null, headOverride: null };
  const time = { value: 0 };
  const sheetRim = { value: new THREE.Color().copy(rimUniform.value) };
  const group = new THREE.Group(); group.visible = false; group.scale.setScalar(SCALE); scene.add(group);   // the sheet's middle
  W.root = group;

  // the face: one canvas the current page draws on, shown inside the gel
  const canvas = document.createElement('canvas'); canvas.width = CW; canvas.height = CH;
  const faceTex = new THREE.CanvasTexture(canvas); faceTex.anisotropy = 8;
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  const su = {
    uSpread: { value: 0 }, uHalf: { value: new THREE.Vector2(SHEET.L / 2 + SHEET.M, SHEET.W / 2 + SHEET.M) }, uDrop: { value: SHEET.drop }, uH: { value: SHEET.H },
    uPage: { value: new THREE.Vector2(SHEET.L, SHEET.W) }, uTime: time, uJiggle: { value: 0 }, uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] },
    uRim: sheetRim, uGlow: { value: 0.08 }, uTint: TINT, uFace: { value: faceTex }, uInk: { value: 0 },
    uSheet: { value: blank }, uSheetRect: { value: new THREE.Vector4() }, uSheetWin: { value: new THREE.Vector2(0, 1) }, uSheetOn: { value: 0 },
    uGlyph: { value: new THREE.Vector4() }, uMood: { value: new THREE.Vector4(1, 0, 0, 0) }, uLevel: { value: 0 }, uScale: { value: new THREE.Vector2(SHEET.L, SHEET.W) },
  };
  const sheet = new THREE.Mesh(sheetGeometry(), new THREE.ShaderMaterial({ vertexShader: sheetVertex, fragmentShader: sheetFragment, uniforms: su, defines: TINTED }));
  sheet.frustumCulled = false; group.add(sheet);
  // the drop that flies between the orb and the sheet
  const dropU = { uRim: sheetRim, uGlow: { value: 0.22 }, uTint: TINT, uTime: time, uWobble: { value: 0 } };
  const drop = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: dropU, defines: TINTED }));
  drop.visible = false; drop.frustumCulled = false; drop.scale.setScalar(SHEET.drop * SCALE); scene.add(drop);
  // a bead of goo in the middle of the palm while it faces you: where to press (it swells as the other hand comes)
  const dotU = { uRim: rimUniform, uGlow: { value: 0.55 }, uTint: TINT, uTime: time, uWobble: { value: 0.3 } };
  const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: dotU, defines: TINTED }));
  dot.visible = false; dot.frustumCulled = false; scene.add(dot);
  let dotK = 0;

  // ---- where things are on the page (the bracer's layout as it was on the left arm: the tabs at the left end)
  const uOf = (d) => SHEET.L - d;                                 // distance from the right end -> u as you read
  W.zone = (name) => { const z = ZONES[name] || ZONES.body, a = uOf(z[0]), b = uOf(z[1]); return { u0: Math.min(a, b), u1: Math.max(a, b), v0: -SHEET.W / 2, v1: SHEET.W / 2 }; };
  W.u = uOf;
  const view = {                                                  // for a page drawing its face: metres -> canvas pixels
    width: CW, height: CH, ringRight: true,
    x: (u) => (u / SHEET.L) * CW, y: (v) => (0.5 - v / SHEET.W) * CH, px: (m) => (m / SHEET.L) * CW,
  };
  W.view = view;
  const half = su.uHalf.value;
  function surface(u, v, out, over = 0) { return out.set(u - SHEET.L / 2, SHEET.H + SHEET.lift + over, -v); }   // the sheet's own space
  function place(panel, specs) {                                  // lay a page's buttons on the gel
    panel.buttons.forEach((b, i) => {
      const s = specs[i]; b.u = s.u; b.v = s.v;
      surface(s.u, s.v, b.mesh.position, -0.0008); b.mesh.rotation.set(0, 0, 0);
      b.at = Math.pow(Math.pow(Math.abs(s.u - SHEET.L / 2) / half.x, 5) + Math.pow(Math.abs(s.v) / half.y, 5), 0.2);   // 0 in the middle, 1 at the edge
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
    page.panel.group.scale.setScalar(SCALE);
    place(page.panel, page.buttons);
  }
  const ready = () => W.open && W.mode === 'sheet' && !W.moving && W.grow > 0.55;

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
  W.setButtons = (id, buttons) => { const p = W.get(id); if (!p) return; p.buttons = buttons; build(p); if (W.page === p && ready()) p.panel && p.panel.show(); };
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
    tabPanel.group.scale.setScalar(SCALE);
    place(tabPanel, tabPages.map((p, i) => ({ u: uOf(TAB_D), v: top - i * TAB_STEP })));
    W.tabs = tabPanel;
    if (ready() && !W.modal) tabPanel.show();
  }
  function pressed(page, id) {
    if (!W.open || W.page !== page) return;
    W.presses++;
    if (W.on.press) W.on.press(page.id, id);
    if (page.press) page.press(id, page, W);
  }
  function hidePanels() { if (W.page && W.page.panel) W.page.panel.hide(); if (tabPanel) tabPanel.hide(); }
  function switchTo(page) {
    if (W.page === page) return;
    const old = W.page;
    if (old) { if (old.panel) old.panel.hide(); if (old.leave) old.leave(old, W); }
    W.page = page; page.dirty = true; W.jiggle = 1; su.uSheetOn.value = 0; su.uGlyph.value.w = 0;
    if (page.enter) page.enter(page, W);
    if (ready() && page.panel) page.panel.show();
    if (W.on.page) W.on.page(page.id);
  }
  // Go to a page. While a question is up, this is where it goes back to afterwards.
  W.go = (id) => {
    const page = W.get(id); if (!page) return;
    if (W.modal && !page.modal) { W.back = page; return; }
    switchTo(page);
  };
  // A page that takes over until it is done (a question from Aevren): it opens the menu in front of you if it was closed.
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
    if (ready() && tabPanel) tabPanel.show();
  };
  // A page can show a tall sheet of words through a window and move it: rect in metres on the page.
  W.setSheet = (texture, rect, span) => {
    su.uSheet.value = texture || blank; su.uSheetOn.value = texture ? 1 : 0;
    if (rect) su.uSheetRect.value.set(rect.u0 / SHEET.L, 0.5 + rect.v0 / SHEET.W, rect.u1 / SHEET.L, 0.5 + rect.v1 / SHEET.W);
    if (span !== undefined) su.uSheetWin.value.y = span;
  };
  W.setSheetOffset = (offset) => { su.uSheetWin.value.x = offset; };
  W.setGlyph = (u, v, size) => { su.uGlyph.value.set(u / SHEET.L, 0.5 + v / SHEET.W, size, 1); };

  // ---- where it opens: in front of you. Upright, level a little below your eyes and tilted to face you; lying back
  // or on your side, where you are looking, a little below the middle of your view, upright to your eyes.
  const head = { eye: new THREE.Vector3(0, 1.5, 0.5), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) };
  const spot = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), normal: new THREE.Vector3(0, 0, 1) };
  const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
  function aimAt(pos, eye, up) {                                  // the sheet at pos, its face toward the eye, its top toward up
    _y.subVectors(eye, pos).normalize();
    _x.crossVectors(up, _y); if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0); _x.normalize();
    _z.crossVectors(_x, _y);
    spot.pos.copy(pos); spot.normal.copy(_y); spot.quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  const _pp = new THREE.Vector3(), _pe = new THREE.Vector3(), _pu = new THREE.Vector3(), _pf = new THREE.Vector3();
  function placeInFront() {
    if (W.preview && !W.live) {                                    // the flat preview: a fixed spot in the camera's view
      const c = W.preview.camera; c.updateMatrixWorld(true);
      _pp.set(...W.preview.at).applyMatrix4(c.matrixWorld); c.getWorldPosition(_pe); _pu.set(0, 1, 0).applyQuaternion(c.quaternion);
      aimAt(_pp, _pe, _pu);
    } else {
      const { eye, fwd, up } = head;
      if (up.y > 0.5 && fwd.y < 0.4) {                             // upright (looking down at a palm included)
        _pf.copy(fwd).setY(0); if (_pf.lengthSq() < 0.01) _pf.copy(up).setY(0); if (_pf.lengthSq() < 1e-6) _pf.set(0, 0, -1); _pf.normalize();
        _pp.copy(eye).addScaledVector(_pf, PLACE.ahead).addScaledVector(WORLD_UP, -PLACE.below);
        aimAt(_pp, eye, WORLD_UP);
      } else {                                                    // lying back, or on your side: it goes with your eyes
        _pf.copy(fwd).normalize();
        _pu.copy(up).addScaledVector(_pf, -up.dot(_pf)); if (_pu.lengthSq() < 1e-6) _pu.copy(WORLD_UP); _pu.normalize();
        _pp.copy(eye).addScaledVector(_pf, PLACE.ahead).addScaledVector(_pu, -PLACE.tilt);
        aimAt(_pp, eye, _pu);
      }
    }
    W.placed = true;
  }
  const _q1 = new THREE.Vector3();
  function inFront() {                                            // open where you can see it and reach it?
    if (!W.placed) return false;
    _q1.subVectors(spot.pos, head.eye); const d = _q1.length();
    return d < 0.9 && _q1.normalize().dot(head.fwd) > 0.57;       // within about 55 degrees of where you look
  }

  // ---- the drop: from the orb (or the palm that called it) to the sheet, and home again
  const orbAt = { pos: new THREE.Vector3(), shown: false, radius: 0.085 };
  const fly = { from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 0, T: 0.4, vel: new THREE.Vector3() };
  const _src = new THREE.Vector3(), _arr = new THREE.Vector3(), _old = new THREE.Vector3();
  const arrival = () => _arr.copy(spot.pos).addScaledVector(spot.normal, SHEET.drop * SCALE * 0.4);
  function sourceFor(to, palm) {
    if (orbAt.shown && orbAt.pos.distanceTo(to) < 4) return _src.subVectors(to, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.85).add(orbAt.pos);
    if (palm) return _src.copy(palm);
    return _src.copy(head.eye).addScaledVector(head.fwd, 0.22).addScaledVector(head.up, -0.18);
  }
  function launch(from, to, mode) {                               // mode: 'fly' (to the sheet) or 'home' (to the orb)
    fly.from.copy(from); fly.to.copy(to); fly.t = 0;
    const d = from.distanceTo(to); fly.T = THREE.MathUtils.clamp(0.22 + 0.16 * d, 0.28, 0.65);
    fly.ctrl.addVectors(from, to).multiplyScalar(0.5).addScaledVector(WORLD_UP, Math.min(0.25, 0.06 + 0.1 * d));
    W.mode = mode; drop.visible = true; drop.position.copy(from); dropU.uWobble.value = 1;
    if (mode === 'fly' && W.on.sound) W.on.sound('pluck', from);
  }
  function startSheet() {                                         // the drop lands and spreads
    W.mode = 'sheet'; W.grow = 0.02; W.growVel = 3; W.jiggle = 1; drop.visible = false;
    if (W.on.sound) W.on.sound('bracerOpen', spot.pos);
  }
  function goHome() {                                             // gathered into a drop: back into the orb, or gone where it is
    _old.copy(spot.pos).addScaledVector(spot.normal, SHEET.drop * SCALE * 0.4);
    W.grow = 0; W.growVel = 0;
    if (orbAt.shown && orbAt.pos.distanceTo(_old) < 4) launch(_old, _src.subVectors(_old, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.6).add(orbAt.pos), 'home');
    else { W.mode = 'pop'; fly.t = 0; drop.visible = true; drop.position.copy(_old); }
  }

  // ---- opening and closing
  let palmAt = null;                                              // where the press that called it was
  W.setOpen = (on, { instant = false } = {}) => {
    on = !!on;
    if (instant) {
      W.open = on; W.moving = false; drop.visible = false;
      if (on) { placeInFront(); W.mode = 'sheet'; W.grow = 1; W.growVel = 0; }
      else { W.mode = 'none'; W.grow = 0; W.growVel = 0; hidePanels(); }
      if (W.page) W.page.dirty = true;
      return;
    }
    if (W.open === on) return;
    W.open = on;
    if (!on) {
      hidePanels(); W.moving = false;
      if (W.mode === 'fly') launch(drop.position.clone(), fly.from.clone(), 'home');                   // still on its way: it turns back
      else if (W.mode === 'sheet' && W.on.sound) W.on.sound('bracerClose', spot.pos);
    } else if (W.mode === 'none' || W.mode === 'pop') {
      placeInFront(); const to = arrival(), from = sourceFor(to, palmAt);
      if (from.distanceTo(to) < 0.05) startSheet(); else launch(from.clone(), to.clone(), 'fly');
    } else if (W.mode === 'home') { placeInFront(); launch(drop.position.clone(), arrival().clone(), 'fly'); }   // on its way home: it comes back
    // 'sheet': still there, gathering itself: the spring takes it back out
    if (W.page) W.page.dirty = true;
  };
  // Open, it comes to where you are looking now (a no-op in the flat preview).
  W.summon = () => {
    if (!W.open) { W.setOpen(true); return; }
    if (W.mode === 'sheet') { W.moving = true; hidePanels(); }
    else if (W.mode === 'fly') { placeInFront(); launch(drop.position.clone(), arrival().clone(), 'fly'); }
  };
  // A press of the palm (or a click on the preview's Menu button): open it, or put it away; open but out of sight or
  // out of reach, bring it in front of you instead.
  function tap(palm) {
    if (W.clock - W.lastTap < 0.6) return false;                  // a second press this soon is the same press
    W.lastTap = W.clock; W.taps++;
    palmAt = palm || null;
    if (W.open && W.live && W.mode === 'sheet' && !W.moving && !inFront()) W.summon();
    else W.setOpen(!W.open);
    palmAt = null;
    if (W.on.toggle) W.on.toggle(W.open);
    return true;
  }
  W.tap = tap;
  W.snap = () => {                                                // put away at once (entering or leaving the headset)
    W.live = false; W.setOpen(false, { instant: true }); W.placed = false;
  };
  W.at = () => (W.mode === 'sheet' ? group.position : W.mode === 'none' ? null : drop.position);   // where it is (its sounds)

  // ---- the palm press. The pressed palm is the one on W.side; the other hand's thumb tip or index fingertip presses it.
  const G = { inside: 0, armed: true, last: -9, n: 0, facing: -1, near: 9, skin: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), seen: false };
  W.gesture = G;
  const _C = new THREE.Vector3(), _d = new THREE.Vector3(), _toEye = new THREE.Vector3(), _palm = new THREE.Vector3();
  function palmPress(hands, dt) {
    const L = hands.find((h) => h && h.seen && h.side === side) || null;
    const R = hands.find((h) => h && h.seen && h !== L && h.side && h.side !== side) || null;
    let near = 9, inZone = false, facing = -1;
    if (L) { _C.copy(L.palm).addScaledVector(L.normal, PALM.skin); facing = _toEye.subVectors(head.eye, _C).normalize().dot(L.normal); G.skin.copy(_C); G.normal.copy(L.normal); }   // the middle of the palm, on its skin
    if (L && R) {
      for (const t of [R.thumbSeen ? R.thumbTip : null, R.tip]) {
        if (!t) continue;
        _d.subVectors(t, _C); const along = _d.dot(L.normal), lat = Math.sqrt(Math.max(0, _d.lengthSq() - along * along));
        near = Math.min(near, _d.length());
        if (facing > PALM.facing && lat < PALM.lateral && along > PALM.under && along < PALM.over) inZone = true;
      }
    }
    G.inside = inZone ? G.inside + dt : 0; G.facing = facing; G.near = near; G.seen = !!L;
    if (near > PALM.rearm) G.armed = true;
    let fired = null;
    if (inZone && G.armed && G.inside >= PALM.dwell && W.clock - G.last > PALM.cooldown) { G.armed = false; G.last = W.clock; G.n++; fired = L; }
    for (const h of hands) if (h) h.menuBusy = h === L && (near < PALM.busy || W.clock - G.last < 1.2);   // the orb leaves that palm alone
    return fired;
  }

  // ---- every frame. frame: { hands, xr, eye, fwd, up (your head), orbPos, orbShown, orbRadius, phase (Aevren's:
  //      idle, listening, thinking, speaking), level (voice 0..1) }
  const _local = new THREE.Vector3(), _inv = new THREE.Matrix4(), mood = new THREE.Vector4(1, 0, 0, 0), _goal = new THREE.Vector4();
  const _tan = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _yAxis = new THREE.Vector3(0, 1, 0);
  const _ink = new THREE.Color(0xd8fff0);
  W.update = (dt, frame) => {
    dt = Math.min(dt, 0.05); W.clock += dt; time.value += dt;
    const hands = frame.hands || [], hd = W.headOverride || frame;
    if (hd.eye) { head.eye.copy(hd.eye); head.fwd.copy(hd.fwd).normalize(); head.up.copy(hd.up || WORLD_UP).normalize(); }
    orbAt.shown = !!frame.orbShown; if (frame.orbPos) orbAt.pos.copy(frame.orbPos); orbAt.radius = frame.orbRadius || 0.085;
    W.live = !!(frame.xr || W.useHands);

    // ---- the palm press
    const by = W.live ? palmPress(hands, dt) : null;
    if (!W.live) { for (const h of hands) if (h) h.menuBusy = false; G.seen = false; }
    const showDot = W.live && G.seen && G.facing > 0.45;
    dotK += ((showDot ? 1 : 0) - dotK) * (1 - Math.exp(-(showDot ? 10 : 16) * dt));
    dot.visible = dotK > 0.04;
    if (dot.visible) {
      const reach = THREE.MathUtils.clamp(1 - (G.near - 0.02) / (PALM.busy - 0.02), 0, 1), r = 0.0055 * dotK * (1 + 0.45 * reach);
      dot.position.copy(G.skin).addScaledVector(G.normal, 0.003 + r * 0.6); dot.scale.setScalar(r); dotU.uGlow.value = 0.45 + 0.6 * reach;
    }
    if (by) { _palm.copy(by.palm).addScaledVector(by.normal, PALM.skin); if (W.on.gesture) W.on.gesture(_palm); tap(_palm.clone()); }

    // ---- the drop in flight: along an arc, stretched the way it goes
    if (W.mode === 'fly' || W.mode === 'home') {
      fly.t += dt / fly.T;
      const t = Math.min(fly.t, 1), e = t * t * (3 - 2 * t), de = 6 * t * (1 - t);
      _a.copy(fly.from).lerp(fly.ctrl, e); _b.copy(fly.ctrl).lerp(fly.to, e); drop.position.copy(_a).lerp(_b, e);
      _tan.subVectors(_b, _a).multiplyScalar(2 * de / fly.T);       // its velocity
      const speed = _tan.length(), st = Math.min(1, speed / 3.5), r = SHEET.drop * SCALE * (W.mode === 'home' ? 0.85 : 1);
      if (speed > 1e-4) drop.quaternion.setFromUnitVectors(_yAxis, _tan.normalize());
      drop.scale.set(r * (1 - 0.22 * st), r * (1 + 0.6 * st), r * (1 - 0.22 * st));
      dropU.uWobble.value = Math.max(0, dropU.uWobble.value - dt * 2);
      if (fly.t >= 1) {
        if (W.mode === 'fly') startSheet();
        else { W.mode = 'none'; drop.visible = false; if (W.on.sound) W.on.sound('drip', fly.to); }
      }
    } else if (W.mode === 'pop') {                                // nowhere to go: it shrinks away where it is
      fly.t += dt / 0.2; drop.scale.setScalar(SHEET.drop * SCALE * Math.max(0, 1 - fly.t));
      if (fly.t >= 1) { W.mode = 'none'; drop.visible = false; }
    }

    // ---- the sheet: it spreads out of the drop, or gathers back into one, on a spring with a little too little damping
    if (W.mode === 'sheet') {
      const want = W.open && !W.moving ? 1 : 0;
      W.growVel += ((want - W.grow) * (want ? 120 : 200) - W.growVel * (want ? 11 : 24)) * dt;
      W.grow = Math.max(0, W.grow + W.growVel * dt);
      if (!want && W.grow < 0.07) {
        if (W.moving) { _old.copy(arrival()); W.moving = false; placeInFront(); launch(_old.clone(), arrival().clone(), 'fly'); W.grow = 0; W.growVel = 0; }
        else goHome();
      }
    }
    W.tracked = W.mode !== 'none';
    group.visible = W.mode === 'sheet';
    group.position.copy(spot.pos); group.quaternion.copy(spot.quat); group.updateMatrixWorld(true);
    su.uSpread.value = W.mode === 'sheet' ? W.grow : 0;
    su.uInk.value = THREE.MathUtils.smoothstep(W.grow, 0.55, 0.95);
    W.jiggle = Math.max(0, W.jiggle - dt * 2.5); su.uJiggle.value = W.jiggle * W.jiggle;
    // a question waiting: the gel's rim glows amber, gently
    const pulse = W.waiting ? 0.5 + 0.5 * Math.sin(W.clock * 5.5) : 0;
    sheetRim.value.copy(rimUniform.value).lerp(AMBER, W.waiting ? 0.3 + 0.4 * pulse : 0);
    su.uGlow.value = 0.08 + (W.waiting ? 0.22 * pulse : 0);

    // ---- its buttons: there once the gel has spread under them; gone the moment it closes
    if (ready()) { if (W.page && W.page.panel) W.page.panel.show(); if (tabPanel && !W.modal) tabPanel.show(); }
    else if (!W.open || W.moving || W.mode !== 'sheet') hidePanels();
    const pressing = ready() ? hands.filter((h) => h && h.seen).slice(0, 2) : [];
    _inv.copy(group.matrixWorld).invert();                        // fingertips dent the gel
    for (let i = 0; i < 2; i++) {
      const o = pressing[i], f = su.uFinger.value[i];
      if (!o) { f.set(9, 9, 9); continue; }
      _local.copy(o.tip).applyMatrix4(_inv); f.set(_local.x, -_local.z, _local.y);
    }
    const g = su.uSpread.value;
    const reveal = (P) => {
      for (const b of P.buttons) {
        const k = THREE.MathUtils.clamp((g - 0.8 * (b.at ?? 0.5)) / 0.2, 0, 1);
        b.uniforms.uGrow.value *= k; b.mesh.scale.setScalar(0.3 + 0.7 * k); b.mesh.visible = k > 0.01;
      }
    };
    const fit = (P) => { P.group.position.copy(group.position); P.group.quaternion.copy(group.quaternion); P.group.scale.setScalar(SCALE); };
    for (const p of W.pages) if (p.panel) {
      fit(p.panel); p.panel.update(p === W.page ? pressing : [], dt); reveal(p.panel);
      p.panel.group.visible = W.mode === 'sheet' && (p.panel.shown || p.panel.grow > 0.01);
    }
    if (tabPanel) {
      fit(tabPanel);
      for (const b of tabPanel.buttons) {                         // the page you are on is lit
        const here = W.page && b.id === W.page.id;
        b.uniforms.uInk.value.copy(here ? rimUniform.value : _ink); b.uniforms.uGlow.value = here ? 0.55 : 0.05;
      }
      tabPanel.update(W.modal ? [] : pressing, dt); reveal(tabPanel);
      tabPanel.group.visible = W.mode === 'sheet' && (tabPanel.shown || tabPanel.grow > 0.01);
    }

    // ---- the little goo drop on the face follows Aevren's phase
    const ph = frame.phase === 'listening' || frame.phase === 'arming' ? 1 : frame.phase === 'thinking' ? 2 : frame.phase === 'speaking' ? 3 : 0;
    _goal.set(ph === 0 ? 1 : 0, ph === 1 ? 1 : 0, ph === 2 ? 1 : 0, ph === 3 ? 1 : 0);
    mood.lerp(_goal, 1 - Math.exp(-5 * dt)); su.uMood.value.copy(mood); su.uLevel.value = frame.level || 0;

    // ---- the page itself
    if (W.page) {
      if (W.page.update) W.page.update(dt, W.page, frame, W);
      if (W.page.dirty && W.page.face) { W.page.dirty = false; const c = canvas.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, CW, CH); W.page.face(c, view, W.page, W); faceTex.needsUpdate = true; }
    }
    return W;
  };

  // ---- the flat preview's pointer: a click on a gel button presses it
  W.pointer = (ray, down) => {
    const panels = [W.page && W.page.panel, tabPanel];
    if (!down) { for (const P of panels) if (P) P.pointer(ray, false); return false; }
    if (!ready()) return false;
    for (const P of panels) if (P && P.shown && P.pointer(ray, true)) return true;
    return false;
  };
  W.parts = { group, sheet, drop, dot, face: canvas };             // for a console, and checks
  W.spot = spot; W.flight = fly; W.head = head;
  return W;
}
