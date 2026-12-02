// Aevren Orb, build 6.1 (captions that scroll, buttons clear of the bed). The orb is linked to Aevren: you talk to it and it answers from where it floats. What you
// press is made of the same fluid (gel buttons that give under a fingertip), and the fluid itself can leave the
// body: it splashes when poked, pools on the real surfaces of the room and runs off their edges.
// On a desktop it runs as a preview where the pointer stands in for a hand.
import * as THREE from './vendor/three.module.js';
import { createOrb, FORMS, RADIUS } from './src/orb.js?v=6';
import { createBehaviour, newHand } from './src/behaviour.js?v=6';
import { createHive } from './src/hive.js?v=6';
import { createRoom } from './src/room.js?v=6';
import { createGoo, V0 } from './src/goo.js?v=6';
import { createPanel } from './src/soft.js?v=6';
import { createCaption } from './src/cards.js?v=61';
import { createLink } from './src/link.js?v=61';

const statusEl = document.getElementById('status');
const linkEl = document.getElementById('link');
const enterBtn = document.getElementById('enter');
const voiceBtn = document.getElementById('voice');
const uiEl = document.getElementById('ui');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const PREVIEW_BG = new THREE.Color(0x050705);
scene.background = PREVIEW_BG;
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.02, 30);
camera.position.set(0, 1.5, 0.55);
camera.lookAt(0, 1.1, -0.8);

const { mesh, uniforms } = createOrb();
scene.add(mesh);
const orb = createBehaviour(uniforms);
const hands = [newHand(), newHand()], NO_HANDS = [];
const hive = createHive(scene);
const room = createRoom();
const goo = createGoo(scene, uniforms);
const caption = createCaption(scene);
const formNames = Object.keys(FORMS);

// A thin frame drawn on each real screen the headset knows about: it glows while Aevren is at that screen.
const screenFrames = new THREE.Group(); scene.add(screenFrames);
let framedStamp = null;
function frameScreens() {
  if (framedStamp === room.stamp) return; framedStamp = room.stamp;
  while (screenFrames.children.length) { const c = screenFrames.children.pop(); c.geometry.dispose(); c.material.dispose(); }
  for (const sc of room.screens) {
    const up = new THREE.Vector3(0, 1, 0), pts = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(sc.center.clone().addScaledVector(sc.right, a * sc.w / 2).addScaledVector(up, b * sc.h / 2));
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x4dffc3, transparent: true, opacity: 0 }));
    line.userData.screen = sc; screenFrames.add(line);
  }
}
const PREVIEW_ROAM = new URLSearchParams(location.search).has('roam');
const PREVIEW_FLOOR = 0.93;                     // in the preview the floor is raised so the units sit under the orb in view
room.setPreview(PREVIEW_FLOOR); hive.floorY = PREVIEW_FLOOR; hive.settle(room, 0, -0.75);
// In the flat preview the stand-in furniture is drawn as faint outlines, so a pool on the bed reads as lying on something.
const previewRoom = new THREE.Group(); scene.add(previewRoom);
for (const o of room.obstacles) {
  const h = o.top - room.floorY, box = new THREE.BoxGeometry(o.maxX - o.minX, h, o.maxZ - o.minZ);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x2c5a44, transparent: true, opacity: 0.6 }));
  edges.position.set((o.minX + o.maxX) / 2, room.floorY + h / 2, (o.minZ + o.maxZ) / 2); previewRoom.add(edges); box.dispose();
}

