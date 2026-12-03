// Aevren Orb, build 8. The orb is linked to Aevren: you talk to it and it answers from where it floats. What you
// press is made of the same fluid (gel buttons that give under a fingertip), and the fluid itself can leave the
// body: it splashes when poked, pools on the real surfaces of the room and runs off their edges.
// Build 8: the buttons live on a menu of the orb's own goo (src/menu.js). Press the middle of your left palm with your
// right thumb and a piece of the orb flies over and spreads into a sheet in front of you, holding the controls,
// Aevren's questions, the whole last exchange and the room's lights; press again and it goes home. (Build 7 wore them
// on a wrist bracer.) On a desktop it runs as a preview where the pointer stands in for a hand.
import * as THREE from './vendor/three.module.js';
import { createOrb, FORMS, RADIUS, TINT } from './src/orb.js?v=10';
import { createBehaviour, newHand } from './src/behaviour.js?v=10';
import { createHive } from './src/hive.js?v=10';
import { createRoom } from './src/room.js?v=10';
import { createGoo, V0 } from './src/goo.js?v=10';
import { createCaption } from './src/cards.js?v=10';
import { createLink } from './src/link.js?v=10';
import { createMenu } from './src/menu.js?v=10';      // build 8: the palm-press menu
import { installPages, words } from './src/wrist-pages.js?v=10';
import { createLights } from './src/lights.js?v=10';
import { createGround } from './src/ground.js?v=10';
import { SOFT } from './src/soft.js?v=10';
import { createSound } from './src/sound.js?v=10';      // build 7: public domain sounds, placed in the room
import { createQuest } from './src/quest.js?v=10';      // build 7: the headset as a place in Aevren's colony
import { createWindows } from './src/windows.js?v=10';  // build 9: Aevren's windows, sheets of the orb's goo
import { createEyes } from './src/eyes.js?v=10';        // build 9: the headset camera test, only when pressed for
import { createSculpt } from './src/sculpt.js?v=10';    // build 9: shapes Aevren makes out of the orb's goo
import { createGodsEye } from './src/godseye.js?v=10';  // build 10: God's Eye in 3D, a globe of the orb's goo
import { createWeather } from './src/weather.js?v=10';  // build 10: the weather, a goo diorama on the desk that can fill the room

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
hive.rim = uniforms.uRim.value;                 // build 7: the screens' rings and the pluck's goo share the orb's mood colour
const room = createRoom();
const goo = createGoo(scene, uniforms);
const caption = createCaption(scene);
const sound = createSound();                    // silent until the first tap or click wakes it
goo.onSound = hive.onSound = (name, at, k) => sound.play(name, at, typeof k === 'number' ? { volume: k } : k || {});
SOFT.sound = (name, at) => sound.play(name, at);         // every gel button, on the menu or anywhere else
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
const headsetHandlers = [];                     // build 9: windows and sculptures each take the messages Aevren sends for the headset
let link = null;                                // set just below; its handlers can run before it is
function mood() { if (link && link.available) orb.setMood(asks.length ? 'alert' : link.phase === 'thinking' ? 'focused' : 'calm'); }
function linkLine() {
  const on = link.available && link.connected;
  linkEl.textContent = !link.available ? link.reason : on ? `Linked to ${link.agent}. Press Talk and speak; it stops listening when you do.` : 'Reaching Aevren…';
  linkEl.classList.toggle('on', on); linkEl.classList.toggle('dim', !on);
}
let soundPhase = 'off';
function phaseSound(p) {                         // the microphone opening and closing, and a hum while it thinks
  if (p === 'listening' && soundPhase !== 'listening') sound.play('listenStart', orb.pos);
  else if (soundPhase === 'listening' && p !== 'listening') sound.play('listenStop', orb.pos);
  if (p === 'thinking') sound.loop('hum', orb.pos); else sound.stopLoop('hum');
  soundPhase = p;
}
const menuAt = () => (menu && menu.at()) || orb.pos;
link = createLink({
  phase(p) { orb.setState(p === 'arming' || p === 'listening' ? 'listening' : p === 'thinking' ? 'thinking' : p === 'speaking' ? 'speaking' : 'idle'); mood(); phaseSound(p); },
  heard(text) { if (text.trim()) caption.say('you', text); },
  reply(text) { if (text.trim()) caption.say('aevren', text); },
  note(text) { caption.say('note', text); },
  ask(request) {
    if (!request || !request.approval_id || asks.some((a) => a.approval_id === request.approval_id)) return;
    asks.push(request); showAsk(); mood(); sound.play('ask', menuAt());
    caption.say('note', asks.length === 1 ? `${link.agent} asks to ${words(request.tool).toLowerCase()}. The question is in front of you.`   // build 8: the menu opens with it
      : `${link.agent} has ${asks.length} questions waiting. They are in front of you, oldest first.`, 8);
  },
  answered(result) { const i = asks.findIndex((a) => a.approval_id === result.approval_id); if (i >= 0) { asks.splice(i, 1); showAsk(); mood(); } },
  link(on) { if (!on) { asks.length = 0; showAsk(); mood(); } else sound.play('link', orb.pos); linkLine(); },
  headset(m) { for (const h of headsetHandlers) h(m); },                  // build 9: { type: 'headset_window' | 'headset_sculpt', ... }   // a card that cannot be answered is worse than none: Aevren sends what is still waiting when the link returns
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

// ---------- what you press: the menu (build 8). Build 6's floating dock sank into the bed and build 7's wrist bracer
// sank into the arm; the same gel buttons now sit on a sheet of goo that a palm press calls in front of you.
let pooling = null, now = 0;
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
function come() { if (goo.mode !== 'whole') goo.gather(); pooling = null; orb.goTo('you'); }
// The menu: the left palm is pressed to call it, or the right with ?hand=right. In the flat preview it floats at the
// top right of the view, and the Menu button (or the M key) puts it away and calls it back.
const PALM_SIDE = new URLSearchParams(location.search).get('hand') === 'right' ? 'right' : 'left';
const menu = createMenu(scene, uniforms.uRim, { side: PALM_SIDE });
menu.preview = { camera, at: [0.2, 0.1, -0.72] };
const lights = createLights(link);
// build 10: GLOBE opens or closes God's Eye; WEATHER goes desk, then the whole room, then off
const globeAction = () => { sound.wake(); godsEye.toggle(); };
const weatherAction = () => { sound.wake(); weather.wake(); if (!weather.open) weather.diorama(true); else if (!weather.isImmersive) weather.immersive(true); else weather.diorama(false); };
installPages(menu, { link, caption, lights, orb, hive, room, actions: { talk, pool, shape: nextShape, come, camera: () => eyes.test(), globe: globeAction, weather: weatherAction }, answer });
const dock = menu.panel('controls'), ask = menu.panel('ask');              // the names build 6 gave them (console, checks)
menu.setOpen(true, { instant: true });                                      // the preview starts with it open
const ground = createGround(scene, uniforms.uRim);
// Aevren's windows (build 9): words, a list, a picture, a status card or a video, each on a sheet of the orb's goo that
// flies out of it; and the camera test, which reports in one of them.
const windows = createWindows(scene, uniforms.uRim, { preview: { camera } });
windows.on.sound = (name, at) => sound.play(name, at);
const eyes = createEyes({ windows, caption, presenting: () => renderer.xr.isPresenting });
headsetHandlers.push((m) => { if (m.type === 'headset_window') windows.handle(m); });
document.querySelector('[data-camera]').addEventListener('click', () => { sound.wake(); eyes.test(); });
// Sculptures (build 9): Aevren shapes the goo into things; a drop leaves the orb for each and grows into it where it lands.
const sculpt = createSculpt(scene, uniforms.uRim);
sculpt.preview = { camera, at: [-0.36, 0.14, -1.28] };                   // in the flat preview, 'front' is left of the orb
sculpt.on.sound = (name, at) => sound.play(name, at);
headsetHandlers.push((m) => { if (m.type === 'headset_sculpt') sculpt.handle(m); });
// The weather (build 10): a piece of the orb lands on the nearest table and grows into a little stage with the real local
// weather over it; pinch the stage (or press "weather room", or shift-click "weather") and the weather fills the room.
// Display only: it reads /api/home/overview and never touches a real light.
const weather = createWeather(scene, uniforms.uRim, link, { preview: { camera }, sound });
weather.on.sound = (name, at) => sound.play(name, at);
headsetHandlers.push((m) => { if (m.type === 'headset_weather') weather.handle(m); });
// Answering Aevren (the ASK page): approve was held, or deny was pressed. true or false, never remembered for next time.
function answer(approve) {
  const request = asks.shift(); if (!request) return;
  const sent = link.decide(request.approval_id, approve === true);
  if (sent) sound.play(approve ? 'approved' : 'denied', menuAt());
  caption.say('note', !sent ? 'The link to Aevren dropped. Nothing was sent.' : approve ? 'Approved.' : 'Denied.', 4);
  showAsk(); mood();
}
function showAsk() { menu.ask(asks[0] || null, Math.max(0, asks.length - 1)); }
menu.on.gesture = (at) => sound.play('bead', at);                           // the palm press itself
menu.on.sound = (name, at) => sound.play(name, at);                         // the drop leaving the orb, spreading, gathering, home
// The headset as a place in the colony: it reports in while mixed reality runs; a creature plucked out of a screen
// really leaves that screen, and one put into a screen goes there (hive.onPluck / onRelease, wired with the life work).
const quest = createQuest((path, body, keepalive) => link.postCulture(body, keepalive));
hive.onPluck = ({ screen, u, v }) => quest.pluck({ screen, u, v });     // null when the Core says no (or no headset): a local one comes out
hive.onRelease = ({ screen, uid }) => quest.release({ screen, uid });
window.addEventListener('pagehide', () => quest.stop());
// God's Eye in 3D (build 10): a drop of the orb becomes a globe in the air, with Aevren's awareness on screens beside it.
const godsEye = createGodsEye(scene, uniforms.uRim, link, { note: (text) => caption.say('note', text, 5), said: (text) => caption.say('you', text) });
godsEye.preview = { camera };
godsEye.on.sound = (name, at) => sound.play(name, at);
headsetHandlers.push((m) => { if (m && m.type === 'headset_globe') godsEye.handle(m); });

window.AEVREN_ORB = orb; window.AEVREN_HIVE = hive; window.AEVREN_ROOM = room; window.AEVREN_GOO = goo;   // so a console, or Aevren later, can drive them
window.AEVREN_LINK = link; window.AEVREN_DOCK = dock; window.AEVREN_ASK = ask; window.AEVREN_CAPTION = caption; window.AEVREN_HANDS = hands;
window.AEVREN_SCULPT = sculpt;
window.AEVREN_SOUND = sound; window.AEVREN_QUEST = quest; window.AEVREN_MENU = menu; window.AEVREN_WRIST = menu; window.AEVREN_LIGHTS = lights; window.AEVREN_GROUND = ground; window.AEVREN_TINT = TINT;
window.AEVREN_WINDOWS = windows; window.AEVREN_EYES = eyes;
window.AEVREN_GODSEYE = godsEye;
window.AEVREN_WEATHER = weather;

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
window.addEventListener('pointermove', (e) => { pointer(e); if (!renderer.xr.isPresenting) godsEye.pointer(ray.ray); });
renderer.domElement.addEventListener('pointerdown', (e) => {
  sound.wake();                                                           // the preview's first click wakes the sound
  if (renderer.xr.isPresenting) return;
  pointer(e);                                                             // aim first, then see what is under the pointer
  if (!windows.pointer(ray.ray, true) && !weather.pointer(ray.ray, true) && !menu.pointer(ray.ray, true) && !godsEye.pointer(ray.ray, true)) pointer(e, true);   // on a window, the weather's stage, the menu or the globe it is a press, not a pinch at the orb
});
window.addEventListener('pointerup', (e) => { windows.pointer(ray.ray, false); menu.pointer(ray.ray, false); godsEye.pointer(ray.ray, false); pointer(e, false); });
document.querySelector('[data-menu]').addEventListener('click', () => { sound.wake(); menu.tap(); });
document.querySelector('[data-sculpt]').addEventListener('click', () => { sound.wake(); sculpt.demo(); });   // build 9: the three to start with, in turn
document.querySelector('[data-globe]').addEventListener('click', () => { sound.wake(); godsEye.toggle(); if (godsEye.wanted) menu.setOpen(false); });   // build 10, the preview: the globe takes the stage
for (const b of document.querySelectorAll('[data-weather]')) b.addEventListener('click', (e) => {   // build 10: weather (shift: the room), weather room
  sound.wake(); weather.wake();
  if (b.dataset.weather === 'room' || e.shiftKey) weather.immersive(!weather.isImmersive); else weather.toggle();
});
window.addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !e.repeat && !renderer.xr.isPresenting) menu.tap(); });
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
const _k1 = new THREE.Vector3(), _k2 = new THREE.Vector3();
function readHand(frame, source, space, h) {
  const hand = source.hand;
  const ok = joint(frame, hand, 'wrist', space, _v) && joint(frame, hand, 'index-finger-metacarpal', space, _w) &&
             joint(frame, hand, 'pinky-finger-metacarpal', space, _x) && joint(frame, hand, 'middle-finger-phalanx-proximal', space, h.palm) &&
             joint(frame, hand, 'index-finger-tip', space, h.tip);
  h.seen = ok; h.side = source.handedness || ''; if (!ok) return;
  // build 7, for the wrist bracer: the wrist joint, toward the fingers, toward the thumb (across the knuckles)
  h.wrist.copy(_v); h.toward.subVectors(h.palm, _v).normalize();
  if (joint(frame, hand, 'index-finger-phalanx-proximal', space, _k1) && joint(frame, hand, 'pinky-finger-phalanx-proximal', space, _k2)) h.thumb.subVectors(_k1, _k2).normalize();
  else h.thumb.subVectors(_w, _x).normalize();
  h.palm.add(_v).multiplyScalar(0.5);                                   // the middle of the palm
  // Palm normal from the wrist and the two outer knuckles; the two hands wind opposite ways.
  h.normal.subVectors(_w, _v).cross(_x.sub(_v)).normalize();
  if (source.handedness === 'left') h.normal.negate();
  h.back.copy(h.normal).negate();                                       // build 7: the back of the hand, the way a watch face looks
  h.thumbSeen = joint(frame, hand, 'thumb-tip', space, h.thumbTip);       // build 8: it presses the other palm for the menu
  h.pinch = h.thumbSeen && h.thumbTip.distanceTo(h.tip) < 0.022;
  if (h.pinch) h.pinchAt.addVectors(h.thumbTip, h.tip).multiplyScalar(0.5);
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
    goo.reset(); pooling = null; menu.snap(); godsEye.snap(); own.until = 0; own.dwell = 0;
    sculpt.reset();                                                     // made for the preview's room, not this one
    weather.reset();                                                    // its stage stood in the preview's room, not this one
    for (const h of hands) h.seen = false;
    if (!link.available) caption.say('note', `${link.reason} Talking is off here.`, 9);
    if (link.available) quest.start();                                  // the colony may hold creatures here now
    session.addEventListener('end', () => {
      sound.stopAll(0.2); quest.stop();                                 // everything it held goes home
      scene.background = PREVIEW_BG; uiEl.classList.remove('hidden'); enterBtn.disabled = false;
      goo.reset(); pooling = null; menu.snap(); menu.setOpen(true, { instant: true }); godsEye.snap(); own.until = 0;
      sculpt.reset(); weather.reset();
    });
  } catch (err) {
    statusEl.textContent = `Could not start mixed reality: ${err.message}`; enterBtn.disabled = false;
  }
}
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-ar').then((ok) => {
    if (ok) { enterBtn.disabled = false; statusEl.textContent = `Headset ready. Inside, hold your ${PALM_SIDE} hand open and press the middle of the palm with your other thumb: a piece of the orb becomes a menu in front of you. Press its gel buttons with a fingertip; press your palm again to put it away. Poke the orb and it splashes. Hold an open palm up for a moment and it comes to rest on it.`; }
  }).catch(() => {});
}
enterBtn.addEventListener('click', () => { sound.wake(); weather.wake(); if (link.available) link.wake(); enterXR(); });   // sound has to be woken by the tap itself

