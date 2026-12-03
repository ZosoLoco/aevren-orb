// Sculptures (build 9). Aevren shapes the orb's own goo into things. A drop leaves the orb, flies to a spot in the room
// and grows into the shape it was given; cleared, the shape melts back into a drop that flies home into the orb.
//
// A shape is a recipe of up to 32 primitives, each joined to everything before it with a smooth blend (or cut out of
// it). The page turns the recipe into one surface once, when it is made: a signed distance field, polygonised by
// marching cubes (vendor/MarchingCubes.js's tables) into one welded mesh with smooth normals, built a slice at a time so
// no frame is held up. Nothing is rebuilt per frame: the growing, the melting, a slow wobble and the small spikes that
// rise toward a fingertip are all done in the vertex shader. It stays where it landed (world-locked). Pinch it to move
// it; pinch it with both hands and spread them or bring them together to scale it (0.5x to 3x), or turn them about each
// other to turn it. At most three stand at once: a fourth replaces the oldest. A make with the id of one that stands
// reshapes it where it is: it melts into its drop and grows into the new shape.
//
// From Aevren (over the chat socket; main.js hands them to handle()):
//   { type: 'headset_sculpt', action: 'make', id, name, scale, place: 'front' | 'orb' | 'table',
//     tint: 'mood' | 'green' | 'silver' | 'amber', prims: [{ shape, at: [x, y, z], size: [a, b, c], rot: [x, y, z], blend, cut }] }
//   { type: 'headset_sculpt', action: 'clear', id }                  ('*' clears them all)
// Local units: the whole sculpture lies in [-1, 1]^3; world metres = units x scale (0.03 to 0.6). rot is in degrees,
// applied X then Y then Z (three.js 'XYZ'). Sizes: sphere [radius]; box [half x, half y, half z]; capsule [radius, half
// length along y]; torus [ring radius, tube radius], the ring in the XZ plane; cone [base radius, height], centred like
// THREE.ConeGeometry, apex up +y; cylinder [radius, half height]; ellipsoid [radius x, y, z]. blend: the radius of the
// smooth join to everything before it (0: a hard union). cut: true removes the primitive from everything before it
// instead (an addition to the message, for hollows like a mug's; blend smooths that edge too). The page checks it all
// again: numbers are clamped, a primitive that is not one is dropped, 32 at most are kept. Local +z faces you when it
// lands, so a creature built facing +x shows you its side.
import * as THREE from '../vendor/three.module.js';
import { edgeTable, triTable } from '../vendor/MarchingCubes.js?v=10';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=10';
import { dropVertex, gooFragment } from './menu.js?v=10';

export const SHAPES = ['sphere', 'box', 'capsule', 'torus', 'cone', 'cylinder', 'ellipsoid'];
export const LIMITS = { prims: 32, scanned: 128, scale: [0.03, 0.6], size: [0.01, 1], at: 1, blend: [0, 0.5], keep: 3, grow: [0.5, 3], bounds: 1.1 };
const DEFAULT_SIZE = { sphere: [0.4], box: [0.3, 0.3, 0.3], capsule: [0.15, 0.3], torus: [0.4, 0.12], cone: [0.35, 0.7], cylinder: [0.3, 0.3], ellipsoid: [0.45, 0.3, 0.3] };
export const TINTS = { green: new THREE.Color(0x5dffa2), silver: new THREE.Color(0xdde6f2), amber: new THREE.Color(0xffb347) };
// Where it goes (m): front, ahead of your eyes and down to your chest; beside the orb, this far from its skin; on a
// table, at most this far from you, this far in from the edge, lying this far over the top.
export const PLACE = { ahead: 0.55, chest: 0.35, gap: 0.05, reach: 3.0, edge: 0.03, lift: 0.003 };
export const BUILD = { res: 56, maxTris: 40000, minRes: 24, slice: 5, exact: false };   // cells across its longest side; ms per frame; exact: no skipping (checks)
export const MOTION = { grow: 0.55, melt: 0.45, spread: 0.35, bounce: 0.11 };  // seconds to grow and to melt; the rest
const STRIDE = 26, BIG = 1e3, BLOCK = 4;
const FINGER_REACH = 0.3;                                                     // a fingertip this near is felt (m)

// ---------------------------------------------------------------- checking a recipe
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function triple(v, fill) {                                   // [x, y, z] from an array of numbers; null when it is not one
  if (v === undefined || v === null) return fill.slice();
  if (!Array.isArray(v)) return null;
  const out = fill.slice();
  for (let i = 0; i < 3 && i < v.length; i++) { if (v[i] === undefined || v[i] === null) continue; if (!finite(v[i])) return null; out[i] = v[i]; }
  return out;
}
// One primitive as the page will use it, or null when it is not one.
export function checkPrim(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const shape = typeof p.shape === 'string' ? p.shape.trim().toLowerCase() : '';
  if (!SHAPES.includes(shape)) return null;
  const at = triple(p.at, [0, 0, 0]); if (!at) return null;
  const d = DEFAULT_SIZE[shape], size = triple(p.size, [d[0], d[1] ?? d[0], d[2] ?? d[1] ?? d[0]]); if (!size) return null;
  const rot = triple(p.rot, [0, 0, 0]); if (!rot) return null;
  if (p.blend !== undefined && p.blend !== null && !finite(p.blend)) return null;
  return {
    shape, at: at.map((x) => clamp(x, -LIMITS.at, LIMITS.at)), size: size.map((x) => clamp(x, LIMITS.size[0], LIMITS.size[1])),
    rot: rot.map((x) => ((x % 360) + 540) % 360 - 180), blend: clamp(p.blend || 0, LIMITS.blend[0], LIMITS.blend[1]), cut: p.cut === true,
  };
}
// A whole message (or a spec with the same fields): { ok, spec, dropped, why }.
export function checkSpec(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, why: 'not an object', dropped: 0 };
  const raw = Array.isArray(m.prims) ? m.prims.slice(0, LIMITS.scanned) : [];
  const prims = []; let dropped = Array.isArray(m.prims) ? Math.max(0, m.prims.length - LIMITS.scanned) : 0;
  for (const p of raw) { const q = prims.length < LIMITS.prims ? checkPrim(p) : null; if (q) prims.push(q); else dropped++; }
  if (!prims.some((p) => !p.cut)) return { ok: false, why: 'nothing to make', dropped };
  const id = (typeof m.id === 'string' || finite(m.id)) ? String(m.id).trim().slice(0, 64) : '';
  return { ok: true, dropped, spec: {
    id, name: typeof m.name === 'string' ? m.name.trim().slice(0, 80) : '', prims,
    scale: finite(m.scale) ? clamp(m.scale, LIMITS.scale[0], LIMITS.scale[1]) : 0.15,
    place: ['front', 'orb', 'table'].includes(m.place) ? m.place : 'front',
    tint: ['mood', 'green', 'silver', 'amber'].includes(m.tint) ? m.tint : 'mood',
  } };
}