// ---------- the link to Aevren, and the words it shows
const asks = [];                                // tool requests waiting for a yes or a no, oldest first
let link = null;                                // set just below; its handlers can run before it is
function mood() { if (link && link.available) orb.setMood(asks.length ? 'alert' : link.phase === 'thinking' ? 'focused' : 'calm'); }
function linkLine() {
  const on = link.available && link.connected;
  linkEl.textContent = !link.available ? link.reason : on ? `Linked to ${link.agent}. Press Talk and speak; it stops listening when you do.` : 'Reaching Aevren…';
  linkEl.classList.toggle('on', on); linkEl.classList.toggle('dim', !on);
}
link = createLink({
  phase(p) { orb.setState(p === 'arming' || p === 'listening' ? 'listening' : p === 'thinking' ? 'thinking' : p === 'speaking' ? 'speaking' : 'idle'); mood(); },
  heard(text) { if (text.trim()) caption.say('you', text); },
  reply(text) { if (text.trim()) caption.say('aevren', text); },
  note(text) { caption.say('note', text); },
  ask(request) { if (request && request.approval_id && !asks.some((a) => a.approval_id === request.approval_id)) { asks.push(request); showAsk(); mood(); } },
  answered(result) { const i = asks.findIndex((a) => a.approval_id === result.approval_id); if (i >= 0) { asks.splice(i, 1); showAsk(); mood(); } },
  link(on) { if (!on) { asks.length = 0; showAsk(); mood(); } linkLine(); },   // a card that cannot be answered is worse than none: Aevren sends what is still waiting when the link returns
});
linkLine();
if (!link.available) { voiceBtn.disabled = true; voiceBtn.textContent = 'Voice needs the link'; }
voiceBtn.addEventListener('click', async () => {
  voiceBtn.disabled = true; const result = await link.prime();
  voiceBtn.textContent = result === 'granted' ? 'Voice is on' : result === 'denied' ? 'Microphone blocked for this page' : 'No microphone found';
  voiceBtn.disabled = result === 'granted';
});
// Aevren's real colony replaces the stand-ins, and keeps up with it.
if (link.available) {
  const pull = () => link.colony().then((list) => { if (list) hive.syncColony(list, orb.pos); });
  pull(); setInterval(pull, 30000);
}

