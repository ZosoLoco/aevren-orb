// A card of words that floats just above the orb and faces you: what Aevren heard, and what it said.
// Above, not under: words read best near eye height, and your hands work at your wrist.
// Build 7: nothing is cut off. The card grows with the message (up to nine lines, in smaller type once it is long);
// past that the words scroll up through it, paced to Aevren's voice while it speaks (link.speech) or else to reading
// speed. It never scrolls back by itself, it holds at the end, and it stays up until there was time to read it all.
// A short note (Approved., It is on your wrist) sits in its own strip under the words instead of replacing them.
// The last exchange is kept whole (C.exchange) for the wrist's READ page.
import * as THREE from '../vendor/three.module.js';

const W = 768, PAD = 26, WIDE = 0.38, M = WIDE / W;      // card width in pixels and metres
const MAX_ROWS = 9, MAX_SHEET = 4096, NOTE_H = 84;        // rows shown at once, the tallest sheet, the note strip
const READ_CPS = 15;                                      // reading pace, characters a second (about 170 words a minute)
const TEXT_W = W - 2 * PAD - 14;                          // room for words, and a thin track on the right

const vertexShader = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const fragmentShader = /* glsl */`
  uniform sampler2D uSheet;   // every row of the message, top to bottom
  uniform float uSheetH;      // its height (px)
  uniform vec2 uSize;         // the card (px)
  uniform vec2 uView;         // where the window of words starts from the top, and how tall it is (px)
  uniform float uScroll;      // how far down the sheet the window is (px)
  uniform vec2 uMore;         // words hidden above, below (0..1): those edges fade
  uniform vec3 uTrack;        // on, where the thumb starts, how long it is (0..1 of the window)
  uniform sampler2D uNote;
  uniform vec2 uNoteAt;       // the note strip's top and height (px); height 0 when there is none
  uniform float uOpacity;
  varying vec2 vUv;
  float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  void main() {
    vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;                        // pixels from the top left
    float d = box(p - uSize * 0.5, uSize * 0.5 - 4.0, 28.0);
    float inside = 1.0 - smoothstep(-1.0, 1.0, d);
    if (inside <= 0.0) discard;
    vec3 col = vec3(0.016, 0.047, 0.035); float a = 0.86;
    float edge = 1.0 - smoothstep(1.2, 2.6, abs(d + 1.8));
    col = mix(col, vec3(0.49, 1.0, 0.75), edge * 0.5); a = max(a, edge * 0.9);
    float wy = p.y - uView.x;
    if (wy >= 0.0 && wy <= uView.y) {
      float sy = uScroll + wy;
      vec4 t = texture2D(uSheet, vec2(p.x / uSize.x, 1.0 - sy / uSheetH));
      float fade = mix(1.0, smoothstep(0.0, 30.0, wy), uMore.x) * mix(1.0, smoothstep(0.0, 30.0, uView.y - wy), uMore.y);
      col = mix(col, t.rgb, t.a * fade);
      if (uTrack.x > 0.5 && p.x > uSize.x - 18.0 && p.x < uSize.x - 12.0) {
        float f = wy / uView.y, on = step(uTrack.y, f) * step(f, uTrack.y + uTrack.z);
        col = mix(col, vec3(0.49, 1.0, 0.75), 0.16 + 0.34 * on);
      }
    }
    if (uNoteAt.y > 0.0) {
      float ny = p.y - uNoteAt.x;
      if (ny >= 0.0 && ny <= uNoteAt.y) { vec4 t = texture2D(uNote, vec2(p.x / uSize.x, 1.0 - ny / uNoteAt.y)); col = mix(col, t.rgb, t.a); }
    }
    gl_FragColor = vec4(col, a * inside * uOpacity);
  }
`;

