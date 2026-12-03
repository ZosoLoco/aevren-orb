// How the orb behaves. Given where the hands are, it decides where the body goes and what the surface does.
// No rendering and no headset calls in here, so it can be run and tested anywhere.
import * as THREE from '../vendor/three.module.js';
import { RADIUS, MOODS, FORMS } from './orb.js?v=10';

export const REACH = 0.55;          // metres: a hand closer than this is felt
const PALM_RANGE = 0.30;            // an upturned palm this close invites the orb to settle on it
const PALM_WAIT = 0.5;              // build 8: held up this long (s) before it calls the orb over, so a quick palm press for the menu does not
const POKE = RADIUS * 1.05;         // a fingertip inside this is a poke
const PINCH_GRAB = RADIUS * 1.9;    // a pinch this close to the surface takes hold of a thread
const TENDRIL_MAX = 0.42;

// normal is the palm's own normal (out of the palm). Build 7 adds what the wrist bracer needs: the wrist joint, the
// direction from it toward the fingers, the back-of-hand normal, the direction toward the thumb, and which hand it is.
export function newHand() {
  return { seen: false, palm: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), tip: new THREE.Vector3(),
           pinch: false, pinchAt: new THREE.Vector3(),
           wrist: new THREE.Vector3(), toward: new THREE.Vector3(0, 0, -1), back: new THREE.Vector3(0, -1, 0), thumb: new THREE.Vector3(-1, 0, 0), side: '',
           thumbTip: new THREE.Vector3(9, 9, 9), thumbSeen: false, menuBusy: false, upFor: 0 };   // build 8: the thumb tip presses the palm for the menu
}

