// Aevren's windows (build 9). Aevren can open a window in the room for you: some words, a list, a picture, a status
// card or a short video. Each is a sheet of the orb's own goo, the same as the menu's (src/menu.js): a drop leaves the
// orb, flies over in an arc and spreads into the window; closing it (its gel × button, or Aevren) gathers it back into
// a drop that flies home into the orb. Windows stay where they open (world-locked). Pinch the bead of goo along a
// window's top edge (anywhere along that edge) and drag to move it; let go to leave it there.
//
// What Aevren sends over its chat socket (src/link.js emits it as 'headset'; main.js hands it here):
//   { type: 'headset_window', action: 'open', id, title, kind: 'text' | 'list' | 'image' | 'status' | 'video',
//     body, items: [{ title, detail }], image: 'data:image/...' or a path on this page's own address (/static/...),
//     video: a path on this page's own address, place: 'front' | 'orb' | 'screen', screen: a screen's label,
//     size: 'small' | 'medium' | 'large', tone: 'ok' | 'warn' | 'error' | 'info' | 'busy' (a status card's dot) }
//   { type: 'headset_window', action: 'close', id }          id '*' closes every window
// Opening an id that is already open puts the new content in that window, where it is.
// Display only: nothing in a window can reach the room, run anything, or load from anywhere but this page's address.
//
// Where: 'front' in front of you beside the menu (to its right, a little higher, so the menu stays in view; the next
// one to its left); 'orb' beside the orb; 'screen' over the real screen with that label (or the nearest one the
// headset knows), its size, a few cm in front of it, facing out; 'front' when the room has no screen. At most four
// are open: a fifth closes the oldest. On the flat preview 'front' windows stand at the top left of the view.
import * as THREE from '../vendor/three.module.js';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=10';
import { createPanel } from './soft.js?v=10';
import { dropVertex, gooFragment, sheetVertex, sheetGeometry } from './menu.js?v=10';

export const MAX_OPEN = 4;
export const SIZES = { small: [0.30, 0.19], medium: [0.40, 0.26], large: [0.58, 0.37] };   // the page inside the gel (m)
// The gel: its margin round the page, its thickness, the drop it starts from and ends as, how far buttons sit over it.
export const GEL = { margin: 0.014, thick: 0.006, drop: 0.02, lift: 0.0018 };
// 'front': how far ahead of your eyes for each size, the gap between the menu's line of sight and the window's
// near edge, and how far below your eyes (a slope) the menu's top edge reaches; the window keeps above it.
export const FRONT = { small: 0.56, medium: 0.62, large: 0.74, side: 0.02, clear: Math.tan((9.6 * Math.PI) / 180) };
export const ON_SCREEN = { gap: 0.07, fill: 0.96 };       // in front of a real screen (m), and how much of it it covers
export const BESIDE_ORB = 0.10;                            // the gap between the orb's skin and the window (m)
// The grip: the band along a window's top edge that a pinch takes hold of (m from the gel's top edge: below, above,
// past its ends, behind and in front of its face), and how long a pinch may drop out before the window is let go.
export const GRAB = { below: 0.035, above: 0.04, ends: 0.02, behind: 0.03, front: 0.06, grace: 0.12 };
const PX_PER_M = 2600, MAX_CANVAS = 2048, MAX_FLOW = 4096;  // canvas pixels a metre (about the headset's own), limits
const KINDS = new Set(['text', 'list', 'image', 'status', 'video']), PLACES = new Set(['front', 'orb', 'screen']);
const INK = '#d8fff0', DIM = 'rgba(190, 225, 210, 0.74)', GREEN = '#7dffb0', AMBER = '#ffcf8a', RED = '#ff9a8a', BLUE = '#9fd8ff';
const TONES = { ok: GREEN, warn: AMBER, error: RED, info: INK, busy: BLUE };
const RIMS = { warn: new THREE.Color(0xffb347), error: new THREE.Color(0xff6a5a) };
const FONT = (px, weight = 500) => `${weight} ${Math.max(1, Math.round(px))}px system-ui, sans-serif`;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const DATA_IMAGE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/;

// ---------------------------------------------------------------- the window's face, inside the gel
// The menu's sheet (sheetVertex) with its own fragment: the face (title, words, a picture), a tall sheet of words
// seen through a window that scrolls, and a video, each set in the gel under its gloss as the menu's words are.
const windowFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform sampler2D uFace;
  uniform float uInk;
  uniform sampler2D uFlow;     // every row of the words, top to bottom
  uniform vec4 uFlowRect;      // where they show on the face (u0, v0, u1, v1)
  uniform vec2 uFlowWin;       // how far down the sheet the window is, how much of it it shows (0..1)
  uniform vec2 uFlowMore;      // words hidden above, below: those edges fade
  uniform float uFlowOn;
  uniform sampler2D uMedia;    // a video
  uniform vec4 uMediaRect;
  uniform float uMediaOn;
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec2 vFace;
  varying float vDent;
  ${GOO_SHADE}
  void main() {
    vec3 col = gooShadeN(vView, normalize(vNormal), uRim, uGlow + vDent * 0.9, 0.0);
    vec2 f = vFace;
    float inside = step(0.0, f.x) * step(f.x, 1.0) * step(0.0, f.y) * step(f.y, 1.0);
    vec4 t = texture2D(uFace, clamp(f, 0.0, 1.0)) * inside;
    if (uFlowOn > 0.5) {
      vec2 w = (f - uFlowRect.xy) / (uFlowRect.zw - uFlowRect.xy);
      if (w.x >= 0.0 && w.x <= 1.0 && w.y >= 0.0 && w.y <= 1.0) {
        vec4 s = texture2D(uFlow, vec2(w.x, 1.0 - (uFlowWin.x + (1.0 - w.y) * uFlowWin.y)));
        s.a *= mix(1.0, smoothstep(0.0, 0.08, w.y), uFlowMore.y) * mix(1.0, smoothstep(1.0, 0.92, w.y), uFlowMore.x);
        t = vec4(t.rgb * t.a + s.rgb * s.a, min(1.0, t.a + s.a));
        t.rgb /= max(t.a, 1e-3);
      }
    }
    if (uMediaOn > 0.5) {
      vec2 w = (f - uMediaRect.xy) / (uMediaRect.zw - uMediaRect.xy);
      if (w.x >= 0.0 && w.x <= 1.0 && w.y >= 0.0 && w.y <= 1.0) t = vec4(texture2D(uMedia, w).rgb, 1.0);
    }
    col = col * (1.0 - 0.7 * t.a * uInk) + t.rgb * t.a * uInk;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------- what may be shown
const clean = (s, n) => (typeof s === 'string' ? s : s === null || s === undefined ? '' : String(s))
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, n);
// A path on this page's own address ("/static/x.webm"), or null: never another host, never a scheme of its own.
export function ownPath(src) {
  if (typeof src !== 'string' || src.length > 512 || !/^\/(?![/\\])/.test(src) || /[\\\s]/.test(src)) return null;
  try { const u = new URL(src, location.href); return u.origin === location.origin ? u.pathname + u.search : null; } catch (e) { return null; }
}
function imageSource(src) {
  if (typeof src !== 'string' || !src) return { refused: 'No picture was sent.' };
  if (src.startsWith('data:')) return src.length <= 8 * 1024 * 1024 && DATA_IMAGE.test(src) ? { src } : { refused: 'That picture is not one this window shows (a PNG, JPEG, GIF or WebP, as data or from this page\'s own address).' };
  const own = ownPath(src); return own ? { src: own } : { refused: 'That picture is not from this page\'s own address, so it is not shown.' };
}
let auto = 0;
export function normalize(m) {
  if (!m || typeof m !== 'object') return null;
  const kind = KINDS.has(m.kind) ? m.kind : 'text';
  let id = clean(m.id, 64).trim(); if (!id || id === '*') id = `window-${++auto}`;
  const items = Array.isArray(m.items) ? m.items.slice(0, 50).map((it) => (typeof it === 'string' ? { title: clean(it, 160), detail: '' }
    : it && typeof it === 'object' ? { title: clean(it.title, 160), detail: clean(it.detail, 600) } : null)).filter(Boolean) : [];
  const video = kind === 'video' ? ownPath(m.video) : null;
  return { id, kind, title: clean(m.title, 120), body: clean(m.body, 20000), items,
    image: kind === 'image' ? imageSource(m.image) : null,
    video, videoRefused: kind === 'video' && !video ? (m.video ? 'That video is not from this page\'s own address, so it is not played.' : 'No video was sent.') : '',
    place: PLACES.has(m.place) ? m.place : 'front', screen: clean(m.screen, 64).trim(),
    size: Object.prototype.hasOwnProperty.call(SIZES, m.size) ? m.size : 'medium',
    tone: Object.prototype.hasOwnProperty.call(TONES, m.tone) ? m.tone : kind === 'status' ? 'info' : null };
}

