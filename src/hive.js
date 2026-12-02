// The hive in the room: simulated HIVE units, and the colony's creatures that can live inside them.
// A creature gets into a unit two ways: you pinch it and drop it in, or it decides to go by itself.
// The creatures here are stand-ins until the link to Aevren's real colony answers; syncColony() brings the real ones in.
import * as THREE from '../vendor/three.module.js';
import { SAMPLE_COLONY } from './colony-sample.js?v=6';

// How each of the colony's four species drives a unit it lives in. Their look is not decided here: every creature
// is drawn by the same code the TVs use (vendor/aevren-colony.js), from its own record.
export const HABITS = {
  pi:    { speed: 0.16, habit: 'circle' },   // ferro spore: patrols a ring around Aevren
  msi:   { speed: 0.30, habit: 'dart' },     // cortex mite: quick, straight, short stops
  phone: { speed: 0.20, habit: 'follow' },   // pocket plankton: keeps near you
  tv:    { speed: 0.09, habit: 'drift' },    // membrane jelly: slow wide curves
};
const CO = typeof window !== 'undefined' ? window.AevrenColony : null;   // the shared 2D creature code
const TILE = 128, CARD = 0.085, PX_PER_M = TILE / CARD;                  // one creature's picture and its size in the room
const GRAB = 0.07, DROP = 0.24;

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

