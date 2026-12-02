// The room, as the headset describes it: the floor, the walls, the furniture and the screens.
// Everything that moves asks this module where it may go, so nothing drives through a bed or out through a wall.
// Only shapes and labels are kept (boxes, outlines, heights). No camera image is read here.
import * as THREE from '../vendor/three.module.js';

const FURNITURE = new Set(['bed', 'couch', 'table', 'storage', 'shelf', 'plant', 'lamp', 'other']);
const _m = new THREE.Matrix4(), _v = new THREE.Vector3();

export function createRoom() {
  const R = {
    known: false,                 // true once the headset has given at least a floor
    floorY: 0, ceilingY: 2.5,
    outline: null,                // the floor's edge in the world, [[x, z], ...]
    obstacles: [],                // { label, minX, maxX, minZ, maxZ, top }  things on the floor
    screens: [],                  // { center: Vector3, normal: Vector3, right: Vector3, w, h, label }
    stamp: '',                    // changes when the room changes
    asked: false, firstSeen: 0,
    marked: [],                   // screens marked by hand this session (hive.startMarkScreen): kept whatever the headset reports
  };

  function boxOf(points) {
    const b = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9 };
    for (const p of points) {
      b.minX = Math.min(b.minX, p.x); b.maxX = Math.max(b.maxX, p.x); b.minY = Math.min(b.minY, p.y); b.maxY = Math.max(b.maxY, p.y);
      b.minZ = Math.min(b.minZ, p.z); b.maxZ = Math.max(b.maxZ, p.z);
    }
    return b;
  }
  function addScreen(points, label) {
    const b = boxOf(points), w = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ), h = b.maxY - b.minY;
    if (w < 0.25 || h < 0.15) return;
    const center = new THREE.Vector3((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    // A screen is thin: its face runs along the longer of its two floor directions.
    const alongX = (b.maxX - b.minX) >= (b.maxZ - b.minZ);
    const right = alongX ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const normal = alongX ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    if (R.screens.some((s) => s.center.distanceTo(center) < 0.3)) return;       // the same screen reported twice
    R.screens.push({ center, normal, right, w, h, label });
  }

  // Read the headset's planes and meshes. Cheap when nothing changed.
  R.sync = (frame, refSpace, session, time) => {
    const planes = frame.detectedPlanes, meshes = frame.detectedMeshes;
    const count = (planes ? planes.size : 0) + (meshes ? meshes.size : 0);
    if (!R.firstSeen) { R.firstSeen = time || 1; R.marked.length = 0; }        // a new session: marks from the last one do not fit this room
    // No room after a few seconds: ask the headset to run its room setup, once.
    if (count === 0 && !R.asked && time - R.firstSeen > 4 && session && session.initiateRoomCapture) {
      R.asked = true; try { session.initiateRoomCapture().catch(() => {}); } catch (e) { /* not offered here */ }
    }
    let stamp = String(count);
    if (planes) planes.forEach((p) => { stamp += '|' + p.lastChangedTime; });
    if (meshes) meshes.forEach((m) => { stamp += '|' + m.lastChangedTime; });
    if (stamp === R.stamp || count === 0) return R;
    R.stamp = stamp; R.obstacles = []; R.screens = []; R.outline = null;
    let floorY = null, ceilingY = null;
    const pending = [];
    const world = (space, local) => {
      const pose = frame.getPose(space, refSpace); if (!pose) return null;
      _m.fromArray(pose.transform.matrix);
      return local.map(([x, y, z]) => _v.set(x, y, z).applyMatrix4(_m).clone());
    };
    if (planes) planes.forEach((plane) => {
      const label = plane.semanticLabel || 'other';
      const pts = world(plane.planeSpace, Array.from(plane.polygon).map((p) => [p.x, 0, p.z])); if (!pts || pts.length < 3) return;
      const b = boxOf(pts), flat = b.maxY - b.minY < 0.12;
      if (label === 'floor' && flat) { floorY = b.minY; R.outline = pts.map((p) => [p.x, p.z]); }
      else if (label === 'ceiling' && flat) ceilingY = b.minY;
      else if (label === 'screen') addScreen(pts, label);
      else if (FURNITURE.has(label) && flat) pending.push({ label, b });           // a table top or a bed top
    });
    if (meshes) meshes.forEach((mesh) => {
      const label = mesh.semanticLabel || 'other';
      if (label === 'global mesh' || label === 'floor' || label === 'ceiling' || label.startsWith('wall') || label === 'invisible wall face') return;
      const v = mesh.vertices, local = [];
      for (let i = 0; i < v.length; i += 3) local.push([v[i], v[i + 1], v[i + 2]]);
      const pts = world(mesh.meshSpace, local); if (!pts || !pts.length) return;
      if (label === 'screen') addScreen(pts, label);
      else if (FURNITURE.has(label)) pending.push({ label, b: boxOf(pts) });
    });
    if (floorY === null) floorY = 0;                                             // local-floor already puts the floor at zero
    R.floorY = floorY; if (ceilingY !== null) R.ceilingY = ceilingY;
    for (const { label, b } of pending) {
      if (b.maxY - floorY < 0.06) continue;                                      // a rug is not in the way
      const dup = R.obstacles.find((o) => Math.abs(o.minX - b.minX) < 0.15 && Math.abs(o.maxX - b.maxX) < 0.15 && Math.abs(o.minZ - b.minZ) < 0.15 && Math.abs(o.maxZ - b.maxZ) < 0.15);
      if (dup) { dup.top = Math.max(dup.top, b.maxY); continue; }               // the plane and the box of the same bed
      R.obstacles.push({ label, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, top: b.maxY });
    }
    for (const sc of R.marked) R.screens.push(sc);
    R.known = true;
    return R;
  };

  // A stand-in room for the flat preview: a floor, a bed, a table and a screen on the back wall.
  R.setPreview = (floorY) => {
    R.known = true; R.floorY = floorY; R.ceilingY = floorY + 1.2; R.stamp = 'preview';
    R.outline = [[-1.3, 0.2], [1.3, 0.2], [1.3, -2.1], [-1.3, -2.1]];
    R.obstacles = [{ label: 'bed', minX: 0.45, maxX: 1.25, minZ: -1.9, maxZ: -0.75, top: floorY + 0.16 },
                   { label: 'table', minX: -1.2, maxX: -0.75, minZ: -1.2, maxZ: -0.7, top: floorY + 0.2 }];
    R.screens = [{ center: new THREE.Vector3(-0.2, floorY + 0.62, -2.08), normal: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(1, 0, 0), w: 0.7, h: 0.4, label: 'screen' }];
    return R;
  };

  // Keep a screen marked by hand ({ center, normal, right, w, h, label }) for the rest of the session. The stamp
  // changes so that whatever draws or uses the screens picks it up.
  R.markScreen = (sc) => { R.marked.push(sc); R.screens.push(sc); R.stamp += '+'; return sc; };

  // Is this floor point inside the room (with a margin kept from the walls)?
  R.inside = (x, z, margin = 0) => {
    const o = R.outline; if (!o) return true;
    let inside = false, near = 1e9;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const [xi, zi] = o[i], [xj, zj] = o[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      const dx = xj - xi, dz = zj - zi, t = Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / (dx * dx + dz * dz || 1)));
      near = Math.min(near, Math.hypot(x - xi - t * dx, z - zi - t * dz));
    }
    return inside && near >= margin;
  };
  // The furniture standing on this floor point, if any.
  R.obstacleAt = (x, z, margin = 0) => R.obstacles.find((o) => x > o.minX - margin && x < o.maxX + margin && z > o.minZ - margin && z < o.maxZ + margin) || null;
  // May something that drives on the floor stand here?
  R.free = (x, z, margin = 0.12) => R.inside(x, z, margin) && !R.obstacleAt(x, z, margin);
  // Can it drive straight from a to b?
  R.clear = (ax, az, bx, bz, margin = 0.12) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.06));
    for (let i = 1; i <= n; i++) { const t = i / n; if (!R.free(ax + (bx - ax) * t, az + (bz - az) * t, margin)) return false; }
    return true;
  };
  // The nearest free floor point to (x, z), searching outward in rings.
  R.nearestFree = (x, z, margin = 0.14, out = { x, z }) => {
    if (R.free(x, z, margin)) { out.x = x; out.z = z; return out; }
    for (let r = 0.1; r < 3; r += 0.1) for (let a = 0; a < 6.28; a += 0.4) {
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (R.free(px, pz, margin)) { out.x = px; out.z = pz; return out; }
    }
    out.x = x; out.z = z; return out;
  };
  // How high something in the air must be to pass over this point.
  R.heightOver = (x, z, margin = 0.1) => { const o = R.obstacleAt(x, z, margin); return o ? o.top : R.floorY; };
  // Furniture with a top something small could sit on (a bed, a table, a couch).
  R.perches = () => R.obstacles.filter((o) => o.top - R.floorY > 0.15 && o.top - R.floorY < 1.3 && o.maxX - o.minX > 0.3 && o.maxZ - o.minZ > 0.3);
  return R;
}
