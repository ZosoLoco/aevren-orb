// Sound for the orb: short sounds from ../sfx/, placed in the room around your head.
// Nothing is made or played until wake() is called from a tap or click (the page's "Enter mixed reality"); before
// that, and wherever Web Audio is missing or a file cannot be had, every call quietly does nothing.
// The sounds are CC0 recordings (plus a few tones synthesised for them), reworked: sfx/CREDITS.md says what from where.
//
//   const sound = createSound();
//   button.addEventListener('click', () => sound.wake());
//   sound.listen(eye, forward);                     // once a frame: where your head is and which way it faces
//   sound.play('fire', buttonPosition);             // a one-shot at a place in the room (no place: in your head)
//   sound.loop('hum', orb.pos);                     // a loop that follows the orb, until sound.stopLoop('hum')
//   sound.setMuted(true);                           // remembered in this browser

const VERSION = 7;
const STORE = 'aevren-orb-sound';                  // 'muted' or 'on'
const MAX_VOICES = 16;
const LATE = 0.3;                                  // a one-shot whose file arrives later than this is dropped: a stale sound is worse than none

// Which files make each sound, and how it is played. volume: its level in the mix (the files are all normalised
// alike). pitch: random playback-rate spread (0.05 = up to 5 % up or down). cooldown: seconds before it may sound
// again. voices: how many may overlap (the oldest is cut). ref: distance in metres at which it is at full level.
// priority: under the voice limit a sound may only push out one of equal or lower priority.
export const SOUNDS = {
  // gel buttons (soft.js)
  press:       { files: ['press_1', 'press_2', 'press_3'], volume: 0.32, pitch: 0.05, cooldown: 0.05, voices: 2, ref: 0.4 },
  release:     { files: ['release_1', 'release_2', 'release_3'], volume: 0.28, pitch: 0.06, cooldown: 0.05, voices: 2, ref: 0.4 },
  fire:        { files: ['fire_1', 'fire_2'], volume: 0.45, pitch: 0.03, cooldown: 0.08, voices: 2, ref: 0.4, priority: 2 },
  // the wrist bracer
  bracerOpen:  { files: ['bracer_open_1', 'bracer_open_2'], volume: 0.42, pitch: 0.04, cooldown: 0.3, voices: 1, ref: 0.4, priority: 2 },
  bracerClose: { files: ['bracer_close_1', 'bracer_close_2'], volume: 0.4, pitch: 0.04, cooldown: 0.3, voices: 1, ref: 0.4, priority: 2 },
  bead:        { files: ['bead_1', 'bead_2', 'bead_3'], volume: 0.28, pitch: 0.08, cooldown: 0.05, voices: 3, ref: 0.4 },
  // the fluid (goo.js)
  pour:        { files: ['pour_1', 'pour_2'], volume: 0.5, pitch: 0.03, cooldown: 1.5, voices: 1, ref: 0.6, priority: 2 },
  spread:      { files: ['spread_1'], volume: 0.3, pitch: 0.05, cooldown: 1.0, voices: 1, ref: 0.6 },
  drip:        { files: ['drip_1', 'drip_2', 'drip_3'], volume: 0.32, pitch: 0.1, cooldown: 0.12, voices: 3, ref: 0.5 },
  splat:       { files: ['splat_1', 'splat_2', 'splat_3'], volume: 0.32, pitch: 0.08, cooldown: 0.04, voices: 4, ref: 0.5 },
  splash:      { files: ['splash_1', 'splash_2', 'splash_3'], volume: 0.48, pitch: 0.05, cooldown: 0.15, voices: 2, ref: 0.5, priority: 2 },
  gather:      { files: ['gather_1', 'gather_2'], volume: 0.5, pitch: 0.03, cooldown: 1.5, voices: 1, ref: 0.6, priority: 2 },
  // asking (Aevren's approvals) and the link
  ask:         { files: ['ask_1'], volume: 0.7, pitch: 0, cooldown: 0.6, voices: 1, ref: 0.5, priority: 3 },
  approved:    { files: ['approved_1'], volume: 0.6, pitch: 0, cooldown: 0.4, voices: 1, ref: 0.5, priority: 3 },
  denied:      { files: ['denied_1'], volume: 0.5, pitch: 0, cooldown: 0.4, voices: 1, ref: 0.5, priority: 3 },
  link:        { files: ['link_1'], volume: 0.42, pitch: 0, cooldown: 5, voices: 1, ref: 0.6, priority: 2 },
  // the orb listening and thinking
  listenStart: { files: ['listen_start_1'], volume: 0.55, pitch: 0.02, cooldown: 0.3, voices: 1, ref: 0.6, priority: 3 },
  listenStop:  { files: ['listen_stop_1'], volume: 0.5, pitch: 0.02, cooldown: 0.3, voices: 1, ref: 0.6, priority: 3 },
  hum:         { files: ['hum'], volume: 0.14, loop: true, ref: 0.6, priority: 3 },
  // the colony's creatures (hive.js)
  chitter:     { files: ['chitter_1', 'chitter_2', 'chitter_3', 'chitter_4'], volume: 0.26, pitch: 0.12, cooldown: 0.5, voices: 3, ref: 0.35 },
  step:        { files: ['step_1', 'step_2', 'step_3', 'step_4'], volume: 0.14, pitch: 0.15, cooldown: 0.04, voices: 4, ref: 0.3, priority: 0 },
  buzz:        { files: ['buzz_1', 'buzz_2'], volume: 0.24, pitch: 0.1, cooldown: 0.4, voices: 2, ref: 0.35 },
  emerge:      { files: ['emerge_1', 'emerge_2'], volume: 0.4, pitch: 0.05, cooldown: 0.3, voices: 2, ref: 0.5 },
  dive:        { files: ['dive_1', 'dive_2'], volume: 0.4, pitch: 0.05, cooldown: 0.3, voices: 2, ref: 0.5 },
  pluck:       { files: ['pluck_1', 'pluck_2'], volume: 0.42, pitch: 0.06, cooldown: 0.15, voices: 2, ref: 0.4 },
};