// ---------------------------------------------------------------- the distance field
// Each primitive packed into STRIDE numbers: centre (0-2), the inverse of its rotation, row by row (3-11), its sizes
// (12-14), its kind (15), blend (16), cut (17), the rounding of its edges (18), its bounding box in sculpture units
// (19-24: minX, maxX, minY, maxY, minZ, maxZ), and how far away it stops mattering to the surface (25).
const _e = new THREE.Euler(), _m4 = new THREE.Matrix4();
function compile(prims) {
  const P = new Float64Array(prims.length * STRIDE), box = { minX: BIG, maxX: -BIG, minY: BIG, maxY: -BIG, minZ: BIG, maxZ: -BIG };
  let kmax = 0;
  prims.forEach((p, i) => {
    const o = i * STRIDE, [a, b, c] = p.size, kind = SHAPES.indexOf(p.shape);
    _m4.makeRotationFromEuler(_e.set(p.rot[0] * Math.PI / 180, p.rot[1] * Math.PI / 180, p.rot[2] * Math.PI / 180, 'XYZ'));
    const m = _m4.elements;                                  // column-major: m[col * 4 + row]
    P[o] = p.at[0]; P[o + 1] = p.at[1]; P[o + 2] = p.at[2];
    for (let r = 0; r < 3; r++) for (let col = 0; col < 3; col++) P[o + 3 + r * 3 + col] = m[r * 4 + col];   // the transpose
    P[o + 12] = a; P[o + 13] = b; P[o + 14] = c; P[o + 15] = kind; P[o + 16] = p.blend; P[o + 17] = p.cut ? 1 : 0;
    P[o + 18] = kind === 1 ? Math.min(0.03, 0.2 * Math.min(a, b, c)) : kind === 5 ? Math.min(0.03, 0.2 * Math.min(a, b)) : 0;
    const e = [[a, a, a], [a, b, c], [a, b + a, a], [a + b, b, a + b], [a, b / 2, a], [a, b, a], [a, b, c]][kind];
    for (let r = 0; r < 3; r++) {                            // a rotated box's extent along each axis
      const ext = Math.abs(m[r]) * e[0] + Math.abs(m[4 + r]) * e[1] + Math.abs(m[8 + r]) * e[2];
      P[o + 19 + r * 2] = p.at[r] - ext; P[o + 20 + r * 2] = p.at[r] + ext;
    }
    if (!p.cut) {
      box.minX = Math.min(box.minX, P[o + 19]); box.maxX = Math.max(box.maxX, P[o + 20]); box.minY = Math.min(box.minY, P[o + 21]);
      box.maxY = Math.max(box.maxY, P[o + 22]); box.minZ = Math.min(box.minZ, P[o + 23]); box.maxZ = Math.max(box.maxZ, P[o + 24]);
      kmax = Math.max(kmax, p.blend);
    }
  });
  return { P, n: prims.length, box, kmax };
}
// The bounds the surface is found in (sculpture units) and the size of a cell, for res cells across the longest side.
function gridFor(C, res) {
  const L = LIMITS.bounds, b = C.box, pad0 = C.kmax * 0.25;
  const lo0 = [b.minX - pad0, b.minY - pad0, b.minZ - pad0], hi0 = [b.maxX + pad0, b.maxY + pad0, b.maxZ + pad0];
  const clamped = lo0.some((v) => v < -L) || hi0.some((v) => v > L);
  const lo = lo0.map((v) => Math.max(v, -L)), hi = hi0.map((v) => Math.min(v, L));
  let c = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.05) / res;
  for (let i = 0; i < 3; i++) { lo[i] -= 2 * c; hi[i] += 2 * c; }
  c = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / res;
  const n = [0, 1, 2].map((i) => Math.max(3, Math.ceil((hi[i] - lo[i]) / c) + 1));
  return { lo, hi: lo.map((v, i) => v + (n[i] - 1) * c), n, c, clamped };
}
// The distance to one primitive. Exact for all but the ellipsoid: near its surface a close approximation, held between
// the bounds a true distance keeps to ((k0 - 1) times its smallest and its largest radius); with safe, that lower bound
// itself, which never claims more room than there is (what deciding to skip a block needs).
function primAt(P, o, x, y, z, safe) {
  const px = x - P[o], py = y - P[o + 1], pz = z - P[o + 2];
  const lx = P[o + 3] * px + P[o + 4] * py + P[o + 5] * pz, ly = P[o + 6] * px + P[o + 7] * py + P[o + 8] * pz, lz = P[o + 9] * px + P[o + 10] * py + P[o + 11] * pz;
  const a = P[o + 12], b = P[o + 13], c = P[o + 14];
  switch (P[o + 15]) {
    case 0: return Math.sqrt(lx * lx + ly * ly + lz * lz) - a;                                      // sphere
    case 1: {                                                                                       // box, edges a little round
      const r = P[o + 18], qx = Math.abs(lx) - a + r, qy = Math.abs(ly) - b + r, qz = Math.abs(lz) - c + r;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
    }
    case 2: { const yy = ly - clamp(ly, -b, b); return Math.sqrt(lx * lx + yy * yy + lz * lz) - a; } // capsule
    case 3: { const qx = Math.sqrt(lx * lx + lz * lz) - a; return Math.sqrt(qx * qx + ly * ly) - b; } // torus
    case 4: {                                                                                       // cone (capped, apex up)
      const h = b * 0.5, qx = Math.sqrt(lx * lx + lz * lz), qy = ly;
      const cax = qx - Math.min(qx, qy < 0 ? a : 0), cay = Math.abs(qy) - h;
      const t = clamp((qx * a + (h - qy) * 2 * h) / (a * a + 4 * h * h), 0, 1);
      const cbx = qx - a * t, cby = qy - h + 2 * h * t;
      const s = cbx < 0 && cay < 0 ? -1 : 1;
      return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
    }
    case 5: {                                                                                       // cylinder, edges a little round
      const r = P[o + 18], dx = Math.sqrt(lx * lx + lz * lz) - a + r, dy = Math.abs(ly) - b + r;
      const ox = Math.max(dx, 0), oy = Math.max(dy, 0);
      return Math.min(Math.max(dx, dy), 0) + Math.sqrt(ox * ox + oy * oy) - r;
    }
    default: {                                                                                      // ellipsoid
      const ux = lx / a, uy = ly / b, uz = lz / c, k0 = Math.sqrt(ux * ux + uy * uy + uz * uz);
      const lo = (k0 - 1) * (a < b ? (a < c ? a : c) : (b < c ? b : c));
      if (safe) return lo;
      const vx = ux / a, vy = uy / b, vz = uz / c, k1 = Math.sqrt(vx * vx + vy * vy + vz * vz), hi = (k0 - 1) * (a > b ? (a > c ? a : c) : (b > c ? b : c));
      const d = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : lo;
      return k0 >= 1 ? (d < lo ? lo : d > hi ? hi : d) : (d > lo ? lo : d < hi ? hi : d);
    }
  }
}
// The whole recipe at a point, from the primitives in list (offsets into P, in recipe order). A primitive whose box is
// further than it can matter is skipped, or stood in for by the distance to its box, which only ever changes values far
// from the surface (never their sign).
function sdfAt(P, list, n, x, y, z, safe) {
  let d = BIG;
  for (let j = 0; j < n; j++) {
    const o = list[j];
    const ex = x < P[o + 19] ? P[o + 19] - x : x > P[o + 20] ? x - P[o + 20] : 0;
    const ey = y < P[o + 21] ? P[o + 21] - y : y > P[o + 22] ? y - P[o + 22] : 0;
    const ez = z < P[o + 23] ? P[o + 23] - z : z > P[o + 24] ? z - P[o + 24] : 0;
    const lb2 = ex * ex + ey * ey + ez * ez, k = P[o + 16];
    if (P[o + 17] === 0) {                                   // joined on
      const lim = d + k;
      if (lb2 > 0 && (lim <= 0 || lb2 >= lim * lim)) continue;
      const s = lb2 > P[o + 25] * P[o + 25] ? Math.sqrt(lb2) : primAt(P, o, x, y, z, safe);
      if (k > 0) { const h = Math.max(k - Math.abs(d - s), 0) / k; d = Math.min(d, s) - h * h * k * 0.25; } else if (s < d) d = s;
    } else {                                                 // cut out
      const lim = k - d;
      if (lb2 > 0 && (lim <= 0 || lb2 >= lim * lim)) continue;
      const s = lb2 > P[o + 25] * P[o + 25] ? Math.sqrt(lb2) : primAt(P, o, x, y, z, safe);
      if (k > 0) { const h = Math.max(k - Math.abs(d + s), 0) / k; d = Math.max(d, -s) + h * h * k * 0.25; } else if (-s > d) d = -s;
    }
  }
  return d;
}

// ---------------------------------------------------------------- building a surface
// Scratch space, kept between builds (one build runs at a time; a second asks for its own).
let shared = null;
function scratch(nodes) {
  const s = shared && !shared.busy ? shared : { busy: false, cap: 0 };
  if (s.cap < nodes) {
    s.cap = Math.ceil(nodes * 1.1); s.F = new Float32Array(s.cap); s.done = new Uint8Array(s.cap);
    s.EX = new Int32Array(s.cap); s.EY = new Int32Array(s.cap); s.EZ = new Int32Array(s.cap);
  }
  if (!s.pos) { const v = Math.ceil(BUILD.maxTris * 0.75) + 64; s.vcap = v; s.pos = new Float32Array(v * 3); s.nrm = new Float32Array(v * 3); s.idx = new Uint32Array(BUILD.maxTris * 3 + 48); }
  if (!shared) shared = s;
  s.busy = true; return s;
}