// ---------- loop
const UP = new THREE.Vector3(0, 1, 0);
let pokes = 0, wasMode = 'whole', lastTime = null, heldThread = false;
const _earUp = new THREE.Vector3();
const _dir = new THREE.Vector3(), _from = new THREE.Vector3(), _vel = new THREE.Vector3(), _aim = new THREE.Vector3();
function splash() {                                                     // poked: a few blobs fly off the far side
  sound.play(goo.orbVol < 0.5 * V0 ? 'press' : 'splash', orb.pos);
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
  sound.listen(_eye, _fwd, _earUp.set(0, 1, 0).applyQuaternion(facing));   // the listener is your head
  hive.update(hands, orb.pos, _eye, dt, facing, room, orb.state);       // first, so a hand carrying a creature is known to be busy

  // ---- the menu (build 8). In the room a palm press calls it and puts it away, and either fingertip presses it;
  // in the flat preview the Menu button does, and the pointer, or a test's hand, presses it.
  const phase = link.phase;
  dock.label('talk', !link.available ? 'NO LINK' : phase === 'listening' ? 'SEND' : phase === 'speaking' ? 'HUSH' : phase === 'arming' || phase === 'thinking' ? '...' : 'TALK');
  dock.enable('talk', link.available);
  dock.label('pool', goo.mode === 'whole' && !pooling ? 'POOL' : 'GATHER');
  dock.label('shape', 'SHAPE', orb.free ? '' : orb.form.toUpperCase());
  dock.label('globe', 'GLOBE', godsEye.wanted ? 'OPEN' : '');
  dock.label('weather', 'WEATHER', weather.isImmersive ? 'ROOM' : weather.open ? 'DESK' : '');
  menu.waiting = asks.length > 0;
  menu.update(dt, { hands, xr, eye: _eye, fwd: _fwd, up: _earUp, orbPos: orb.pos, orbShown: goo.mode === 'whole' && mesh.visible, orbRadius: RADIUS * goo.scale,
                    phase: link.available ? phase : orb.state, level: link.level });
  windows.update(dt, { hands, xr, eye: _eye, fwd: _fwd, up: _earUp, orbPos: orb.pos, orbShown: goo.mode === 'whole' && mesh.visible, orbRadius: RADIUS * goo.scale, room });   // build 9
  godsEye.update(dt, { hands, xr, eye: _eye, fwd: _fwd, up: _earUp, orbPos: orb.pos, orbShown: goo.mode === 'whole' && mesh.visible, orbRadius: RADIUS * goo.scale });
  weather.update(dt, { hands, xr, eye: _eye, fwd: _fwd, up: _earUp, orbPos: orb.pos, orbShown: goo.mode === 'whole' && mesh.visible, orbRadius: RADIUS * goo.scale, room });   // build 10
  lights.update(dt, link.available && link.connected && menu.open);
  TINT.value.copy(lights.tint);                                         // the room's light on the fluid's highlights
  // ---- sculptures (build 9): before the orb, so a hand that pinched one is busy when the orb looks for a thread
  sculpt.update(dt, { hands, xr, eye: _eye, fwd: _fwd, up: _earUp, orbPos: orb.pos, orbShown: goo.mode === 'whole' && mesh.visible, orbRadius: RADIUS * goo.scale, room });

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
  if (!!orb.held !== heldThread) { heldThread = !!orb.held; sound.play(heldThread ? 'press' : 'pluck', orb.pos, heldThread ? { volume: 0.6 } : { rate: 0.8 }); }
  const level = link.sample(); orb.voice = phase === 'speaking' ? level : 0;
  link.place(orb.pos, _eye, _fwd);
  if (phase === 'speaking' && caption.lines.length) caption.until = Math.max(caption.until, caption.time + 2);   // the words stay up while it speaks them
  caption.update(dt, orb.pos, facing, goo.scale, phase === 'speaking' ? link.speech : null);
  ground.update(dt, { orbPos: orb.pos, scale: goo.scale, pools: goo.pools, room, floorY: hive.floorY, voice: orb.voice });   // build 7: shadow and glow under it

  frameScreens();
  for (const line of screenFrames.children) {
    const here = orb.place === 'screen' && orb.visiting === line.userData.screen && orb.arrived;
    line.material.opacity += ((here ? 0.55 + 0.35 * Math.sin(orb.time * 3) : 0.07) - line.material.opacity) * Math.min(1, dt * 4);
    line.material.color.copy(uniforms.uRim.value);
  }
  mesh.position.copy(orb.pos);
  renderer.render(scene, camera);
});