// ---------- what you press: a dock of gel buttons, and the card that asks before Aevren acts
let pooling = null, dockJump = true, askJump = false, shownAsk = null, now = 0;
function talk() {
  if (!link.available) { caption.say('note', link.reason); return; }
  const p = link.phase;
  if (p === 'listening') link.finish();                                   // SEND: that was all
  else if (p === 'speaking') link.hush();
  else if (p === 'arming') link.cancel();                                 // pressed again before it was listening: never mind
  else if (p === 'idle') link.talk();
  else if (p !== 'thinking') caption.say('note', 'Still reaching Aevren.');
}
const _spot = new THREE.Vector3();
function poolSpot() {                            // the nearest table or bed top within reach, else the floor a little ahead
  let best = null, bestD = 2.5;
  for (const o of room.known ? room.perches() : []) {
    const d = Math.hypot(THREE.MathUtils.clamp(_eye.x, o.minX, o.maxX) - _eye.x, THREE.MathUtils.clamp(_eye.z, o.minZ, o.maxZ) - _eye.z);
    if (d < bestD) { best = o; bestD = d; }
  }
  if (best) {                                    // the part of it nearest you, in from the edge where there is room
    const ix = Math.min(0.2, (best.maxX - best.minX) / 2 - 0.02), iz = Math.min(0.2, (best.maxZ - best.minZ) / 2 - 0.02);
    return _spot.set(THREE.MathUtils.clamp(_eye.x, best.minX + ix, best.maxX - ix), best.top + 0.26, THREE.MathUtils.clamp(_eye.z, best.minZ + iz, best.maxZ - iz));
  }
  _spot.copy(_eye).addScaledVector(_flat.copy(_fwd).setY(0).normalize(), 0.7);
  if (room.known) { const free = room.nearestFree(_spot.x, _spot.z, 0.2); _spot.x = free.x; _spot.z = free.z; }
  return _spot.setY((room.known ? room.floorY : hive.floorY) + 0.26);
}
function pool() {
  if (pooling) { pooling = null; orb.goTo('you'); return; }               // on its way there: called back
  if (goo.mode === 'pouring' || goo.mode === 'pooled') { goo.gather(); return; }
  if (goo.mode !== 'whole') return;                                       // already coming back up
  if (!renderer.xr.isPresenting && !PREVIEW_ROAM) { goo.melt(orb.pos, room); return; }   // the flat preview: where it is
  orb.goTo('spot', poolSpot().clone(), 600); orb.arrived = false; pooling = { until: now + 25, settled: 0 };
}
function nextShape() {                           // through the shapes, then back to choosing its own
  const i = formNames.indexOf(orb.form);
  if (!orb.free && i === formNames.length - 1) orb.setForm('free'); else orb.setForm(formNames[(i + 1) % formNames.length]);
}
const dock = createPanel(scene, uniforms.uRim, {
  buttons: [{ id: 'talk', label: 'TALK' }, { id: 'pool', label: 'POOL' }, { id: 'shape', label: 'SHAPE' }, { id: 'come', label: 'COME' }],
  onPress(id) {
    if (id === 'talk') talk();
    else if (id === 'pool') pool();
    else if (id === 'shape') nextShape();
    else if (id === 'come') { if (goo.mode !== 'whole') goo.gather(); pooling = null; orb.goTo('you'); dockJump = true; }
  },
});
const ask = createPanel(scene, uniforms.uRim, {
  card: true,
  buttons: [{ id: 'deny', label: 'DENY', ink: 0xffb347, radius: 0.03 }, { id: 'approve', label: 'APPROVE', small: 'HOLD', hold: 0.9, radius: 0.034 }],
  onPress(id) {
    const request = asks.shift(); if (!request) return;
    const sent = link.decide(request.approval_id, id === 'approve');      // true or false, never remembered for next time
    caption.say('note', !sent ? 'The link to Aevren dropped. Nothing was sent.' : id === 'approve' ? 'Approved.' : 'Denied.', 4);
    showAsk(); mood();
  },
});
const SECRET = /token|key|secret|pass|auth|credential/i;
function words(name) { const t = String(name || 'something').replace(/[_.]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); }
function showAsk() {
  const request = asks[0];
  if (!request) { shownAsk = null; ask.hide(); dock.show(); return; }
  const lines = [{ text: `${link.agent} asks to` + (asks.length > 1 ? `   (${asks.length - 1} more waiting)` : ''), size: 28, colour: 'rgba(190, 225, 210, 0.8)' },
    { text: words(request.tool), size: 46, weight: 700 }];
  const args = request.arguments && typeof request.arguments === 'object' ? Object.entries(request.arguments) : [];
  let shown = 0;
  for (const [key, value] of args) {
    if (shown >= 3 || SECRET.test(key) || value === null || value === undefined) continue;
    let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (text.length > 40) text = text.slice(0, 38) + '…';
    lines.push({ text: `${words(key).toLowerCase()}: ${text}`, size: 27, colour: '#bfead8' }); shown++;
  }
  const hidden = args.length - shown, risk = request.risk ? `Risk: ${words(request.risk).toLowerCase()}` : '';
  if (risk || hidden > 0) lines.push({ text: [risk, hidden > 0 ? `${hidden} more not shown` : ''].filter(Boolean).join('   ·   '), size: 25, colour: '#ffcf8a' });
  ask.setCard(lines); dock.hide();
  if (shownAsk !== request.approval_id) {        // a new request: the buttons go dead for a moment and must be let go of first,
    shownAsk = request.approval_id; ask.hide(); ask.show(); askJump = true;   // so the press that answered the last one cannot answer this one
  }
}
dock.show();

window.AEVREN_ORB = orb; window.AEVREN_HIVE = hive; window.AEVREN_ROOM = room; window.AEVREN_GOO = goo;   // so a console, or Aevren later, can drive them
window.AEVREN_LINK = link; window.AEVREN_DOCK = dock; window.AEVREN_ASK = ask; window.AEVREN_CAPTION = caption; window.AEVREN_HANDS = hands;

// ---------- preview: the pointer is a fingertip on a plane through the orb
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.7),
  deckPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(0.93 + 0.11));