function wrapRows(g, text, width) {
  const rows = []; let row = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = row ? row + ' ' + word : word;
    if (g.measureText(next).width > width && row) { rows.push(row); row = word; } else row = next;
    while (g.measureText(row).width > width && row.length > 1) { let cut = row.length - 1; while (cut > 1 && g.measureText(row.slice(0, cut)).width > width) cut--; rows.push(row.slice(0, cut)); row = row.slice(cut); }
  }
  if (row) rows.push(row);
  return rows;
}
function fitText(g, text, width) {
  if (g.measureText(text).width <= width) return text;
  let t = text; while (t.length > 1 && g.measureText(t + '…').width > width) t = t.slice(0, -1);
  return t + '…';
}
// A gel button's legend as a drawn mark (the menu's legends are words; these buttons are small).
function icon(b, kind) {
  if (!b) return;
  const c = b.text.tex.image.getContext('2d'); c.clearRect(0, 0, 256, 256);
  c.strokeStyle = c.fillStyle = '#fff'; c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 26; c.beginPath();
  if (kind === 'close') { c.moveTo(80, 80); c.lineTo(176, 176); c.moveTo(176, 80); c.lineTo(80, 176); c.stroke(); }
  else if (kind === 'up' || kind === 'down') { const s = kind === 'up' ? -1 : 1; c.moveTo(74, 128 - s * 28); c.lineTo(128, 128 + s * 28); c.lineTo(182, 128 - s * 28); c.stroke(); }
  else if (kind === 'play') { c.moveTo(98, 72); c.lineTo(188, 128); c.lineTo(98, 184); c.closePath(); c.fill(); }
  else if (kind === 'pause') { c.fillRect(84, 76, 30, 104); c.fillRect(142, 76, 30, 104); }
  b.text.tex.needsUpdate = true; b.label = kind.toUpperCase(); b.icon = kind;
}