// The field on the grid. Blocks of BLOCK cells: one value in the middle of a block tells whether the surface can pass
// through it; where it cannot, the block's corners only need the sign, so most of the space is never evaluated.
function* fieldSteps(J) {
  const { P, np, g, S } = J, [nx, ny, nz] = g.n, c = g.c, [x0, y0, z0] = g.lo, F = S.F, done = S.done;
  done.fill(0, 0, nx * ny * nz);
  // Only values within 2 cells of the surface are used as they are. A primitive further than 2.5 cells plus its blend
  // from a point cannot bring the field there under 2.5 cells by itself, and a later one's blend reaches back at most
  // 1.25 times its radius; past that reach it is skipped.
  for (let j = np - 1, after = 0; j >= 0; j--) { P[j * STRIDE + 25] = BUILD.exact ? 1e9 : 2.5 * c + P[j * STRIDE + 16] + 1.25 * after; after = Math.max(after, P[j * STRIDE + 16]); }
  // A block is skipped when even the safe value at its middle says the surface is more than 2 cells from all of its
  // corners (a corner within 2 cells of the surface feeds an edge or a normal). Inside, the blends' reach is added.
  let kmax = 0; for (let j = 0; j < np; j++) kmax = Math.max(kmax, P[j * STRIDE + 16]);
  const X = BUILD.exact ? Infinity : 1, list = new Int32Array(np), halfDiag = BLOCK * c * 0.5 * Math.sqrt(3), skipOut = X * 1.02 * (halfDiag + 2 * c), skipIn = skipOut + kmax * 0.25, walled = g.clamped;
  // the grid's own walls close the surface where a recipe runs out of it
  const bx0 = x0 + 0.5 * c, bx1 = x0 + (nx - 1.5) * c, by0 = y0 + 0.5 * c, by1 = y0 + (ny - 1.5) * c, bz0 = z0 + 0.5 * c, bz1 = z0 + (nz - 1.5) * c;
  const mx = (bx0 + bx1) / 2, my = (by0 + by1) / 2, mz = (bz0 + bz1) / 2, hx = (bx1 - bx0) / 2, hy = (by1 - by0) / 2, hz = (bz1 - bz0) / 2;
  const wall = (x, y, z) => {
    const qx = Math.abs(x - mx) - hx, qy = Math.abs(y - my) - hy, qz = Math.abs(z - mz) - hz;
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0);
  };
  const nbx = Math.ceil((nx - 1) / BLOCK), nby = Math.ceil((ny - 1) / BLOCK), nbz = Math.ceil((nz - 1) / BLOCK);
  // inside a block the surface does pass near, the same test again on its eight sub-blocks of 2 cells
  const subOut = X * 1.02 * (Math.sqrt(3) * c + 2 * c), subIn = subOut + kmax * 0.25;
  const fill = (ix0, iy0, iz0, ix1, iy1, iz1, v) => {
    for (let iz = iz0; iz <= iz1; iz++) for (let iy = iy0; iy <= iy1; iy++) {
      let q = ix0 + nx * (iy + ny * iz);
      for (let ix = ix0; ix <= ix1; ix++, q++) if (!done[q]) { done[q] = 1; F[q] = v; }
    }
  };
  let blocks = 0, n = 0;
  const exact = (ix0, iy0, iz0, ix1, iy1, iz1) => {
    for (let iz = iz0; iz <= iz1; iz++) for (let iy = iy0; iy <= iy1; iy++) {
      let q = ix0 + nx * (iy + ny * iz);
      for (let ix = ix0; ix <= ix1; ix++, q++) {
        if (done[q]) continue; done[q] = 1;
        const x = x0 + ix * c, y = y0 + iy * c, z = z0 + iz * c, d = sdfAt(P, list, n, x, y, z, false);
        F[q] = walled ? Math.max(d, wall(x, y, z)) : d;
        J.evals++;
      }
    }
  };
  for (let bz = 0; bz < nbz; bz++) for (let by = 0; by < nby; by++) for (let bx = 0; bx < nbx; bx++) {
    const ix0 = bx * BLOCK, iy0 = by * BLOCK, iz0 = bz * BLOCK;
    const ix1 = Math.min(ix0 + BLOCK, nx - 1), iy1 = Math.min(iy0 + BLOCK, ny - 1), iz1 = Math.min(iz0 + BLOCK, nz - 1);
    const cx = x0 + (ix0 + ix1) * 0.5 * c, cy = y0 + (iy0 + iy1) * 0.5 * c, cz = z0 + (iz0 + iz1) * 0.5 * c;
    n = 0;
    for (let j = 0; j < np; j++) {
      const o = j * STRIDE;
      const ex = Math.max(P[o + 19] - cx, 0, cx - P[o + 20]), ey = Math.max(P[o + 21] - cy, 0, cy - P[o + 22]), ez = Math.max(P[o + 23] - cz, 0, cz - P[o + 24]);
      const lim = P[o + 25] + halfDiag;
      if (ex * ex + ey * ey + ez * ez <= lim * lim) list[n++] = o;
    }
    if (n === 0) { fill(ix0, iy0, iz0, ix1, iy1, iz1, BIG); continue; }
    let dc = sdfAt(P, list, n, cx, cy, cz, true); if (walled) dc = Math.max(dc, wall(cx, cy, cz));
    if (dc > skipOut || dc < -skipIn) fill(ix0, iy0, iz0, ix1, iy1, iz1, dc);
    else {
      for (let sz = iz0; sz < iz1; sz += 2) for (let sy = iy0; sy < iy1; sy += 2) for (let sx = ix0; sx < ix1; sx += 2) {
        const ex1 = Math.min(sx + 2, ix1), ey1 = Math.min(sy + 2, iy1), ez1 = Math.min(sz + 2, iz1);
        if (ex1 - sx < 2 || ey1 - sy < 2 || ez1 - sz < 2) { exact(sx, sy, sz, ex1, ey1, ez1); continue; }
        const mx_ = x0 + (sx + 1) * c, my_ = y0 + (sy + 1) * c, mz_ = z0 + (sz + 1) * c;
        let ds = sdfAt(P, list, n, mx_, my_, mz_, true); if (walled) ds = Math.max(ds, wall(mx_, my_, mz_));
        if (ds > subOut || ds < -subIn) fill(sx, sy, sz, ex1, ey1, ez1, ds); else exact(sx, sy, sz, ex1, ey1, ez1);
      }
    }
    if (++blocks % 6 === 0) yield;
  }
}

// Marching cubes over the grid: one vertex per crossed edge, shared by every cell that edge belongs to, so the mesh is
// welded and closed. Its normal comes from the field's gradient at the edge's two ends. Returns false when it would
// pass the triangle budget.
function* polySteps(J) {
  const { g, S } = J, [nx, ny, nz] = g.n, c = g.c, [x0, y0, z0] = g.lo, F = S.F, nxy = nx * ny, N = nxy * nz;
  const EX = S.EX, EY = S.EY, EZ = S.EZ; EX.fill(-1, 0, N); EY.fill(-1, 0, N); EZ.fill(-1, 0, N);
  const pos = S.pos, nrm = S.nrm, idx = S.idx, vcap = S.vcap, icap = BUILD.maxTris * 3;
  let nv = 0, ni = 0;
  const ev = new Int32Array(12), g0 = new Float64Array(3), g1 = new Float64Array(3);
  function grad(q, ix, iy, iz, out) {
    out[0] = ix === 0 ? 2 * (F[q + 1] - F[q]) : ix === nx - 1 ? 2 * (F[q] - F[q - 1]) : F[q + 1] - F[q - 1];
    out[1] = iy === 0 ? 2 * (F[q + nx] - F[q]) : iy === ny - 1 ? 2 * (F[q] - F[q - nx]) : F[q + nx] - F[q - nx];
    out[2] = iz === 0 ? 2 * (F[q + nxy] - F[q]) : iz === nz - 1 ? 2 * (F[q] - F[q - nxy]) : F[q + nxy] - F[q - nxy];
  }
  // the vertex on the edge from node q (ix, iy, iz) one step along axis (0 x, 1 y, 2 z)
  function vert(map, q, axis, fa, fb, ix, iy, iz) {
    const have = map[q]; if (have >= 0) return have;
    if (nv >= vcap) return -1;
    const t = fa / (fa - fb), step = axis === 0 ? 1 : axis === 1 ? nx : nxy;
    grad(q, ix, iy, iz, g0); grad(q + step, ix + (axis === 0), iy + (axis === 1), iz + (axis === 2), g1);
    const o = nv * 3;
    pos[o] = x0 + (ix + (axis === 0 ? t : 0)) * c; pos[o + 1] = y0 + (iy + (axis === 1 ? t : 0)) * c; pos[o + 2] = z0 + (iz + (axis === 2 ? t : 0)) * c;
    let gx = g0[0] + (g1[0] - g0[0]) * t, gy = g0[1] + (g1[1] - g0[1]) * t, gz = g0[2] + (g1[2] - g0[2]) * t;
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l;
    nrm[o] = gx; nrm[o + 1] = gy; nrm[o + 2] = gz;
    map[q] = nv; return nv++;
  }
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let iy = 0; iy < ny - 1; iy++) {
      let q = nx * (iy + ny * iz);
      for (let ix = 0; ix < nx - 1; ix++, q++) {
        const f0 = F[q], f1 = F[q + 1], f2 = F[q + 1 + nx], f3 = F[q + nx], f4 = F[q + nxy], f5 = F[q + 1 + nxy], f6 = F[q + 1 + nx + nxy], f7 = F[q + nx + nxy];
        let ci = 0;                                            // a corner's bit is set when it is outside
        if (f0 > 0) ci |= 1; if (f1 > 0) ci |= 2; if (f2 > 0) ci |= 4; if (f3 > 0) ci |= 8;
        if (f4 > 0) ci |= 16; if (f5 > 0) ci |= 32; if (f6 > 0) ci |= 64; if (f7 > 0) ci |= 128;
        const bits = edgeTable[ci]; if (bits === 0) continue;
        if (bits & 1) ev[0] = vert(EX, q, 0, f0, f1, ix, iy, iz);
        if (bits & 2) ev[1] = vert(EY, q + 1, 1, f1, f2, ix + 1, iy, iz);
        if (bits & 4) ev[2] = vert(EX, q + nx, 0, f3, f2, ix, iy + 1, iz);
        if (bits & 8) ev[3] = vert(EY, q, 1, f0, f3, ix, iy, iz);
        if (bits & 16) ev[4] = vert(EX, q + nxy, 0, f4, f5, ix, iy, iz + 1);
        if (bits & 32) ev[5] = vert(EY, q + 1 + nxy, 1, f5, f6, ix + 1, iy, iz + 1);
        if (bits & 64) ev[6] = vert(EX, q + nx + nxy, 0, f7, f6, ix, iy + 1, iz + 1);
        if (bits & 128) ev[7] = vert(EY, q + nxy, 1, f4, f7, ix, iy, iz + 1);
        if (bits & 256) ev[8] = vert(EZ, q, 2, f0, f4, ix, iy, iz);
        if (bits & 512) ev[9] = vert(EZ, q + 1, 2, f1, f5, ix + 1, iy, iz);
        if (bits & 1024) ev[10] = vert(EZ, q + 1 + nx, 2, f2, f6, ix + 1, iy + 1, iz);
        if (bits & 2048) ev[11] = vert(EZ, q + nx, 2, f3, f7, ix, iy + 1, iz);
        const t0 = ci << 4;
        for (let i = 0; triTable[t0 + i] !== -1; i += 3) {
          const a = ev[triTable[t0 + i]], b = ev[triTable[t0 + i + 1]], d = ev[triTable[t0 + i + 2]];
          if (a < 0 || b < 0 || d < 0 || ni + 3 > icap) { J.over = true; J.overAt = Math.max(iz / (nz - 1), 0.05); return; }
          idx[ni] = a; idx[ni + 1] = b; idx[ni + 2] = d; ni += 3;     // the tables' order: the outside faces out
        }
      }
    }
    yield;
  }
  J.nv = nv; J.ni = ni;
}

