// A small card of words that floats just above the orb and faces you: what Aevren heard, and what it said.
// Above, not under: the things you press sit under the orb, and words read best near eye height.
import * as THREE from '../vendor/three.module.js';

const W = 768, H = 288, WIDE = 0.34;

export function createCaption(scene) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, WIDE * H / W), material); mesh.visible = false; mesh.renderOrder = 5; scene.add(mesh);
  const C = { mesh, until: 0, time: 0, lines: [] };

  function draw() {
    const c = canvas.getContext('2d'); c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(4, 12, 9, 0.84)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 30); c.fill();
    c.lineWidth = 3; c.strokeStyle = 'rgba(125, 255, 190, 0.5)'; c.stroke();
    c.textBaseline = 'top'; c.textAlign = 'left';
    let y = 26;
    for (const line of C.lines) {
      const size = line.kind === 'you' ? 28 : 32;
      c.font = `${line.kind === 'you' ? 400 : 500} ${size}px system-ui, sans-serif`;
      c.fillStyle = line.kind === 'you' ? 'rgba(190, 225, 210, 0.75)' : line.kind === 'note' ? '#ffcf8a' : '#e6fff4';
      let row = line.kind === 'you' ? 'You: ' : '';
      for (const word of String(line.text).split(/\s+/)) {
        const next = row && !row.endsWith(' ') ? row + ' ' + word : row + word;
        if (c.measureText(next).width > W - 64 && row.trim()) {
          if (y + size * 2.3 > H - 20) { c.fillText(row.replace(/\s+$/, '') + ' …', 32, y); row = ''; y = H; break; }
          c.fillText(row, 32, y); y += size * 1.24; row = word;
        } else row = next;
      }
      if (row && y < H - 30) { c.fillText(row, 32, y); y += size * 1.24; }
      y += 10;
      if (y > H - 30) break;
    }
    tex.needsUpdate = true;
  }
  // kind: 'you' (what it heard), 'aevren' (what it said), 'note' (something you should know)
  C.say = (kind, text, seconds) => {
    if (kind === 'you') C.lines = [{ kind, text }];                  // a new turn starts the card afresh
    else C.lines = [...C.lines.filter((l) => l.kind === 'you'), { kind, text }];
    draw(); mesh.visible = true;
    C.until = C.time + (seconds || Math.min(16, 5 + String(text).length / 16));
  };
  C.clear = () => { C.until = 0; };
  const _up = new THREE.Vector3();
  C.update = (dt, orbPos, facing, scale) => {
    C.time += dt;
    const want = C.time < C.until ? 1 : 0;
    material.opacity += (want - material.opacity) * (1 - Math.exp(-6 * dt));
    if (material.opacity < 0.01 && !want) { mesh.visible = false; return; }
    _up.set(0, 1, 0); if (facing) _up.applyQuaternion(facing);
    mesh.position.copy(orbPos).addScaledVector(_up, 0.15 * Math.max(scale ?? 1, 0.4) + 0.085);   // clear of its tallest shape
    if (facing) mesh.quaternion.copy(facing);
  };
  return C;
}
