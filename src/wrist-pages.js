// The menu's own pages (build 8: the palm-press menu; build 7 wore them on the wrist), made only through its page
// registry (W.addPage), the way a later build adds its pages: ORB (the controls and the watch face), READ (the whole
// last exchange), ASK (a question from Aevren, which takes over until it is answered), HOME (Aevren's room scenes),
// LIFE (the colony in the room, the screens the headset knows and the camera test) and LAMPS (each allow-listed light on or off).
// Everything that reaches the room goes through link.js, which allows only Aevren's existing routes.
import * as THREE from '../vendor/three.module.js';
import { MOODS } from './orb.js?v=10';

const _c = new THREE.Color();
const INK = '#d8fff0', DIM = 'rgba(190, 225, 210, 0.72)', GREEN = '#7dffb0', AMBER = '#ffcf8a';
const FONT = (px, weight = 500) => `${weight} ${Math.round(px)}px system-ui, sans-serif`;
const SECRET = /token|key|secret|pass|auth|credential/i;
export const words = (name) => { const t = String(name || 'something').replace(/[_.]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

function wrap(g, text, width) {
  const rows = []; let row = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = row ? row + ' ' + word : word;
    if (g.measureText(next).width > width && row) { rows.push(row); row = word; } else row = next;
    while (g.measureText(row).width > width && row.length > 1) { let cut = row.length - 1; while (cut > 1 && g.measureText(row.slice(0, cut)).width > width) cut--; rows.push(row.slice(0, cut)); row = row.slice(cut); }
  }
  if (row) rows.push(row);
  return rows;
}
// Lines of text down a box; returns the y it got to. lines: [{ text, size, weight, colour, gap }]
function column(g, lines, x, y, width, bottom) {
  g.textBaseline = 'top'; g.textAlign = 'left';
  for (const line of lines) {
    g.font = FONT(line.size, line.weight); g.fillStyle = line.colour || INK;
    for (const row of wrap(g, line.text, width)) {
      if (y + line.size > bottom) { g.fillText('…', x, y - line.size * 0.3); return bottom; }
      g.fillText(row, x, y); y += Math.round(line.size * 1.22);
    }
    y += line.gap ?? 8;
  }
  return y;
}
function swatches(g, lights, x, y, width, r) {                     // each light as a small drop of its own colour
  const per = Math.max(1, Math.floor((width + r * 0.8) / (r * 2.8))), step = r * 2.8;
  lights.forEach((l, i) => {
    const cx = x + r + (i % per) * step, cy = y + r + Math.floor(i / per) * step;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
    if (l.on) {
      const c = l.rgb || [255, 209, 163], k = 0.35 + 0.65 * ((l.pct ?? 100) / 100);
      g.fillStyle = `rgb(${Math.round(c[0] * k)}, ${Math.round(c[1] * k)}, ${Math.round(c[2] * k)})`; g.fill();
      g.beginPath(); g.arc(cx - r * 0.32, cy - r * 0.34, r * 0.26, 0, Math.PI * 2); g.fillStyle = 'rgba(255, 255, 255, 0.75)'; g.fill();
    } else { g.lineWidth = Math.max(2, r * 0.18); g.strokeStyle = l.reachable ? 'rgba(125, 200, 165, 0.55)' : 'rgba(255, 207, 138, 0.45)'; g.stroke(); }
  });
  return y + Math.ceil(lights.length / per) * step;
}
const grid = (zone, cols, rows, r) => {                             // centres of a grid of buttons filling a zone, in reading order
  const out = [], du = (zone.u1 - zone.u0) / cols, dv = Math.min((zone.v1 - zone.v0) / rows, 2 * r + 0.004);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push({ u: zone.u0 + du * (i + 0.5), v: dv * ((rows - 1) / 2 - j) });
  return out;
};

// ctx: { link, caption, lights, orb, hive, room, actions: { talk, pool, shape, come, camera (build 9: the camera test, a promise of its result), globe, weather (build 10) }, answer(approve) }
export function installPages(W, ctx) {
  const { link, caption, lights } = ctx;
  const linked = () => link.available && link.connected;
  const phaseOf = () => { const p = link.available ? link.phase : ctx.orb.state; return p === 'arming' || p === 'listening' ? 'listening' : p === 'thinking' ? 'thinking' : p === 'speaking' ? 'speaking' : 'idle'; };
  const status = () => (!link.available ? 'not linked here' : link.connected ? `linked to ${link.agent}` : 'reaching Aevren…');

  // ------------------------------------------------ ORB: the controls, and the watch face beside them
  const main = W.zone('main'), face = W.zone('face');
  // Build 10: GLOBE (God's Eye in 3D) and WEATHER (the desk stage, then the whole room, then off) join the four, three
  // across: all six are things the orb does with itself. Same size as the HOME page's, so a finger never touches two.
  const OR = 0.0112, c6 = grid(main, 3, 2, OR);
  let seen = '';
  W.addPage({
    id: 'controls', tab: 'ORB', order: 0,
    buttons: [{ id: 'talk', label: 'TALK', radius: OR, ...c6[0] }, { id: 'pool', label: 'POOL', radius: OR, ...c6[1] }, { id: 'shape', label: 'SHAPE', radius: OR, ...c6[2] },
              { id: 'come', label: 'COME', radius: OR, ...c6[3] }, { id: 'globe', label: 'GLOBE', radius: OR, ...c6[4] }, { id: 'weather', label: 'WEATHER', radius: OR, ...c6[5] }],
    press(id) { const a = ctx.actions[id]; if (a) a(); },
    update(dt, page) {
      const now = new Date(), key = [now.getHours(), now.getMinutes(), phaseOf(), status(), lights.stamp].join('|');
      if (key !== seen) { seen = key; page.dirty = true; }
    },
    face(g, v) {
      const x = v.x(face.u0) + v.px(0.004), w = v.px(face.u1 - face.u0 - 0.008), now = new Date();
      g.textBaseline = 'top'; g.textAlign = 'left';
      g.font = FONT(v.px(0.0155), 650); g.fillStyle = INK;
      g.fillText(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, x, v.y(0.0335));
      const gy = v.y(0.0085), gr = 0.0042;                          // the goo drop and what Aevren is doing
      W.setGlyph(face.u0 + 0.004 + gr * 1.6, 0.0085 - 0.0029, gr);
      g.font = FONT(v.px(0.0056), 500); g.fillStyle = INK; g.fillText(phaseOf(), x + v.px(gr * 3.6), gy + v.px(0.0010));
      g.font = FONT(v.px(0.0043), 500); g.fillStyle = linked() ? GREEN : DIM;
      g.beginPath(); g.arc(x + v.px(0.0022), v.y(-0.0045) + v.px(0.0024), v.px(0.0016), 0, Math.PI * 2); g.fill();
      g.fillText(status(), x + v.px(0.0055), v.y(-0.0045));
      if (lights.known && lights.lights.length) swatches(g, lights.lights, x, v.y(-0.0135), w, v.px(0.003));
      else { g.font = FONT(v.px(0.0039), 400); g.fillStyle = DIM; g.fillText(link.available ? 'lights: not read yet' : 'lights: need the link', x, v.y(-0.016)); }
    },
  });

  // ------------------------------------------------ READ: the whole last exchange, scrolled with two small buttons
  const win = { u0: W.u(W.view.ringRight ? 0.12 : 0.018), u1: W.u(W.view.ringRight ? 0.018 : 0.12), v0: -0.033, v1: 0.033 };
  const winPx = { w: Math.round(W.view.px(win.u1 - win.u0)), h: Math.round(W.view.px(win.v1 - win.v0)) };
  const sheet = document.createElement('canvas'); sheet.width = winPx.w; sheet.height = 256;
  let sheetTex = null, sheetStamp = -1, rows = 0, step = 1, off = 0, goal = 0;
  function drawSheet() {
    const ex = caption.exchange, g = sheet.getContext('2d'), size = 27, lines = [];
    g.font = FONT(size);
    if (ex.you) for (const r of wrap(g, 'You: ' + ex.you, winPx.w - 12)) lines.push({ text: r, colour: DIM });
    if (ex.you && ex.aevren) lines.push({ text: '', colour: INK });
    if (ex.aevren) for (const r of wrap(g, ex.aevren, winPx.w - 12)) lines.push({ text: r, colour: INK });
    if (!lines.length) lines.push({ text: 'Nothing has been said yet.', colour: DIM });
    step = Math.round(size * 1.3); rows = lines.length;
    const need = Math.min(4096, Math.max(winPx.h, rows * step + 8));
    if (!sheetTex || need !== sheet.height) { sheet.height = need; if (sheetTex) sheetTex.dispose(); sheetTex = new THREE.CanvasTexture(sheet); sheetTex.anisotropy = 8; }
    g.clearRect(0, 0, sheet.width, sheet.height); g.textBaseline = 'top'; g.textAlign = 'left';
    lines.forEach((l, i) => { if ((i + 1) * step <= need) { g.font = FONT(size, l.colour === INK ? 500 : 400); g.fillStyle = l.colour; g.fillText(l.text, 6, 4 + i * step); } });
    sheetTex.needsUpdate = true; off = goal = 0; sheetStamp = ex.stamp;
    W.setSheet(sheetTex, win, Math.min(1, winPx.h / need));
  }
  const most = () => Math.max(0, (sheetTex ? sheet.height : 0) - winPx.h);
  const scrollBy = (n) => { goal = Math.max(0, Math.min(most(), goal + n * step)); };
  const updown = { u: W.u(0.1325), r: 0.0105 };
  W.addPage({
    id: 'read', tab: 'READ', order: 1,
    buttons: [{ id: 'up', label: 'UP', u: updown.u, v: 0.0168, radius: updown.r }, { id: 'down', label: 'DOWN', u: updown.u, v: -0.0168, radius: updown.r }],
    press(id) { scrollBy(id === 'up' ? -4 : 4); },
    enter() { drawSheet(); },
    update(dt, page) {
      if (caption.exchange.stamp !== sheetStamp) drawSheet();
      off += (goal - off) * (1 - Math.exp(-9 * dt));
      W.setSheetOffset(off / Math.max(sheet.height, 1));
      W.panel('read').enable('up', goal > 0.5); W.panel('read').enable('down', goal < most() - 0.5);
    },
    face() { /* the words are on the sheet */ },
  });
  W.read = { scrollBy, state: () => ({ off, goal, most: most(), rows, height: sheet.height, view: winPx.h }) };

  // ------------------------------------------------ ASK: a question from Aevren. Approve has to be held; a tap sends nothing.
  let request = null, more = 0;
  W.addPage({
    id: 'ask', modal: true, order: 9,
    buttons: [{ id: 'deny', label: 'DENY', ink: 0xffb347, u: W.u(0.13), v: 0.0185, radius: 0.017 },
              { id: 'approve', label: 'APPROVE', small: 'HOLD', hold: 0.9, u: W.u(0.13), v: -0.0195, radius: 0.019 }],
    press(id) { ctx.answer(id === 'approve'); },
    face(g, v) {
      if (!request) return;
      const z = { u0: W.u(W.view.ringRight ? 0.108 : 0.02), u1: W.u(W.view.ringRight ? 0.02 : 0.108) };
      const x = v.x(Math.min(z.u0, z.u1)), w = v.px(Math.abs(z.u1 - z.u0));
      const lines = [{ text: `${link.agent} asks to` + (more > 0 ? `  (${more} more waiting)` : ''), size: v.px(0.0045), colour: DIM, gap: 2 },
        { text: words(request.tool), size: v.px(0.0074), weight: 700, gap: 10 }];
      const args = request.arguments && typeof request.arguments === 'object' ? Object.entries(request.arguments) : [];
      let shown = 0;
      for (const [key, value] of args) {
        if (shown >= 3 || SECRET.test(key) || value === null || value === undefined) continue;
        let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        if (text.length > 40) text = text.slice(0, 38) + '…';
        lines.push({ text: `${words(key).toLowerCase()}: ${text}`, size: v.px(0.0046), colour: '#bfead8', gap: 2 }); shown++;
      }
      const hidden = args.length - shown, risk = request.risk ? `Risk: ${words(request.risk).toLowerCase()}` : '';
      if (risk || hidden > 0) lines.push({ text: [risk, hidden > 0 ? `${hidden} more not shown` : ''].filter(Boolean).join('  ·  '), size: v.px(0.004), colour: AMBER, gap: 6 });
      lines.push({ text: 'Hold APPROVE to say yes.', size: v.px(0.004), colour: DIM });
      column(g, lines, x, v.y(0.0315), w, v.y(-0.034));
    },
  });
  // request: the oldest waiting question, or null when none is left. A new question disarms the buttons until let go of.
  W.ask = (next, waiting) => {
    more = waiting || 0;
    if (!next) { request = null; W.release('ask'); return; }
    const fresh = !request || request.approval_id !== next.approval_id;
    request = next; W.redraw('ask');
    if (fresh) { const P = W.panel('ask'); P.hide(); W.interrupt('ask'); if (W.grow > 0.5) P.show(); }
  };

  // ------------------------------------------------ HOME: Aevren's room scenes, as the glasses pick them (by position)
  const SCENES = [
    { id: 'calm', label: 'CALM', n: 1, says: 'Calm scene.' }, { id: 'focus', label: 'FOCUS', n: 2, says: 'Focused scene.' }, { id: 'play', label: 'PLAY', n: 4, says: 'Playful scene.' },
    { id: 'off', label: 'OFF', n: 5, says: 'Lights off.' }, { id: 'dim', label: 'DIM', small: '25%', n: 6, says: 'Lights dim, 25%.' }, { id: 'warm', label: 'WARM', small: '70%', n: 9, says: 'Warm white, 70%.' },
    { id: 'bright', label: 'BRIGHT', small: '100%', n: 8, says: 'Lights bright, 100%.' }, { id: 'regular', label: 'REGULAR', small: 'WARM 100', n: 10, says: 'Regular light: warm white, 100%.' },
    { id: 'normal', label: 'NORMAL', small: 'AUTO', n: 0, says: 'Back to normal: the room is Aevren\'s again.' },
  ];
  const c3 = grid(main, 3, 3, 0.0115);
  const homeNote = { text: '', colour: DIM };
  const sayHome = (page, text, colour) => { homeNote.text = text; homeNote.colour = colour || INK; W.redraw(page); };
  const failed = (r) => (!r ? 'Needs the link to Aevren.' : r.status === 0 ? 'Could not reach Aevren.' : r.detail || `Aevren said no (${r.status}).`);
  W.addPage({
    id: 'home', tab: 'HOME', order: 2,
    buttons: SCENES.map((s, i) => ({ id: s.id, label: s.label, small: s.small, radius: 0.0115, hold: 0.35, ...c3[i] })),
    async press(id) {
      const s = SCENES.find((x) => x.id === id); if (!s) return;
      sayHome('home', `${s.label.charAt(0) + s.label.slice(1).toLowerCase()}…`);
      const r = await link.scene(s.n);
      if (r && r.ok) { caption.say('note', s.says, 4); sayHome('home', s.says, GREEN); lights.soon(); }
      else { caption.say('note', failed(r), 6); sayHome('home', failed(r), AMBER); }
    },
    update(dt, page) {
      const P = W.panel('home'); for (const s of SCENES) P.enable(s.id, linked());
      const key = `${linked()}|${lights.stamp}`; if (page.key !== key) { page.key = key; page.dirty = true; }
      W.rimOf('home', 'calm', MOODS.calm); W.rimOf('home', 'focus', MOODS.focused); W.rimOf('home', 'play', MOODS.playful);   // each scene glows its own colour
    },
    face(g, v) {
      const x = v.x(face.u0) + v.px(0.004), w = v.px(face.u1 - face.u0 - 0.008);
      let y = column(g, [{ text: 'Room', size: v.px(0.0085), weight: 650, gap: 2 }, { text: linked() ? 'Hold a button to set every allowed light.' : 'Needs the link to Aevren.', size: v.px(0.0036), colour: DIM, gap: 10 }],
        x, v.y(0.035), w, v.y(-0.038));
      if (lights.known && lights.lights.length) y = swatches(g, lights.lights, x, y, w, v.px(0.003)) + 8;
      if (homeNote.text) column(g, [{ text: homeNote.text, size: v.px(0.004), colour: homeNote.colour }], x, y, w, v.y(-0.038));
    },
  });

  // ------------------------------------------------ LIFE (build 7; build 9): the colony in the room and the screens the headset
  // knows. Build 9: screens come only from the headset's own Space Setup. Marking one by pinching its corners tracked
  // badly (owner, 2026-12-02), so MARK and STOP are gone from the page (hive.startMarkScreen stays, unused).
  // CAMERA runs the headset camera test (src/eyes.js, through ctx.actions.camera): held, so a graze never opens it.
  const hive = ctx.hive;
  let camNote = '', camBusy = false;
  const lifeCounts = () => {
    const bugs = hive ? hive.bugs : []; let inside = 0, held = 0;
    for (const b of bugs) { if (b.where === 'within') inside++; else if (b.where === 'carried') held++; }
    return { all: bugs.length, inside, held };
  };
  const screensKnown = () => (ctx.room && Array.isArray(ctx.room.screens) ? ctx.room.screens : []);
  const screenName = (sc, i) => (sc.label && sc.label !== 'screen' ? words(sc.label) : `Screen ${i + 1}`);
  W.addPage({
    id: 'life', tab: 'LIFE', order: 4,
    buttons: [{ id: 'camera', label: 'CAMERA', small: 'TEST', u: W.u(0.1325), v: 0, radius: 0.0125, hold: 0.5 }],
    press(id) {
      if (id !== 'camera' || camBusy) return;
      const test = ctx.actions && ctx.actions.camera;
      if (!test) { camNote = 'The camera test is not here.'; W.redraw('life'); return; }
      camBusy = true; camNote = 'Testing the headset camera…'; W.redraw('life');
      Promise.resolve().then(test).then((r) => { camNote = r && r.summary ? r.summary : 'Camera test done.'; }, () => { camNote = 'The camera test failed.'; })
        .then(() => { camBusy = false; W.redraw('life'); });
    },
    update(dt, page) {
      W.panel('life').enable('camera', !camBusy);
      const c = lifeCounts(), sc = screensKnown();
      const key = `${c.all}|${c.inside}|${c.held}|${sc.map((s) => `${s.label}:${s.w.toFixed(2)}x${s.h.toFixed(2)}`).join(',')}|${camNote}`;
      if (page.key !== key) { page.key = key; page.dirty = true; }
    },
    face(g, v) {
      const z = { u0: W.u(W.view.ringRight ? 0.108 : 0.02), u1: W.u(W.view.ringRight ? 0.02 : 0.108) };
      const x = v.x(Math.min(z.u0, z.u1)), w = v.px(Math.abs(z.u1 - z.u0)), c = lifeCounts(), sc = screensKnown();
      const lines = [{ text: 'Life', size: v.px(0.0085), weight: 650, gap: 2 },
        { text: `${c.all - c.inside} in the room · ${c.inside} in screens` + (c.held ? ` · ${c.held} in your hand` : ''), size: v.px(0.0042), colour: DIM, gap: 5 }];
      if (sc.length) {
        lines.push({ text: `Screens the headset knows: ${sc.length}`, size: v.px(0.0042), colour: INK, gap: 2 });
        sc.slice(0, 3).forEach((s, i) => lines.push({ text: `${screenName(s, i)} · ${s.w.toFixed(2)} × ${s.h.toFixed(2)} m`, size: v.px(0.0038), colour: DIM, gap: 1 }));
        if (sc.length > 3) lines.push({ text: `and ${sc.length - 3} more`, size: v.px(0.0038), colour: DIM, gap: 1 });
        lines[lines.length - 1].gap = 5;
      } else lines.push({ text: 'No screens yet. Add your TVs and monitors as Screen in the headset\'s Space Setup', size: v.px(0.0042), colour: AMBER, gap: 5 });
      if (camNote) lines.push({ text: `Camera: ${camNote}`, size: v.px(0.0040), colour: INK, gap: 4 });
      if (sc.length) lines.push({ text: 'Pinch a screen and pull to pluck one out.', size: v.px(0.0038), colour: DIM });
      column(g, lines, x, v.y(0.0315), w, v.y(-0.034));
    },
  });

  // ------------------------------------------------ LAMPS: each allow-listed light on or off. Aevren asks first, on the menu.
  const lampNote = { text: '', colour: DIM };
  let lampIds = '';
  const short = (name) => { const t = String(name).replace(/\b(light|lamp|bulb)s?\b/gi, '').replace(/\s+/g, ' ').trim() || String(name); return t.toUpperCase().slice(0, 11); };
  function lampButtons() {
    const list = lights.lights.filter((l) => l.allowed).slice(0, 9), cells = grid(main, 3, 3, 0.0115);
    return list.map((l, i) => ({ id: l.id, label: short(l.name), small: l.on ? 'ON' : 'OFF', radius: 0.0115, hold: 0.35, ...cells[i] }));
  }
  W.addPage({
    id: 'lamps', tab: 'LAMPS', order: 3, buttons: [],
    enter() { lights.soon(); },
    async press(id) {
      const lamp = lights.lights.find((l) => l.id === id); if (!lamp) return;
      const want = !lamp.on, name = lamp.name;
      lampNote.text = `${name}: asking Aevren…`; lampNote.colour = INK; W.redraw('lamps');
      const r = await link.lamp(id, want);
      if (r && r.ok) { lamp.on = want; lampNote.text = `${name} ${want ? 'on' : 'off'}.`; lampNote.colour = GREEN; caption.say('note', lampNote.text, 4); lights.soon(); }
      else { lampNote.text = r && r.status === 403 ? `${name}: not allowed.` : `${name}: ${failed(r)}`; lampNote.colour = AMBER; caption.say('note', lampNote.text, 6); }
      lampIds = ''; W.redraw('lamps');
    },
    update(dt, page) {
      const list = lampButtons(), ids = list.map((b) => b.id + ':' + b.small).join(',');
      if (ids !== lampIds) {
        const same = list.map((b) => b.id).join(',') === (page.buttons || []).map((b) => b.id).join(',');
        if (same && W.panel('lamps')) list.forEach((b) => W.panel('lamps').label(b.id, b.label, b.small)); else W.setButtons('lamps', list);
        lampIds = ids; page.dirty = true;
      }
      const P = W.panel('lamps');
      if (P) for (const l of lights.lights) {                      // a lamp that is on glows its own colour; one that is off, faintly
        const b = P.button(l.id); if (!b) continue;
        P.enable(l.id, linked());
        const c = l.on ? (l.rgb || [255, 209, 163]) : [70, 96, 86];
        W.rimOf('lamps', l.id, _c.setRGB(c[0] / 255, c[1] / 255, c[2] / 255)); b.uniforms.uGlow.value = l.on ? 0.45 : 0.02;
      }
    },
    face(g, v) {
      const x = v.x(face.u0) + v.px(0.004), w = v.px(face.u1 - face.u0 - 0.008);
      const none = !lights.known ? (link.available ? 'Reading the lights…' : 'Needs the link to Aevren.') : !W.panel('lamps') ? 'No light is allow-listed for Aevren.' : '';
      column(g, [{ text: 'Lamps', size: v.px(0.0085), weight: 650, gap: 2 },
        { text: none || 'Hold one to switch it. Aevren asks first, right here.', size: v.px(0.0036), colour: DIM, gap: 12 },
        ...(lampNote.text ? [{ text: lampNote.text, size: v.px(0.004), colour: lampNote.colour }] : [])], x, v.y(0.035), w, v.y(-0.038));
    },
  });
  return W;
}