// Spike sites: spread over the surface as densely as the orb's (no two closer than SP, about 2 cm), each vertex within
// FOOT of its nearest site (on the same side of a thin part) rises with it along the site's normal. Most stay down; a
// fingertip calls up the ones near it, and a few stir by themselves.
function* spikeSteps(J) {
  const { S, nv } = J, pos = S.pos, nrm = S.nrm, FOOT = J.foot, SP = FOOT * 2.1;
  const site = new Float32Array(nv * 4).fill(-1), axis = new Float32Array(nv * 3);
  const lo = J.g.lo, inv = 1 / SP, X = Math.max(1, Math.ceil((J.g.hi[0] - lo[0]) * inv) + 1), Y = Math.max(1, Math.ceil((J.g.hi[1] - lo[1]) * inv) + 1), Z = Math.max(1, Math.ceil((J.g.hi[2] - lo[2]) * inv) + 1);
  const cap = Math.min(nv, 900), head = new Int32Array(X * Y * Z).fill(-1), next = new Int32Array(cap + 1), sites = new Int32Array(cap + 1);
  let ns = 0, seed = 0x2f6b1d3 ^ nv;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const order = new Uint32Array(nv); for (let i = 0; i < nv; i++) order[i] = i;
  for (let i = nv - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  function near(v, r, mind) {                                     // the nearest site to vertex v within r, facing its way, or -1
    const o = v * 3, x = pos[o], y = pos[o + 1], z = pos[o + 2], nx = nrm[o], ny = nrm[o + 1], nz = nrm[o + 2];
    const cx = Math.floor((x - lo[0]) * inv), cy = Math.floor((y - lo[1]) * inv), cz = Math.floor((z - lo[2]) * inv);
    let best = -1, bd = r * r;
    for (let k = cz - 1; k <= cz + 1; k++) {
      if (k < 0 || k >= Z) continue;
      for (let j = cy - 1; j <= cy + 1; j++) {
        if (j < 0 || j >= Y) continue;
        for (let i = cx - 1; i <= cx + 1; i++) {
          if (i < 0 || i >= X) continue;
          for (let s = head[i + X * (j + Y * k)]; s >= 0; s = next[s]) {
            const w = sites[s] * 3, ex = pos[w] - x, ey = pos[w + 1] - y, ez = pos[w + 2] - z, d2 = ex * ex + ey * ey + ez * ez;
            if (d2 < bd && nrm[w] * nx + nrm[w + 1] * ny + nrm[w + 2] * nz > mind) { bd = d2; best = s; }
          }
        }
      }
    }
    return best;
  }
  for (let k = 0; k < nv && ns < cap; k++) {                     // sites, no two closer than SP
    const v = order[k];
    if (near(v, SP, -2) >= 0) continue;
    const o = v * 3, h = Math.floor((pos[o] - lo[0]) * inv) + X * (Math.floor((pos[o + 1] - lo[1]) * inv) + Y * Math.floor((pos[o + 2] - lo[2]) * inv));
    next[ns] = head[h]; head[h] = ns; sites[ns++] = v;
    if (k % 3000 === 2999) yield;
  }
  yield;
  for (let v = 0; v < nv; v++) {                                  // each vertex to its nearest site, on the same side
    const s = near(v, FOOT, 0.5);
    if (s >= 0) {
      const w = sites[s] * 3, o = v * 3;
      site[v * 4] = pos[w]; site[v * 4 + 1] = pos[w + 1]; site[v * 4 + 2] = pos[w + 2]; site[v * 4 + 3] = (s * 0.6180339887) % 1;
      axis[o] = nrm[w]; axis[o + 1] = nrm[w + 1]; axis[o + 2] = nrm[w + 2];
    }
    if (v % 3000 === 2999) yield;
  }
  J.site = site; J.axis = axis; J.sites = ns;
}

// A recipe to a mesh, a slice at a time: job.step(ms) until it says true. job.out: { geometry, tris, verts, ms, ... }
// (geometry null when there was nothing to draw).
function makeJob(spec, worldScale, res = BUILD.res) {
  const C = compile(spec.prims);
  const J = { spec, C, P: C.P, np: C.n, res, ms: 0, evals: 0, over: false, out: null, tries: 0, nv: 0, ni: 0, S: null };
  const release = () => { if (J.S) { J.S.busy = false; J.S = null; } };
  J.it = (function* () {
    try {
      for (;;) {
        J.g = gridFor(C, J.res); J.S = scratch(J.g.n[0] * J.g.n[1] * J.g.n[2]); J.over = false; J.evals = 0; J.nv = 0; J.ni = 0;
        let t = performance.now(); yield* fieldSteps(J); J.tField = (J.tField || 0) + performance.now() - t;
        t = performance.now(); yield* polySteps(J); J.tPoly = (J.tPoly || 0) + performance.now() - t;
        if (!J.over) break;
        release(); J.tries++;                                          // too fine for the triangle budget: coarser
        if (J.res <= BUILD.minRes) { J.nv = J.ni = 0; break; }
        J.res = Math.max(BUILD.minRes, Math.min(Math.floor(J.res * 0.9), Math.floor(J.res * Math.sqrt(0.85 * J.overAt))));   // from how far it got
      }
      if (!J.ni || !J.S) { J.out = { geometry: null, tris: 0, verts: 0, ms: J.ms, res: J.res }; return; }
      J.foot = Math.max(0.01 / worldScale, 2.0 * J.g.c);              // a spike's footprint: about 1 cm, as on the orb, never under 2 cells
      let t2 = performance.now(); yield* spikeSteps(J); J.tSpike = performance.now() - t2;
      const S = J.S, nv = J.nv, ni = J.ni, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(S.pos.slice(0, nv * 3), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(S.nrm.slice(0, nv * 3), 3));
      geo.setAttribute('aAxis', new THREE.BufferAttribute(J.axis, 3));
      geo.setAttribute('aSite', new THREE.BufferAttribute(J.site, 4));
      geo.setIndex(new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(S.idx.subarray(0, ni)) : S.idx.slice(0, ni), 1));
      geo.computeBoundingBox(); geo.computeBoundingSphere(); geo.boundingSphere.radius *= 1.4;
      J.out = { geometry: geo, tris: ni / 3, verts: nv, ms: 0, res: J.res, cells: J.g.n.map((n) => n - 1), cell: J.g.c, foot: J.foot, sites: J.sites,
                evals: J.evals, tries: J.tries, box: geo.boundingBox.clone(), phases: [J.tField, J.tPoly, J.tSpike].map((v) => +(v || 0).toFixed(1)) };
    } finally { release(); }
  })();
  J.longest = 0;
  J.step = (budget) => {                                                // run for at most budget ms; true when finished
    const t0 = performance.now();
    for (;;) {
      const t1 = performance.now(), r = J.it.next(); J.longest = Math.max(J.longest, performance.now() - t1);
      if (r.done) { J.ms += performance.now() - t0; J.out.ms = J.ms; J.out.longest = J.longest; return true; }
      if (performance.now() - t0 >= budget) { J.ms += performance.now() - t0; return false; }
    }
  };
  J.cancel = () => { try { J.it.return(); } catch (e) { /* already done */ } release(); };
  return J;
}