export function createCaption(scene) {
  const scratch = document.createElement('canvas').getContext('2d');
  let sheet = document.createElement('canvas'); sheet.width = W; sheet.height = 512;
  let sheetTex = new THREE.CanvasTexture(sheet);
  const note = document.createElement('canvas'); note.width = W; note.height = NOTE_H;
  const noteTex = new THREE.CanvasTexture(note);
  const uniforms = {
    uSheet: { value: sheetTex }, uSheetH: { value: 512 }, uSize: { value: new THREE.Vector2(W, 100) }, uView: { value: new THREE.Vector2(PAD, 0) },
    uScroll: { value: 0 }, uMore: { value: new THREE.Vector2() }, uTrack: { value: new THREE.Vector3() },
    uNote: { value: noteTex }, uNoteAt: { value: new THREE.Vector2() }, uOpacity: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material); mesh.visible = false; mesh.renderOrder = 5; scene.add(mesh);
  const C = {
    mesh, time: 0, until: 0, lines: [],
    exchange: { you: '', aevren: '', stamp: 0 },             // the last thing heard and the last answer, whole
    rows: [], height: 0, view: 0, scroll: 0, goal: 0, chars: 0, youChars: 0, shownAt: 0, replyAt: -1e9, ended: false,
    note: null,                                               // { text, until }
  };

  function wrap(c, text, width) {
    const rows = []; let row = '';
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      const next = row ? row + ' ' + word : word;
      if (c.measureText(next).width > width && row) { rows.push(row); row = word; }
      else row = next;
      while (c.measureText(row).width > width && row.length > 1) {   // a word wider than the card is broken
        let cut = row.length - 1; while (cut > 1 && c.measureText(row.slice(0, cut)).width > width) cut--;
        rows.push(row.slice(0, cut)); row = row.slice(cut);
      }
    }
    if (row) rows.push(row);
    return rows;
  }
  // Lay the words out in rows: large type while it is short, smaller once it is long.
  function layout(small) {
    const rows = []; let y = 0, chars = 0;
    for (const line of C.lines) {
      if (line.kind === 'note') continue;
      const you = line.kind === 'you', size = you ? (small ? 22 : 25) : (small ? 26 : 31), step = Math.round(size * 1.3);
      const font = `${you ? 400 : 500} ${size}px system-ui, sans-serif`; scratch.font = font;
      const colour = you ? 'rgba(190, 225, 210, 0.8)' : '#e6fff4';
      for (const text of wrap(scratch, (you ? 'You: ' : '') + line.text, TEXT_W)) {
        rows.push({ text, font, colour, y, step, start: chars, end: chars + text.length + 1, kind: line.kind });
        y += step; chars += text.length + 1;
      }
      y += 10;
    }
    return { rows, height: Math.max(0, y - 10), chars };
  }
  function drawSheet() {
    let L = layout(false);
    if (L.rows.length > 5) L = layout(true);
    C.rows = L.rows; C.chars = L.chars; C.height = Math.min(L.height, MAX_SHEET);
    C.youChars = L.rows.filter((r) => r.kind === 'you').reduce((n, r) => n + r.end - r.start, 0);
    const step = L.rows.length ? L.rows[L.rows.length - 1].step : 34;
    C.view = Math.min(C.height, MAX_ROWS * step + 2);
    const need = Math.max(64, Math.ceil(C.height / 256) * 256);
    if (need > sheet.height || need < sheet.height / 2) {        // a new sheet of the right size
      sheetTex.dispose(); sheet = document.createElement('canvas'); sheet.width = W; sheet.height = need;
      sheetTex = new THREE.CanvasTexture(sheet); uniforms.uSheet.value = sheetTex;
    }
    const c = sheet.getContext('2d'); c.clearRect(0, 0, W, sheet.height); c.textBaseline = 'top'; c.textAlign = 'left';
    for (const r of C.rows) {
      if (r.y + r.step > MAX_SHEET) { c.font = r.font; c.fillStyle = '#ffcf8a'; c.fillText('… the rest is on your wrist (READ)', PAD, r.y - r.step); break; }
      c.font = r.font; c.fillStyle = r.colour; c.fillText(r.text, PAD, r.y);
    }
    sheetTex.needsUpdate = true; uniforms.uSheetH.value = sheet.height;
    C.scroll = C.goal = 0; C.ended = false;
  }
  function drawNote() {
    const c = note.getContext('2d'); c.clearRect(0, 0, W, NOTE_H);
    if (!C.note) return;
    c.textBaseline = 'top'; c.textAlign = 'left'; c.font = '500 25px system-ui, sans-serif'; c.fillStyle = '#ffcf8a';
    const rows = wrap(c, C.note.text, TEXT_W).slice(0, 2);
    rows.forEach((r, i) => c.fillText(i === 1 && wrap(c, C.note.text, TEXT_W).length > 2 ? r + ' …' : r, PAD, 8 + i * 32));
    C.note.rows = rows.length; noteTex.needsUpdate = true;
  }
  function syncLines() { C.lines = [...C.lines.filter((l) => l.kind !== 'note'), ...(C.note ? [{ kind: 'note', text: C.note.text }] : [])]; }

  // kind: 'you' (what it heard), 'aevren' (what it said), 'note' (something you should know)
  C.say = (kind, text, seconds) => {
    text = String(text);
    if (kind === 'note') {
      C.note = { text, until: C.time + (seconds || Math.min(12, 4 + text.length / READ_CPS)) };
      drawNote(); syncLines(); mesh.visible = true; C.until = Math.max(C.until, C.note.until); return;
    }
    if (kind === 'you') { C.lines = [{ kind, text }]; C.note = null; C.exchange = { you: text, aevren: '', stamp: C.exchange.stamp + 1 }; }   // a new turn starts afresh
    else {
      C.lines = [...C.lines.filter((l) => l.kind === 'you'), { kind, text }]; C.replyAt = performance.now() / 1000;
      if (C.note && C.time > C.note.until - 1) C.note = null;
      C.exchange = { you: C.lines[0].kind === 'you' ? C.lines[0].text : '', aevren: text, stamp: C.exchange.stamp + 1 };
    }
    drawSheet(); drawNote(); syncLines(); mesh.visible = true; C.shownAt = C.time;
    C.until = C.time + (seconds || Math.min(240, Math.max(5, 3 + C.chars / READ_CPS + (C.height > C.view ? 3 : 0))));
  };
  C.clear = () => { C.until = 0; if (C.note) C.note.until = 0; };

  // Where the reader is, in characters: with the voice while it speaks this reply, else at reading pace.
  function reached(speech) {
    if (speech && speech.duration > 0 && speech.at >= C.replyAt - 0.5) {
      const t = performance.now() / 1000 - speech.at;
      return C.youChars + (C.chars - C.youChars) * THREE.MathUtils.clamp(t / speech.duration, 0, 1);
    }
    return Math.max(0, C.time - C.shownAt - 1.2) * READ_CPS;
  }
  const _up = new THREE.Vector3();
  // speech: { at, duration } (seconds, on the performance clock) while a reply is being spoken, else null
  C.update = (dt, orbPos, facing, scale, speech) => {
    C.time += dt;
    const words = C.lines.some((l) => l.kind !== 'note') && C.time < C.until, noted = !!C.note && C.time < C.note.until;
    const want = words || noted ? 1 : 0;
    uniforms.uOpacity.value += (want - uniforms.uOpacity.value) * (1 - Math.exp(-6 * dt));
    if (uniforms.uOpacity.value < 0.01 && !want) { mesh.visible = false; return; }
    mesh.visible = true;
    // scrolling: the row being read sits a third of the way down the window; never back up, hold at the end
    const extra = Math.max(0, C.height - C.view);
    if (extra > 0 && words) {
      const at = reached(speech);
      let row = C.rows[C.rows.length - 1];
      for (const r of C.rows) if (r.end > at) { row = r; break; }
      C.goal = Math.max(C.goal, THREE.MathUtils.clamp(row.y - C.view * 0.34, 0, extra));
      C.scroll += (C.goal - C.scroll) * (1 - Math.exp(-5 * dt));
      if (C.scroll > extra - 1.5) { if (!C.ended) { C.ended = true; C.until = Math.max(C.until, C.time + 6); } }   // the end: hold it there
      else C.until = Math.max(C.until, C.time + 1.5);                                                              // never gone before the last line came round
    }
    const shownView = words ? C.view : 0, noteH = noted ? 14 + (C.note.rows || 1) * 32 : 0;
    const h = PAD + shownView + (shownView && noteH ? 10 : 0) + noteH + (shownView || noteH ? PAD - 6 : 0);
    uniforms.uSize.value.set(W, Math.max(h, 40)); uniforms.uView.value.set(PAD, shownView); uniforms.uScroll.value = C.scroll;
    uniforms.uMore.value.set(C.scroll > 2 ? 1 : 0, C.scroll < extra - 2 ? 1 : 0);
    uniforms.uTrack.value.set(extra > 0 ? 1 : 0, C.scroll / Math.max(C.height, 1), C.view / Math.max(C.height, 1));
    uniforms.uNoteAt.value.set(PAD + shownView + (shownView ? 10 : 0) - 8, noteH);
    mesh.scale.set(WIDE, Math.max(h, 40) * M, 1);
    _up.set(0, 1, 0); if (facing) _up.applyQuaternion(facing);
    mesh.position.copy(orbPos).addScaledVector(_up, 0.15 * Math.max(scale ?? 1, 0.4) + 0.035 + Math.max(h, 40) * M / 2);   // the bottom edge just clear of the orb's tallest shape
    if (facing) mesh.quaternion.copy(facing);
  };
  return C;
}