const isPoint = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

export function createSound(options = {}) {
  const sounds = options.sounds || SOUNDS;
  const base = options.base || new URL('../sfx/', import.meta.url).href;
  const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  let ctx = null, master = null, limiter = null, meter = null, meterData = null, woken = false;
  let volume = clamp01(options.volume ?? 0.8), muted = false;
  try { muted = localStorage.getItem(STORE) === 'muted'; } catch (e) { /* storage closed */ }
  const files = new Map();          // file stem -> { bytes, buffer, decoding, failed }
  const voices = [];                // what is sounding now, oldest first
  const loops = new Map();          // name -> loop voice
  const last = new Map(), lastPick = new Map();
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

  const S = {
    get available() { return !!AC; },
    get state() { return !AC ? 'unavailable' : ctx ? ctx.state : 'asleep'; },
    get muted() { return muted; },
    get volume() { return volume; },
  };

  // ---------------------------------------------------------------- waking
  function build() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
      limiter = ctx.createDynamicsCompressor();         // a safety net when many sounds land at once, not a colour
      limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.2;
      master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
      master.connect(limiter); limiter.connect(ctx.destination);
      meter = ctx.createAnalyser(); meter.fftSize = 512; meterData = new Float32Array(meter.fftSize); limiter.connect(meter);
    } catch (e) { ctx = null; master = null; }
    return ctx;
  }
  // Call from a tap or a click. Later calls are harmless.
  S.wake = () => {
    if (!build()) return false;
    woken = true;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (options.preload !== false) S.preload();
    return true;
  };

  // ---------------------------------------------------------------- files
  function entry(file) {
    let e = files.get(file);
    if (!e) {
      e = { bytes: null, buffer: null, decoding: null, failed: false };
      e.bytes = fetch(new URL(`${file}.ogg?v=${VERSION}`, base).href, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      files.set(file, e);
    }
    return e;
  }
  function decode(file) {
    if (!AC) return Promise.resolve(null);
    const e = entry(file);
    if (e.buffer || e.failed) return Promise.resolve(e.buffer);
    if (!ctx) return e.bytes.then(() => null);          // fetched now, decoded once awake
    if (!e.decoding) {
      e.decoding = e.bytes.then((bytes) => {
        if (!bytes) throw new Error('missing');
        return new Promise((resolve, reject) => {       // the callback form too, for older engines
          const p = ctx.decodeAudioData(bytes, resolve, reject);
          if (p && p.then) p.then(resolve, reject);
        });
      }).then((buffer) => { e.buffer = buffer; return buffer; })
        .catch(() => { e.failed = true; e.decoding = null; return null; });
    }
    return e.decoding;
  }
  // Fetch and decode every file of one sound. Resolves to its buffers (null where a file could not be had).
  S.load = (name) => { const s = sounds[name]; return s ? Promise.all(s.files.map(decode)) : Promise.resolve([]); };
  // Everything, a couple of files at a time so the page's own loading comes first.
  let preloading = null;
  S.preload = (names) => {
    if (!ctx) return Promise.resolve(false);
    if (!names && preloading) return preloading;
    const queue = [...new Set((names || Object.keys(sounds)).flatMap((n) => (sounds[n] ? sounds[n].files : [])))];
    const worker = async () => { while (queue.length) await decode(queue.shift()); };
    const done = Promise.all([worker(), worker()]).then(() => true);
    if (!names) preloading = done;
    return done;
  };

  // ---------------------------------------------------------------- the room
  function place(panner, p) {
    if (!panner || !isPoint(p)) return;
    if (panner.positionX) { panner.positionX.value = p.x; panner.positionY.value = p.y; panner.positionZ.value = p.z; }
    else panner.setPosition(p.x, p.y, p.z);
  }
  // Where your head is and which way it faces (THREE.Vector3 or any {x, y, z}). Call once a frame.
  S.listen = (eye, forward, up) => {
    if (!ctx || !isPoint(eye) || !isPoint(forward)) return;
    const l = ctx.listener, u = isPoint(up) ? up : { x: 0, y: 1, z: 0 };
    try {
      if (l.positionX) {
        l.positionX.value = eye.x; l.positionY.value = eye.y; l.positionZ.value = eye.z;
        l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
        l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z;
      } else { l.setPosition(eye.x, eye.y, eye.z); l.setOrientation(forward.x, forward.y, forward.z, u.x, u.y, u.z); }
    } catch (e) { /* a non-finite value: keep the last good one */ }
    for (const v of voices) if (v.follow) place(v.panner, v.follow);   // sounds that move with something
  };

  // ---------------------------------------------------------------- voices
  function retire(v, fade = 0.03) {
    const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1);
    if (loops.get(v.name) === v) loops.delete(v.name);
    if (!v.src) { v.cancelled = true; return; }
    try {
      const t = ctx.currentTime; v.gain.gain.cancelScheduledValues(t); v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + fade); v.src.stop(t + fade + 0.02);
    } catch (e) { /* already stopped */ }
  }
  function room(name, s) {                         // make space for one more voice of this sound, or say there is none
    const same = voices.filter((v) => v.name === name && !v.loop);
    if (same.length >= (s.voices || 2)) retire(same[0]);
    if (voices.length < MAX_VOICES) return true;
    const p = s.priority ?? 1, victim = voices.find((v) => !v.loop && v.priority <= p);
    if (!victim) return false;
    retire(victim); return true;
  }
  function start(v, buffer) {
    const s = v.sound;
    const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = !!v.loop;
    src.playbackRate.value = v.rate;
    const gain = ctx.createGain(); gain.gain.value = v.loop ? 0 : v.level;
    src.connect(gain);
    let panner = null;
    if (v.at) {
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse';
      panner.refDistance = s.ref || 0.5; panner.rolloffFactor = 1; panner.maxDistance = 15;
      place(panner, v.at); gain.connect(panner); panner.connect(master);
    } else gain.connect(master);
    src.addEventListener('ended', () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); try { gain.disconnect(); if (panner) panner.disconnect(); } catch (e) { /* gone */ } });
    Object.assign(v, { src, gain, panner });
    src.start(0, Math.min(Math.max(0, v.offset || 0), Math.max(0, buffer.duration - 0.01)));
    if (v.loop) { const t = ctx.currentTime; gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(v.level, t + v.fade); }
  }
  function pick(name, s) {
    const n = s.files.length; if (n === 1) return s.files[0];
    let i = Math.floor(Math.random() * n);
    if (i === lastPick.get(name)) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;   // never the same twice running
    lastPick.set(name, i); return s.files[i];
  }

  // Play a sound once. position: where in the room (omit for a sound in your head). opts.volume and opts.rate scale
  // it; opts.offset starts that many seconds in (pluck with offset 0.22 is the snap alone); opts.follow: keep
  // following that position object while it plays (something moving). Returns a handle
  // { stop(fade) } or null when it was not played (asleep, muted, cooling down, too many sounds, unknown name).
  S.play = (name, position, opts = {}) => {
    const s = sounds[name];
    if (!s || !ctx || muted || s.loop) return null;
    if (ctx.state === 'suspended' && woken) ctx.resume().catch(() => {});
    const t = now();
    if (t - (last.get(name) ?? -1e9) < (s.cooldown || 0)) return null;
    if (!room(name, s)) return null;
    last.set(name, t);
    const jitter = s.pitch || 0;
    const v = { name, sound: s, at: isPoint(position) ? { x: position.x, y: position.y, z: position.z } : null,
                follow: opts.follow && isPoint(position) ? position : null, priority: s.priority ?? 1, loop: false, offset: opts.offset || 0,
                rate: Math.max(0.25, (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter)),
                level: (s.volume ?? 0.5) * (opts.volume ?? 1) * (1 - Math.random() * 0.12) };
    voices.push(v);
    v.stop = (fade) => retire(v, fade ?? 0.05);
    const file = pick(name, s), e = entry(file);
    if (e.buffer) { try { start(v, e.buffer); } catch (err) { retire(v); return null; } return v; }
    const asked = t;
    decode(file).then((buffer) => {
      if (v.cancelled || !voices.includes(v)) return;
      if (!buffer || now() - asked > LATE || muted) { retire(v); return; }
      try { start(v, buffer); } catch (err) { retire(v); }
    });
    return v;
  };

  // Start a loop (the thinking hum), fading in; calling it again while it runs keeps it (and cancels a fade out).
  // position: where it sounds from; it follows that object as it moves. Returns its handle.
  S.loop = (name, position, opts = {}) => {
    const s = sounds[name];
    if (!s || !ctx || !s.loop) return null;
    if (ctx.state === 'suspended' && woken) ctx.resume().catch(() => {});
    const running = loops.get(name);
    const level = (s.volume ?? 0.2) * (opts.volume ?? 1);
    if (running) {
      if (isPoint(position)) running.follow = position;
      if (running.stopping && running.src) {
        const t = ctx.currentTime, g = running.gain.gain;
        try { running.src.stop(1e9); } catch (e) { /* engines that cannot re-stop keep playing to the old stop */ }
        g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(level, t + (opts.fade ?? 0.6));
        running.stopping = false;
      }
      running.level = level;
      return running;
    }
    const v = { name, sound: s, loop: true, at: isPoint(position) ? { x: position.x, y: position.y, z: position.z } : null,
                follow: isPoint(position) ? position : null, priority: s.priority ?? 3, rate: opts.rate ?? 1, level,
                fade: opts.fade ?? 0.8, stopping: false };
    v.stop = (fade) => S.stopLoop(name, fade);
    loops.set(name, v); voices.push(v);
    decode(s.files[0]).then((buffer) => {
      if (loops.get(name) !== v || v.stopping || !buffer) { if (!buffer) retire(v); return; }
      try { start(v, buffer); } catch (err) { retire(v); }
    });
    return v;
  };
  // Fade a loop out and stop it.
  S.stopLoop = (name, fade = 0.8) => {
    const v = loops.get(name); if (!v || v.stopping) return;
    v.stopping = true;
    if (!v.src) { retire(v); return; }
    try {
      const t = ctx.currentTime, g = v.gain.gain;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + fade);
      v.src.stop(t + fade + 0.05);
    } catch (e) { /* already stopped */ }
    v.src.addEventListener('ended', () => { if (loops.get(name) === v) loops.delete(name); });
  };
  // Stop everything (leaving the room, say).
  S.stopAll = (fade = 0.1) => { for (const v of [...voices]) { if (v.loop) S.stopLoop(v.name, fade); else retire(v, fade); } };

  // ---------------------------------------------------------------- level
  function apply() {
    if (!ctx || !master) return;
    const t = ctx.currentTime, g = master.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(muted ? 0 : volume, t + 0.08);
  }
  S.setVolume = (v) => { volume = clamp01(v); apply(); return volume; };
  S.setMuted = (m) => {
    muted = !!m; apply();
    try { localStorage.setItem(STORE, muted ? 'muted' : 'on'); } catch (e) { /* storage closed */ }
    return muted;
  };
  S.toggleMute = () => S.setMuted(!muted);

  // How loud the orb's sounds are right now (RMS of the output, 0..1).
  S.level = () => {
    if (!meter) return 0;
    meter.getFloatTimeDomainData(meterData); let sum = 0;
    for (let i = 0; i < meterData.length; i++) sum += meterData[i] * meterData[i];
    return Math.sqrt(sum / meterData.length);
  };
  // For checks: what is loaded and sounding.
  S.stats = () => ({ state: S.state, muted, volume, voices: voices.length, loops: [...loops.keys()],
                     loaded: [...files.values()].filter((e) => e.buffer).length, failed: [...files.entries()].filter(([, e]) => e.failed).map(([f]) => f) });
  S.buffer = (file) => (files.get(file) || {}).buffer || null;
  return S;
}