// ---------------------------------------------------------------- the look
const sculptVertex = /* glsl */`
  attribute vec3 aAxis;      // the normal of this vertex's spike site
  attribute vec4 aSite;      // that site (sculpture units) and its seed; a seed below 0: no spike here
  uniform float uTime;
  uniform float uP;          // 0 a drop .. 1 the shape (it grows from the bottom and melts from the top)
  uniform float uSpread;
  uniform float uBounce;     // the springy pop as it settles
  uniform vec3 uSeedPt;      // the middle of the drop it grows from, and its radius (sculpture units)
  uniform float uBlobR;
  uniform vec2 uYs;          // its lowest and highest y
  uniform float uWob;        // a slow wobble, and a quicker jiggle after it was moved (sculpture units)
  uniform float uJig;
  uniform float uLen;        // a spike's length at full pull, its footprint's radius (sculpture units)
  uniform float uFoot;
  uniform float uIdle;       // how much a few spikes stir by themselves
  uniform float uMeters;     // metres per sculpture unit
  uniform vec3 uFinger[2];   // fingertips in sculpture units
  uniform float uPull[2];
  varying vec3 vView;
  varying vec3 vNormal;
  varying float vTip;
  float field(vec3 site, vec3 axis) {
    float f = 0.0;
    for (int i = 0; i < 2; i++) {
      vec3 to = uFinger[i] - site; float l = length(to), m = l * uMeters;
      float facing = max(0.0, dot(axis, to / max(l, 1e-5)));
      f += uPull[i] * facing * facing / (1.0 + 500.0 * m * m);
    }
    return f;
  }
  void main() {
    float w = clamp((position.y - uYs.x) / max(uYs.y - uYs.x, 1e-4), 0.0, 1.0);
    float k = clamp(uP * (1.0 + uSpread) - uSpread * w, 0.0, 1.0);
    k = k * k * (3.0 - 2.0 * k);
    vec3 dir = position - uSeedPt; float dl = length(dir); dir = dl > 1e-5 ? dir / dl : vec3(0.0, 1.0, 0.0);
    vec3 p = mix(uSeedPt + dir * uBlobR, position, k);
    vec3 n = normalize(mix(dir, normal, k));
    p = uSeedPt + (p - uSeedPt) * (1.0 + uBounce);
    float wob = 0.6 * sin(uTime * 1.3 + dot(position, vec3(3.1, 4.3, 2.7))) + 0.4 * sin(uTime * 2.3 + dot(position, vec3(-5.2, 2.9, 4.1)));
    float jig = sin(uTime * 17.0 + position.y * 9.0 + position.x * 5.0);
    p += n * (uWob * wob + uJig * jig) * k;
    float tip = 0.0;
    if (aSite.w >= 0.0) {
      vec3 rel = position - aSite.xyz;
      vec3 radial = rel - aAxis * dot(rel, aAxis); float r = length(radial);
      float t = clamp(1.0 - r / uFoot, 0.0, 1.0), h = t * t * t * (3.0 - 2.0 * t);
      float wander = 0.5 + 0.5 * sin(uTime * (0.7 + aSite.w * 1.3) + aSite.w * 40.0);
      float idle = uIdle * wander * step(0.92, fract(aSite.w * 7.31));   // one site in twelve or so
      float s = min(1.5, idle + field(aSite.xyz, aAxis)) * smoothstep(0.85, 1.0, k);
      p += aAxis * (h * s * uLen);
      float slope = s * uLen * (9.0 * t * t - 8.0 * t * t * t) / uFoot;   // the sides of the spike catch the light
      if (r > 1e-6) n = normalize(n + (radial / r) * slope);
      tip = h * s;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz; vNormal = normalize(normalMatrix * n); vTip = tip;
    gl_Position = projectionMatrix * mv;
  }
`;
const sculptFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  varying vec3 vView;
  varying vec3 vNormal;
  varying float vTip;
  ${GOO_SHADE}
  void main() {
    vec3 n = normalize(vNormal), v = normalize(-vView);
    vec3 col = gooShadeN(vView, n, uRim, uGlow, vTip * 1.5);
    // the shared look lights what faces up toward its key; a sculpture has walls too, so a window to the side
    // gives them a long highlight, and a soft one from the other side
    if (dot(n, v) < 0.0) n = -n;
    vec3 r = reflect(-v, n);
    float lh = length(r.xz), band = lh > 1e-3 ? pow(max(dot(r.xz / lh, vec2(0.82, 0.572)), 0.0), 90.0) : 0.0;   // a tall softbox to the right
    float side = band * smoothstep(-0.75, -0.2, r.y) * smoothstep(0.85, 0.45, r.y) * 0.5 + smoothstep(0.62, 0.95, dot(r, normalize(vec3(-0.85, 0.0, 0.5)))) * 0.05;
    #ifdef GOO_TINT
    col += uTint * side;
    #else
    col += vec3(side);
    #endif
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------- three to start with
// A capsule from a to b ([x, y], at depth z), for limbs and tails.
function seg(a, b, r, blend = 0.03, z = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  return { shape: 'capsule', at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z], size: [r, len / 2], rot: [0, 0, Math.atan2(-dx, dy) * 180 / Math.PI], blend };
}
// Built facing +x where they have a face (they show you their side), standing on their lowest point.
export const DEMOS = {
  mushroom: { name: 'mushroom', scale: 0.13, place: 'front', tint: 'mood', prims: [
    { shape: 'ellipsoid', at: [-0.08, 0.2, 0], size: [0.62, 0.34, 0.62] },                                          // the cap
    { shape: 'ellipsoid', at: [-0.08, 0.02, 0], size: [0.54, 0.17, 0.54], cut: true, blend: 0.08 },                 // hollowed under
    { shape: 'capsule', at: [-0.08, -0.27, 0], size: [0.13, 0.36], blend: 0.12 },                                   // the stem, up into the cap
    { shape: 'sphere', at: [-0.08, -0.62, 0], size: [0.2], blend: 0.14 },                                           // its foot
    { shape: 'torus', at: [-0.08, -0.08, 0], size: [0.15, 0.035], blend: 0.05 },                                    // the skirt
    { shape: 'sphere', at: [-0.3, 0.43, 0.22], size: [0.075], blend: 0.03 },                                        // spots on the cap
    { shape: 'sphere', at: [0.2, 0.42, -0.12], size: [0.07], blend: 0.03 },
    { shape: 'sphere', at: [-0.12, 0.52, -0.22], size: [0.06], blend: 0.03 },
    { shape: 'sphere', at: [0.05, 0.36, 0.38], size: [0.065], blend: 0.03 },
    { shape: 'sphere', at: [-0.45, 0.3, -0.25], size: [0.06], blend: 0.03 },
    { shape: 'ellipsoid', at: [0.62, -0.38, 0.1], size: [0.25, 0.13, 0.25], blend: 0.03 },                           // a little one beside it
    { shape: 'ellipsoid', at: [0.62, -0.46, 0.1], size: [0.21, 0.07, 0.21], cut: true, blend: 0.04 },
    { shape: 'capsule', at: [0.62, -0.56, 0.1], size: [0.065, 0.14], blend: 0.07 },
    { shape: 'ellipsoid', at: [0.26, -0.72, 0.05], size: [0.62, 0.05, 0.4], blend: 0.12 },                           // the ground they stand on
  ] },
  jerboa: { name: 'jerboa', scale: 0.12, place: 'front', tint: 'mood', prims: [
    { shape: 'ellipsoid', at: [0.08, -0.12, 0], size: [0.24, 0.29, 0.2], rot: [0, 0, -22] },                       // body, leaning forward
    { shape: 'sphere', at: [0.28, 0.26, 0], size: [0.165], blend: 0.12 },                                          // head
    { shape: 'ellipsoid', at: [0.43, 0.22, 0], size: [0.11, 0.075, 0.08], rot: [0, 0, -15], blend: 0.07 },         // snout
    { shape: 'sphere', at: [0.535, 0.2, 0], size: [0.028], blend: 0.025 },                                         // nose
    { shape: 'ellipsoid', at: [0.17, 0.57, 0.085], size: [0.13, 0.25, 0.035], rot: [14, 0, 24], blend: 0.04 },      // the big ears
    { shape: 'ellipsoid', at: [0.27, 0.6, -0.085], size: [0.13, 0.25, 0.035], rot: [-14, 0, 8], blend: 0.04 },
    { shape: 'sphere', at: [0.36, 0.31, 0.115], size: [0.042], blend: 0.012 },                                     // eyes
    { shape: 'sphere', at: [0.36, 0.31, -0.115], size: [0.042], blend: 0.012 },
    { shape: 'ellipsoid', at: [0.02, -0.3, 0.12], size: [0.17, 0.15, 0.09], rot: [0, 0, -25], blend: 0.07 },        // haunches
    { shape: 'ellipsoid', at: [0.02, -0.3, -0.12], size: [0.17, 0.15, 0.09], rot: [0, 0, -25], blend: 0.07 },
    seg([-0.07, -0.36], [0.01, -0.6], 0.038, 0.04, 0.14), seg([-0.07, -0.36], [0.01, -0.6], 0.038, 0.04, -0.14),   // shins
    seg([-0.01, -0.635], [0.28, -0.655], 0.033, 0.035, 0.14), seg([-0.01, -0.635], [0.28, -0.655], 0.033, 0.035, -0.14),   // long feet
    { shape: 'sphere', at: [0.29, -0.65, 0.14], size: [0.04], blend: 0.02 }, { shape: 'sphere', at: [0.29, -0.65, -0.14], size: [0.04], blend: 0.02 },
    seg([0.24, 0.02], [0.32, -0.1], 0.027, 0.04, 0.08), seg([0.24, 0.02], [0.32, -0.1], 0.027, 0.04, -0.08),     // little arms
    { shape: 'sphere', at: [0.325, -0.11, 0.08], size: [0.032], blend: 0.015 }, { shape: 'sphere', at: [0.325, -0.11, -0.08], size: [0.032], blend: 0.015 },
    seg([-0.12, -0.36], [-0.37, -0.52], 0.042, 0.06), seg([-0.37, -0.52], [-0.64, -0.58], 0.035, 0.03),           // the long tail
    seg([-0.64, -0.58], [-0.82, -0.52], 0.03, 0.03),
    { shape: 'ellipsoid', at: [-0.88, -0.47, 0], size: [0.1, 0.055, 0.055], rot: [0, 0, -19], blend: 0.04 },       // its tuft
  ] },
  mug: { name: 'mug', scale: 0.11, place: 'front', tint: 'mood', prims: [
    { shape: 'cylinder', at: [-0.1, -0.05, 0], size: [0.44, 0.5] },                                                 // the body
    { shape: 'torus', at: [-0.1, 0.43, 0], size: [0.41, 0.045], blend: 0.03 },                                     // a round lip
    { shape: 'torus', at: [0.38, -0.02, 0], size: [0.22, 0.065], rot: [90, 0, 0], blend: 0.05 },                   // the handle
    { shape: 'cylinder', at: [-0.1, 0.42, 0], size: [0.36, 0.22], cut: true, blend: 0.04 },                        // hollowed down to the coffee
    { shape: 'sphere', at: [-0.2, 0.2, 0.12], size: [0.045], blend: 0.02 },                                        // a bubble or two on it
    { shape: 'sphere', at: [-0.13, 0.2, 0.17], size: [0.03], blend: 0.015 },
    { shape: 'capsule', at: [-0.36, 0.05, 0.34], size: [0.04, 0.16], blend: 0.05 },                                 // a drip down its side
    { shape: 'sphere', at: [-0.36, -0.13, 0.35], size: [0.055], blend: 0.04 },
  ] },
};
export const DEMO_ORDER = ['mushroom', 'jerboa', 'mug'];

