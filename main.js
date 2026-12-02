// Aevren Orb, build 5. The orb roams your room, knows its furniture and screens, and real hands and bodies hide what is behind them.
// On a desktop it runs as a preview where the pointer stands in for a hand.
import * as THREE from 'three';
import { createOrb } from './src/orb.js?v=5';
import { createBehaviour, newHand } from './src/behaviour.js?v=5';
import { createHive } from './src/hive.js?v=5';
import { createRoom } from './src/room.js?v=5';

const statusEl = document.getElementById('status');
const enterBtn = document.getElementById('enter');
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
const hands = [newHand(), newHand()];
const hive = createHive(scene);
const room = createRoom();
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
window.AEVREN_ORB = orb; window.AEVREN_HIVE = hive; window.AEVREN_ROOM = room;   // so a console, or a later Aevren link, can drive them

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
renderer.domElement.addEventListener('pointerdown', (e) => pointer(e, true));
window.addEventListener('pointerup', (e) => pointer(e, false));
for (const b of document.querySelectorAll('[data-state]')) b.addEventListener('click', () => orb.setState(b.dataset.state));
document.querySelector('[data-mood]').addEventListener('click', () => orb.nextMood());
import('./src/orb.js?v=5').then(({ FORMS }) => {
  const names = Object.keys(FORMS);
  document.querySelector('[data-form="next"]').addEventListener('click', () => orb.setForm(names[(names.indexOf(orb.form) + 1) % names.length]));
  document.querySelector('[data-form="free"]').addEventListener('click', () => orb.setForm('free'));
});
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
const _eye = new THREE.Vector3(), _fwd = new THREE.Vector3();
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
    scene.background = null; uiEl.style.display = 'none'; placed = false;
    hive.floorY = 0;                                                    // the real floor
    room.known = false; room.outline = null; room.obstacles = []; room.screens = []; room.stamp = ''; room.firstSeen = 0; room.asked = false;
    for (const h of hands) h.seen = false;
    session.addEventListener('end', () => { scene.background = PREVIEW_BG; uiEl.style.display = ''; enterBtn.disabled = false; });
  } catch (err) {
    statusEl.textContent = `Could not start mixed reality: ${err.message}`; enterBtn.disabled = false;
  }
}
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-ar').then((ok) => {
    if (ok) { enterBtn.disabled = false; statusEl.textContent = 'Headset ready. Hold out a hand: it reaches for you. Offer an open palm and it settles. Poke it and it flinches. Pinch its surface and pull a thread.'; }
  }).catch(() => {});
}
enterBtn.addEventListener('click', enterXR);

// ---------- loop
const clock = new THREE.Clock();
renderer.setAnimationLoop((_t, frame) => {
  const dt = clock.getDelta();
  if (frame && renderer.xr.isPresenting) {
    const space = renderer.xr.getReferenceSpace();
    hands[0].seen = hands[1].seen = false;
    let i = 0;
    for (const source of frame.session.inputSources) if (source.hand && i < 2) readHand(frame, source, space, hands[i++]);
    const pose = frame.getViewerPose(space);
    if (pose && !placed) {                                              // appear in front of wherever you are looking
      const m = pose.transform.matrix;
      _eye.set(m[12], m[13], m[14]); _fwd.set(-m[8], -m[9], -m[10]);
      orb.placeInFrontOf(_eye, _fwd); placed = true;
      hive.settle(room, orb.home.x, orb.home.z - 0.25);                 // the units start on free floor under the orb
    }
    room.sync(frame, space, frame.session, orb.time);
    if (pose) { const m = pose.transform.matrix; _fwd.set(-m[8], -m[9], -m[10]); }
    // Until Aevren is wired in, both hands pinched at once steps through its states so they can be seen.
    if (hands[0].seen && hands[1].seen && hands[0].pinch && hands[1].pinch && orb.time - demoAt > 1.2) {
      demoAt = orb.time;
      orb.setState({ idle: 'listening', listening: 'thinking', thinking: 'speaking', speaking: 'idle' }[orb.state]);
    }
  }
  if (!renderer.xr.isPresenting) _eye.copy(camera.position);
  else if (frame) { const pose = frame.getViewerPose(renderer.xr.getReferenceSpace()); if (pose) _eye.set(pose.transform.position.x, pose.transform.position.y, pose.transform.position.z); }
  hive.update(hands, orb.pos, _eye, dt, (renderer.xr.isPresenting ? renderer.xr.getCamera() : camera).quaternion, room);   // first, so a hand carrying a creature is known to be busy
  if (!renderer.xr.isPresenting) camera.getWorldDirection(_fwd);
  orb.update(hands, dt, room, renderer.xr.isPresenting || PREVIEW_ROAM ? _eye : null, _fwd);   // in the flat preview it stays put so the pointer can reach it (add ?roam to let it wander)
  frameScreens();
  for (const line of screenFrames.children) {
    const here = orb.place === 'screen' && orb.visiting === line.userData.screen && orb.arrived;
    line.material.opacity += ((here ? 0.55 + 0.35 * Math.sin(orb.time * 3) : 0.07) - line.material.opacity) * Math.min(1, dt * 4);
    line.material.color.copy(uniforms.uRim.value);
  }
  mesh.position.copy(orb.pos);
  renderer.render(scene, camera);
});