export function createHive(scene) {
  const H = { bots: [], bugs: [], floorY: 0, center: new THREE.Vector3(0, 0, -0.9), time: 0, onMove: null };
  const root = new THREE.Group(); scene.add(root);
  root.add(new THREE.HemisphereLight(0xcfe8ff, 0x101410, 1.4));
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();

  function addBot(kind, built, x, z) {
    const bot = { id: `${kind}-${H.bots.length + 1}`, kind, ...built, pos: new THREE.Vector3(x, 0, z), heading: Math.random() * 6.28,
                  goal: new THREE.Vector3(x, 0, z), wait: 0, rider: null, hover: kind === 'skiff' ? 0.75 : 0 };
    root.add(bot.group); H.bots.push(bot); return bot;
  }
  addBot('mite', buildMite(), -0.45, 0.1); addBot('mite', buildMite(), 0.4, 0.25); addBot('mite', buildMite(), 0.05, -0.35);
  addBot('skiff', buildSkiff(), 0.55, -0.3); addBot('perch', buildPerch(), -0.6, -0.5);

  // A creature in the room is its own 2D picture on a small card that always faces you: the same drawing, the same
  // gait and the same inherited body as on the screens, redrawn as it moves.
  function addBug(record) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = TILE;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD, CARD), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    root.add(mesh);
    const hue = CO ? CO.phenotype(record).hue : 150;
    const bug = { uid: record.uid, record, kind: record.species, mesh, canvas, ctx: canvas.getContext('2d'), tex,
                  colour: new THREE.Color().setHSL(hue / 360, 0.84, 0.5), st: {}, last: new THREE.Vector3(), drawn: false,
                  pos: new THREE.Vector3(), where: 'free', bot: null, hand: null, hop: null, stay: 0,
                  phase: Math.random() * 6.28, placed: false, nextWish: 10 + Math.random() * 18 };
    H.bugs.push(bug); return bug;
  }
  function paint(bug, dt, right, up) {
    const c = bug.ctx, st = bug.st;
    // how fast it is moving across your view, in the picture's own pixels: that is what sets its heading and its legs
    _a.subVectors(bug.pos, bug.last); bug.last.copy(bug.pos);
    if (bug.drawn && dt > 0) {
      const k = Math.min(1, dt * 4), vx = _a.dot(right) / dt * PX_PER_M, vy = -_a.dot(up) / dt * PX_PER_M;
      st.vx = (st.vx || 0) + (vx - (st.vx || 0)) * k; st.vy = (st.vy || 0) + (vy - (st.vy || 0)) * k;
    } else { st.vx = st.vx || 0; st.vy = st.vy || 0; }
    if (st.ph === undefined) st.ph = ((bug.uid * 0.6180339887) % 1) * 6.283;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, TILE, TILE);
    c.translate(TILE / 2, TILE / 2);
    if (CO) CO.drawBug(c, bug.record, st, { r: 8.5, col: '#5a6b60', lime: '#c8ff5a', live: true, low: false, t: H.time, dt, mode: bug.where === 'inside' ? 'wait' : '' });
    else { c.fillStyle = '#7dffb0'; c.beginPath(); c.arc(0, 0, 10, 0, 6.283); c.fill(); }
    bug.tex.needsUpdate = true; bug.drawn = true;
  }
  // Replace the creatures with the Core's own records (the microbes list of its world). Only the bugs are taken.
  H.setColony = (list) => {
    for (const b of H.bugs) { root.remove(b.mesh); b.tex.dispose(); if (b.bot) b.bot.rider = null; }
    H.bugs.length = 0;
    for (const m of list) if (m && HABITS[m.species] && (!CO || CO.kindOf(m) !== 'microbe')) addBug(m);
  };
  H.setColony(SAMPLE_COLONY);

  // Bring the colony in line with the Core's records without disturbing who is already here: a creature still in
  // the list keeps its place and whatever it is doing, one that is gone leaves, a new one appears at origin.
  // Only the bugs are taken, and at most CAP of them, spread across the species, so the headset keeps its frame rate.
  const CAP = 14;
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
      if (want.has(b.uid)) { b.record = want.get(b.uid); want.delete(b.uid); continue; }
      if (b.bot && b.bot.rider === b) b.bot.rider = null;
      if (b.hop && b.hop.bot.rider === b) b.hop.bot.rider = null;
      if (b.hand) b.hand.holdingBug = false;
      root.remove(b.mesh); b.tex.dispose(); b.mesh.material.dispose(); b.mesh.geometry.dispose(); H.bugs.splice(i, 1);
    }
    for (const m of want.values()) { const b = addBug(m); if (origin) { b.pos.copy(origin); b.last.copy(origin); } }
    return H.bugs.length;
  };

  function enter(bug, bot, placed) {
    if (bot.rider) return false;
    bug.hop = { from: bug.pos.clone(), bot, t: 0 }; bug.where = 'hopping'; bug.hand = null; bug.placed = placed; bot.rider = bug;
    bug.stay = placed ? 1e9 : 35 + Math.random() * 55;          // one you placed stays until you take it out
    if (H.onMove) H.onMove({ uid: bug.uid, into: bot.id, placed });
    return true;
  }
  function leave(bug) {
    if (bug.bot) { bug.bot.rider = null; if (H.onMove) H.onMove({ uid: bug.uid, outOf: bug.bot.id }); }
    bug.bot = null; bug.where = 'free'; bug.placed = false; bug.nextWish = H.time + 12 + Math.random() * 20;
  }
  const seatOf = (bot, out) => out.copy(bot.seat).applyAxisAngle(THREE.Object3D.DEFAULT_UP, bot.heading).add(bot.pos).setY(H.floorY + bot.hover + bot.seat.y);

  // hands: the same records the orb uses. orbPos: where Aevren is. eye: where you are.
  let turn = 0;
  const _right = new THREE.Vector3(), _up = new THREE.Vector3();
  // facing: the viewer's orientation, so each creature's card can face you.
  // Put every unit on a free piece of floor near (x, z): used at the start and whenever the room becomes known.
  H.settle = (room, x, z) => {
    H.center.set(x, 0, z); let i = 0;
    for (const bot of H.bots) {
      const a = (i++ / H.bots.length) * 6.283, spot = room.nearestFree(x + Math.cos(a) * 0.5, z + Math.sin(a) * 0.5, bot.kind === 'perch' ? 0.3 : 0.14);
      bot.pos.set(spot.x, 0, spot.z); bot.goal.copy(bot.pos); bot.wait = 0;
    }
  };
  let roomStamp = '';
  H.update = (hands, orbPos, eye, dt, facing, room) => {
    dt = Math.min(dt, 0.05); H.time += dt;
    if (room && room.known) {
      H.floorY = room.floorY;
      if (room.stamp !== roomStamp) {                                    // the room changed: nobody may be left inside furniture
        roomStamp = room.stamp;
        for (const bot of H.bots) { const m = bot.kind === 'perch' ? 0.3 : 0.14; if (!room.free(bot.pos.x, bot.pos.z, m)) { const spot = room.nearestFree(bot.pos.x, bot.pos.z, m); bot.pos.set(spot.x, 0, spot.z); bot.goal.copy(bot.pos); } }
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
    let ring = 0; const free = H.bugs.filter((b) => b.where === 'free').length;
    for (const bug of H.bugs) {
      if (bug.where === 'carried') {
        if (!bug.hand.seen || !bug.hand.pinch) {                         // let go: into a unit if one is close, else back to Aevren
          let best = null, bestD = DROP;
          for (const bot of H.bots) { const d = seatOf(bot, _a).distanceTo(bug.pos); if (!bot.rider && d < bestD) { best = bot; bestD = d; } }
          if (!best || !enter(bug, best, true)) { bug.where = 'free'; bug.hand = null; }
        } else bug.pos.lerp(bug.hand.pinchAt, 1 - Math.exp(-30 * dt));
      } else if (bug.where === 'hopping') {
        bug.hop.t += dt / 0.7; const t = Math.min(bug.hop.t, 1), ease = t * t * (3 - 2 * t);
        seatOf(bug.hop.bot, _b); bug.pos.lerpVectors(bug.hop.from, _b, ease); bug.pos.y += Math.sin(Math.PI * t) * 0.18;
        if (t >= 1) { bug.where = 'inside'; bug.bot = bug.hop.bot; bug.hop = null; }
      } else if (bug.where === 'inside') {
        seatOf(bug.bot, bug.pos); bug.stay -= dt;
        if (bug.stay <= 0) leave(bug);
      } else {                                                           // free: circling Aevren
        const a = H.time * 0.9 + (ring++ / Math.max(free, 1)) * 6.283, r = 0.17 + 0.02 * Math.sin(H.time * 1.3 + bug.phase);
        _a.set(orbPos.x + Math.cos(a) * r, orbPos.y + Math.sin(H.time * 1.7 + bug.phase) * 0.05, orbPos.z + Math.sin(a) * r);
        bug.pos.lerp(_a, 1 - Math.exp(-4 * dt));
        if (H.time > bug.nextWish) {                                     // its own idea: live in a unit for a while, or go and sit somewhere
          const empty = H.bots.filter((b) => !b.rider), seats = room && room.known ? room.perches() : [];
          if (seats.length && (Math.random() < 0.4 || !empty.length)) {
            const o = seats[Math.floor(Math.random() * seats.length)];
            bug.perch = new THREE.Vector3(o.minX + 0.1 + Math.random() * Math.max(0.01, o.maxX - o.minX - 0.2), o.top + 0.035, o.minZ + 0.1 + Math.random() * Math.max(0.01, o.maxZ - o.minZ - 0.2));
            bug.box = o; bug.where = 'perched'; bug.stay = 30 + Math.random() * 60;
          } else if (empty.length) enter(bug, empty[Math.floor(Math.random() * empty.length)], false);
          bug.nextWish = H.time + 15 + Math.random() * 25;
        }
      }
      if (bug.where === 'perched') {                                     // walking about on top of the bed or the table
        bug.stay -= dt;
        if (bug.pos.distanceTo(bug.perch) < 0.02 && Math.random() < dt * 0.5) {
          const o = bug.box; bug.perch.set(Math.min(o.maxX - 0.06, Math.max(o.minX + 0.06, bug.perch.x + (Math.random() - 0.5) * 0.4)), o.top + 0.035, Math.min(o.maxZ - 0.06, Math.max(o.minZ + 0.06, bug.perch.z + (Math.random() - 0.5) * 0.4)));
        }
        _a.subVectors(bug.perch, bug.pos); const d = _a.length(), far = d > 0.5;
        if (d > 1e-4) bug.pos.addScaledVector(_a.normalize(), Math.min(d, (far ? 0.6 : 0.05) * dt));
        if (far) bug.pos.y = Math.max(bug.pos.y, bug.perch.y + 0.15 * Math.min(1, d));   // it flies over, then lands
        if (bug.stay <= 0) { bug.where = 'free'; bug.nextWish = H.time + 12 + Math.random() * 20; }
      }
      bug.mesh.position.copy(bug.pos);
      bug.mesh.scale.setScalar(bug.where === 'inside' ? 0.8 : bug.where === 'carried' ? 1.35 : 1);
      if (facing) bug.mesh.quaternion.copy(facing);
    }
    // Redraw the pictures, half of them each frame, so a full colony costs little.
    if (facing) { _right.set(1, 0, 0).applyQuaternion(facing); _up.set(0, 1, 0).applyQuaternion(facing); } else { _right.set(1, 0, 0); _up.set(0, 1, 0); }
    turn ^= 1;
    for (let i = 0; i < H.bugs.length; i++) if (!H.bugs[i].drawn || (i & 1) === turn) paint(H.bugs[i], dt * 2, _right, _up);
    // ---- pinches: take a free creature, or lift one out of the unit it is in
    for (const h of hands) {
      if (!h.seen) { h.wasPinch = false; continue; }
      if (h.pinch && !h.wasPinch && !H.bugs.some((b) => b.hand === h)) {
        let best = null, bestD = GRAB;
        for (const bug of H.bugs) {
          if (bug.where !== 'free' && bug.where !== 'inside' && bug.where !== 'perched') continue;
          const d = bug.pos.distanceTo(h.pinchAt) - (bug.where === 'inside' ? 0.05 : 0);
          if (d < bestD) { best = bug; bestD = d; }
        }
        if (best) { if (best.where === 'inside') leave(best); best.where = 'carried'; best.hand = h; h.holdingBug = true; }
      }
      if (!h.pinch) h.holdingBug = false;
      h.wasPinch = h.pinch;
    }
    return H;
  };
  const _colour = new THREE.Color();
  return H;
}
