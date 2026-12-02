// A card of words that floats just above the orb and faces you: what Aevren heard, and what it said.
// Above, not under: the things you press sit under the orb, and words read best near eye height.
// Build 6.1: nothing is cut off. The card grows with the message, and a message longer than the card scrolls up
// through it, paced to the spoken reply while Aevren speaks (or to reading speed), then holds at the end.
import * as THREE from '../vendor/three.module.js';

const W = 768, TALL = 3072, VIEW = 460, PAD = 26, WIDE = 0.40;   // canvas width, text sheet height, most of it shown at once (px)
const M_PER_PX = WIDE / W;

export function createCaption(scene) {
  // the text lives on one tall transparent sheet; the card shows a window of it
  const sheet = document.createElement('canvas'); sheet.width = W; sheet.height = TALL;
  const text = new THREE.CanvasTexture(sheet); text.colorSpace = THREE.SRGBColorSpace; text.anisotropy = 4;
  text.wrapS = text.wrapT = THREE.ClampToEdgeWrapping;
  const back = document.createElement('canvas'); back.width = W; back.height = VIEW + 2 * PAD;
  const backTex = new THREE.CanvasTexture(back); backTex.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const backMat = new THREE.MeshBasicMaterial({ map: backTex, transparent: true, depthWrite: false, opacity: 0 });
  const textMat = new THREE.MeshBasicMaterial({ map: text, transparent: true, depthWrite: false, opacity: 0 });
  const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backMat); backMesh.renderOrder = 5; group.add(backMesh);
  const textMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), textMat); textMesh.renderOrder = 6; textMesh.position.z = 0.0008; group.add(textMesh);
  const C = { mesh: group, until: 0, time: 0, lines: [], scroll: 0, height: 0, view: 0, shownAt: 0, speech: null };

  function wrap(c, words, width) {
    const rows = []; let row = '';
    for (const word of words) {
      const next = row ? row + ' ' + word : word;
      if (c.measureText(next).width > width && row) { rows.push(row); row = word; } else row = next;
    }
    if (row) rows.push(row);
    return rows;
  }
  function draw() {
    const c = sheet.getContext('2d'); c.clearRect(0, 0, W, TALL);
    c.textBaseline = 'top'; c.textAlign = 'left';
    let y = 0;
    for (const line of C.lines) {
      const you = line.kind === 'you', size = you ? 25 : 29, step = Math.round(size * 1.3);
      c.font = `${you ? 400 : 500} ${size}px system-ui, sans-serif`;
      c.fillStyle = you ? 'rgba(190, 225, 210, 0.78)' : line.kind === 'note' ? '#ffcf8a' : '#e6fff4';
      const rows = wrap(c, ((you ? 'You: ' : '') + String(line.text)).split(/\s+/).filter(Boolean), W - 2 * PAD - 8);
      for (const r of rows) {
        if (y + step > TALL - 4) { c.fillText('…', PAD, y); y = TALL; break; }
        c.fillText(r, PAD, y); y += step;
      }
      y += 12;
      if (y >= TALL) break;
    }
    C.height = Math.min(TALL, Math.max(y - 12, 30));
    C.view = Math.min(VIEW, C.height);
    text.needsUpdate = true;
    // the card itself: as tall as what it shows
    const b = back.getContext('2d'), h = C.view + 2 * PAD; b.clearRect(0, 0, W, back.height);
    b.fillStyle = 'rgba(4, 12, 9, 0.86)'; b.beginPath(); b.roundRect(4, 4, W - 8, h - 8, 28); b.fill();
    b.lineWidth = 3; b.strokeStyle = 'rgba(125, 255, 190, 0.5)'; b.stroke();
    if (C.height > C.view) {                                     // a thin track on the right says there is more
      b.fillStyle = 'rgba(125, 255, 190, 0.16)'; b.beginPath(); b.roundRect(W - 14, PAD, 5, C.view, 3); b.fill();
    }
    backTex.needsUpdate = true;
    const backH = h * M_PER_PX;
    backMesh.scale.set(WIDE, backH, 1);
    backMat.map.repeat.set(1, h / back.height); backMat.map.offset.set(0, 1 - h / back.height);
    textMesh.scale.set(WIDE * (W - 2) / W, C.view * M_PER_PX, 1);
    C.scroll = 0; place(0);
  }
  const thumb = { at: 0 };
  function place(scroll) {                                       // show rows [scroll, scroll + view) of the sheet
    const r = C.view / TALL; text.repeat.set(1, r); text.offset.set(0, 1 - (scroll + C.view) / TALL);
    thumb.at = scroll;
  }
  // kind: 'you' (what it heard), 'aevren' (what it said), 'note' (something you should know)
  C.say = (kind, text, seconds) => {
    if (kind === 'you') C.lines = [{ kind, text }];                  // a new turn starts the card afresh
    else C.lines = [...C.lines.filter((l) => l.kind === 'you'), { kind, text }];
    draw(); group.visible = true; C.shownAt = C.time; C.ended = false;
    const words = C.lines.reduce((n, l) => n + String(l.text).split(/\s+/).length, 0);
    C.until = C.time + (seconds || Math.min(90, Math.max(5, 3 + words / 3.2)));   // long enough to read all of it
  };
  C.clear = () => { C.until = 0; };
  const _up = new THREE.Vector3();
  // speech: { at, duration } (seconds, on the performance clock) while the reply is being spoken, else null
  C.update = (dt, orbPos, facing, scale, speech) => {
    C.time += dt;
    const want = C.time < C.until ? 1 : 0;
    const o = backMat.opacity + (want - backMat.opacity) * (1 - Math.exp(-6 * dt));
    backMat.opacity = textMat.opacity = o;
    if (o < 0.01 && !want) { group.visible = false; return; }
    // scrolling: paced to the voice while it speaks, else to reading speed, after a moment to start reading
    const extra = C.height - C.view;
    if (extra > 0) {
      let target;
      if (speech && speech.duration > 0) {
        const t = performance.now() / 1000 - speech.at;
        target = extra * THREE.MathUtils.clamp((t - 1.5) / Math.max(speech.duration - 3, 1), 0, 1);
      } else target = Math.min(extra, Math.max(0, C.time - C.shownAt - 3) * 22);   // about one line every 1.7 s
      C.scroll += (target - C.scroll) * (1 - Math.exp(-4 * dt));
      if (Math.abs(C.scroll - thumb.at) > 0.25) place(C.scroll);
      if (C.scroll > extra - 2) { if (!C.ended) { C.ended = true; C.until = Math.max(C.until, C.time + 5); } }   // reached the end: hold it there a while
      else if (want) C.until = Math.max(C.until, C.time + 1);     // never fades out before the last line has come round
    }
    _up.set(0, 1, 0); if (facing) _up.applyQuaternion(facing);
    const h = (C.view + 2 * PAD) * M_PER_PX;                      // the bottom edge stays just clear of the orb's tallest shape
    group.position.copy(orbPos).addScaledVector(_up, 0.15 * Math.max(scale ?? 1, 0.4) + 0.035 + h / 2);
    if (facing) group.quaternion.copy(facing);
  };
  return C;
}