function pointer(event, pinch) {
  if (renderer.xr.isPresenting) return;
  ndc.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const h = hands[0];
  h.seen = !!ray.ray.intersectPlane(plane, h.tip);
  if (h.seen && h.tip.y < PREVIEW_FLOOR + 0.3) h.seen = !!ray.ray.intersectPlane(deckPlane, h.tip);   // low: reach down to the units
  h.palm.copy(h.tip); h.normal.set(0, 0, 1); h.pinchAt.copy(h.tip);
  if (pinch !== undefined) h.pinch = pinch;
}
window.addEventListener('pointermove', (e) => pointer(e));
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting) return;
  pointer(e);                                                             // aim first, then see what is under the pointer
  const onDock = dock.pointer(ray.ray, true), onAsk = ask.pointer(ray.ray, true);
  if (!onDock && !onAsk) pointer(e, true);                                // on a gel button it is a press, not a pinch at the orb
});
window.addEventListener('pointerup', (e) => { dock.pointer(ray.ray, false); ask.pointer(ray.ray, false); pointer(e, false); });
for (const b of document.querySelectorAll('[data-state]')) b.addEventListener('click', () => orb.setState(b.dataset.state));
document.querySelector('[data-mood]').addEventListener('click', () => orb.nextMood());
document.querySelector('[data-form="next"]').addEventListener('click', () => orb.setForm(formNames[(formNames.indexOf(orb.form) + 1) % formNames.length]));
document.querySelector('[data-form="free"]').addEventListener('click', () => orb.setForm('free'));
window.addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- headset hands
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3();
function joint(frame, hand, name, space, out) {
  const j = hand.get(name); if (!j) return false;
  const pose = frame.getJointPose(j, space); if (!pose) return false;
  out.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z); return true;
}
function readHand(frame, source, space, h) {
  const hand = source.hand;
  const ok = joint(frame, hand, 'wrist', space, _v) && joint(frame, hand, 'index-finger-metacarpal', space, _w) &&
             joint(frame, hand, 'pinky-finger-metacarpal', space, _x) && joint(frame, hand, 'middle-finger-phalanx-proximal', space, h.palm) &&
             joint(frame, hand, 'index-finger-tip', space, h.tip);
  h.seen = ok; if (!ok) return;
  h.palm.add(_v).multiplyScalar(0.5);                                   // the middle of the palm
  // Palm normal from the wrist and the two outer knuckles; the two hands wind opposite ways.
  h.normal.subVectors(_w, _v).cross(_x.sub(_v)).normalize();
  if (source.handedness === 'left') h.normal.negate();
  h.pinch = joint(frame, hand, 'thumb-tip', space, _v) && _v.distanceTo(h.tip) < 0.022;
  if (h.pinch) h.pinchAt.addVectors(_v, h.tip).multiplyScalar(0.5);
}

let placed = false, demoAt = 0;
const own = { dwell: 0, decided: false, until: 0 };                     // pooling it does on its own
const _eye = new THREE.Vector3(), _fwd = new THREE.Vector3(0, 0, -1), _flat = new THREE.Vector3();
async function enterXR() {
  enterBtn.disabled = true;
  try {
    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['hand-tracking', 'plane-detection', 'mesh-detection', 'anchors', 'depth-sensing'],
      // The headset's own depth camera: with it, your hands, your body and the furniture hide what is behind them.
      depthSensing: { usagePreference: ['gpu-optimized'], dataFormatPreference: ['unsigned-short', 'float32', 'luminance-alpha'] },
    });
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(session);
    scene.background = null; uiEl.classList.add('hidden'); previewRoom.visible = false; placed = false;
    hive.floorY = 0;                                                    // the real floor
    room.known = false; room.outline = null; room.obstacles = []; room.screens = []; room.stamp = ''; room.firstSeen = 0; room.asked = false;
    goo.reset(); pooling = null; dockJump = true; askJump = true; own.until = 0; own.dwell = 0;
    for (const h of hands) h.seen = false;
    if (!link.available) caption.say('note', `${link.reason} Talking is off here.`, 9);
    session.addEventListener('end', () => {
      scene.background = PREVIEW_BG; uiEl.classList.remove('hidden'); enterBtn.disabled = false;
      goo.reset(); pooling = null; dockJump = true; askJump = true; own.until = 0;
    });
  } catch (err) {
    statusEl.textContent = `Could not start mixed reality: ${err.message}`; enterBtn.disabled = false;
  }
}
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-ar').then((ok) => {
    if (ok) { enterBtn.disabled = false; statusEl.textContent = 'Headset ready. Inside, press the gel buttons with a fingertip: Talk, Pool, Shape, Come. Poke the orb and it splashes. Offer an open palm and it settles on it.'; }
  }).catch(() => {});
}
enterBtn.addEventListener('click', () => { if (link.available) link.wake(); enterXR(); });   // sound has to be woken by the tap itself