export function createBehaviour(uniforms) {
  const B = {
    pos: new THREE.Vector3(0, 1.25, -0.7),        // where the body is
    home: new THREE.Vector3(0, 1.25, -0.7),       // where it drifts back to when left alone
    vel: new THREE.Vector3(),
    state: 'idle',                                 // idle | listening | thinking | speaking
    mood: 'calm',
    voice: 0,                                      // 0..1, fed by whatever is speaking
    resting: null,                                 // the hand it is sitting on
    held: null,                                    // the hand holding a thread
    flinch: 0,
    time: 0,
    form: 'orb',                                   // the shape it is heading for
    free: true,                                    // true: it chooses its own shapes; false: it holds the one it was given
    nextShift: 6,
    pokes: 0, pokeFrom: new THREE.Vector3(),       // how many times it has been poked, and from where last
  };
  const shape = { scale: new THREE.Vector3(1, 1, 1), square: 0, waist: 0, taper: 0, lobes: 0, spikes: 1 };
  // What it tends to become in each state when left to itself. It still wanders off these.
  const LIKES = { idle: ['orb', 'orb', 'drop', 'amoeba', 'twin', 'pillar', 'cube', 'shard', 'puddle'],
                  listening: ['orb', 'drop'], thinking: ['cube', 'pillar', 'shard', 'twin'], speaking: ['amoeba', 'orb', 'twin'] };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _target = new THREE.Vector3();
  const smooth = { calm: 0, ring: 0, voice: 0, idle: 1, pull: [0, 0], glow: 0 };
  const tendril = new THREE.Vector3();
  const rim = MOODS.calm.clone();

  B.setState = (name) => {
    if (!['idle', 'listening', 'thinking', 'speaking'].includes(name) || name === B.state) return;
    B.state = name; B.nextShift = Math.min(B.nextShift, B.time + 0.4);   // a new state is a reason to change shape
  };
  // Give it a shape to hold, or hand the choice back with setForm('free').
  B.setForm = (name) => { if (name === 'free') { B.free = true; B.nextShift = B.time; } else if (FORMS[name]) { B.form = name; B.free = false; } };
  B.setMood = (name) => { if (MOODS[name]) B.mood = name; };
  B.nextMood = () => { const k = Object.keys(MOODS); B.mood = k[(k.indexOf(B.mood) + 1) % k.length]; };
  // ---- roaming: it is not pinned to one spot. It visits the screens and the furniture, and comes back to you.
  B.place = 'you'; B.placeUntil = 14; B.visiting = null;                // where it is heading, and for how long
  const _eyeFwd = new THREE.Vector3(0, 0, -1), _dest = new THREE.Vector3(), _step = new THREE.Vector3();
  function destination(room, eye) {
    if (B.place === 'screen' && B.visiting) {
      const sc = B.visiting, side = _a.subVectors(eye, sc.center).dot(sc.normal) >= 0 ? 1 : -1;   // the side of the screen you are on
      return _dest.copy(sc.center).addScaledVector(sc.normal, side * 0.32);
    }
    if (B.place === 'perch' && B.visiting) { const o = B.visiting; return _dest.set((o.minX + o.maxX) / 2, o.top + 0.28, (o.minZ + o.maxZ) / 2); }
    if (B.place === 'spot' && B.visiting) return _dest.copy(B.visiting);                              // a point it was sent to
    return _dest.copy(eye).addScaledVector(_eyeFwd, 0.65).setY(eye.y - 0.28);                      // by you
  }
  function choosePlace(room) {
    const screens = room && room.known ? room.screens : [], seats = room && room.known ? room.perches() : [];
    const roll = Math.random();
    if (B.place === 'you' && screens.length && roll < 0.5) { B.place = 'screen'; B.visiting = screens[Math.floor(Math.random() * screens.length)]; B.placeUntil = B.time + 14 + Math.random() * 14; }
    else if (B.place === 'you' && seats.length && roll < 0.8) { B.place = 'perch'; B.visiting = seats[Math.floor(Math.random() * seats.length)]; B.placeUntil = B.time + 12 + Math.random() * 12; }
    else { B.place = 'you'; B.visiting = null; B.placeUntil = B.time + 16 + Math.random() * 20; }
  }
  B.goTo = (place, thing, seconds) => { B.place = place; B.visiting = thing || null; B.placeUntil = B.time + (seconds || 30); };

  B.placeInFrontOf = (eye, forward) => {
    B.home.copy(eye).addScaledVector(_a.copy(forward).setY(0).normalize(), 0.65); B.home.y = eye.y - 0.28;
    B.pos.copy(B.home); B.vel.set(0, 0, 0);
  };

  // hands: array of up to two hand records (see newHand). dt in seconds.
  B.update = (hands, dt, room, eye, forward) => {
    dt = Math.min(dt, 0.05); B.time += dt;
    const k = (rate) => 1 - Math.exp(-rate * dt);

    // --- where it lives right now: it glides there, over the furniture, and never leaves the room
    if (eye) {
      if (forward) _eyeFwd.copy(forward).setY(0).normalize();
      const busy = B.state !== 'idle';                                   // listening, thinking or speaking: it stays with you
      let beckon = null;                                                 // an open palm held up a moment, anywhere in reach: it comes to it
      for (const h of hands) {                                           // (build 8: not a palm the other hand is pressing for the menu)
        const up = h.seen && !h.menuBusy && h.normal.y > 0.72 && h.palm.distanceTo(eye) < 0.8;
        h.upFor = up ? (h.upFor || 0) + dt : 0;
        if (up && h.upFor > PALM_WAIT) beckon = h;
      }
      if (busy || beckon) { B.place = 'you'; B.visiting = null; B.placeUntil = Math.max(B.placeUntil, B.time + 8); }
      else if (B.time > B.placeUntil && !B.resting && !B.held) choosePlace(room);
      const dest = beckon ? _dest.copy(beckon.palm).addScaledVector(beckon.normal, 0.16) : destination(room, eye);
      if (room && room.known) {
        if (room.outline && !room.inside(dest.x, dest.z, 0.2)) { const spot = room.nearestFree(dest.x, dest.z, 0.25); dest.x = spot.x; dest.z = spot.z; }
        dest.y = Math.min(Math.max(dest.y, room.floorY + 0.25), room.ceilingY - 0.3, eye.y + 0.3);   // never far above your head
      }
      _step.subVectors(dest, B.home); const far = _step.length();
      // On a long trip it rises to clear whatever is underneath, and comes down at the end.
      if (room && room.known && far > 0.25) {
        // Build 4 climbed over anything in the way, wardrobes and shelves included, which sent it to the ceiling.
        // Now it only hops over things lower than your shoulders; past anything taller it stays at its own height.
        const over = room.heightOver(B.home.x, B.home.z, 0.25), need = over + 0.3;
        if (over < eye.y - 0.25 && B.home.y < need) _step.y = Math.max(_step.y, (need - B.home.y) * 3);
        if (B.home.y > eye.y + 0.35) _step.y = Math.min(_step.y, -0.5);                               // too high: come back down
      }
      const speed = beckon ? 1.1 : busy ? 0.9 : 0.45;                    // metres a second: unhurried when wandering
      if (far > 1e-4) B.home.addScaledVector(_step.normalize(), Math.min(far, speed * dt));
      B.arrived = far < 0.08;
    }

    // --- where the body wants to be
    _target.copy(B.home);
    _target.y += Math.sin(B.time * 0.6) * 0.012;                       // it never hangs perfectly still
    let nearest = null, nearestD = 9;
    for (const h of hands) {
      if (!h.seen) continue;
      const d = h.palm.distanceTo(B.pos);
      if (d < nearestD) { nearestD = d; nearest = h; }
    }
    // An upturned palm held near: settle onto it and ride it.
    const offering = nearest && !nearest.menuBusy && nearest.normal.y > 0.72 && nearestD < PALM_RANGE + (B.resting === nearest ? 0.12 : 0);
    B.resting = offering ? nearest : null;
    if (B.resting) {
      _target.copy(B.resting.palm).addScaledVector(B.resting.normal, RADIUS * 1.25);
    } else if (nearest && nearestD < REACH) {
      // Curious: lean toward the hand, but keep a body's width away.
      const lean = (1 - nearestD / REACH) * 0.10;
      _target.addScaledVector(_a.subVectors(nearest.palm, B.pos).normalize(), lean);
    }

    // --- pokes and pinches
    B.held = B.held && B.held.seen && B.held.pinch && !B.held.holdingBug ? B.held : null;
    for (const h of hands) {
      if (!h.seen) continue;
      if (!B.held && h.pinch && !h.holdingBug && h.pinchAt.distanceTo(B.pos) < PINCH_GRAB) B.held = h;   // a hand carrying a creature is busy
      if (h !== B.held && h !== B.resting && h.tip.distanceTo(B.pos) < POKE && B.flinch < 0.2) {
        B.flinch = 1;                                                   // poked: shrink, jump back, reform
        B.pokes++; B.pokeFrom.copy(h.tip);                               // others may want to know (it splashes)
        B.vel.addScaledVector(_a.subVectors(B.pos, h.tip).normalize(), 0.9);
      }
    }
    B.flinch = Math.max(0, B.flinch - dt * 1.6);

    // --- move: a soft spring, heavier when sitting in a hand
    const stiff = B.resting ? 60 : 14, damp = B.resting ? 14 : 6;
    B.vel.addScaledVector(_a.subVectors(_target, B.pos), stiff * dt).multiplyScalar(Math.exp(-damp * dt));
    B.pos.addScaledVector(B.vel, dt);

    // --- shape: its own choice unless it was given one; sitting in a hand it pools
    if (B.free && B.time >= B.nextShift) {
      const likes = B.place === 'screen' && B.arrived ? ['cube', 'shard', 'cube'] : B.place === 'perch' && B.arrived ? ['puddle', 'drop', 'amoeba'] : LIKES[B.state]; let pick = B.form;
      for (let tries = 0; tries < 4 && pick === B.form; tries++) pick = likes[Math.floor(Math.random() * likes.length)];
      B.form = pick; B.nextShift = B.time + 7 + Math.random() * 12;
    }
    const want = FORMS[B.resting ? 'puddle' : B.form], ks = k(B.flinch > 0.3 ? 9 : 2.0);
    shape.scale.lerp(_a.fromArray(want.scale), ks);
    for (const key of ['square', 'waist', 'taper', 'lobes', 'spikes']) shape[key] += (want[key] - shape[key]) * ks;
    const u0 = uniforms;
    u0.uScale.value.copy(shape.scale); u0.uSquare.value = shape.square; u0.uWaist.value = shape.waist; u0.uTaper.value = shape.taper;
    u0.uLobeAmt.value = shape.lobes + 0.04;                              // never perfectly regular
    for (let i = 0; i < 3; i++) {                                        // the bulges roam slowly over the body
      const a = B.time * (0.21 + i * 0.07) + i * 2.1, b = B.time * (0.17 + i * 0.05) + i * 4.4;
      u0.uLobe.value[i].set(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
    }

    // --- surface
    const listening = B.state === 'listening', thinking = B.state === 'thinking', speaking = B.state === 'speaking';
    smooth.calm += ((listening ? 1 : 0) - smooth.calm) * k(5);
    smooth.ring += ((thinking ? 1 : 0) - smooth.ring) * k(4);
    smooth.voice += ((speaking ? Math.max(B.voice, 0.25 + 0.2 * Math.sin(B.time * 7)) : 0) - smooth.voice) * k(12);
    smooth.idle += ((B.resting ? 0.45 : 1) * shape.spikes - smooth.idle) * k(3);
    smooth.glow += (((speaking ? 0.5 : 0) + (B.held ? 0.4 : 0)) - smooth.glow) * k(6);
    rim.lerp(MOODS[B.mood], k(2.5));

    const u = uniforms;
    u.uTime.value = B.time; u.uCalm.value = smooth.calm; u.uRing.value = smooth.ring; u.uVoice.value = smooth.voice;
    u.uIdle.value = smooth.idle; u.uFlinch.value = B.flinch * B.flinch; u.uGlow.value = smooth.glow; u.uRim.value.copy(rim);
    for (let i = 0; i < 2; i++) {
      const h = hands[i];
      const felt = h && h.seen && h !== B.resting ? Math.max(0, 1 - h.palm.distanceTo(B.pos) / REACH) : 0;
      smooth.pull[i] += (felt * 1.6 - smooth.pull[i]) * k(8);
      u.uPull.value[i] = smooth.pull[i];
      if (h && h.seen) u.uMagnet.value[i].subVectors(h.tip, B.pos); else u.uMagnet.value[i].set(9, 9, 9);
    }
    // A held thread stretches to the pinch, up to a limit, and snaps back when let go.
    if (B.held) {
      _b.subVectors(B.held.pinchAt, B.pos);
      const len = Math.min(Math.max(_b.length() - RADIUS, 0), TENDRIL_MAX);
      tendril.lerp(_b.normalize().multiplyScalar(len), k(18));
    } else tendril.multiplyScalar(Math.exp(-14 * dt));
    u.uTendril.value.copy(tendril);
    return B;
  };
  return B;
}