// ---------------------------------------------------------------- the windows
// opts.preview: { camera } for the flat preview, where 'front' windows stand at the top left of the camera's view.
export function createWindows(scene, rimUniform, opts = {}) {
  const W = { wins: [], live: false, useHands: false, headOverride: null, preview: opts.preview || null, clock: 0,
              on: { sound: null }, grab: null, opened: 0 };
  const time = { value: 0 };
  const SHEET = sheetGeometry(), BEAD = new THREE.SphereGeometry(1, 24, 14);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  const measure = document.createElement('canvas').getContext('2d');
  const head = { eye: new THREE.Vector3(0, 1.5, 0.55), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) };
  const ctx = { orbPos: new THREE.Vector3(0, 1.25, -0.7), orbShown: false, orbRadius: 0.085, room: null };
  let wasXR = false, serial = 0;
  const snd = (name, at) => { if (W.on.sound) W.on.sound(name, at); };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3(), _l = new THREE.Vector3(),
    _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _hit = new THREE.Vector3(), _q = new THREE.Quaternion(),
    _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _plane = new THREE.Plane();

  // ---- orientation: a window at pos facing along toward (out of its face), its top toward up
  function aim(spot, pos, toward, up) {
    _y.copy(toward).normalize();
    _x.crossVectors(up, _y); if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0); _x.normalize();
    _z.crossVectors(_x, _y);
    spot.pos.copy(pos); spot.normal.copy(_y); spot.quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }
  // Forward, right and up for placing things: level while you are upright (looking down at a palm included), your
  // eyes' own while lying back or on your side, as the menu does.
  const basis = { f: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3() };
  function headBasis() {
    const { fwd, up } = head, { f, r, u } = basis;
    if (up.y > 0.5 && fwd.y < 0.4) {
      f.copy(fwd).setY(0); if (f.lengthSq() < 0.01) f.copy(up).setY(0); if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize(); u.copy(WORLD_UP);
    } else {
      f.copy(fwd).normalize(); u.copy(up).addScaledVector(f, -up.dot(f)); if (u.lengthSq() < 1e-6) u.copy(WORLD_UP); u.normalize();
    }
    r.crossVectors(f, u).normalize();
    return basis;
  }
  const previewing = () => !!(W.preview && !W.live);

  // ---- a window: its gel sheet (the menu's), its grip bead, the drop that carries it, its gel buttons
  function makeWindow(s) {
    const w = { id: s.id, spec: s, order: ++serial, open: true, mode: 'queued', wait: 0, grow: 0, growVel: 0, jiggle: 0, hover: 0,
      spot: { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), normal: new THREE.Vector3(0, 0, 1) }, where: null, sc: null,
      pw: SIZES.medium[0], ph: SIZES.medium[1], fs: 1, screenPage: null, L: null, panel: null, buttonIds: '',
      fly: { from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 0, T: 0.4 },
      face: null, faceTex: null, flow: null, scroll: { off: 0, goal: 0, most: 0, view: 1, height: 1 },
      media: null, note: '', dirty: true, flowDirty: true, drawnFace: [], drawnFlow: [], imageDrawn: false, moved: false };
    w.rim = { value: new THREE.Color().copy(rimUniform.value) };
    w.group = new THREE.Group(); w.group.visible = false; scene.add(w.group);
    w.su = {
      uSpread: { value: 0 }, uHalf: { value: new THREE.Vector2() }, uDrop: { value: GEL.drop }, uH: { value: GEL.thick },
      uPage: { value: new THREE.Vector2() }, uTime: time, uJiggle: { value: 0 }, uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] },
      uRim: w.rim, uGlow: { value: 0.08 }, uTint: TINT, uFace: { value: blank }, uInk: { value: 0 },
      uFlow: { value: blank }, uFlowRect: { value: new THREE.Vector4() }, uFlowWin: { value: new THREE.Vector2(0, 1) }, uFlowMore: { value: new THREE.Vector2() }, uFlowOn: { value: 0 },
      uMedia: { value: blank }, uMediaRect: { value: new THREE.Vector4() }, uMediaOn: { value: 0 },
    };
    w.sheet = new THREE.Mesh(SHEET, new THREE.ShaderMaterial({ vertexShader: sheetVertex, fragmentShader: windowFragment, uniforms: w.su, defines: TINTED }));
    w.sheet.frustumCulled = false; w.group.add(w.sheet);
    w.gripU = { uRim: w.rim, uGlow: { value: 0.12 }, uTint: TINT, uTime: time, uWobble: { value: 0.15 } };
    w.grip = new THREE.Mesh(BEAD, new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: w.gripU, defines: TINTED }));
    w.grip.frustumCulled = false; w.grip.visible = false; w.group.add(w.grip);
    w.dropU = { uRim: w.rim, uGlow: { value: 0.22 }, uTint: TINT, uTime: time, uWobble: { value: 0 } };
    w.drop = new THREE.Mesh(BEAD, new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: w.dropU, defines: TINTED }));
    w.drop.visible = false; w.drop.frustumCulled = false; w.drop.scale.setScalar(GEL.drop); scene.add(w.drop);
    loadMedia(w, null);
    return w;
  }

  // ---- pictures and videos (from this page's own address, or a picture as data)
  function noteFor(w, text) { w.note = text; if (w.L) lay(w); else w.dirty = true; }
  function dropMedia(w) {
    const m = w.media; w.media = null; if (!m) return;
    if (m.video) { try { m.video.pause(); m.video.removeAttribute('src'); m.video.load(); } catch (e) { /* gone */ } }
    if (m.tex) m.tex.dispose();
    if (m.image) { m.image.onload = m.image.onerror = null; }
    w.su.uMedia.value = blank; w.su.uMediaOn.value = 0;
  }
  function loadMedia(w, old) {
    const s = w.spec;
    const key = s.kind === 'image' ? 'i:' + (s.image && s.image.src || '') : s.kind === 'video' ? 'v:' + (s.video || '') : '';
    if (old && w.media && w.media.key === key) return;
    dropMedia(w); w.imageDrawn = false;
    if (s.kind === 'image' && s.image && s.image.src) {
      const img = new Image(); img.decoding = 'async';
      const m = { key, image: img, loaded: false, failed: false }; w.media = m;
      img.onload = () => { if (w.media !== m) return; m.loaded = true; w.dirty = true; };
      img.onerror = () => { if (w.media !== m) return; m.failed = true; noteFor(w, 'The picture could not be loaded.'); };
      img.src = s.image.src;
    } else if (s.kind === 'video' && s.video) {
      const v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true; v.loop = false;
      const m = { key, video: v, tex: null, started: false, failed: false, lastTime: -1, playing: null, aspect: 16 / 9, muted: false }; w.media = m;
      v.addEventListener('error', () => { if (w.media !== m || !v.getAttribute('src')) return; m.failed = true; noteFor(w, 'The video could not be played.'); });
      v.addEventListener('loadedmetadata', () => { if (w.media === m && v.videoWidth && v.videoHeight) { m.aspect = v.videoWidth / v.videoHeight; mediaRect(w); } });
      v.src = s.video;
      m.tex = new THREE.VideoTexture(v); m.tex.minFilter = THREE.LinearFilter; m.tex.magFilter = THREE.LinearFilter; m.tex.generateMipmaps = false;
    }
  }
  function playVideo(w) {
    const m = w.media; if (!m || !m.video || m.failed) return;
    const v = m.video; if (v.ended) v.currentTime = 0;
    const p = v.play();
    if (p && p.catch) p.catch((e) => {
      if (e && e.name === 'NotAllowedError' && !v.muted) {            // the browser wants a tap before sound: play it silent
        v.muted = true; m.muted = true; noteFor(w, 'Playing without sound: the browser wants a tap on the page first.'); v.play().catch(() => {});
      } else if ((!e || e.name !== 'AbortError') && w.media === m) { m.failed = true; noteFor(w, 'The video could not be played.'); }
    });
  }
  W.togglePlay = (id) => {
    const w = W.get(id), m = w && w.media; if (!m || !m.video) return false;
    if (m.video.paused || m.video.ended) playVideo(w); else m.video.pause();
    return true;
  };

  // ---- the layout: the page's size, its canvases, where its words and buttons go (metres from the page's top left)
  function compose(s, width, fs, k) {                   // the words that flow (and scroll): rows drawn on a tall sheet
    const ops = [], px = (m) => m * fs * k; let y = 0, cut = false;
    const room = MAX_FLOW - px(0.03);
    const rows = (t, size, weight, colour, x, maxW, gap) => {
      measure.font = FONT(px(size), weight); const font = measure.font, step = Math.round(px(size) * 1.32);
      for (const row of wrapRows(measure, t, maxW)) { if (y + step > room) { cut = true; break; } ops.push({ t: 'text', text: row, x, y, font, colour }); y += step; }
      y += gap;
    };
    const list = (items) => items.forEach((it, i) => {
      if (y > room) { cut = true; return; }
      ops.push({ t: 'dot', x: px(0.0045), y: y + px(0.0115) * 0.68, r: px(0.0024), colour: GREEN });
      rows(it.title || '·', 0.0115, 650, INK, px(0.013), maxW(px(0.013)), px(0.0012));
      if (it.detail) rows(it.detail, 0.0098, 450, DIM, px(0.013), maxW(px(0.013)), 0);
      y += px(0.004);
      if (i < items.length - 1) { ops.push({ t: 'line', x0: px(0.013), x1: width, y: Math.round(y), colour: 'rgba(125, 255, 190, 0.16)' }); y += px(0.006); }
    });
    const maxW = (x) => Math.max(10, width - x);
    if (s.kind === 'status') {
      ops.push({ t: 'dot', x: px(0.0075), y: y + px(0.0145) * 0.7, r: px(0.006), colour: TONES[s.tone] || INK, ring: true });
      if (s.body) rows(s.body, 0.0145, 600, INK, px(0.021), maxW(px(0.021)), px(0.008)); else y += px(0.022);
      const col = Math.round(width * 0.34);
      for (const it of s.items) {
        if (y > room) { cut = true; break; }
        measure.font = FONT(px(0.0096), 500); const tf = measure.font, tr = wrapRows(measure, it.title, col - px(0.006));
        measure.font = FONT(px(0.0104), 500); const df = measure.font, dr = wrapRows(measure, it.detail || '', maxW(col));
        const step = Math.round(px(0.0104) * 1.32), y0 = y;
        tr.forEach((row, i) => ops.push({ t: 'text', text: row, x: 0, y: y0 + i * step + px(0.0004), font: tf, colour: DIM }));
        dr.forEach((row, i) => ops.push({ t: 'text', text: row, x: col, y: y0 + i * step, font: df, colour: INK }));
        y = y0 + Math.max(tr.length, dr.length, 1) * step + px(0.004);
      }
    } else {
      if (s.body) for (const para of s.body.split(/\n/)) { if (!para.trim()) { y += px(0.006); continue; } rows(para, s.kind === 'list' ? 0.0102 : 0.0108, 450, s.kind === 'list' ? DIM : INK, 0, width, px(0.004)); }
      if (s.items.length) { if (s.body) y += px(0.004); list(s.items); }
      if (!s.body && !s.items.length) rows(s.kind === 'list' ? 'Nothing in this list.' : 'Nothing to show.', 0.0105, 450, DIM, 0, width, 0);
    }
    if (cut) { measure.font = FONT(px(0.0098), 500); ops.push({ t: 'text', text: '… the rest did not fit in this window.', x: 0, y, font: measure.font, colour: AMBER }); y += Math.round(px(0.0098) * 1.4); }
    return { ops, h: Math.ceil(Math.max(y, 1)) };
  }
  function lay(w) {
    const s = w.spec, fs = w.fs;
    let [pw, ph] = w.screenPage || SIZES[s.size];
    const k = Math.min(PX_PER_M / fs, MAX_CANVAS / pw);
    const pad = 0.012 * fs, T = 0.03 * fs, r = 0.0105 * fs, rp = 0.0135 * fs, top = pad * 0.55 + T + 0.008 * fs;
    const L = { k, fs, pad, T, r, rp, top, gutter: 0, at: {}, flow: null, overflow: false, caption: [] };
    if (s.kind === 'text' || s.kind === 'list' || s.kind === 'status') {
      L.flow = compose(s, (pw - 2 * pad) * k, fs, k);
      if (L.flow.h > (ph - pad - top) * k + 0.5) {              // more than fits: a gutter for the up and down buttons
        L.gutter = 2 * r + 0.008 * fs; L.flow = compose(s, (pw - 2 * pad - L.gutter) * k, fs, k); L.overflow = true;
      } else if (!w.screenPage) ph = Math.min(ph, Math.max(top + pad + 0.035 * fs, top + pad + L.flow.h / k + 0.003 * fs));   // no taller than its words
    } else {
      if (s.kind === 'video') L.gutter = 2 * rp + 0.01 * fs;
      const lines = [];                                          // a caption under the picture: its words, and any note
      measure.font = FONT(0.0098 * fs * k, 450);
      const cw = (pw - 2 * pad) * k, said = s.body ? wrapRows(measure, s.body, cw) : [];
      said.slice(0, 2).forEach((t, i) => lines.push({ text: i === 1 && said.length > 2 ? fitText(measure, t + ' …', cw) : t, colour: INK }));
      const note = (s.image && s.image.refused) || s.videoRefused || w.note;
      if (note) wrapRows(measure, note, cw).slice(0, 2).forEach((t) => lines.push({ text: t, colour: AMBER }));
      L.caption = lines;
    }
    w.pw = pw; w.ph = ph; w.L = L;
    // the face: square pixels on the page
    const CW = Math.max(64, Math.round(pw * k)), CH = Math.max(32, Math.round(ph * k));
    if (!w.face || w.face.width !== CW || w.face.height !== CH) {
      if (w.faceTex) w.faceTex.dispose();
      w.face = document.createElement('canvas'); w.face.width = CW; w.face.height = CH;
      w.faceTex = new THREE.CanvasTexture(w.face); w.faceTex.anisotropy = 8; w.su.uFace.value = w.faceTex;
    }
    // the words that scroll: a sheet as wide as their window, as tall as they are
    if (L.flow) {
      const view = Math.max(1, Math.round((ph - pad - top) * k)), fw = Math.max(8, Math.round((pw - 2 * pad - L.gutter) * k)), fh = Math.min(MAX_FLOW, Math.max(view, L.flow.h));
      if (!w.flow || w.flow.canvas.width !== fw || w.flow.canvas.height !== fh) {
        if (w.flow) w.flow.tex.dispose();
        const canvas = document.createElement('canvas'); canvas.width = fw; canvas.height = fh;
        w.flow = { canvas, tex: new THREE.CanvasTexture(canvas) }; w.flow.tex.anisotropy = 8;
      }
      const S = w.scroll; S.view = view; S.height = fh; S.most = Math.max(0, fh - view); S.goal = Math.min(S.goal, S.most); S.off = Math.min(S.off, S.most);
      w.su.uFlow.value = w.flow.tex; w.su.uFlowOn.value = 1;
      w.su.uFlowRect.value.set(pad / pw, 1 - (ph - pad) / ph, (pw - pad - L.gutter) / pw, 1 - top / ph);
      w.flowDirty = true;
    } else {
      if (w.flow) { w.flow.tex.dispose(); w.flow = null; }
      w.su.uFlow.value = blank; w.su.uFlowOn.value = 0; w.scroll.most = w.scroll.goal = w.scroll.off = 0;
    }
    // the gel round the page
    w.su.uHalf.value.set(pw / 2 + GEL.margin, ph / 2 + GEL.margin); w.su.uPage.value.set(pw, ph);
    w.grip.position.set(0, GEL.thick * 0.55, -(ph / 2 + GEL.margin) - 0.0085);
    w.grip.scale.set(Math.min(0.055, (pw + 2 * GEL.margin) * 0.16), 0.0052, 0.0052);
    // buttons: close at the top right; up and down in the gutter when the words do not fit; play for a video
    L.at.close = { a: pw - pad - r, b: pad * 0.55 + T / 2, r };
    if (L.overflow) { L.at.up = { a: pw - pad - r, b: top + r + 0.003 * fs, r }; L.at.down = { a: pw - pad - r, b: ph - pad - r - 0.002 * fs, r }; }
    if (s.kind === 'video') L.at.play = { a: pw - pad - rp, b: (top + ph - pad) / 2, r: rp };
    mediaRect(w);
    w.dirty = true;
    buttons(w);
  }
  // Where a picture or a video goes: the page under the title, less any gutter and caption, fitted to its shape.
  function mediaArea(w) {
    const L = w.L, lh = 0.0098 * L.fs * 1.32, cap = L.caption.length ? L.caption.length * lh + 0.006 * L.fs : 0;
    return { x0: L.pad, x1: w.pw - L.pad - L.gutter - (L.gutter ? 0.004 * L.fs : 0), y0: L.top, y1: w.ph - L.pad - cap, capY: w.ph - L.pad - cap + 0.004 * L.fs, lh };
  }
  function fitBox(area, aspect) {
    const aw = area.x1 - area.x0, ah = area.y1 - area.y0; let dw = aw, dh = aw / aspect;
    if (dh > ah) { dh = ah; dw = ah * aspect; }
    const x = area.x0 + (aw - dw) / 2, y = area.y0 + (ah - dh) / 2; return { x, y, w: dw, h: dh };
  }
  function mediaRect(w) {
    const m = w.media; if (!w.L || !m || !m.video) return;
    const box = fitBox(mediaArea(w), m.aspect || 16 / 9);
    w.su.uMediaRect.value.set(box.x / w.pw, 1 - (box.y + box.h) / w.ph, (box.x + box.w) / w.pw, 1 - box.y / w.ph); w.mediaBox = box;
  }
  function surfaceAt(w, x, z) {                                 // the gel's height over its back at (x along, z down), spread
    const e = Math.min(1, Math.pow(Math.pow(Math.abs(x) / (w.pw / 2 + GEL.margin), 5) + Math.pow(Math.abs(z) / (w.ph / 2 + GEL.margin), 5), 0.2));
    return { h: GEL.thick * Math.pow(Math.max(1 - Math.pow(e, 6), 0), 0.45), e };
  }
  function buttons(w) {
    const ids = Object.keys(w.L.at).join(',');
    if (!w.panel || ids !== w.buttonIds) {
      if (w.panel) w.panel.dispose();
      w.buttonIds = ids;
      w.panel = createPanel(scene, w.rim, { pad: false, bloom: false, buttons: Object.entries(w.L.at).map(([id, at]) => ({ id, label: id.toUpperCase(), radius: at.r })),
        onPress: (id) => pressed(w, id) });
      for (const b of w.panel.buttons) icon(b, b.id === 'play' ? 'play' : b.id);
      if (w.media) w.media.playing = null;
    }
    for (const b of w.panel.buttons) {
      const at = w.L.at[b.id], x = at.a - w.pw / 2, z = at.b - w.ph / 2, S = surfaceAt(w, x, z);
      b.mesh.position.set(x, S.h + GEL.lift - 0.0008, z); b.mesh.rotation.set(0, 0, 0); b.at = S.e;
    }
  }
  function pressed(w, id) {
    if (!w.open) return;
    if (id === 'close') W.close(w.id);
    else if (id === 'up' || id === 'down') W.scrollBy(w.id, id === 'up' ? -1 : 1);
    else if (id === 'play') W.togglePlay(w.id);
  }
  W.scrollBy = (id, pages) => {
    const w = W.get(id); if (!w || !w.flow) return false;
    const S = w.scroll; S.goal = THREE.MathUtils.clamp(S.goal + pages * Math.round(S.view * 0.75), 0, S.most); return true;
  };

  // ---- drawing the face (title, chrome, a picture, a caption) and the words that scroll
  function drawFace(w) {
    const L = w.L, s = w.spec, g = w.face.getContext('2d'), X = (m) => m * L.k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w.face.width, w.face.height); w.drawnFace = [];
    const put = (text, x, y) => { g.fillText(text, x, y); w.drawnFace.push(text); };
    g.textAlign = 'left'; g.textBaseline = 'middle';
    if (s.title) { g.font = FONT(X(0.0135 * L.fs), 650); g.fillStyle = INK; put(fitText(g, s.title, X(w.pw - 2 * L.pad - 2 * L.r - 0.008 * L.fs)), X(L.pad), X(L.pad * 0.55 + L.T / 2)); }
    g.fillStyle = 'rgba(125, 255, 190, 0.2)'; g.fillRect(X(L.pad), X(L.pad * 0.55 + L.T), X(w.pw - 2 * L.pad), Math.max(1, X(0.0011)));
    if (s.kind === 'image' || s.kind === 'video') {
      const A = mediaArea(w), m = w.media;
      g.fillStyle = 'rgba(0, 0, 0, 0.42)'; g.beginPath(); g.roundRect(X(A.x0), X(A.y0), X(A.x1 - A.x0), X(A.y1 - A.y0), X(0.006 * L.fs)); g.fill();
      g.textAlign = 'center'; g.font = FONT(X(0.0098 * L.fs), 450); g.fillStyle = DIM;
      const mid = [X((A.x0 + A.x1) / 2), X((A.y0 + A.y1) / 2)];
      if (s.kind === 'image') {
        if (m && m.loaded && m.image.naturalWidth) {
          const box = fitBox(A, m.image.naturalWidth / m.image.naturalHeight);
          g.drawImage(m.image, X(box.x), X(box.y), X(box.w), X(box.h)); w.imageDrawn = true; w.imageBox = { x: X(box.x), y: X(box.y), w: X(box.w), h: X(box.h) };
        } else if (m && !m.failed) put('Loading the picture…', ...mid);
        else put('No picture to show.', ...mid);
      } else put(!m ? 'No video to play.' : m.failed ? 'The video could not be played.' : 'Loading the video…', ...mid);   // under the video once it plays
      g.textAlign = 'left'; g.textBaseline = 'top';
      L.caption.forEach((line, i) => { g.font = FONT(X(0.0098 * L.fs), 450); g.fillStyle = line.colour; put(line.text, X(L.pad), X(A.capY + i * A.lh)); });
    }
    w.faceTex.needsUpdate = true;
  }
  function drawFlow(w) {
    const F = w.flow, L = w.L, g = F.canvas.getContext('2d'); w.drawnFlow = [];
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, F.canvas.width, F.canvas.height); g.textBaseline = 'top'; g.textAlign = 'left';
    for (const op of L.flow.ops) {
      if (op.y > F.canvas.height) break;
      if (op.t === 'text') { g.font = op.font; g.fillStyle = op.colour; g.fillText(op.text, op.x, op.y); w.drawnFlow.push(op.text); }
      else if (op.t === 'dot') { g.beginPath(); g.arc(op.x, op.y, op.r, 0, Math.PI * 2); g.fillStyle = op.colour; g.fill(); if (op.ring) { g.lineWidth = Math.max(1, op.r * 0.35); g.strokeStyle = 'rgba(255, 255, 255, 0.35)'; g.stroke(); } }
      else if (op.t === 'line') { g.fillStyle = op.colour; g.fillRect(op.x0, op.y, op.x1 - op.x0, Math.max(1, Math.round(L.k * 0.0008))); }
    }
    F.tex.needsUpdate = true;
  }

  // ---- where it goes
  function findScreen(label) {                                  // the nearest screen with that label, else the nearest of all
    const all = (ctx.room && ctx.room.screens) || []; if (!all.length) return null;
    const want = label ? label.toLowerCase() : '', named = want ? all.filter((sc) => String(sc.label || '').toLowerCase() === want) : [];
    const list = named.length ? named : all;                     // (the headset labels every one 'screen')
    let best = list[0]; for (const sc of list) if (sc.center.distanceTo(head.eye) < best.center.distanceTo(head.eye)) best = sc;
    return best;
  }
  const gel = (w) => [w.pw + 2 * GEL.margin, w.ph + 2 * GEL.margin];
  function taken(w, pos, gw) {                                  // is another window already near there?
    for (const o of W.wins) {
      if (o === w || !o.open || o.mode === 'queued') continue;
      if (o.spot.pos.distanceTo(pos) < 0.7 * (gw + gel(o)[0]) / 2) return true;
    }
    return false;
  }
  function frontSpot(w) {
    const [gw, gh] = gel(w);
    if (previewing()) {                                          // the flat preview: the top left of the view, cascaded like a desktop's
      const c = W.preview.camera; c.updateMatrixWorld(true); c.getWorldPosition(_b); _d.set(0, 1, 0).applyQuaternion(c.quaternion);
      let i = 0;                                                 // the first step of the cascade no open window stands on
      for (; i < MAX_OPEN; i++) {
        _a.set(-0.29 + 0.05 * i, 0.075 - 0.055 * i, -0.86 + 0.025 * i).applyMatrix4(c.matrixWorld);
        if (!W.wins.some((o) => o !== w && o.open && o.mode !== 'queued' && o.spot.pos.distanceTo(_a) < 0.02)) break;
      }
      if (i === MAX_OPEN) _a.set(-0.29, 0.075, -0.86).applyMatrix4(c.matrixWorld);
      aim(w.spot, _a, _t.subVectors(_b, _a), _d); return;
    }
    const { f, r, u } = headBasis(), d = FRONT[w.spec.size] || FRONT.medium;
    const lift = Math.max(0, gh / 2 - d * FRONT.clear), side = gw / 2 + FRONT.side;
    const slots = [side, -side, side + gw + 0.03, -(side + gw + 0.03)];
    let x = slots[0];
    for (const sx of slots) { _a.copy(head.eye).addScaledVector(f, d).addScaledVector(r, sx).addScaledVector(u, lift); if (!taken(w, _a, gw)) { x = sx; break; } }
    _a.copy(head.eye).addScaledVector(f, d).addScaledVector(r, x).addScaledVector(u, lift);
    aim(w.spot, _a, _t.subVectors(head.eye, _a), u);
  }
  function orbSpot(w) {
    const [gw, gh] = gel(w), c = ctx.orbPos;
    _t.subVectors(c, head.eye).setY(0); if (_t.lengthSq() < 1e-6) _t.copy(headBasis().f); _t.normalize();
    _x.crossVectors(_t, WORLD_UP).normalize();
    const off = ctx.orbRadius + BESIDE_ORB + gw / 2, floor = ctx.room && ctx.room.known ? ctx.room.floorY : 0;
    _a.copy(c).addScaledVector(_x, off); if (taken(w, _a, gw)) _a.copy(c).addScaledVector(_x, -off);
    _a.y = Math.max(_a.y, floor + gh / 2 + 0.08);
    aim(w.spot, _a, _t.subVectors(head.eye, _a), WORLD_UP);
  }
  function screenSpot(w, sc) {
    const n = _d.copy(sc.normal).setY(0); if (n.lengthSq() < 1e-6) n.set(0, 0, 1); n.normalize();
    if (n.dot(_t.subVectors(head.eye, sc.center)) < 0) n.negate();   // out of the screen, toward the room you are in
    _a.copy(sc.center).addScaledVector(n, ON_SCREEN.gap);
    aim(w.spot, _a, n, WORLD_UP);
  }
  function place(w) {
    const s = w.spec; w.screenPage = null; w.fs = 1; w.sc = null;
    let where = s.place;
    if (where === 'screen') {
      const sc = findScreen(s.screen);
      if (sc) {
        const gw = THREE.MathUtils.clamp(sc.w * ON_SCREEN.fill, 0.25, 3), gh = THREE.MathUtils.clamp(sc.h * ON_SCREEN.fill, 0.16, 2);
        const pw = gw - 2 * GEL.margin, ph = gh - 2 * GEL.margin;
        w.sc = sc; w.screenPage = [pw, ph]; w.fs = THREE.MathUtils.clamp(sc.center.distanceTo(head.eye) / 0.62, 1, Math.min(3.5, pw / 0.25));
      } else where = 'front';                                  // no screen known here
    }
    w.where = where;
    lay(w);
    if (where === 'screen') screenSpot(w, w.sc); else if (where === 'orb') orbSpot(w); else frontSpot(w);
    w.group.position.copy(w.spot.pos); w.group.quaternion.copy(w.spot.quat); w.group.updateMatrixWorld(true);
  }

  // ---- opening, closing, the drop's flights
  const arrival = (w, out) => out.copy(w.spot.pos).addScaledVector(w.spot.normal, GEL.drop * 0.4);
  function launch(w, from, to, mode) {                         // mode: 'fly' (to the window) or 'home' (into the orb)
    const F = w.fly; F.from.copy(from); F.to.copy(to); F.t = 0;
    const d = from.distanceTo(to); F.T = THREE.MathUtils.clamp(0.22 + 0.16 * d, 0.28, 0.75);
    F.ctrl.addVectors(from, to).multiplyScalar(0.5).addScaledVector(WORLD_UP, Math.min(0.3, 0.06 + 0.1 * d));
    w.mode = mode; w.drop.visible = true; w.drop.position.copy(from); w.dropU.uWobble.value = 1;
    if (mode === 'fly') snd('pluck', from);
  }
  function spread(w) { w.mode = 'sheet'; w.grow = 0.02; w.growVel = 3; w.jiggle = 1; w.drop.visible = false; snd('bracerOpen', w.spot.pos); }
  function start(w) {                                          // placed now; a drop leaves the orb for it, or it spreads where it is
    place(w);
    const to = arrival(w, new THREE.Vector3());
    if (ctx.orbShown && ctx.orbPos.distanceTo(to) < 6) {
      const from = new THREE.Vector3().subVectors(to, ctx.orbPos).normalize().multiplyScalar(ctx.orbRadius * 0.85).add(ctx.orbPos);
      if (from.distanceTo(to) > 0.05) { launch(w, from, to, 'fly'); return; }
    }
    spread(w);
  }
  function goHome(w) {                                         // gathered into a drop: back into the orb, or gone where it is
    const at = arrival(w, new THREE.Vector3()); w.grow = 0; w.growVel = 0; if (w.panel) w.panel.hide();
    if (ctx.orbShown && ctx.orbPos.distanceTo(at) < 6) launch(w, at, new THREE.Vector3().subVectors(at, ctx.orbPos).normalize().multiplyScalar(ctx.orbRadius * 0.6).add(ctx.orbPos), 'home');
    else { w.mode = 'pop'; w.fly.t = 0; w.drop.visible = true; w.drop.position.copy(at); }
  }
  function removeNow(w) {
    const i = W.wins.indexOf(w); if (i >= 0) W.wins.splice(i, 1);
    w.mode = 'gone'; w.open = false;
    if (W.grab && W.grab.win === w) W.grab = null;
    scene.remove(w.group); scene.remove(w.drop);
    w.sheet.material.dispose(); w.drop.material.dispose(); w.grip.material.dispose();
    if (w.panel) w.panel.dispose();
    if (w.faceTex) w.faceTex.dispose();
    if (w.flow) w.flow.tex.dispose();
    dropMedia(w);
  }
  function shut(w) {
    w.open = false; if (w.panel) w.panel.hide();
    if (W.grab && W.grab.win === w) release();
    if (w.media && w.media.video) w.media.video.pause();
    if (w.mode === 'queued') removeNow(w);
    else if (w.mode === 'fly') launch(w, w.drop.position.clone(), w.fly.from.clone(), 'home');   // still on its way: it turns back
    else if (w.mode === 'sheet') snd('bracerClose', w.spot.pos);
  }
  function refill(w, s) {                                      // new content for a window that is open: where it is
    const old = w.spec; w.spec = s; w.note = '';
    loadMedia(w, old);
    if (w.mode === 'queued') return;
    lay(w); w.jiggle = 1;
  }
  W.open = (spec) => {
    const s = normalize(spec); if (!s) return null;
    const same = W.wins.find((w) => w.id === s.id && w.open);
    if (same && same.spec.place === s.place && same.spec.screen === s.screen && (same.spec.size === s.size || same.where === 'screen')) { refill(same, s); return same.id; }
    if (same) shut(same);                                       // somewhere else now: it goes home and comes out again
    const open = W.wins.filter((w) => w.open);
    for (let i = 0; i <= open.length - MAX_OPEN; i++) shut(open[i]);   // a fifth closes the oldest
    const w = makeWindow(s); W.wins.push(w); W.opened++;
    return w.id;
  };
  W.close = (id) => {
    if (id === '*') { const open = W.wins.filter((w) => w.open); for (const w of open) shut(w); return open.length > 0; }
    const w = W.wins.find((x) => x.id === String(id) && x.open); if (!w) return false;
    shut(w); return true;
  };
  // A message from Aevren: { type: 'headset_window', action: 'open' | 'close', ... }. Returns the window's id, or false.
  W.handle = (m) => {
    if (!m || typeof m !== 'object' || m.type !== 'headset_window') return false;
    if (m.action === 'open') return W.open(m) || false;
    if (m.action === 'close' && (typeof m.id === 'string' || typeof m.id === 'number')) return W.close(m.id === '*' ? '*' : String(m.id)) ? String(m.id) : false;
    return false;
  };
  W.get = (id) => W.wins.find((w) => w.id === String(id) && w.open) || W.wins.find((w) => w.id === String(id)) || null;
  W.list = () => W.wins.map((w) => ({ id: w.id, kind: w.spec.kind, place: w.spec.place, where: w.where, open: w.open, mode: w.mode, grow: +w.grow.toFixed(2),
    pos: w.spot.pos.toArray().map((v) => +v.toFixed(3)), size: gel(w).map((v) => +v.toFixed(3)), title: w.spec.title }));
  W.text = (id) => { const w = W.get(id); return w ? [...w.drawnFace, ...w.drawnFlow].join(' ') : ''; };
  W.snap = () => { for (const w of [...W.wins]) removeNow(w); W.grab = null; };   // every window gone at once
  function requeue(w, delay) {                                 // entering or leaving the headset: it comes out again where it belongs
    w.mode = 'queued'; w.wait = delay; w.grow = 0; w.growVel = 0; w.drop.visible = false; w.group.visible = false; w.grip.visible = false;
    if (w.panel) { w.panel.hide(); w.panel.group.visible = false; }
    if (w.media && w.media.video) { w.media.video.pause(); w.media.started = false; }
  }

  // ---- moving a window: a pinch on its top edge, or (the flat preview) a drag of the pointer
  function gripAt(p, slack = 0) {
    let best = null, bestD = Infinity;
    for (const w of W.wins) {
      if (!w.open || w.mode !== 'sheet' || w.grow < 0.8) continue;
      _inv.copy(w.group.matrixWorld).invert(); _l.copy(p).applyMatrix4(_inv);
      const hx = w.pw / 2 + GEL.margin, top = -(w.ph / 2 + GEL.margin);
      if (Math.abs(_l.x) > hx + GRAB.ends + slack || _l.z < top - GRAB.above - slack || _l.z > top + GRAB.below + slack || _l.y < -GRAB.behind - slack || _l.y > GRAB.front + slack) continue;
      const d = Math.abs(_l.y) + 0.5 * Math.abs(_l.z - top); if (d < bestD) { bestD = d; best = w; }
    }
    return best;
  }
  W.gripAt = gripAt;
  W.gripPoint = (id, out = new THREE.Vector3()) => { const w = W.get(id); return w ? w.grip.getWorldPosition(out) : null; };
  const turn = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), normal: new THREE.Vector3() };
  function moveTo(w, target, dt) {
    if (target.distanceTo(w.spot.pos) > 1.5) return;          // a jump in tracking: not where the hand is
    w.spot.pos.lerp(target, 1 - Math.exp(-28 * dt));
    aim(turn, w.spot.pos, _d.subVectors(head.eye, w.spot.pos), headBasis().u);   // it turns to face you as it goes
    w.spot.quat.slerp(turn.quat, 1 - Math.exp(-10 * dt)); w.spot.normal.set(0, 1, 0).applyQuaternion(w.spot.quat); w.moved = true;
  }
  function release() { const G = W.grab; if (!G) return; W.grab = null; snd('release', G.win.spot.pos); }
  const pinched = [false, false], _mid = new THREE.Vector3();
  function grabbing(hands, dt) {
    const G = W.grab;
    if (G && G.hand === 'pointer') { if (G.ray.intersectPlane(G.plane, _hit)) moveTo(G.win, _t.copy(_hit).add(G.offset), dt); }
    else if (G) {
      const h = G.hand;
      if (h.seen && h.pinch) { G.lost = 0; h.holdingBug = true; moveTo(G.win, _t.copy(h.pinchAt).add(G.offset), dt); }   // busy: the orb and the creatures leave this hand alone
      else { G.lost += dt; if (!h.seen || G.lost > GRAB.grace) release(); }
    }
    for (let i = 0; i < 2; i++) {
      const h = hands[i], now = !!(h && h.seen && h.pinch), was = pinched[i]; pinched[i] = now;
      if (!W.live || !now || was || W.grab || h.holdingBug) continue;   // a fresh pinch nothing else took (a creature, a screen)
      const w = gripAt(h.pinchAt); if (!w) continue;
      W.grab = { win: w, hand: h, offset: w.spot.pos.clone().sub(h.pinchAt), lost: 0 };
      h.holdingBug = true; snd('press', h.pinchAt);
    }
    for (const w of W.wins) {                                  // the grip bead brightens where a pinch would take it
      let near = W.grab && W.grab.win === w ? 1 : 0;
      if (!near && W.live) for (const h of hands) {
        if (!h || !h.seen) continue;
        _mid.copy(h.tip); if (h.thumbSeen) _mid.add(h.thumbTip).multiplyScalar(0.5);
        if (gripAt(_mid, 0.01) === w) { near = 0.6; break; }
      }
      w.hover += (near - w.hover) * (1 - Math.exp(-12 * dt));
    }
  }
  // The flat preview's pointer: a click on a gel button presses it; on a window's top edge it drags the window.
  W.pointer = (ray, down) => {
    if (!down) {
      for (const w of W.wins) if (w.panel) w.panel.pointer(ray, false);
      if (W.grab && W.grab.hand === 'pointer') release();
      return false;
    }
    let best = null, bestT = Infinity; const at = new THREE.Vector3(), local = new THREE.Vector3();
    for (const w of W.wins) {
      if (!w.open || w.mode !== 'sheet' || w.grow < 0.55) continue;
      _plane.setFromNormalAndCoplanarPoint(w.spot.normal, w.spot.pos);
      if (!ray.intersectPlane(_plane, _hit)) continue;
      const t = _hit.distanceTo(ray.origin); if (t >= bestT) continue;
      _inv.copy(w.group.matrixWorld).invert(); _l.copy(_hit).applyMatrix4(_inv);
      const hx = w.pw / 2 + GEL.margin, hz = w.ph / 2 + GEL.margin;
      if (Math.abs(_l.x) > hx + GRAB.ends || _l.z > hz || _l.z < -hz - GRAB.above) continue;
      best = w; bestT = t; at.copy(_hit); local.copy(_l);
    }
    if (!best) return false;
    if (best.panel && best.panel.shown && best.panel.pointer(ray, true)) return true;
    const top = -(best.ph / 2 + GEL.margin);
    if (local.z < top + GRAB.below && best.grow > 0.8) {
      W.grab = { win: best, hand: 'pointer', ray, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(best.spot.normal, at), offset: best.spot.pos.clone().sub(at), lost: 0 };
      snd('press', at);
    }
    return true;                                                // on a window: not a pinch at the orb behind it
  };

  // ---- every frame. frame: { hands, xr, eye, fwd, up (your head), orbPos, orbShown, orbRadius, room }
  W.update = (dt, frame) => {
    dt = Math.min(dt, 0.05); W.clock += dt; time.value += dt;
    const hd = W.headOverride || frame;
    if (hd.eye) { head.eye.copy(hd.eye); head.fwd.copy(hd.fwd).normalize(); head.up.copy(hd.up || WORLD_UP).normalize(); }
    ctx.orbShown = !!frame.orbShown; if (frame.orbPos) ctx.orbPos.copy(frame.orbPos); ctx.orbRadius = frame.orbRadius || 0.085;
    if (frame.room) ctx.room = frame.room;
    const xr = !!frame.xr; W.live = xr || W.useHands;
    if (xr !== wasXR) {                                         // a new place to be: the room, or the preview again
      wasXR = xr; if (W.grab) W.grab = null;
      for (const w of [...W.wins]) { if (w.open) requeue(w, 1.0); else removeNow(w); }
    }
    const hands = frame.hands || [];
    grabbing(hands, dt);
    const pressing = W.live ? hands.filter((h) => h && h.seen).slice(0, 2) : [];
    for (const w of [...W.wins]) step(w, dt, pressing);
    return W;
  };

  function step(w, dt, pressing) {
    if (w.mode === 'queued') { w.wait -= dt; if (w.wait > 0) return; start(w); }
    // ---- the drop in flight: along an arc, stretched the way it goes
    if (w.mode === 'fly' || w.mode === 'home') {
      const F = w.fly; F.t += dt / F.T;
      const t = Math.min(F.t, 1), e = t * t * (3 - 2 * t), de = 6 * t * (1 - t);
      _a.copy(F.from).lerp(F.ctrl, e); _b.copy(F.ctrl).lerp(F.to, e); w.drop.position.copy(_a).lerp(_b, e);
      _t.subVectors(_b, _a).multiplyScalar(2 * de / F.T);
      const speed = _t.length(), st = Math.min(1, speed / 3.5), r = GEL.drop * (w.mode === 'home' ? 0.85 : 1);
      if (speed > 1e-4) w.drop.quaternion.setFromUnitVectors(WORLD_UP, _t.normalize());
      w.drop.scale.set(r * (1 - 0.22 * st), r * (1 + 0.6 * st), r * (1 - 0.22 * st));
      w.dropU.uWobble.value = Math.max(0, w.dropU.uWobble.value - dt * 2);
      if (F.t >= 1) {
        if (w.mode === 'fly') { if (w.open) spread(w); else { snd('drip', F.to); removeNow(w); return; } }
        else { snd('drip', F.to); removeNow(w); return; }
      }
    } else if (w.mode === 'pop') {
      w.fly.t += dt / 0.2; w.drop.scale.setScalar(GEL.drop * Math.max(0, 1 - w.fly.t));
      if (w.fly.t >= 1) { removeNow(w); return; }
    }
    // ---- the sheet: it spreads out of the drop, or gathers back into one, on a spring with a little too little damping
    if (w.mode === 'sheet') {
      const want = w.open ? 1 : 0;
      w.growVel += ((want - w.grow) * (want ? 120 : 200) - w.growVel * (want ? 11 : 24)) * dt;
      w.grow = Math.max(0, w.grow + w.growVel * dt);
      if (!want && w.grow < 0.07) goHome(w);
    }
    const sheet = w.mode === 'sheet';
    w.group.visible = sheet;
    w.group.position.copy(w.spot.pos); w.group.quaternion.copy(w.spot.quat); w.group.updateMatrixWorld(true);
    w.su.uSpread.value = sheet ? w.grow : 0;
    w.su.uInk.value = THREE.MathUtils.smoothstep(w.grow, 0.55, 0.95);
    w.jiggle = Math.max(0, w.jiggle - dt * 2.5); w.su.uJiggle.value = w.jiggle * w.jiggle;
    // its rim: the mood's colour, warmer for a warning
    w.rim.value.copy(rimUniform.value); const warm = RIMS[w.spec.tone]; if (warm) w.rim.value.lerp(warm, 0.45);
    w.su.uGlow.value = 0.08;
    // the grip along its top edge
    w.grip.visible = sheet && w.grow > 0.8 && w.open;
    w.gripU.uGlow.value = 0.12 + 0.75 * w.hover; w.gripU.uWobble.value = 0.12 + 0.5 * w.hover;
    // its buttons: there once the gel has spread under them; gone the moment it closes
    const ready = w.open && sheet && w.grow > 0.55;
    const P = w.panel;
    if (P) {
      if (ready) P.show(); else P.hide();
      P.group.position.copy(w.group.position); P.group.quaternion.copy(w.group.quaternion); P.group.scale.setScalar(1);
      P.update(ready ? pressing : [], dt);
      const g = w.su.uSpread.value;
      for (const b of P.buttons) { const k = THREE.MathUtils.clamp((g - 0.8 * (b.at ?? 0.5)) / 0.2, 0, 1); b.uniforms.uGrow.value *= k; b.mesh.scale.setScalar(0.3 + 0.7 * k); b.mesh.visible = k > 0.01; }
      P.group.visible = sheet && (P.shown || P.grow > 0.01);
    }
    // fingertips dent the gel
    _inv.copy(w.group.matrixWorld).invert();
    for (let i = 0; i < 2; i++) {
      const o = ready ? pressing[i] : null, f = w.su.uFinger.value[i];
      if (!o) { f.set(9, 9, 9); continue; }
      _l.copy(o.tip).applyMatrix4(_inv); f.set(_l.x, -_l.z, _l.y);
    }
    // the words that scroll
    if (w.flow) {
      const S = w.scroll; S.off += (S.goal - S.off) * (1 - Math.exp(-9 * dt)); if (Math.abs(S.goal - S.off) < 0.3) S.off = S.goal;
      w.su.uFlowWin.value.set(S.off / S.height, S.view / S.height); w.su.uFlowMore.value.set(S.off > 1 ? 1 : 0, S.off < S.most - 1 ? 1 : 0);
      if (P) { P.enable('up', S.goal > 0.5); P.enable('down', S.goal < S.most - 0.5); }
    }
    // a video: it starts once the window is there; the gel button says what a press will do
    const m = w.media;
    if (m && m.video) {
      const v = m.video;
      if (ready && !m.started && !m.failed) { m.started = true; playVideo(w); }
      if (v.readyState >= 2 && v.currentTime !== m.lastTime) { m.lastTime = v.currentTime; m.tex.needsUpdate = true; w.su.uMedia.value = m.tex; w.su.uMediaOn.value = 1; }   // every new frame, in the headset too
      const playing = !v.paused && !v.ended;
      if (P && playing !== m.playing) { m.playing = playing; icon(P.button('play'), playing ? 'pause' : 'play'); }
    }
    if (w.dirty && w.L) { w.dirty = false; drawFace(w); }
    if (w.flowDirty && w.flow) { w.flowDirty = false; drawFlow(w); }
  }
  W.parts = { head, ctx };
  return W;
}