// ---------- loop
const UP = new THREE.Vector3(0, 1, 0);
let pokes = 0, wasMode = 'whole', lastTime = null;
const _dir = new THREE.Vector3(), _from = new THREE.Vector3(), _vel = new THREE.Vector3(), _aim = new THREE.Vector3();
const lowest = (x, z) => (room.known ? room.heightOver(x, z, 0.12) + 0.15 : -1e9);     // well clear of a desk or a bed (a bed's box sits under the real mattress)
const dockAt = { ahead: 0.42, below: 0.22, jump: false, lowest }, askAt = { ahead: 0.40, below: 0.30, jump: false, lowest };
function splash() {                                                     // poked: a few blobs fly off the far side
  if (goo.orbVol < 0.5 * V0) return;                                    // it keeps at least half of itself
  _dir.subVectors(orb.pos, orb.pokeFrom); if (_dir.lengthSq() < 1e-8) _dir.set(0, 0, -1); _dir.normalize();
  for (let i = 0; i < 3; i++) {
    const vol = 0.012 * V0;
    _vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.7).addScaledVector(_dir, 0.55); _vel.y = Math.abs(_vel.y) * 0.6 + 0.75;
    _from.copy(orb.pos).addScaledVector(_dir, RADIUS * 0.8 * goo.scale).addScaledVector(_vel, 0.03);
    goo.spit(_from, _vel, vol, 16 + Math.random() * 12); goo.orbVol -= vol;
  }
}
renderer.setAnimationLoop((time, frame) => {
  const dt = lastTime === null ? 0 : Math.min(Math.max((time - lastTime) / 1000, 0), 0.1); lastTime = time; now += dt;
  const xr = renderer.xr.isPresenting;
  let located = !xr;                                                    // is it known where your head is this frame?
  if (frame && xr) {
    const space = renderer.xr.getReferenceSpace();
    hands[0].seen = hands[1].seen = false;
    let i = 0;
    for (const source of frame.session.inputSources) if (source.hand && i < 2) readHand(frame, source, space, hands[i++]);
    const pose = frame.getViewerPose(space);
    if (pose) {
      const m = pose.transform.matrix; located = true;
      _eye.set(m[12], m[13], m[14]); _fwd.set(-m[8], -m[9], -m[10]);
      if (!placed) {                                                    // appear in front of wherever you are looking
        orb.placeInFrontOf(_eye, _fwd); placed = true;
        hive.settle(room, orb.home.x, orb.home.z - 0.25);               // the units start on free floor under the orb
      }
    }
    room.sync(frame, space, frame.session, orb.time);
    // Without the link, both hands pinched at once steps through its states so they can be seen.
    if (!link.available && hands[0].seen && hands[1].seen && hands[0].pinch && hands[1].pinch && orb.time - demoAt > 1.2) {
      demoAt = orb.time;
      orb.setState({ idle: 'listening', listening: 'thinking', thinking: 'speaking', speaking: 'idle' }[orb.state]);
    }
  } else if (!xr) { _eye.copy(camera.position); camera.getWorldDirection(_fwd); }
  const facing = (xr ? renderer.xr.getCamera() : camera).quaternion;
  hive.update(hands, orb.pos, _eye, dt, facing, room);                  // first, so a hand carrying a creature is known to be busy

  // ---- the things you press. In the room they sit under the orb, within reach; the card that asks sits lower, so
  // it does not cover the orb. On the flat page they stand to one side, clear of the orb and of the page's own buttons.
  if (located) {
    if (xr) { _aim.copy(_fwd); dockAt.ahead = 0.42; dockAt.below = 0.22; askAt.ahead = 0.40; askAt.below = 0.30; }
    else { _aim.copy(_fwd).applyAxisAngle(UP, 0.38); dockAt.ahead = 0.85; dockAt.below = 0.26; askAt.ahead = 0.85; askAt.below = 0.34; }
    dockAt.jump = dockJump; askAt.jump = askJump; dockJump = askJump = false;
    dock.follow(_eye, _aim, dt, dockAt); ask.follow(_eye, _aim, dt, askAt);
  }
  const phase = link.phase;
  dock.label('talk', !link.available ? 'NO LINK' : phase === 'listening' ? 'SEND' : phase === 'speaking' ? 'HUSH' : phase === 'arming' || phase === 'thinking' ? '...' : 'TALK');
  dock.enable('talk', link.available);
  dock.label('pool', goo.mode === 'whole' && !pooling ? 'POOL' : 'GATHER');
  dock.label('shape', 'SHAPE', orb.free ? '' : orb.form.toUpperCase());
  dock.update(hands, dt); ask.update(hands, dt);

  // ---- the fluid outside the body
  const roaming = xr || PREVIEW_ROAM, idle = orb.state === 'idle';
  if (orb.pokes !== pokes) { pokes = orb.pokes; splash(); }
  if (pooling) {
    if (orb.place !== 'spot' || now > pooling.until) pooling = null;    // it was called away, or could not get there
    else if (orb.arrived) {                                             // there: wait for the body itself to settle, then pour
      pooling.settled += dt;
      const off = Math.hypot(orb.pos.x - orb.home.x, orb.pos.z - orb.home.z);
      if ((off < 0.05 && orb.vel.length() < 0.2) || pooling.settled > 2.5) { if (!goo.melt(orb.pos, room)) orb.goTo('you'); pooling = null; }
    }
  }
  if (roaming && orb.place === 'perch' && orb.arrived && idle && goo.mode === 'whole' && orb.free && !pooling) {   // on its own, now and then
    own.dwell += dt;
    if (own.dwell > 5 && !own.decided) {
      own.decided = true;
      if (Math.random() < 0.4 && goo.melt(orb.pos, room)) {
        own.until = now + 18 + Math.random() * 17;
        orb.placeUntil = Math.max(orb.placeUntil, orb.time + (own.until - now) + 6);   // it stays until it has gathered itself again
      }
    }
  } else if (goo.mode === 'whole') { own.dwell = 0; own.decided = false; }
  if (own.until && goo.mode === 'pooled' && now > own.until) { goo.gather(); own.until = 0; }
  if (goo.woke || (!idle && (goo.mode === 'pooled' || goo.mode === 'pouring'))) { goo.gather(); own.until = 0; }   // touched, or spoken to: it comes back up
  goo.update(dt, { hands, orbPos: orb.pos, room, voice: link.level });
  if (goo.mode === 'whole' && wasMode !== 'whole') { orb.goTo('you'); own.until = 0; }
  wasMode = goo.mode;
  mesh.scale.setScalar(Math.max(goo.scale, 0.001)); mesh.visible = goo.scale > 0.1;

  // ---- the body. While any of it lies in a pool it stays above that pool; when almost none is left there is nothing to touch.
  orb.update(goo.scale < 0.15 ? NO_HANDS : hands, dt, room, roaming && goo.mode === 'whole' ? _eye : null, _fwd);
  const level = link.sample(); orb.voice = phase === 'speaking' ? level : 0;
  link.place(orb.pos, _eye, _fwd);
  if (phase === 'speaking' && caption.lines.length) caption.until = Math.max(caption.until, caption.time + 2);   // the words stay up while it speaks them
  caption.update(dt, orb.pos, facing, goo.scale, phase === 'speaking' ? link.speech : null);

  frameScreens();
  for (const line of screenFrames.children) {
    const here = orb.place === 'screen' && orb.visiting === line.userData.screen && orb.arrived;
    line.material.opacity += ((here ? 0.55 + 0.35 * Math.sin(orb.time * 3) : 0.07) - line.material.opacity) * Math.min(1, dt * 4);
    line.material.color.copy(uniforms.uRim.value);
  }
  mesh.position.copy(orb.pos);
  renderer.render(scene, camera);
});
