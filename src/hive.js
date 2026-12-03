// The hive in the room: simulated HIVE units, and the colony's creatures, which live in the room.
// Build 7: the creatures are no longer tied to the orb. They walk the floor and the furniture, climb, visit the real
// screens, tap them, dive into them and climb out of them (src/life.js decides what they do; src/glass.js draws the
// light and the goo on the glass). You can pull one out of a screen with a pinch, carry it, and put it down anywhere,
// into a unit, or back into a screen. A creature still gets into a unit two ways: you drop it in, or it goes by itself.
// The creatures here are stand-ins until the link to Aevren's real colony answers; syncColony() brings the real ones in.
import * as THREE from '../vendor/three.module.js';
import { SAMPLE_COLONY } from './colony-sample.js?v=10';
import { createLife, GLASS } from './life.js?v=10';
import { createGlass, NEARER } from './glass.js?v=10';

// How each of the colony's four species drives a unit it lives in. Their look is not decided here: every creature
// is drawn by the same code the TVs use (vendor/aevren-colony.js), from its own record.
export const HABITS = {
  pi:    { speed: 0.16, habit: 'circle' },   // ferro spore: patrols a ring around Aevren
  msi:   { speed: 0.30, habit: 'dart' },     // cortex mite: quick, straight, short stops
  phone: { speed: 0.20, habit: 'follow' },   // pocket plankton: keeps near you
  tv:    { speed: 0.09, habit: 'drift' },    // membrane jelly: slow wide curves
};
const CO = typeof window !== 'undefined' ? window.AevrenColony : null;   // the shared 2D creature code
const TILE = 128, CARD = 0.095, PX_PER_M = TILE / CARD, BODY = 9.5;         // one creature's picture, its size in the room, and its body's unit in the picture
const GRAB = 0.07, DROP = 0.24;
const CAP = 14;                       // at most this many creatures in the room, so the headset keeps its frame rate
const SNAP = 0.15;                    // pulled this far out of a screen, a creature comes free of the glass
const PAINT_BUDGET = 8;               // pictures redrawn per frame, at most
const TAU = Math.PI * 2;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const dark = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.55, metalness: 0.6 });
function lamp() { return new THREE.MeshBasicMaterial({ color: 0x223028 }); }

// G1 Mite at its real size: 180 x 140 x 85 mm, two wheels, a strip that shows who is inside.
function buildMite() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.05, 0.18), dark); body.position.y = 0.05; g.add(body);
  const wheel = new THREE.CylinderGeometry(0.0325, 0.0325, 0.014, 20);
  for (const side of [-1, 1]) { const w = new THREE.Mesh(wheel, dark); w.rotation.z = Math.PI / 2; w.position.set(side * 0.063, 0.0325, -0.02); g.add(w); }
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.008, 0.15), lamp()); strip.position.y = 0.079; g.add(strip);
  return { group: g, light: strip.material, seat: new THREE.Vector3(0, 0.1, 0) };
}
// G2 Skiff: a 7 inch quadcopter. It hovers.
function buildSkiff() {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.12), dark); g.add(hub);
  const arm = new THREE.BoxGeometry(0.30, 0.012, 0.02), disc = new THREE.CylinderGeometry(0.089, 0.089, 0.004, 24);
  const rotors = [];
  for (const turn of [Math.PI / 4, -Math.PI / 4]) { const a = new THREE.Mesh(arm, dark); a.rotation.y = turn; g.add(a); }
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const r = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: 0x9aa7a0, transparent: true, opacity: 0.18 }));
    r.position.set(x * 0.106, 0.02, z * 0.106); g.add(r); rotors.push(r);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), lamp()); eye.position.set(0, -0.012, -0.062); g.add(eye);
  return { group: g, light: eye.material, seat: new THREE.Vector3(0, 0.04, 0), rotors };
}
// D1 Perch: the dock. It does not move; a creature inside it just lights it.
function buildPerch() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.30), dark); base.position.y = 0.015; g.add(base);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.30), dark); deck.position.y = 0.16; g.add(deck);
  for (const x of [-0.22, 0.22]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.14, 0.28), dark); post.position.set(x, 0.09, 0); g.add(post); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.006, 0.01), lamp()); bar.position.set(0, 0.17, 0.14); g.add(bar);
  return { group: g, light: bar.material, seat: new THREE.Vector3(0, 0.2, 0) };
}

// A creature's card: its picture, drawn a couple of centimetres nearer than it is so that the headset's rough depth
// of the floor or the glass it lies on does not cut into it (a hand in front of it still hides it).
function cardMaterial(tex) {
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + NEARER)
      .replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position = nearer(mvPosition, 0.02);');
  };
  m.customProgramCacheKey = () => 'hive-card-nearer';
  return m;
}
// How a card lies when its creature walks on something: flat on the floor or a top, flat against the side it climbs,
// flat on the glass. In the air, in a hand or in a unit it faces you, as before.
const _mx = new THREE.Matrix4();
const Q_FLOOR = new THREE.Quaternion().setFromRotationMatrix(_mx.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)));
const Q_SIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([nx, nz]) => new THREE.Quaternion().setFromRotationMatrix(_mx.makeBasis(new THREE.Vector3(nz, 0, -nx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz))));
const sideOf = (nx, nz) => (nx > 0.5 ? 0 : nx < -0.5 ? 1 : nz > 0.5 ? 2 : 3);

