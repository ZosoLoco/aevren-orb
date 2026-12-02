// How the orb behaves. Given where the hands are, it decides where the body goes and what the surface does.
// No rendering and no headset calls in here, so it can be run and tested anywhere.
import * as THREE from 'three';
import { RADIUS, MOODS, FORMS } from './orb.js?v=3';

export const REACH = 0.55;          // metres: a hand closer than this is felt
const PALM_RANGE = 0.30;            // an upturned palm this close invites the orb to settle on it
const POKE = RADIUS * 1.05;         // a fingertip inside this is a poke
const PINCH_GRAB = RADIUS * 1.9;    // a pinch this close to the surface takes hold of a thread
const TENDRIL_MAX = 0.42;

export function newHand() {
  return { seen: false, palm: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), tip: new THREE.Vector3(),
           pinch: false, pinchAt: new THREE.Vector3() };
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
  B.placeInFrontOf = (eye, forward) => {
    B.home.copy(eye).addScaledVector(_a.copy(forward).setY(0).normalize(), 0.65); B.home.y = eye.y - 0.28;
    B.pos.copy(B.home); B.vel.set(0, 0, 0);
  };

  // hands: array of up to two hand records (see newHand). dt in seconds.
  B.update = (hands, dt) => {
    dt = Math.min(dt, 0.05); B.time += dt;
    const k = (rate) => 1 - Math.exp(-rate * dt);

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
    const offering = nearest && nearest.normal.y > 0.72 && nearestD < PALM_RANGE + (B.resting === nearest ? 0.12 : 0);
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
      const likes = LIKES[B.state]; let pick = B.form;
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