// ---------------------------------------------------------------- the sculptures
// rim: the orb's uniforms, or its uRim (the mood's colour, which a sculpture with tint 'mood' wears).
export function createSculpt(scene, rim, opts = {}) {
  const rimUniform = rim && rim.uRim ? rim.uRim : rim && rim.value ? rim : { value: new THREE.Color(0x4dffc3) };
  const S = { items: [], on: { sound: null, made: null, cleared: null }, preview: null, useHands: false, headOverride: null, live: false,
              stats: { made: 0, reshaped: 0, cleared: 0, rejected: 0, dropped: 0, builds: 0, slice: 0, slices: [] }, last: null, opts, demoAt: -1, clock: 0 };
  const time = { value: 0 };
  const root = new THREE.Group(); root.name = 'sculptures'; scene.add(root);
  const dropGeometry = new THREE.SphereGeometry(1, 28, 18);
  const sfx = (name, at) => { if (S.on.sound && at) S.on.sound(name, at); };
  // a state change, kept in its trace (the last 24, with how far it had grown and the clock), for checks and consoles
  const become = (it, state) => { it.state = state; it.trace.push([state, +it.P.toFixed(4), +S.clock.toFixed(3)]); if (it.trace.length > 24) it.trace.shift(); };
  const queue = [];                                            // build jobs, the oldest first
  let count = 0;

  // ---- where your head is, where the orb is, the room
  const head = { eye: new THREE.Vector3(0, 1.5, 0.5), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) };
  const orbAt = { pos: new THREE.Vector3(0, 1.25, -0.7), shown: true, radius: 0.085 };
  let room = null;
  const UP = new THREE.Vector3(0, 1, 0);

  // ---- a recipe's box (sculpture units) and how big it stands (m)
  function bounds(C, scale) {
    const L = LIMITS.bounds, b = C.box;
    const min = new THREE.Vector3(Math.max(b.minX, -L), Math.max(b.minY, -L), Math.max(b.minZ, -L)), max = new THREE.Vector3(Math.min(b.maxX, L), Math.min(b.maxY, L), Math.min(b.maxZ, L));
    const center = min.clone().add(max).multiplyScalar(0.5), half = max.clone().sub(min).multiplyScalar(0.5);
    return { min, max, center, half, scale, radius: half.length() * scale, foot: Math.hypot(half.x, half.z) * scale };
  }
  const dropRadius = (b) => clamp(0.26 * Math.max(b.half.x, b.half.y, b.half.z) * b.scale, 0.013, 0.05);

  // ---- placing: where its anchor goes (the middle of the shape, or on a table the middle of its underside), and its
  // yaw (its +z toward you)
  const _f = new THREE.Vector3(), _s = new THREE.Vector3(), _t = new THREE.Vector3(), _c = new THREE.Vector3();
  function flatForward(out) {
    out.copy(head.fwd).setY(0); if (out.lengthSq() < 0.01) out.copy(head.up).setY(0); if (out.lengthSq() < 1e-6) out.set(0, 0, -1); return out.normalize();
  }
  function viewer(out) { return S.preview && !S.live ? S.preview.camera.getWorldPosition(out) : out.copy(head.eye); }
  function frontSpot(b, out) {
    if (S.preview && !S.live) {                               // the flat preview: a fixed spot in the camera's view
      const cam = S.preview.camera; cam.updateMatrixWorld(true);
      return out.set(...S.preview.at).applyMatrix4(cam.matrixWorld);
    }
    flatForward(_f);
    out.copy(head.eye).addScaledVector(_f, Math.max(PLACE.ahead, 0.25 + b.radius)); out.y = head.eye.y - PLACE.chest;
    out.y = Math.max(out.y, (room && room.known ? room.floorY : 0) + b.half.y * b.scale + 0.05);
    return out;
  }
  function tableSpot(b, out) {
    if (!room || !room.known) return null;
    const eye = viewer(_t), good = new Set(['table', 'desk', 'bed']), perch = room.perches ? room.perches() : [];
    let best = null, bestD = PLACE.reach, bestGood = false;
    for (const o of room.obstacles || []) {
      const isGood = good.has(o.label);
      if ((!isGood && !perch.includes(o)) || o.top - (room.floorY || 0) > 1.5) continue;
      const d = Math.hypot(clamp(eye.x, o.minX, o.maxX) - eye.x, clamp(eye.z, o.minZ, o.maxZ) - eye.z);
      if (d < PLACE.reach && ((isGood && !bestGood) || (isGood === bestGood && d < bestD))) { best = o; bestD = d; bestGood = isGood; }
    }
    if (!best) return null;
    const r = b.foot + PLACE.edge, ix = Math.min(r, (best.maxX - best.minX) / 2), iz = Math.min(r, (best.maxZ - best.minZ) / 2);
    return { top: best, at: out.set(clamp(eye.x, best.minX + ix, best.maxX - ix), best.top + PLACE.lift, clamp(eye.z, best.minZ + iz, best.maxZ - iz)) };
  }
  function orbSpot(b, out) {
    const eye = viewer(_t);
    _f.subVectors(orbAt.pos, eye).setY(0); if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1); _f.normalize();
    _s.crossVectors(_f, UP).normalize();                       // to the right of the orb, as you see it
    return out.copy(orbAt.pos).addScaledVector(_s, orbAt.radius + PLACE.gap + b.foot);
  }
  // Clear of the others: it slides sideways (right, then left, then further) until it touches none.
  function clearOf(it, at, side) {
    for (let k = 0; k < 6; k++) {
      const hit = S.items.find((o) => o !== it && !o.leaving && o.anchorWorld && o.anchorWorld.distanceTo(at) < o.b.radius * o.user + it.b.radius + 0.03);
      if (!hit) break;
      at.addScaledVector(side, (k % 2 === 0 ? 1 : -1) * (hit.b.radius * hit.user + it.b.radius + 0.04) * (1 + Math.floor(k / 2)));
    }
    return at;
  }
  function place(it) {
    const b = it.b; let at = null; it.anchor = 'center'; it.on = null;
    if (it.spec.place === 'table') { const t = tableSpot(b, _c); if (t) { at = t.at; it.anchor = 'bottom'; it.on = t.top; } }
    if (!at && it.spec.place === 'orb') at = orbSpot(b, _c);
    if (!at) at = frontSpot(b, _c);
    _f.subVectors(viewer(_t), at).setY(0); if (_f.lengthSq() < 1e-6) _f.set(0, 0, 1); _f.normalize();
    it.yaw = Math.atan2(_f.x, _f.z);
    _s.crossVectors(UP, _f).normalize();                       // your right, seen from where you are
    it.anchorWorld = clearOf(it, at.clone(), _s);
    fit(it);
  }
  const _q = new THREE.Quaternion(), _l = new THREE.Vector3(), _w = new THREE.Vector3();
  const size = (it) => it.spec.scale * it.user;
  function anchorLocal(it, out) { const b = it.b; return out.set(b.center.x, it.anchor === 'bottom' ? b.min.y : b.center.y, b.center.z); }
  function fit(it) {                                           // its origin from its anchor
    _q.setFromAxisAngle(UP, it.yaw);
    it.pos.copy(it.anchorWorld).sub(anchorLocal(it, _l).multiplyScalar(size(it)).applyQuaternion(_q));
  }
  function syncMesh(it) {
    it.mesh.position.copy(it.pos); it.mesh.quaternion.setFromAxisAngle(UP, it.yaw); it.mesh.scale.setScalar(size(it)); it.mesh.updateMatrixWorld(true);
  }
  // where its drop lands and the shape grows from: the middle, or just over the table
  function seedLocal(it, out) {
    const b = it.b, r = it.dropR / size(it);
    return it.anchor === 'bottom' ? out.set(b.center.x, b.min.y + r, b.center.z) : out.copy(b.center);
  }
  function seedWorld(it, out) { _q.setFromAxisAngle(UP, it.yaw); return seedLocal(it, out).multiplyScalar(size(it)).applyQuaternion(_q).add(it.pos); }

  // ---- the drop: out of the orb (or out of the air in front of you) to the spot, and home again
  function launch(it, from, to, mode) {
    const F = it.flight; F.from.copy(from); F.to.copy(to); F.t = 0; F.mode = mode;
    const d = from.distanceTo(to); F.T = clamp(0.3 + 0.2 * d, 0.35, 0.8);
    F.ctrl.addVectors(from, to).multiplyScalar(0.5).addScaledVector(UP, Math.min(0.25, 0.06 + 0.1 * d));
    it.drop.visible = true; it.drop.position.copy(from); it.dropU.uWobble.value = 1;
  }
  function source(to, out) {
    if (orbAt.shown && orbAt.pos.distanceTo(to) < 4) return { from: out.subVectors(to, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.85).add(orbAt.pos), orb: true };
    return { from: out.copy(head.eye).addScaledVector(head.fwd, 0.25).addScaledVector(head.up, -0.15), orb: false };
  }
  function goHome(it) {                                        // melted into its drop: back into the orb, or gone where it is
    if (it.mesh) it.mesh.visible = false;
    const at = it.drop.visible ? it.drop.position.clone() : seedWorld(it, new THREE.Vector3());
    if (orbAt.shown && orbAt.pos.distanceTo(at) < 4) {
      launch(it, at, _w.subVectors(at, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.6).add(orbAt.pos), 'home'); become(it, 'home');
    } else { become(it, 'pop'); it.flight.t = 0; it.drop.visible = true; it.drop.position.copy(at); }
  }

  // ---- making
  function material(it) {
    const u = {
      uTime: time, uP: { value: 0 }, uSpread: { value: MOTION.spread }, uBounce: { value: 0 }, uSeedPt: { value: new THREE.Vector3() }, uBlobR: { value: 0.1 },
      uYs: { value: new THREE.Vector2(-1, 1) }, uWob: { value: 0 }, uJig: { value: 0 }, uLen: { value: 0.05 }, uFoot: { value: 0.05 }, uIdle: { value: 0.22 }, uMeters: { value: 0.15 },
      uFinger: { value: [new THREE.Vector3(99, 99, 99), new THREE.Vector3(99, 99, 99)] }, uPull: { value: [0, 0] },
      uRim: it.rim, uGlow: { value: 0.12 }, uTint: TINT,
    };
    return new THREE.ShaderMaterial({ vertexShader: sculptVertex, fragmentShader: sculptFragment, uniforms: u, defines: TINTED });
  }
  const rimFor = (tint) => (TINTS[tint] ? { value: TINTS[tint].clone() } : rimUniform);
  function build(it, spec = it.spec) {                          // a build for it; one still running for it is dropped
    cancel(it);
    it.job = makeJob(spec, spec.scale); it.job.for = it; queue.push(it.job);
  }
  function cancel(it) {
    if (!it.job) return;
    const i = queue.indexOf(it.job); if (i >= 0) queue.splice(i, 1);
    it.job.cancel(); it.job = null;
  }
  function adopt(it) {                                         // a finished build becomes its shape (while it is a drop)
    const out = it.job.out; it.job = null;
    if (!out || !out.geometry) { it.failed = true; return false; }
    if (it.mesh) { root.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh.material.dispose(); }
    it.mesh = new THREE.Mesh(out.geometry, material(it)); it.mesh.frustumCulled = false; it.mesh.visible = false; it.mesh.name = 'sculpture ' + it.id;
    it.u = it.mesh.material.uniforms; it.built = out; root.add(it.mesh);
    it.u.uYs.value.set(out.box.min.y, out.box.max.y); it.u.uFoot.value = out.foot; it.u.uLen.value = out.foot * 1.8;
    S.stats.builds++;
    return true;
  }
  function take(it, spec, b) {                                 // a recipe for it: its numbers, its colour, its drop
    it.spec = spec; it.name = spec.name; it.b = b; it.dropR = dropRadius(b);
    const want = rimFor(spec.tint);
    if (!(want === rimUniform && it.rim === rimUniform)) { it.rim = want; it.dropU.uRim = it.rim; if (it.u) it.u.uRim = it.rim; }
  }
  S.make = (raw) => {
    const r = checkSpec(raw);
    S.stats.dropped += r.dropped || 0;
    if (!r.ok) { S.stats.rejected++; S.last = { ok: false, why: r.why }; return null; }
    const spec = r.spec; if (!spec.id) spec.id = 'sculpture-' + (count + 1);
    const b = bounds(compile(spec.prims), spec.scale);
    S.last = { ok: true, id: spec.id, dropped: r.dropped };
    const old = S.items.find((o) => o.id === spec.id && !o.leaving);
    if (old) {                                                 // the same one again: it reshapes where it stands
      S.stats.reshaped++;
      if (old.state === 'fly' || old.state === 'wait') { take(old, spec, b); fit(old); build(old); }
      else { old.next = { spec, b }; build(old, spec); if (old.state !== 'reform') { become(old, 'reform'); sfx('gather', old.anchorWorld); } }
      if (S.on.made) S.on.made(old);
      return old;
    }
    const standing = S.items.filter((o) => !o.leaving).sort((a, c) => a.born - c.born);
    while (standing.length >= LIMITS.keep) clearOne(standing.shift());    // a fourth replaces the oldest
    count++;
    const it = {
      id: spec.id, name: '', spec: null, b: null, born: count, user: 1, yaw: 0, pos: new THREE.Vector3(), anchor: 'center', anchorWorld: null, on: null,
      state: 'fly', P: 0, bounceT: 9, jiggle: 0, leaving: false, failed: false, mesh: null, u: null, job: null, next: null, built: null, rim: rimUniform,
      flight: { from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 0, T: 0.5, mode: 'fly', fromOrb: false },
      hands: [], two: null, off: new THREE.Vector3(), glow: 0, pull: [0, 0], dropR: 0.02, trace: [['fly', 0, +S.clock.toFixed(3)]],
    };
    it.dropU = { uRim: it.rim, uGlow: { value: 0.22 }, uTint: TINT, uTime: time, uWobble: { value: 0 } };
    it.drop = new THREE.Mesh(dropGeometry, new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: it.dropU, defines: TINTED }));
    it.drop.frustumCulled = false; it.drop.visible = false; it.drop.name = 'sculpture drop ' + it.id; root.add(it.drop);
    take(it, spec, b);
    S.items.push(it);
    place(it); build(it);
    const land = seedWorld(it, new THREE.Vector3()), src = source(land, new THREE.Vector3());
    launch(it, src.from, land, 'fly'); it.flight.fromOrb = src.orb;
    it.drop.scale.setScalar(src.orb ? it.dropR : 1e-4);
    sfx(src.orb ? 'pluck' : 'bead', src.from);
    S.stats.made++;
    if (S.on.made) S.on.made(it);
    return it;
  };
  function clearOne(it) {
    if (!it || it.leaving) return;
    S.stats.cleared++; it.leaving = true; it.next = null; cancel(it); letGoOf(it);
    if (it.state === 'fly' || it.state === 'wait') goHome(it);              // still a drop: it turns back
    else { become(it, 'melt'); sfx('gather', it.anchorWorld); }
    if (S.on.cleared) S.on.cleared(it);
  }
  S.clear = (id) => {
    const all = id === '*' || id === undefined;
    const list = S.items.filter((o) => !o.leaving && (all || o.id === String(id)));
    list.forEach(clearOne);
    return list.length;
  };
  // Everything gone at once (entering or leaving the headset).
  S.reset = () => { for (const it of S.items) dispose(it); S.items.length = 0; queue.length = 0; grip[0] = grip[1] = null; };
  function dispose(it) {
    cancel(it);
    if (it.mesh) { root.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh.material.dispose(); it.mesh = null; }
    root.remove(it.drop); it.drop.material.dispose();
    for (let i = 0; i < 2; i++) if (grip[i] === it) grip[i] = null;
  }

  // A message from Aevren. Never throws; what it cannot use it counts (S.stats.rejected, and S.last says why).
  S.handle = (m) => {
    try {
      if (!m || typeof m !== 'object' || (m.type !== undefined && m.type !== 'headset_sculpt')) { S.stats.rejected++; return false; }
      if (m.action === 'make') return !!S.make(m);
      if (m.action === 'clear') {
        if (typeof m.id !== 'string' && !finite(m.id)) { S.stats.rejected++; S.last = { ok: false, why: 'no id' }; return false; }
        return S.clear(m.id === '*' ? '*' : String(m.id).trim()) > 0;
      }
      S.stats.rejected++; S.last = { ok: false, why: 'unknown action' }; return false;
    } catch (e) { S.stats.rejected++; S.last = { ok: false, why: String(e && e.message) }; return false; }
  };
  // One of the three to start with. No name: the next of them, as one sculpture, so it reshapes from one to the next.
  S.demo = (name, more = {}) => {
    if (!DEMOS[name]) { S.demoAt = (S.demoAt + 1) % DEMO_ORDER.length; name = DEMO_ORDER[S.demoAt]; } else S.demoAt = DEMO_ORDER.indexOf(name);
    return S.make({ ...DEMOS[name], id: 'demo', ...more });
  };
  S.demos = DEMO_ORDER.slice();
  // For checks: a recipe (or a list of primitives) straight to a mesh, all at once.
  S.build = (raw, scale) => {
    const r = checkSpec(Array.isArray(raw) ? { prims: raw } : raw); if (!r.ok) return null;
    const J = makeJob(r.spec, scale || r.spec.scale); J.step(1e9); return J.out;
  };
  S.get = (id) => S.items.find((o) => o.id === id && !o.leaving) || null;
  S.check = checkSpec;

  // ---- hands: pinch one to move it; pinch it with both to scale and turn it
  const grip = [null, null], was = [false, false];
  let handsNow = [];
  const _m = new THREE.Matrix4(), _loc = new THREE.Vector3();
  const grabbable = (it) => !it.leaving && it.mesh && it.mesh.visible && (it.state === 'live' || it.state === 'grow');
  function within(it, p, margin) {                             // p in its box, give or take margin metres?
    _m.copy(it.mesh.matrixWorld).invert(); _loc.copy(p).applyMatrix4(_m);
    const b = it.b, ex = Math.max(b.min.x - _loc.x, 0, _loc.x - b.max.x), ey = Math.max(b.min.y - _loc.y, 0, _loc.y - b.max.y), ez = Math.max(b.min.z - _loc.z, 0, _loc.z - b.max.z);
    return Math.hypot(ex, ey, ez) * size(it) <= margin;
  }
  function grab(i, h) {
    let best = null, bestD = 9;
    for (const it of S.items) {
      if (!grabbable(it) || it.hands.length >= 2) continue;
      const second = it.hands.length === 1;
      if (!within(it, h.pinchAt, second ? 0.12 : 0.03)) continue;
      const d = h.pinchAt.distanceTo(it.anchorWorld) - (second ? 1 : 0);
      if (d < bestD) { best = it; bestD = d; }
    }
    if (!best) return;
    grip[i] = best; best.hands.push(i);
    if (best.hands.length === 1) { best.off.subVectors(best.anchorWorld, h.pinchAt); sfx('press', h.pinchAt); }
    else twoHands(best);
  }
  function twoHands(it) {
    const a = handsNow[it.hands[0]].pinchAt, c = handsNow[it.hands[1]].pinchAt, mid = a.clone().add(c).multiplyScalar(0.5), ang = Math.atan2(c.z - a.z, c.x - a.x);
    it.two = { d0: Math.max(a.distanceTo(c), 0.02), s0: it.user, yaw0: it.yaw, off0: it.anchorWorld.clone().sub(mid), turn: 0, lastAng: ang };
  }
  function letGo(i) {
    const it = grip[i]; grip[i] = null; if (!it) return;
    it.hands = it.hands.filter((k) => k !== i); it.two = null;
    if (it.hands.length === 1) { const h = handsNow[it.hands[0]]; if (h) it.off.subVectors(it.anchorWorld, h.pinchAt); }
    else { it.jiggle = 1; sfx('release', it.anchorWorld); }
  }
  function letGoOf(it) { for (let i = 0; i < 2; i++) if (grip[i] === it) grip[i] = null; it.hands = []; it.two = null; }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _mid = new THREE.Vector3(), _goal = new THREE.Vector3();
  function hold(it, dt) {
    if (!it.hands.length) return;
    if (it.hands.length === 2 && it.two) {
      const T = it.two, a = handsNow[it.hands[0]].pinchAt, c = handsNow[it.hands[1]].pinchAt;
      it.user = clamp(T.s0 * Math.max(a.distanceTo(c), 0.005) / T.d0, LIMITS.grow[0], LIMITS.grow[1]);
      if (Math.hypot(c.x - a.x, c.z - a.z) > 0.03) {          // turned about each other: it turns with them
        const ang = Math.atan2(c.z - a.z, c.x - a.x); let da = ang - T.lastAng;
        if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
        T.turn += da; T.lastAng = ang;
      }
      it.yaw = T.yaw0 - T.turn;
      _mid.addVectors(a, c).multiplyScalar(0.5);
      _goal.copy(T.off0).applyAxisAngle(UP, -T.turn).multiplyScalar(it.user / T.s0).add(_mid);
    } else _goal.addVectors(handsNow[it.hands[0]].pinchAt, it.off);
    _a.copy(it.anchorWorld); it.anchorWorld.lerp(_goal, 1 - Math.exp(-28 * dt));
    it.jiggle = Math.min(1, it.jiggle + _b.subVectors(it.anchorWorld, _a).length() * 6);
    fit(it);
  }

  // ---- every frame. frame: { hands, xr, eye, fwd, up, orbPos, orbShown, orbRadius, room }
  S.update = (dt, frame = {}) => {
    dt = Math.min(Math.max(dt || 0, 0), 0.05); S.clock += dt; time.value += dt;
    const hd = S.headOverride || frame;
    if (hd.eye) { head.eye.copy(hd.eye); if (hd.fwd) head.fwd.copy(hd.fwd).normalize(); head.up.copy(hd.up || UP).normalize(); }
    if (frame.orbPos) orbAt.pos.copy(frame.orbPos);
    orbAt.shown = !!frame.orbPos && frame.orbShown !== false; orbAt.radius = frame.orbRadius || 0.085;
    room = frame.room || room; S.live = !!(frame.xr || S.useHands);

    // builds: a few milliseconds of each frame, the oldest first
    let budget = frame.xr ? BUILD.slice : BUILD.slice * 2;
    const tb = performance.now();
    while (queue.length && budget > 0.5) {
      const t0 = performance.now();
      if (queue[0].step(budget)) queue.shift();
      budget -= performance.now() - t0;
    }
    if (performance.now() - tb > 0.05) { const ms = performance.now() - tb; S.stats.slice = Math.max(S.stats.slice, ms); S.stats.slices.push(+ms.toFixed(2)); if (S.stats.slices.length > 400) S.stats.slices.shift(); }

    handsNow = frame.hands || [];
    for (let i = 0; i < 2; i++) {
      const h = handsNow[i], pinching = !!(h && h.seen && h.pinch), start = pinching && !was[i];
      was[i] = pinching;
      if (!pinching) { if (grip[i]) letGo(i); continue; }
      if (start && !grip[i] && !h.holdingBug && !h.menuBusy) grab(i, h);
      if (grip[i]) h.holdingBug = true;                        // what a hand carries, the orb and the creatures leave alone
    }

    for (let n = S.items.length - 1; n >= 0; n--) {
      const it = S.items[n];
      if (step(it, dt)) { dispose(it); S.items.splice(n, 1); }
    }
    return S;
  };

  const _tan = new THREE.Vector3(), _yAxis = new THREE.Vector3(0, 1, 0), _inv = new THREE.Matrix4();
  function step(it, dt) {                                      // one sculpture's frame; true when it is gone
    if (it.job && it.job.out && (it.state === 'fly' || it.state === 'wait')) adopt(it);
    // ---- the drop in flight
    if (it.state === 'fly' || it.state === 'home') {
      const F = it.flight; F.t += dt / F.T;
      const t = Math.min(F.t, 1), e = t * t * (3 - 2 * t), de = 6 * t * (1 - t);
      _a.copy(F.from).lerp(F.ctrl, e); _b.copy(F.ctrl).lerp(F.to, e); it.drop.position.copy(_a).lerp(_b, e);
      _tan.subVectors(_b, _a).multiplyScalar(2 * de / F.T);
      const speed = _tan.length(), st = Math.min(1, speed / 3.5);
      const r = it.dropR * (it.state === 'home' ? 0.85 : 1) * (it.state === 'fly' && !F.fromOrb ? Math.min(1, t / 0.25) : 1);
      if (speed > 1e-4) it.drop.quaternion.setFromUnitVectors(_yAxis, _tan.normalize());
      it.drop.scale.set(Math.max(r * (1 - 0.22 * st), 1e-4), Math.max(r * (1 + 0.6 * st), 1e-4), Math.max(r * (1 - 0.22 * st), 1e-4));
      it.dropU.uWobble.value = Math.max(0, it.dropU.uWobble.value - dt * 2);
      if (F.t >= 1) {
        if (it.state === 'home') { sfx('drip', F.to); return true; }
        become(it, 'wait'); sfx('splat', F.to);
      }
    } else if (it.state === 'pop') {
      it.flight.t += dt / 0.25; it.drop.scale.setScalar(Math.max(1e-4, it.dropR * (1 - it.flight.t)));
      if (it.flight.t >= 1) return true;
    }
    // ---- landed: as soon as its shape is built it grows out of the drop
    if (it.state === 'wait') {
      it.drop.quaternion.identity(); const wob = 1 + 0.06 * Math.sin(S.clock * 9);
      it.drop.scale.set(it.dropR * wob, it.dropR / wob, it.dropR * wob); it.drop.position.copy(seedWorld(it, _w)); it.drop.visible = true;
      if (it.failed) { clearOne(it); return false; }
      if (it.mesh && !it.job) { become(it, 'grow'); it.P = 0; it.bounceT = 9; it.mesh.visible = true; sfx('spread', it.anchorWorld); }
    }
    if (!it.mesh || it.state === 'home' || it.state === 'pop') return false;
    // ---- growing, melting, reshaping
    if (it.state === 'grow') {
      it.P = Math.min(1, it.P + dt / MOTION.grow);
      if (it.P > 0.7 && it.bounceT > 5) it.bounceT = 0;
      if (it.P >= 1) become(it, 'live');
    } else if (it.state === 'melt' || it.state === 'reform') {
      it.P = Math.max(0, it.P - dt / MOTION.melt); it.bounceT = 9;
      if (it.P <= 0) {
        if (it.state === 'melt') { it.drop.visible = true; it.drop.scale.setScalar(it.dropR); it.drop.position.copy(seedWorld(it, _w)); goHome(it); return false; }
        if (it.next) { const { spec, b } = it.next; it.next = null; take(it, spec, b); fit(it); }
        if (it.job && it.job.out) adopt(it);
        if (it.failed) { become(it, 'wait'); return false; }
        if (!it.job) { become(it, 'grow'); it.mesh.visible = true; sfx('spread', it.anchorWorld); }
        else { become(it, 'wait'); it.mesh.visible = false; }
      }
    }
    if (it.state === 'live' || it.state === 'grow') hold(it, dt);
    syncMesh(it);
    // the drop shows while the shape is still mostly drop (it hides a shape squeezed into a ball)
    if (it.state !== 'wait' && it.state !== 'fly') {
      const k = 1 - THREE.MathUtils.smoothstep(it.P, 0.05, 0.3);
      it.drop.visible = k > 0.01; it.drop.quaternion.identity();
      if (it.drop.visible) { it.drop.scale.setScalar(it.dropR * 1.03 * Math.cbrt(k)); it.drop.position.copy(seedWorld(it, _w)); }
    }
    // ---- its surface
    const u = it.u, s = size(it);
    it.bounceT += dt;
    u.uP.value = it.P;
    u.uBounce.value = it.bounceT < 2 ? MOTION.bounce * Math.exp(-it.bounceT / 0.22) * Math.sin(it.bounceT * 2 * Math.PI / 0.34) : 0;
    seedLocal(it, u.uSeedPt.value); u.uBlobR.value = it.dropR / s; u.uMeters.value = s;
    it.jiggle = Math.max(0, it.jiggle - dt * 1.6);
    u.uJig.value = (0.0035 / s) * it.jiggle * it.jiggle; u.uWob.value = 0.0012 / s;
    it.glow += ((it.hands.length ? 0.45 : 0) - it.glow) * (1 - Math.exp(-8 * dt));
    u.uGlow.value = 0.12 + it.glow;
    _inv.copy(it.mesh.matrixWorld).invert();
    for (let i = 0; i < 2; i++) {                              // fingertips near it call up its spikes
      const h = handsNow[i], f = u.uFinger.value[i];
      let felt = 0;
      if (h && h.seen) { f.copy(h.tip).applyMatrix4(_inv); felt = clamp(1 - (h.tip.distanceTo(it.anchorWorld) - it.b.radius * it.user) / FINGER_REACH, 0, 1); }
      else f.set(99, 99, 99);
      it.pull[i] += (felt * 1.6 - it.pull[i]) * (1 - Math.exp(-8 * dt));
      u.uPull.value[i] = it.pull[i];
    }
    return false;
  }
  // Once the page is idle the builder runs once on a small recipe, so the first shape Aevren makes is not also the first
  // time the engine meets this code (it runs several times slower then, in longer slices).
  const warm = () => { try { const J = makeJob(checkSpec(WARM).spec, 0.1, 28); J.step(1e9); S.warmed = +J.ms.toFixed(1); } catch (e) { S.warmed = -1; } };
  if (typeof window !== 'undefined' && window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 4000 }); else setTimeout(warm, 1500);
  S.root = root;
  return S;
}
const WARM = { prims: [{ shape: 'sphere', size: [0.4] }, { shape: 'box', at: [0.3, 0.2, 0], size: [0.2, 0.3, 0.2], rot: [10, 20, 30], blend: 0.1 },
  { shape: 'capsule', at: [-0.3, 0, 0.1], size: [0.1, 0.3], blend: 0.05 }, { shape: 'torus', at: [0, -0.3, 0], size: [0.3, 0.06], blend: 0.05 },
  { shape: 'cone', at: [0, 0.5, 0], size: [0.2, 0.3] }, { shape: 'cylinder', at: [0.4, -0.3, 0], size: [0.1, 0.2], blend: 0.05 },
  { shape: 'ellipsoid', at: [-0.2, 0.4, 0], size: [0.2, 0.1, 0.15], blend: 0.05 }, { shape: 'sphere', at: [0, 0, 0.35], size: [0.15], cut: true, blend: 0.03 }] };