export function createHive(scene) {
  const H = { bots: [], bugs: [], floorY: 0, center: new THREE.Vector3(0, 0, -0.9), time: 0, onMove: null,
              onPluck: null, onRelease: null, marking: null, rim: new THREE.Color(0x4dffc3), drawing: true,
              stats: { plucks: 0, released: 0, marked: 0 } };
  const root = new THREE.Group(); scene.add(root);
  root.add(new THREE.HemisphereLight(0xcfe8ff, 0x101410, 1.4));
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _qt = new THREE.Quaternion();
  const glass = createGlass(root);
  const emit = (event) => { if (H.onMove) { try { H.onMove(event); } catch (e) { console.error('hive onMove', e); } } };
  H.onSound = null;                                                     // build 7: (name, position, options) for src/sound.js
  const sfx = (name, at, opts) => { if (H.onSound) { try { H.onSound(name, at, opts); } catch (e) { /* sound is never worth a broken frame */ } } };
  const life = createLife(H, {
    ring: (pos, normal, size, seconds, strength) => glass.ring(pos, normal, size, seconds, strength),
    enter: (bug, bot, placed) => enter(bug, bot, placed),
    moved: emit,
    dived: (bug, sc, placed) => {
      emit({ uid: bug.uid, into: sc.life.id, screen: sc, placed });
      if (placed && bug.released) {                                       // you put it there: the host may move it to that screen's body
        bug.released = false; H.stats.released++;
        if (typeof H.onRelease === 'function') Promise.resolve().then(() => H.onRelease({ screen: sc, uid: bug.uid })).catch((e) => console.error('hive onRelease', e));
      }
    },
  });
  H.life = life; H.glass = glass; H.pulls = null;

  function addBot(kind, built, x, z) {
    const bot = { id: `${kind}-${H.bots.length + 1}`, kind, ...built, pos: new THREE.Vector3(x, 0, z), heading: Math.random() * 6.28,
                  goal: new THREE.Vector3(x, 0, z), wait: 0, rider: null, hover: kind === 'skiff' ? 0.75 : 0 };
    root.add(bot.group); H.bots.push(bot); return bot;
  }
  addBot('mite', buildMite(), -0.45, 0.1); addBot('mite', buildMite(), 0.4, 0.25); addBot('mite', buildMite(), 0.05, -0.35);
  addBot('skiff', buildSkiff(), 0.55, -0.3); addBot('perch', buildPerch(), -0.6, -0.5);

  // A creature in the room is its own 2D picture on a small card: the same drawing, the same gait and the same
  // inherited body as on the screens, redrawn as it moves.
  function addBug(record) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = TILE;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD, CARD), cardMaterial(tex));
    mesh.frustumCulled = false; root.add(mesh);
    const p = CO ? CO.phenotype(record) : null, hue = p ? p.hue : 150;
    const bug = { uid: record.uid, record, kind: record.species, mesh, canvas, ctx: canvas.getContext('2d'), tex,
                  colour: new THREE.Color().setHSL(hue / 360, 0.84, 0.5), hue, st: {}, last: new THREE.Vector3(), drawn: false,
                  pos: new THREE.Vector3(), where: 'free', bot: null, hand: null, hop: null, stay: 0, pull: null, released: false,
                  phase: Math.random() * 6.28, placed: false, paintIn: H.bugs.length & 1, paintDt: 0, glowFill: null, fresh: true, lie: 0, turnT: 0 };
    life.adopt(bug, p);
    H.bugs.push(bug); return bug;
  }
  function dropBug(b) {
    if (b.bot && b.bot.rider === b) b.bot.rider = null;
    if (b.hop && b.hop.bot.rider === b) b.hop.bot.rider = null;
    if (b.hand) b.hand.holdingBug = false;
    if (b.pull) cancelPull(b.pull, true);
    for (const o of H.bugs) { if (o.leader === b) o.leader = null; if (o.partner === b) o.partner = null; }
    if (b.where !== 'within' && b.mesh.visible) ghosts.push({ mesh: b.mesh, tex: b.tex, t: 0, s: b.mesh.scale.x });   // it fades where it was
    else { root.remove(b.mesh); b.tex.dispose(); b.mesh.material.dispose(); b.mesh.geometry.dispose(); }
    H.bugs.splice(H.bugs.indexOf(b), 1);
  }
  const ghosts = [];
  // Some always stay near Aevren: the ferro spores first ("patrols a ring around Aevren"), then whoever is oldest here.
  function roles() {
    const n = H.bugs.length, want = n >= 8 ? 3 : n >= 5 ? 2 : n ? 1 : 0;
    let have = 0;
    for (const b of H.bugs) b.orbiter = false;
    for (const pass of [0, 1]) for (const b of H.bugs) { if (have >= want) break; if (!b.orbiter && (pass === 1 || b.kind === 'pi')) { b.orbiter = true; have++; } }
  }
  function paint(bug, dt) {
    const c = bug.ctx, st = bug.st, q = bug.mesh.quaternion;
    _right.set(1, 0, 0).applyQuaternion(q); _up.set(0, 1, 0).applyQuaternion(q);
    // how fast it is moving across its own card, in the picture's own pixels: that is what sets its heading and its legs
    _a.subVectors(bug.pos, bug.last); bug.last.copy(bug.pos);
    if (bug.drawn && dt > 0) {
      const k = Math.min(1, dt * 4), vx = _a.dot(_right) / dt * PX_PER_M, vy = -_a.dot(_up) / dt * PX_PER_M;
      st.vx = (st.vx || 0) + (vx - (st.vx || 0)) * k; st.vy = (st.vy || 0) + (vy - (st.vy || 0)) * k;
    } else { st.vx = st.vx || 0; st.vy = st.vy || 0; }
    if (st.ph === undefined) st.ph = ((bug.uid * 0.6180339887) % 1) * 6.283;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, TILE, TILE);
    c.translate(TILE / 2, TILE / 2);
    const fx = bug.fx, mode = bug.where === 'inside' ? 'wait' : fx.mode || (bug.mode === 'walk' && bug.hurry > 1.5 ? 'run' : '');
    if (CO) {
      if (fx.glow > 0.02) {                                              // meeting another: the seams light up, and so does the goo round it
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, fx.glow * 0.85);
        c.fillStyle = bug.glowFill || (bug.glowFill = glowFill(c, bug.hue)); c.beginPath(); c.arc(0, 0, 36, 0, TAU); c.fill();
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      }
      CO.drawBug(c, bug.record, st, { r: BODY, col: '#5a6b60', lime: '#c8ff5a', live: true, low: false, t: H.time, dt, mode,
        hatch: fx.hatch < 0.999 ? fx.hatch : undefined });
    } else { c.fillStyle = '#7dffb0'; c.beginPath(); c.arc(0, 0, 10, 0, 6.283); c.fill(); }
    bug.tex.needsUpdate = true; bug.drawn = true;
  }
  function glowFill(c, hue) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 36);
    g.addColorStop(0, `hsla(${hue}, 100%, 72%, 0.75)`); g.addColorStop(0.35, `hsla(${hue}, 95%, 55%, 0.32)`); g.addColorStop(1, `hsla(${hue}, 90%, 45%, 0)`);
    return g;
  }
  // Replace the creatures with the Core's own records (the microbes list of its world). Only the bugs are taken.
  H.setColony = (list) => {
    for (const b of H.bugs) { root.remove(b.mesh); b.tex.dispose(); b.mesh.material.dispose(); b.mesh.geometry.dispose(); if (b.bot) b.bot.rider = null; if (b.hand) b.hand.holdingBug = false; if (b.pull) cancelPull(b.pull, true); }
    H.bugs.length = 0;
    for (const m of list) if (m && HABITS[m.species] && (!CO || CO.kindOf(m) !== 'microbe')) addBug(m);
    roles();
  };
  H.setColony(SAMPLE_COLONY);

  // Bring the colony in line with the Core's records without disturbing who is already here: a creature still in
  // the list keeps its place and whatever it is doing, one that is gone leaves, a new one appears at origin.
  // Only the bugs are taken, and at most CAP of them, spread across the species, so the headset keeps its frame rate.
  H.syncColony = (list, origin) => {
    const bugs = (list || []).filter((m) => m && HABITS[m.species] && (!CO || CO.kindOf(m) !== 'microbe'));
    const here = new Set(H.bugs.map((b) => b.uid)), want = new Map(), count = {}, waiting = {};
    for (const m of bugs) if (here.has(m.uid) && want.size < CAP && !want.has(m.uid)) { want.set(m.uid, m); count[m.species] = (count[m.species] || 0) + 1; }
    for (const m of bugs) if (!want.has(m.uid)) (waiting[m.species] = waiting[m.species] || []).push(m);
    while (want.size < CAP) {                                           // the species with the fewest here goes next
      let pick = null;
      for (const s of Object.keys(waiting)) if (waiting[s].length && (pick === null || (count[s] || 0) < (count[pick] || 0))) pick = s;
      if (pick === null) break;
      const m = waiting[pick].shift(); want.set(m.uid, m); count[pick] = (count[pick] || 0) + 1;
    }
    for (let i = H.bugs.length - 1; i >= 0; i--) {
      const b = H.bugs[i];
      if (want.has(b.uid)) { reRecord(b, want.get(b.uid)); want.delete(b.uid); continue; }
      dropBug(b);
    }
    for (const m of want.values()) {
      const b = addBug(m);
      if (origin) { b.pos.copy(origin); b.last.copy(origin); }            // it comes out of Aevren and goes down into the room
    }
    roles();
    return H.bugs.length;
  };
  function reRecord(b, m) {
    if (b.record === m) return;
    const kind = b.kind; b.record = m; b.kind = m.species;
    const p = CO ? CO.phenotype(m) : null; if (p && p.hue !== b.hue) { b.hue = p.hue; b.colour.setHSL(p.hue / 360, 0.84, 0.5); b.glowFill = null; }
    if (kind !== b.kind || p) life.adopt(b, p);
  }

  function enter(bug, bot, placed) {
    if (bot.rider) return false;
    bug.hop = { from: bug.pos.clone(), bot, t: 0 }; bug.where = 'hopping'; bug.hand = null; bug.placed = placed; bot.rider = bug;
    bug.stay = placed ? 1e9 : 35 + Math.random() * 55;          // one you placed stays until you take it out
    bug.task = ''; bug.leader = null; bug.on = 'air';
    sfx('buzz', bug.pos, { volume: 0.55 });
    if (H.onMove) emit({ uid: bug.uid, into: bot.id, placed });
    return true;
  }
  function leaveUnit(bug) {
    if (bug.bot) { bug.bot.rider = null; emit({ uid: bug.uid, outOf: bug.bot.id }); sfx('chitter', bug.pos, { volume: 0.5 }); }
    bug.bot = null; bug.where = 'free'; bug.placed = false;
  }
  const seatOf = (bot, out) => out.copy(bot.seat).applyAxisAngle(THREE.Object3D.DEFAULT_UP, bot.heading).add(bot.pos).setY(H.floorY + bot.hover + bot.seat.y);

  // Put every unit on a free piece of floor near (x, z), and set the creatures down around it: at the start and
  // whenever the room becomes known.
  H.settle = (room, x, z) => {
    H.center.set(x, 0, z); let i = 0;
    for (const bot of H.bots) {
      const a = (i++ / H.bots.length) * 6.283, spot = room.nearestFree(x + Math.cos(a) * 0.5, z + Math.sin(a) * 0.5, bot.kind === 'perch' ? 0.3 : 0.14);
      bot.pos.set(spot.x, 0, spot.z); bot.goal.copy(bot.pos); bot.wait = 0;
    }
    if (room && room.known) H.floorY = room.floorY;
    life.setRoom(room); life.scatter(x, z);
  };

  // ---------- screens, from the host's side
  const _hit = { sc: null, su: 0, sv: 0, dn: 0, u: 0, v: 0 }, _door = { su: 0, sv: 0 };
  // A point on a screen's glass, u and v from its top left as the picture is drawn (0..1).
  H.screenPoint = (sc, u, v, out = new THREE.Vector3()) => { const I = life.info(sc); return life.onGlass(sc, (u - 0.5) * 2 * I.hw, (0.5 - v) * 2 * I.hh, GLASS, out); };
  // The host brings a creature out of a screen (the Core moved it to this headset): it climbs out with a ripple.
  H.emerge = (record, sc, u, v) => {
    if (!record || !HABITS[record.species] || (CO && CO.kindOf(record) === 'microbe')) return null;
    sc = sc || life.screens[Math.floor(Math.random() * life.screens.length)];
    let bug = H.bugs.find((b) => b.uid === record.uid) || null;
    if (bug && (bug.where === 'carried' || bug.where === 'pulled')) return bug;
    if (!bug) { bug = addBug(record); retire(bug); roles(); } else { reRecord(bug, record); detach(bug); }
    if (!sc) { bug.where = 'free'; bug.pos.copy(lastOrb); bug.on = 'air'; life.decide(bug); return bug; }
    if (u === undefined) life.doorway(sc, _door); else { const I = life.info(sc); _door.su = (u - 0.5) * 2 * I.hw; _door.sv = (0.5 - v) * 2 * I.hh; }
    life.emerge(bug, sc, _door.su, _door.sv);
    return bug;
  };
  // The host sends a creature into a screen (the Core moved it away from this headset): it goes there and dives in.
  H.dive = (uid, sc) => {
    const bug = H.bugs.find((b) => b.uid === uid);
    if (!bug || bug.where === 'within' || bug.where === 'carried' || bug.where === 'pulled') return false;
    if (bug.where === 'inside' || bug.where === 'hopping') { if (bug.hop) bug.hop.bot.rider = null; bug.hop = null; leaveUnit(bug); bug.on = 'air'; }
    return life.sendIn(bug, sc || null);
  };
  function detach(bug) {                                                  // out of whatever it was doing, wherever it was
    if (bug.where === 'inside' || bug.where === 'hopping') { if (bug.hop) bug.hop.bot.rider = null; bug.hop = null; leaveUnit(bug); }
    for (const o of H.bugs) { if (o.leader === bug) o.leader = null; if (o.partner === bug) o.partner = null; }
    bug.leader = null; bug.partner = null; bug.task = ''; bug.gatherer = false;
  }
  // Too many in the room: the one farthest from you, out of your sight if it can be, quietly leaves.
  function retire(keep) {
    if (H.bugs.length <= CAP) return;
    let best = null, bestS = -1e9;
    for (const b of H.bugs) {
      if (b === keep || b.where === 'carried' || b.where === 'pulled' || b.placed) continue;
      _a.subVectors(b.pos, lastEye); const d = _a.length(), seen = d > 1e-3 ? _a.dot(_fwd) / d : 0;
      const s = (b.where === 'within' ? 100 : 0) + d - 2 * Math.max(0, seen) + (b.orbiter ? -1 : 0);
      if (s > bestS) { best = b; bestS = s; }
    }
    if (best) dropBug(best);
  }
  // A creature of the headset's own for a screen to give: one that went into that screen, else any in a screen,
  // else a new stand-in while there is room, else the farthest one here.
  function localCreature(sc) {
    const id = sc && sc.life ? sc.life.id : null;
    let pick = null;
    for (const b of H.bugs) if (b.where === 'within' && b.inScreen === id) { pick = b; break; }
    if (!pick) for (const b of H.bugs) if (b.where === 'within') { pick = b; break; }
    if (pick) return pick;
    if (H.bugs.length < CAP) { const b = addBug(standIn()); roles(); return b; }
    let best = null, bestS = -1e9;
    for (const b of H.bugs) {
      if (b.where !== 'free' || b.pull || b.hand) continue;
      _a.subVectors(b.pos, lastEye); const d = _a.length(), seen = d > 1e-3 ? _a.dot(_fwd) / d : 0, s = d - 2 * Math.max(0, seen);
      if (s > bestS) { best = b; bestS = s; }
    }
    if (best) detach(best);
    return best;
  }
  let localUid = 9000;
  function standIn() {
    const here = new Set(H.bugs.map((b) => b.uid));
    for (const m of SAMPLE_COLONY) if (!here.has(m.uid)) return JSON.parse(JSON.stringify(m));
    const m = JSON.parse(JSON.stringify(SAMPLE_COLONY[Math.floor(Math.random() * SAMPLE_COLONY.length)]));
    while (here.has(localUid)) localUid += 2;
    m.uid = localUid; localUid += 2; m.hue = Math.floor(Math.random() * 4); m.gen = (m.gen || 1) + 1;
    return m;
  }

  // ---------- pulling a creature out of a screen
  const pulls = []; H.pulls = pulls;
  function startPull(h, hit, slot) {
    const sc = hit.sc, I = life.info(sc);
    const P = { hand: h, sc, su: hit.su, sv: hit.sv, u: hit.u, v: hit.v, anchor: life.onGlass(sc, hit.su, hit.sv, 0.002, new THREE.Vector3()),
                bug: null, state: 'pull', t: 0, wait: 0, hooked: false, done: false, strand: glass.strand(slot), from: new THREE.Vector3(), e: 0 };
    h.holdingBug = true; pulls.push(P);
    glass.ring(P.anchor, I.nf, 0.05, 0.6, 0.7); sfx('press', P.anchor, { volume: 0.5 });
    const hook = H.onPluck;
    if (typeof hook === 'function') {
      Promise.resolve().then(() => hook({ screen: sc, u: hit.u, v: hit.v })).then((rec) => resolvePull(P, rec), (e) => { console.error('hive onPluck', e); resolvePull(P, null); });
    } else resolvePull(P, null);
    return P;
  }
  function resolvePull(P, rec) {
    const ok = rec && typeof rec === 'object' && rec.uid !== undefined && HABITS[rec.species] && (!CO || CO.kindOf(rec) !== 'microbe');
    if (P.bug || P.done) {                                               // too late (let go, or a creature of its own came instead): it stays in the screen
      if (ok && (!P.bug || P.bug.uid !== rec.uid) && typeof H.onRelease === 'function') Promise.resolve().then(() => H.onRelease({ screen: P.sc, uid: rec.uid })).catch(() => {});
      return;
    }
    let bug = null;
    if (ok) {
      bug = H.bugs.find((b) => b.uid === rec.uid) || null;
      if (bug && (bug.where === 'carried' || bug.where === 'pulled')) bug = null;        // already in a hand: this one is not it
      else if (bug) { reRecord(bug, rec); detach(bug); }
      else { bug = addBug(rec); retire(bug); roles(); }
      if (bug) P.hooked = true;
    }
    if (!bug) bug = localCreature(P.sc);
    if (!bug) { P.state = 'back'; P.t = 0; P.from.copy(P.hand.pinchAt); return; }
    bug.where = 'pulled'; bug.pull = P; bug.hand = null; bug.inScreen = null; bug.on = 'air'; bug.mode = 'pause'; bug.task = '';
    bug.fx.scale = 0.2; bug.fx.hatch = 0.1; bug.fx.glass = GLASS; bug.pos.copy(P.anchor); bug.last.copy(P.anchor); bug.fresh = true;
    P.bug = bug;
  }
  function cancelPull(P, silent) {
    if (P.done) return;
    if (P.bug) { P.bug.pull = null; if (!silent && P.bug.where === 'pulled') P.bug.where = 'within'; }
    P.done = true; P.strand.hide(); const i = pulls.indexOf(P); if (i >= 0) pulls.splice(i, 1);
  }
  function updatePull(P, dt) {
    const h = P.hand, held = h.seen && h.pinch, nf = P.sc.life.nf;
    if (P.state === 'pull') {
      const d = _a.subVectors(h.pinchAt, P.anchor).length(); P.e = Math.min(1, d / SNAP);
      if (!held) {                                                        // let go too soon: it slips back into the glass
        P.state = 'back'; P.t = 0; P.from.copy(h.pinchAt); h.holdingBug = false;
        glass.ring(P.anchor, nf, 0.04, 0.5, 0.6); sfx('release', P.anchor, { volume: 0.6 }); return;
      }
      if (!P.bug) { P.wait += dt; if (P.wait > 3) resolvePull(P, null); }
      const bug = P.bug;
      if (bug) {
        bug.pos.copy(h.pinchAt); bug.fx.scale = 0.22 + 0.78 * ease(P.e); bug.fx.hatch = Math.min(1, 0.1 + 1.1 * P.e);
        if (d >= SNAP) {                                                   // it comes free: the goo snaps, half back into the glass
          P.state = 'snap'; P.t = 0; bug.where = 'carried'; bug.hand = h; bug.pull = null; bug.fx.scale = 1; bug.fx.hatch = 1; h.holdingBug = true;
          glass.ring(P.anchor, nf, 0.09, 0.8, 1); H.stats.plucks++; sfx('pluck', h.pinchAt, { offset: 0.22 });
          glass.splash(_b.lerpVectors(P.anchor, h.pinchAt, 0.5), nf, 4);
          emit({ uid: bug.uid, outOf: P.sc.life.id, screen: P.sc, plucked: true });
        }
      }
      P.strand.set(P.anchor, h.pinchAt, P.e, 0, 0, !bug);
      glass.glow(P.anchor, nf, 0.07 + 0.06 * P.e, 0.3 + 0.5 * P.e);                 // the screen's light gathers where the goo leaves it
    } else if (P.state === 'snap') {
      P.t = Math.min(1, P.t + dt / 0.5);
      P.strand.set(P.anchor, P.bug ? P.bug.pos : h.pinchAt, 1, 1 - (1 - P.t) * (1 - P.t), 0, false);
      glass.glow(P.anchor, nf, 0.09, 0.8 * (1 - P.t));
      if (P.t >= 1) cancelPull(P, true);
    } else if (P.state === 'back') {
      P.t = Math.min(1, P.t + dt / 0.4); const k = ease(P.t);
      _b.lerpVectors(P.from, P.anchor, k);
      P.strand.set(P.anchor, _b, P.e * (1 - k), 0, k, !P.bug);
      const bug = P.bug;
      if (bug) { bug.pos.copy(_b); bug.fx.scale = Math.max(0.05, (0.22 + 0.78 * P.e) * (1 - k)); bug.fx.hatch = Math.max(0.1, 1 - k); }
      if (P.t >= 1) {
        if (bug) {
          bug.where = 'within'; bug.inScreen = P.sc.life.id; bug.until = H.time + 15 + Math.random() * 25; bug.within = H.time; bug.pull = null;
          if (P.hooked && typeof H.onRelease === 'function') Promise.resolve().then(() => H.onRelease({ screen: P.sc, uid: bug.uid })).catch((e) => console.error('hive onRelease', e));
        }
        glass.ring(P.anchor, nf, 0.035, 0.5, 0.5);
        cancelPull(P, true);
      }
    }
  }

  // ---------- marking a screen by hand: pinch two opposite corners of the real screen
  H.startMarkScreen = () => {
    if (H.marking) H.cancelMarkScreen();
    return new Promise((resolve) => { H.marking = { stage: 1, a: new THREE.Vector3(), resolve, since: H.time, note: 'Pinch one corner of the screen.' }; });
  };
  H.cancelMarkScreen = () => { const M = H.marking; if (!M) return; H.marking = null; glass.band(null); M.resolve(null); };
  function markCorner(h, room) {
    const M = H.marking;
    if (M.stage === 1) { M.a.copy(h.pinchAt); M.stage = 2; M.note = 'Now pinch the opposite corner.'; glass.ring(M.a, _c.subVectors(lastEye, M.a).setY(0).normalize(), 0.05, 0.7, 1); return; }
    const a = M.a, b = h.pinchAt, dx = b.x - a.x, dz = b.z - a.z, w = Math.hypot(dx, dz), ht = Math.abs(b.y - a.y);
    if (w < 0.15 || ht < 0.1) { M.stage = 1; M.note = 'Too small. Pinch one corner of the screen again.'; glass.band(null); return; }
    const center = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), right = new THREE.Vector3(dx / w, 0, dz / w);
    const normal = new THREE.Vector3(-right.z, 0, right.x);
    if ((lastEye.x - center.x) * normal.x + (lastEye.z - center.z) * normal.z < 0) normal.negate();
    const sc = { center, normal, right, w, h: ht, label: 'screen', marked: true };
    if (room && typeof room.markScreen === 'function') room.markScreen(sc); else if (room) room.screens.push(sc);
    H.marking = null; glass.band(null); H.stats.marked++;
    life.info(sc); glass.ring(center, life.info(sc).nf, Math.max(w, ht) * 1.2, 1.2, 0.8);
    M.resolve(sc);
  }

  // hands: the same records the orb uses. orbPos: where Aevren is. eye: where you are. facing: the viewer's
  // orientation, so a card in the air can face you. orbState: Aevren's state (listening and speaking call a few closer).
  const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _fwd = new THREE.Vector3(0, 0, -1);
  const lastEye = new THREE.Vector3(0, 1.6, 0), lastOrb = new THREE.Vector3(), lastFacing = new THREE.Quaternion();
  let lastHands = [], lastRoom = null;
  const env = { room: null, eye: lastEye, orbPos: lastOrb, state: 'idle', hands: lastHands, dt: 0 };
  let roomStamp = '';
  H.update = (hands, orbPos, eye, dt, facing, room, orbState) => {
    dt = Math.min(dt, 0.05); H.time += dt;
    lastHands = hands; lastRoom = room || null; lastEye.copy(eye); lastOrb.copy(orbPos); if (facing) lastFacing.copy(facing);
    _fwd.set(0, 0, -1).applyQuaternion(lastFacing);
    if (orbState === undefined) orbState = typeof window !== 'undefined' && window.AEVREN_ORB ? window.AEVREN_ORB.state : 'idle';
    if (room && room.known) {
      H.floorY = room.floorY;
      if (room.stamp !== roomStamp) {                                    // the room changed: nobody may be left inside furniture
        roomStamp = room.stamp;
        for (const bot of H.bots) { const m = bot.kind === 'perch' ? 0.3 : 0.14; if (!room.free(bot.pos.x, bot.pos.z, m)) { const spot = room.nearestFree(bot.pos.x, bot.pos.z, m); bot.pos.set(spot.x, 0, spot.z); bot.goal.copy(bot.pos); } }
        life.setRoom(room); life.revalidate();
      }
    }
    const flies = (bot) => bot.kind === 'skiff';
    const mayStand = (bot, x, z) => !room || !room.known || (flies(bot) ? room.inside(x, z, 0.25) : room.free(x, z, 0.14));
    const mayDrive = (bot, x, z) => !room || !room.known || (flies(bot) ? room.inside(x, z, 0.25) : room.clear(bot.pos.x, bot.pos.z, x, z, 0.14));
    // ---- bots
    for (const bot of H.bots) {
      const rider = bot.rider && bot.rider.where === 'inside' ? bot.rider : null;
      const kind = rider ? HABITS[rider.kind] : null;
      if (bot.kind !== 'perch' && kind) {
        bot.wait -= dt;
        if (kind.habit === 'circle') { const a = H.time * 0.35 + bot.pos.x; bot.goal.set(orbPos.x + Math.cos(a) * 0.55, 0, orbPos.z + Math.sin(a) * 0.55); }
        else if (kind.habit === 'follow') { _a.set(eye.x - bot.pos.x, 0, eye.z - bot.pos.z); const d = _a.length(); bot.goal.copy(bot.pos); if (d > 0.7) bot.goal.addScaledVector(_a.normalize(), d - 0.6); }
        else if (bot.wait <= 0 || bot.goal.distanceTo(bot.pos) < 0.04) {
          const reach = kind.habit === 'drift' ? 1.6 : 1.0;
          bot.goal.copy(bot.pos);
          for (let tries = 0; tries < 10; tries++) {                     // somewhere it can actually get to
            const gx = bot.pos.x + (Math.random() - 0.5) * 2 * reach, gz = bot.pos.z + (Math.random() - 0.5) * 2 * reach;
            if (mayStand(bot, gx, gz) && mayDrive(bot, gx, gz)) { bot.goal.set(gx, 0, gz); break; }
          }
          bot.wait = kind.habit === 'dart' ? 1.5 + Math.random() * 2 : 6 + Math.random() * 6;
        }
        _a.subVectors(bot.goal, bot.pos).setY(0); const dist = _a.length();
        if (dist > 0.02) {
          const want = Math.atan2(_a.x, _a.z); let turn = want - bot.heading;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          bot.heading += Math.sign(turn) * Math.min(Math.abs(turn), 2.6 * dt);
          const ahead = Math.max(0, Math.cos(turn));                   // drive only when roughly facing the goal
          const nx = bot.pos.x + Math.sin(bot.heading) * kind.speed * ahead * dt, nz = bot.pos.z + Math.cos(bot.heading) * kind.speed * ahead * dt;
          if (mayStand(bot, nx, nz)) { bot.pos.x = nx; bot.pos.z = nz; }
          else { bot.goal.copy(bot.pos); bot.wait = 0; bot.heading += 1.2; }   // something real is in the way: turn and pick again
        }
      }
      let lift = bot.hover ? bot.hover * (rider ? 1 : 0.08) : 0;        // an empty Skiff sits on the floor
      if (bot.hover && rider && room && room.known) {                    // in the air it clears the furniture and stays under the ceiling
        lift = Math.min(Math.max(lift, room.heightOver(bot.pos.x, bot.pos.z, 0.2) - room.floorY + 0.3), room.ceilingY - room.floorY - 0.35);
      }
      bot.lift = (bot.lift ?? lift) + (lift - (bot.lift ?? lift)) * (1 - Math.exp(-2 * dt));
      bot.group.position.set(bot.pos.x, H.floorY + bot.lift + (bot.hover && rider ? Math.sin(H.time * 2.1) * 0.012 : 0), bot.pos.z);
      bot.group.rotation.y = bot.heading;
      if (bot.rotors) for (const r of bot.rotors) { r.rotation.y += (rider ? 40 : 2) * dt; r.material.opacity = rider ? 0.28 : 0.1; }
      bot.light.color.lerp(rider ? rider.colour : _colour.set(0x223028), 1 - Math.exp(-5 * dt));
    }
    // ---- creatures
    env.room = room || null; env.state = orbState; env.hands = hands; env.dt = dt;
    life.frame(env);
    for (let i = 0; i < hands.length; i++) {                             // how fast each hand moves, for a creature thrown or dropped
      const h = hands[i]; if (!h.hiveVel) { h.hiveVel = new THREE.Vector3(); h.hiveAt = new THREE.Vector3().copy(h.pinchAt); }
      if (dt > 0 && h.seen) { _a.subVectors(h.pinchAt, h.hiveAt).divideScalar(dt); if (_a.lengthSq() < 25) h.hiveVel.lerp(_a, 1 - Math.exp(-12 * dt)); }
      h.hiveAt.copy(h.pinchAt);
    }
    for (let i = 0; i < H.bugs.length; i++) {
      const bug = H.bugs[i];
      if (bug.where === 'carried') {
        const h = bug.hand;
        if (!h.seen || !h.pinch) {                                       // let go: into a unit, back into a screen, or down onto the floor
          let best = null, bestD = DROP;
          for (const bot of H.bots) { const d = seatOf(bot, _a).distanceTo(bug.pos); if (!bot.rider && d < bestD) { best = bot; bestD = d; } }
          bug.hand = null;
          if (best && enter(bug, best, true)) { /* in */ }
          else if (h.seen && life.screenAt(h.pinchAt, 0.06, 0.04, 0.02, _hit)) { bug.released = true; life.dive(bug, _hit.sc, _hit.su, _hit.sv, true); }
          else { const v = h.hiveVel; life.drop(bug, v.x * 0.6, Math.max(-0.5, Math.min(v.y * 0.5, 0.8)), v.z * 0.6); }
        } else bug.pos.lerp(h.pinchAt, 1 - Math.exp(-30 * dt));
      } else if (bug.where === 'pulled') {
        /* moved by its pull, below */
      } else if (bug.where === 'hopping') {
        bug.hop.t += dt / 0.7; const t = Math.min(bug.hop.t, 1), ease2 = t * t * (3 - 2 * t);
        seatOf(bug.hop.bot, _b); bug.pos.lerpVectors(bug.hop.from, _b, ease2); bug.pos.y += Math.sin(Math.PI * t) * 0.18;
        if (t >= 1) { bug.where = 'inside'; bug.bot = bug.hop.bot; bug.hop = null; }
      } else if (bug.where === 'inside') {
        seatOf(bug.bot, bug.pos); bug.stay -= dt;
        if (bug.stay <= 0) { const bot = bug.bot; leaveUnit(bug); life.hop(bug, bot.pos.x, bot.pos.z); }
      } else if (bug.where === 'within') {
        if (life.inside(bug)) bug.fresh = true;
      } else life.step(bug, dt);
    }
    life.meetings();
    for (let i = pulls.length - 1; i >= 0; i--) updatePull(pulls[i], dt);
    // ---- cards: where each one is, which way it lies, how big it is
    for (let i = 0; i < H.bugs.length; i++) card(H.bugs[i], dt, facing || lastFacing);
    for (let i = ghosts.length - 1; i >= 0; i--) {
      const g = ghosts[i]; g.t += dt / 0.5; g.mesh.scale.setScalar(Math.max(0.001, g.s * (1 - ease(g.t)))); g.mesh.material.opacity = 1 - g.t;
      if (g.t >= 1) { root.remove(g.mesh); g.tex.dispose(); g.mesh.material.dispose(); g.mesh.geometry.dispose(); ghosts.splice(i, 1); }
    }
    // ---- pictures: the moving ones every other frame, the still ones every third, at most PAINT_BUDGET a frame
    if (H.drawing) {
      let painted = 0;
      for (let i = 0; i < H.bugs.length; i++) {
        const bug = H.bugs[i]; if (!bug.mesh.visible) continue;
        bug.paintDt += dt;
        if (!bug.drawn || bug.fresh) { paint(bug, bug.paintDt); bug.paintDt = 0; bug.fresh = false; painted++; continue; }
        if (--bug.paintIn > 0 || painted >= PAINT_BUDGET) continue;
        paint(bug, bug.paintDt); bug.paintDt = 0; painted++;
        const moving = bug.where === 'carried' || bug.where === 'pulled' || bug.mode === 'walk' || bug.mode === 'fly' || bug.mode === 'orbit' || bug.mode === 'fall' || bug.mode === 'dive' || bug.mode === 'emerge';
        bug.paintIn = (moving ? 2 : 4) + (bug.pos.distanceTo(lastEye) > 2 ? 1 : 0);
      }
    }
    // ---- pinches: take a creature, lift one out of a unit, pull one out of a screen, or mark a screen's corner
    for (let hi = 0; hi < hands.length; hi++) {
      const h = hands[hi];
      if (!h.seen) { h.wasPinch = false; continue; }
      const start = h.pinch && !h.wasPinch;
      if (start && H.marking) { markCorner(h, room); h.holdingBug = true; }
      else if (start && !H.bugs.some((b) => b.hand === h) && !pulls.some((P) => P.hand === h)) {
        let best = null, bestD = GRAB;
        for (const bug of H.bugs) {
          if (bug.where !== 'free' && bug.where !== 'inside') continue;
          if (bug.where === 'free' && (bug.mode === 'dive' || bug.mode === 'emerge')) continue;
          const d = bug.pos.distanceTo(h.pinchAt) - (bug.where === 'inside' ? 0.05 : 0);
          if (d < bestD) { best = bug; bestD = d; }
        }
        if (best) {
          if (best.where === 'inside') leaveUnit(best);
          detach(best); best.where = 'carried'; best.hand = h; best.on = 'air'; best.mode = 'pause'; h.holdingBug = true;
        } else if (life.screenAt(h.pinchAt, 0.04, 0.025, 0.005, _hit)) startPull(h, _hit, hi);
      }
      if (H.marking && H.marking.stage === 2) glass.band(H.marking.a, h.pinch ? h.pinchAt : h.tip);
      if (!h.pinch) h.holdingBug = false;
      h.wasPinch = h.pinch;
    }
    if (H.marking && H.time - H.marking.since > 60) H.cancelMarkScreen();
    // ---- light on the glass: a glow where a creature peers in
    for (let i = 0; i < H.bugs.length; i++) {
      const b = H.bugs[i];
      if (b.where !== 'free' || b.on !== 'screen' || !b.sc || !b.sc.life) continue;
      const k = b.mode === 'emerge' ? 0.9 * (1 - b.dv.t) : b.mode === 'dive' ? 0.8 * Math.sin(Math.PI * b.dv.t) : 0.55 * b.fx.spot;   // the glass glows where one comes out, goes in, or peers
      if (k > 0.01) glass.glow(life.onGlass(b.sc, b.su, b.sv, 0.001, _c), b.sc.life.nf, b.mode === 'emerge' || b.mode === 'dive' ? 0.1 : 0.075, k);
    }
    if (H.marking && H.marking.stage === 2) glass.glow(H.marking.a, _c.subVectors(lastEye, H.marking.a).setY(0).normalize(), 0.03, 0.9);
    glass.update(dt, H.rim);
    return H;
  };
  // Where a creature's card goes, how it lies, how big it is.
  function card(bug, dt, facing) {
    const m = bug.mesh, fx = bug.fx;
    m.visible = bug.where !== 'within';
    if (!m.visible) return;
    let target = facing, lift = 0;
    const lying = bug.where === 'free' && bug.mode !== 'fly' && bug.mode !== 'orbit' && bug.mode !== 'fall' && bug.on !== 'air';
    if (lying) {
      if (bug.on === 'ground') {                                         // flat on what it stands on, leaned a little toward you
        _c.subVectors(lastEye, bug.pos); const d = _c.length();
        if (d > 1e-3) {
          _c.multiplyScalar(1 / d); const ang = Math.acos(Math.max(-1, Math.min(1, _c.y))) * 0.35;
          _a.set(_c.z, 0, -_c.x); const n = _a.length();
          if (n > 1e-4) { _qt.setFromAxisAngle(_a.multiplyScalar(1 / n), ang); _q.multiplyQuaternions(_qt, Q_FLOOR); target = _q; lift = Math.sin(ang) * 0.02; }
          else target = Q_FLOOR;
        } else target = Q_FLOOR;
      } else if (bug.on === 'climb') target = Q_SIDE[sideOf(bug.cl.nx, bug.cl.nz)];
      else if ((bug.on === 'wall' || bug.on === 'screen') && bug.sc && bug.sc.life) target = bug.sc.life.q;
    }
    const key = !lying ? 1 : bug.on === 'ground' ? 2 : bug.on === 'climb' ? 3 + sideOf(bug.cl.nx, bug.cl.nz) : 8;
    if (key !== bug.lie) { bug.lie = key; bug.turnT = bug.fresh ? 0 : 0.3; }
    if (bug.turnT > 0) { bug.turnT -= dt; m.quaternion.slerp(target, 1 - Math.exp(-14 * dt)); } else m.quaternion.copy(target);
    m.position.copy(bug.pos); if (lift) m.position.y += lift;
    if (bug.land > 0) bug.land = Math.max(0, bug.land - dt * 3);
    const base = bug.where === 'inside' ? 0.8 : bug.where === 'carried' || bug.where === 'pulled' ? 1.15 : 1;
    m.scale.setScalar(Math.max(0.001, base * fx.scale * (1 + 0.14 * Math.sin(Math.PI * bug.land))));
  }
  // For checks: run the hive on its own clock for so many seconds, with the last hands, eye and room it was given,
  // without redrawing the pictures. check(H) is called after every step.
  H.run = (seconds, step = 1 / 30, check = null, at = null) => {
    const drawing = H.drawing; H.drawing = false; const facing = lastFacing.clone(), eye = (at || lastEye).clone(), orb = lastOrb.clone();
    try { for (let t = 0; t < seconds; t += step) { H.update(lastHands, orb, eye, step, facing, lastRoom); if (check) check(H); } }
    finally { H.drawing = drawing; }
    return H;
  };
  const _colour = new THREE.Color();
  return H;
}
