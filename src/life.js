// The colony's life in the room (build 7). A creature walks the floor and the tops of the furniture, climbs up and
// down their sides, crosses to the real screens and walks on the glass (taps it, peers in, dives in, climbs out),
// rests, grooms, follows another in pairs or lines, meets one (antennae touch, the seams glow), and some of them fly.
// It never stands inside furniture, inside a wall or under the floor, and on the floor it keeps clear of your feet
// unless you hold a hand down to it. Nothing is drawn here: hive.js shows each creature where this puts it.
import * as THREE from '../vendor/three.module.js';

export const LIFT = 0.003;           // a walking creature lies this far off what it walks on
export const GLASS = 0.012;          // and this far in front of a screen's glass
export const KEEP = 0.4;             // on the floor it keeps this far from your head (measured flat), unless invited
const EPS = 0.008;                   // it climbs this far outside the side of a piece of furniture
const CLIMB_MAX = 1.3;               // a top higher than this above the floor is a wall to it
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const NONE = [];
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// What each caste likes to do (the castes are the colony's silhouettes: vendor/aevren-colony.js).
const LIKES = {
  courier: { wander: 3, screen: 2.5, follow: 1.5, meet: 1.4, rest: 0.5, groom: 0.3, watch: 0, unit: 1, fly: 0 },
  sentry:  { wander: 1.5, screen: 1.5, follow: 0.4, meet: 1, rest: 1.2, groom: 0.4, watch: 3, unit: 0.6, fly: 0 },
  cleaner: { wander: 1.5, screen: 1.2, follow: 2.5, meet: 1.5, rest: 0.5, groom: 2.5, watch: 0, unit: 0.6, fly: 0 },
  grazer:  { wander: 3, screen: 1.5, follow: 1, meet: 1.2, rest: 2, groom: 0.6, watch: 0, unit: 0.8, fly: 0 },
  sleeper: { wander: 1, screen: 1.5, follow: 0.5, meet: 0.5, rest: 3, groom: 0.5, watch: 0, unit: 0.8, fly: 2 },
};
const SPECIES = { pi: 1, msi: 1.35, phone: 1, tv: 0.9 };      // walking speed by the body it was born on

// H: the hive (bugs, bots, time, floorY, center). fx: what hive.js does for it: ring(), enter(), moved(), dived().
export function createLife(H, fx) {
  const L = { eye: new THREE.Vector3(0, 1.6, 0), orbPos: new THREE.Vector3(), state: 'idle', screens: NONE, invite: null, calling: false,
              stats: { climbs: 0, taps: 0, peers: 0, meets: 0, follows: 0, dives: 0, emerges: 0, flights: 0, walls: 0 } };
  let room = null, known = false, floorY = 0, ceilingY = 2.5, lastCall = -99, ids = 0;
  const seenScreens = [];                                  // { id, x, y, z }: a screen keeps its name through room changes
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();
  const _f = { x: 0, z: 0, nx: 0, nz: 0 };

  // ---------- the room, as a creature sees it
  function boxAt(x, z) {                                   // the highest thing standing at (x, z), or null on bare floor
    if (!known) return null;
    let best = null; const obs = room.obstacles;
    for (let i = 0; i < obs.length; i++) { const o = obs[i]; if (x > o.minX && x < o.maxX && z > o.minZ && z < o.maxZ && (!best || o.top > best.top)) best = o; }
    return best;
  }
  const groundOf = (o) => (o ? o.top : floorY);
  const groundAt = (x, z) => groundOf(boxAt(x, z));
  const tall = (o) => !!o && o.top - floorY > CLIMB_MAX;
  function inRoom(x, z, m) {
    if (known && room.outline) return room.inside(x, z, m);
    return Math.hypot(x - H.center.x, z - H.center.z) < 1.8 - m;          // no walls known: it stays near where the hive was set down
  }
  const invited = (x, z) => !!L.invite && Math.hypot(x - L.invite.x, z - L.invite.z) < 0.9;
  const flatToEye = (x, z) => Math.hypot(x - L.eye.x, z - L.eye.z);
  const keepOut = (x, z) => flatToEye(x, z) < KEEP && !invited(x, z);
  L.groundAt = groundAt; L.boxAt = boxAt; L.inRoom = inRoom;
  // A point in the air made safe: inside the room, above whatever is below it, under the ceiling.
  function safeAir(p, ax, az) {
    if (!inRoom(p.x, p.z, 0.01)) {                                         // pulled back toward a point known to be inside
      for (let i = 0; i < 6 && !inRoom(p.x, p.z, 0.01); i++) { p.x = (p.x + ax) / 2; p.z = (p.z + az) / 2; }
      if (!inRoom(p.x, p.z, 0.01)) { p.x = ax; p.z = az; }
    }
    p.y = Math.min(Math.max(p.y, groundAt(p.x, p.z) + 0.015), ceilingY - 0.03);
    return p;
  }

  // ---------- screens: each gets a name, a front (the side facing into the room) and the part a creature may walk on
  function info(sc) {
    let I = sc.life;
    if (!I) {
      let id = null;
      for (const s of seenScreens) if (Math.hypot(s.x - sc.center.x, s.y - sc.center.y, s.z - sc.center.z) < 0.3) { id = s.id; s.x = sc.center.x; s.y = sc.center.y; s.z = sc.center.z; break; }
      if (!id) { id = `screen-${++ids}`; seenScreens.push({ id, x: sc.center.x, y: sc.center.y, z: sc.center.z }); }
      I = sc.life = { id, sc, nf: new THREE.Vector3(), rx: new THREE.Vector3(), q: new THREE.Quaternion(), stamp: null, hw: 0, hh: 0, xm: 0, lo: 0, hi: 0, foot: GLASS, walk: false };
    }
    const stamp = known ? room.stamp : '-';
    if (I.stamp !== stamp) {
      I.stamp = stamp;
      const n = sc.normal, c = sc.center;
      const a = inRoom(c.x + n.x * 0.25, c.z + n.z * 0.25, 0.02), b = inRoom(c.x - n.x * 0.25, c.z - n.z * 0.25, 0.02);
      const side = a && !b ? 1 : b && !a ? -1 : ((L.eye.x - c.x) * n.x + (L.eye.z - c.z) * n.z >= 0 ? 1 : -1);
      I.nf.set(n.x * side, 0, n.z * side).normalize();
      I.rx.set(I.nf.z, 0, -I.nf.x);                                        // left to right, seen from the front
      I.q.setFromRotationMatrix(_m.makeBasis(I.rx, UP, I.nf));
      I.hw = sc.w / 2; I.hh = sc.h / 2; I.xm = Math.max(0.01, I.hw - 0.02); I.hi = I.hh - 0.02;
      // Where a creature coming up from below climbs, and where it steps onto the glass (above whatever stands below).
      // A screen on a stand: up the stand and the screen's own edge, just in front of the glass. A screen hung on a
      // wall well above what is below it: up the wall itself, then out over the screen's lower edge onto the glass.
      const baseAt = (off) => { let g = floorY; for (let k = -2; k <= 2; k++) g = Math.max(g, groundAt(c.x + I.rx.x * I.xm * k / 2 + I.nf.x * off, c.z + I.rx.z * I.xm * k / 2 + I.nf.z * off)); return g; };
      let base = baseAt(0.03); I.foot = GLASS;
      while (I.foot < 0.07 && !inRoom(c.x + I.nf.x * I.foot, c.z + I.nf.z * I.foot, 0.016)) I.foot += 0.01;
      if (I.foot === GLASS && c.y - I.hh - base > 0.15) {
        let back = GLASS;
        while (back > -0.15 && inRoom(c.x + I.nf.x * (back - 0.005), c.z + I.nf.z * (back - 0.005), 0.016)) back -= 0.005;
        if (back > -0.149 && back < GLASS) { I.foot = back; base = Math.max(base, baseAt(back)); }
      }
      I.lo = Math.max(-I.hh + 0.02, base + 0.03 - c.y);
      I.walk = I.lo < I.hi - 0.04 && I.foot < 0.07;
    }
    return I;
  }
  // A point on the glass: su across (metres from the middle, to the right seen from the front), sv up, lift off the glass.
  function onGlass(sc, su, sv, lift, out) { const I = sc.life; return out.copy(sc.center).addScaledVector(I.rx, su).addScaledVector(UP, sv).addScaledVector(I.nf, lift); }
  L.onGlass = (sc, su, sv, lift, out) => { info(sc); return onGlass(sc, su, sv, lift, out); };
  L.info = info;
  // Is p at a screen: inside its rectangle (with a little slack) and within front metres in front of the glass, or
  // back metres behind it? Writes { sc, su, sv, dn, u, v } into hit and returns it, or null.
  L.screenAt = (p, front, back, slack, hit) => {
    let best = null, bestD = 1e9;
    for (const sc of L.screens) {
      const I = info(sc); _v.subVectors(p, sc.center);
      const dn = _v.dot(I.nf), su = _v.dot(I.rx), sv = _v.y;
      if (dn > front || dn < -back || Math.abs(su) > I.hw + slack || Math.abs(sv) > I.hh + slack) continue;
      if (Math.abs(dn) < bestD) { bestD = Math.abs(dn); best = sc; hit.su = su; hit.sv = sv; hit.dn = dn; }
    }
    if (!best) return null;
    const I = best.life; hit.sc = best;
    hit.su = clamp(hit.su, -I.hw, I.hw); hit.sv = clamp(hit.sv, -I.hh, I.hh);
    hit.u = (hit.su + I.hw) / (2 * I.hw); hit.v = (I.hh - hit.sv) / (2 * I.hh);          // as the picture is drawn: from the top left
    return hit;
  };
  L.screenById = (id) => { for (const sc of L.screens) if (info(sc).id === id) return sc; return null; };

  // ---------- a creature's life fields
  L.adopt = (bug, p) => {
    bug.caste = p ? p.caste : 'grazer'; bug.wings = !!(p && p.wings);
    bug.speed = (0.045 + 0.03 * (p ? p.speed : 1)) * (SPECIES[bug.kind] || 1);
    bug.flyer = bug.kind === 'tv';
    if (bug.on) return bug;
    Object.assign(bug, {
      mode: 'pause', on: 'air', gy: 0, box: null, sc: null, su: 0, sv: 0, wdir: 1, wgy: 0, wbox: null, wf: GLASS,
      cl: { nx: 0, nz: 0, y1: 0, ax: 0, az: 0, gy: 0, box: null },
      goal: { kind: 0, x: 0, z: 0, sc: null, su: 0, sv: 0 },
      fl: { from: new THREE.Vector3(), to: new THREE.Vector3(), cruise: 0, t: 0, dur: 1, land: 'ground', sc: null, su: 0, sv: 0, wob: 0, side: 1 },
      dv: { t: 0, placed: false, from: new THREE.Vector3(), second: false },
      vel: new THREE.Vector3(), dir: { x: 1, z: 0 },
      task: '', act: '', until: 0, taskEnd: 0, hurry: 1, play: 0, taps: 0, tapAt: 0, leader: null, partner: null, retarget: 0, blocked: 0,
      met: -99, orbiter: false, gatherer: false, inScreen: null, within: 0, mustDive: false, land: 0, fx: { scale: 1, hatch: 1, glass: GLASS, glow: 0, spot: 0, mode: '' },
      seen: { floor: 0, top: 0, face: 0, wall: 0, screen: 0, air: 0 },
    });
    return bug;
  };
  function placeGround(bug, x, z) {
    bug.on = 'ground'; bug.box = boxAt(x, z); bug.gy = groundOf(bug.box); bug.pos.set(x, bug.gy + LIFT, z);
  }
  L.placeGround = placeGround;
  function placeGlass(bug) { onGlass(bug.sc, bug.su, bug.sv, bug.fx.glass, bug.pos); }
  // Set creatures down on free floor around (x, z): used when the hive is set down and when the room changes.
  L.scatter = (x, z) => {
    for (const bug of H.bugs) {
      if (bug.where !== 'free') continue;
      let px = x, pz = z;
      for (let i = 0; i < 20; i++) {
        const a = Math.random() * TAU, r = rand(0.25, 0.9); px = x + Math.cos(a) * r; pz = z + Math.sin(a) * r;
        if (inRoom(px, pz, 0.05) && !boxAt(px, pz) && !keepOut(px, pz)) break;
      }
      if (!inRoom(px, pz, 0.02) || boxAt(px, pz)) { const s = known ? room.nearestFree(px, pz, 0.05) : { x: px, z: pz }; px = s.x; pz = s.z; }
      placeGround(bug, px, pz); bug.mode = 'pause'; bug.act = 'rest'; bug.until = H.time + rand(0.5, 3); bug.task = '';
      if (bug.orbiter) { toOrb(bug); }
    }
  };

  // ---------- walking on the floor and on tops, climbing their sides
  // Where the straight step (ax, az) -> (bx, bz) goes into box o (enter) or out of it, as a spot on that side kept off
  // its corners, with the side's outward normal.
  function crossing(o, ax, az, bx, bz, enter) {
    const dx = bx - ax, dz = bz - az; let best = enter ? -Infinity : Infinity, nx = 0, nz = 0;
    if (Math.abs(dx) > 1e-9) {
      const t = ((enter ? (dx > 0 ? o.minX : o.maxX) : (dx > 0 ? o.maxX : o.minX)) - ax) / dx;
      if (enter ? t > best : t < best) { best = t; nx = (enter ? -1 : 1) * Math.sign(dx); nz = 0; }
    }
    if (Math.abs(dz) > 1e-9) {
      const t = ((enter ? (dz > 0 ? o.minZ : o.maxZ) : (dz > 0 ? o.maxZ : o.minZ)) - az) / dz;
      if (enter ? t > best : t < best) { best = t; nz = (enter ? -1 : 1) * Math.sign(dz); nx = 0; }
    }
    const t = clamp(Number.isFinite(best) ? best : 0, 0, 1);
    _f.x = ax + dx * t; _f.z = az + dz * t; _f.nx = nx; _f.nz = nz;
    const mx = Math.min(0.015, (o.maxX - o.minX) / 2), mz = Math.min(0.015, (o.maxZ - o.minZ) / 2);
    if (nx !== 0) { _f.x = nx > 0 ? o.maxX : o.minX; _f.z = clamp(_f.z, o.minZ + mz, o.maxZ - mz); }
    else { _f.z = nz > 0 ? o.maxZ : o.minZ; _f.x = clamp(_f.x, o.minX + mx, o.maxX - mx); }
    return _f;
  }
  function startClimb(bug, cx, cz, nx, nz, toY, ax, az, abox) {
    const c = bug.cl; bug.pos.x = cx; bug.pos.z = cz;
    c.nx = nx; c.nz = nz; c.y1 = toY + LIFT; c.ax = ax; c.az = az; c.gy = toY; c.box = abox; bug.on = 'climb'; L.stats.climbs++;
  }
  // One step toward (tx, tz) over the floor and the tops. 0: on its way, 1: there, 2: something is in the way.
  function groundStep(bug, tx, tz, dt, speed) {
    const p = bug.pos, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.005) return 1;
    const s = Math.min(d, speed * dt), nx = p.x + (dx / d) * s, nz = p.z + (dz / d) * s;
    bug.dir.x = dx / d; bug.dir.z = dz / d;
    if (!inRoom(nx, nz, 0.012)) return 2;
    if (bug.gy < floorY + 0.002 && keepOut(nx, nz) && flatToEye(nx, nz) < flatToEye(p.x, p.z)) return 2;   // not toward your feet
    const b = boxAt(nx, nz), g = groundOf(b);
    if (Math.abs(g - bug.gy) < 0.004) { p.x = nx; p.z = nz; bug.gy = g; bug.box = b; p.y = g + LIFT; return 0; }
    if (g > bug.gy) {                                                       // the side of something: it climbs up it
      if (tall(b)) return 2;
      const f = crossing(b, p.x, p.z, nx, nz, true), cx = f.x + f.nx * EPS, cz = f.z + f.nz * EPS;
      if (Math.abs(groundAt(cx, cz) - bug.gy) > 0.004 || !inRoom(cx, cz, 0.004)) return 2;   // wedged between two things
      startClimb(bug, cx, cz, f.nx, f.nz, b.top, f.x - f.nx * EPS, f.z - f.nz * EPS, b);
      return 0;
    }
    const top = bug.box || boxAt(p.x, p.z); if (!top) return 2;          // over the edge of what it stands on, and down the side
    const f = crossing(top, p.x, p.z, nx, nz, false), cx = f.x + f.nx * EPS, cz = f.z + f.nz * EPS;
    const below = boxAt(cx, cz), gb = groundOf(below);
    if (gb > bug.gy - 0.004 || !inRoom(cx, cz, 0.004) || (!below && keepOut(cx, cz))) return 2;   // not down onto the floor at your feet
    startClimb(bug, cx, cz, f.nx, f.nz, gb, cx, cz, below);
    return 0;
  }
  function climbStep(bug, dt, speed) {
    const c = bug.cl, p = bug.pos, dy = c.y1 - p.y, s = speed * 0.7 * dt;
    if (Math.abs(dy) > s) { p.y += Math.sign(dy) * s; return; }
    p.y = c.y1; p.x = c.ax; p.z = c.az; bug.gy = c.gy; bug.box = c.box; bug.on = 'ground';
  }
  // Up the wall under a screen to its lowest edge, and down again.
  function footOf(sc, su, out) { const I = sc.life; return out.copy(sc.center).addScaledVector(I.rx, su).addScaledVector(I.nf, I.foot); }
  function wallAt(bug, out) { const I = bug.sc.life; return out.copy(bug.sc.center).addScaledVector(I.rx, bug.su).addScaledVector(I.nf, bug.wf); }
  function startWall(bug, sc, su, dir) {
    const I = sc.life; bug.sc = sc; bug.su = su; bug.wdir = dir;
    if (dir > 0) { bug.wgy = bug.gy; bug.wbox = bug.box; bug.wf = I.foot; }
    else { footOf(sc, su, _v); bug.wbox = boxAt(_v.x, _v.z); bug.wgy = groundOf(bug.wbox); bug.wf = GLASS; }
    wallAt(bug, _v); bug.pos.x = _v.x; bug.pos.z = _v.z; bug.on = 'wall'; L.stats.walls++;
  }
  function wallStep(bug, dt, speed) {
    const sc = bug.sc, I = sc.life, p = bug.pos, s = speed * 0.8 * dt, top = sc.center.y + I.lo;
    if (bug.wdir > 0) {
      if (top - p.y > s) { p.y += s; return; }
      p.y = top;
      const d = GLASS - bug.wf;                                              // out over the screen's lower edge, onto the glass
      if (Math.abs(d) > s) { bug.wf += Math.sign(d) * s; wallAt(bug, _v); p.x = _v.x; p.z = _v.z; return; }
      bug.on = 'screen'; bug.sv = I.lo; placeGlass(bug);
    } else {
      const d = I.foot - bug.wf;                                             // back under the edge to the wall, then down it
      if (Math.abs(d) > s) { bug.wf += Math.sign(d) * s; wallAt(bug, _v); p.x = _v.x; p.z = _v.z; p.y = Math.max(p.y, top); return; }
      bug.wf = I.foot; wallAt(bug, _v); p.x = _v.x; p.z = _v.z;
      const bottom = bug.wgy + LIFT;
      if (p.y - bottom > s) { p.y -= s; return; }
      bug.on = 'ground'; bug.gy = bug.wgy; bug.box = bug.wbox; p.y = bottom;
    }
  }
  function glassStep(bug, su, sv, dt, speed) {
    const dx = su - bug.su, dy = sv - bug.sv, d = Math.hypot(dx, dy);
    if (d < 0.004) { bug.su = su; bug.sv = sv; placeGlass(bug); return 1; }
    const s = Math.min(d, speed * dt); bug.su += (dx / d) * s; bug.sv += (dy / d) * s; placeGlass(bug); return 0;
  }
  // Toward the goal across floor, tops, sides, walls and glass. 0: on its way, 1: there, 2: something is in the way.
  function travel(bug, dt) {
    const g = bug.goal, speed = bug.speed * bug.hurry;
    switch (bug.on) {
      case 'climb': climbStep(bug, dt, speed); return 0;
      case 'wall': {
        let dir = g.kind === 2 && g.sc === bug.sc ? 1 : -1;
        if (dir < 0) { footOf(bug.sc, bug.su, _w); if (!boxAt(_w.x, _w.z) && keepOut(_w.x, _w.z)) dir = 1; }   // you are standing under it: back up onto the glass
        bug.wdir = dir; wallStep(bug, dt, speed); return 0;
      }
      case 'screen': {
        if (g.kind === 2 && g.sc === bug.sc) return glassStep(bug, g.su, g.sv, dt, speed);
        const I = bug.sc.life;                                              // elsewhere: down to the lowest edge, then down the wall
        if (bug.sv > I.lo + 0.002 || !I.walk) { if (!I.walk) return 2; glassStep(bug, bug.su, I.lo, dt, speed); return 0; }
        footOf(bug.sc, bug.su, _w); if (!boxAt(_w.x, _w.z) && keepOut(_w.x, _w.z)) return 2;          // you are standing right under it
        startWall(bug, bug.sc, bug.su, -1); return 0;
      }
      case 'ground': {
        if (g.kind === 2) {
          footOf(g.sc, g.su, _w);
          const r = groundStep(bug, _w.x, _w.z, dt, speed);
          if (r === 1) { startWall(bug, g.sc, g.su, 1); return 0; }
          return r;
        }
        return groundStep(bug, g.x, g.z, dt, speed);
      }
      default: return 2;
    }
  }
  function goGround(bug, x, z) { const g = bug.goal; g.kind = 1; g.x = x; g.z = z; g.sc = null; bug.mode = 'walk'; bug.act = ''; }
  function goGlass(bug, sc, su, sv) { const g = bug.goal; g.kind = 2; g.sc = sc; g.su = su; g.sv = sv; bug.mode = 'walk'; bug.act = ''; }
  function pause(bug, act, seconds) { bug.mode = 'pause'; bug.act = act; bug.until = H.time + seconds; }

  // Can it walk straight from where it is (or from where it will step off a screen) to (x, z)?
  function walkable(bug, x, z) {
    let ax = bug.pos.x, az = bug.pos.z;
    if (bug.on === 'screen' || bug.on === 'wall') { if (!bug.sc.life.walk) return false; footOf(bug.sc, bug.su, _v); ax = _v.x; az = _v.z; }
    const n = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 0.05)), startFloor = bug.on !== 'ground' || bug.gy < floorY + 0.002;
    for (let i = 1; i <= n; i++) {
      const t = i / n, px = ax + (x - ax) * t, pz = az + (z - az) * t, o = boxAt(px, pz);
      if (!inRoom(px, pz, 0.015) || tall(o)) return false;
      if (!o && keepOut(px, pz) && !(startFloor && i * 0.05 < 0.1 && keepOut(ax, az))) return false;
    }
    return true;
  }
  // Can it fly straight from where it is to (x, z)? (Over furniture is fine; through a wall is not.)
  function flyable(x, z) {
    const ax = bug_.pos.x, az = bug_.pos.z, n = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 0.08));
    for (let i = 1; i <= n; i++) { const t = i / n; if (!inRoom(ax + (x - ax) * t, az + (z - az) * t, 0.01)) return false; }
    return true;
  }
  let bug_ = null;
  // A place on the floor or a top it can walk (or, flying, fly) to. kind: 'near', 'top', 'you', 'orb', 'far'.
  function groundTarget(bug, kind, out, flying) {
    const seats = kind === 'top' && known ? room.perches() : NONE;
    for (let tries = 0; tries < 12; tries++) {
      let x, z;
      if (seats.length) { const o = seats[Math.floor(Math.random() * seats.length)], mx = Math.min(0.05, (o.maxX - o.minX) / 3), mz = Math.min(0.05, (o.maxZ - o.minZ) / 3); x = rand(o.minX + mx, o.maxX - mx); z = rand(o.minZ + mz, o.maxZ - mz); }
      else if (kind === 'you') { const a = Math.random() * TAU, r = rand(0.55, 1.1); x = L.eye.x + Math.cos(a) * r; z = L.eye.z + Math.sin(a) * r; }
      else if (kind === 'orb') { const a = Math.random() * TAU, r = rand(0.15, 0.6); x = L.orbPos.x + Math.cos(a) * r; z = L.orbPos.z + Math.sin(a) * r; }
      else { const a = Math.random() * TAU, r = kind === 'far' ? rand(0.8, 2.2) : rand(0.2, 0.9); x = bug.pos.x + Math.cos(a) * r; z = bug.pos.z + Math.sin(a) * r; }
      if (!inRoom(x, z, 0.04) || keepOut(x, z) || tall(boxAt(x, z))) continue;
      bug_ = bug;
      if (flying ? !flyable(x, z) : !walkable(bug, x, z)) continue;
      out.x = x; out.z = z; return true;
    }
    return false;
  }
  const _t = { x: 0, z: 0 };

  // ---------- flight: up clear of what is below, across, and down onto where it lands
  function startFly(bug, tx, ty, tz, land, speed) {
    const F = bug.fl; F.from.copy(bug.pos); F.to.set(tx, ty, tz); F.t = 0; F.land = land;
    F.dur = F.from.distanceTo(F.to) / speed + 0.45; F.wob = bug.flyer ? 0.14 : 0.03; F.side = Math.random() < 0.5 ? -1 : 1;
    let c = Math.max(F.from.y, F.to.y) + 0.05;
    for (let i = 1; i < 12; i++) { const t = i / 12; c = Math.max(c, groundAt(F.from.x + (F.to.x - F.from.x) * t, F.from.z + (F.to.z - F.from.z) * t) + 0.1); }
    F.cruise = Math.min(c, ceilingY - 0.06);
    bug.mode = 'fly'; bug.on = 'air'; bug.task = bug.task || 'fly'; L.stats.flights++;
    if (H.onSound) H.onSound('buzz', bug.pos, { volume: 0.4 });
  }
  function flyStep(bug, dt) {
    const F = bug.fl; F.t = Math.min(1, F.t + dt / F.dur);
    const h = ease((F.t - 0.12) / 0.76), up = ease(F.t / 0.32), down = ease((F.t - 0.68) / 0.32);
    let x = F.from.x + (F.to.x - F.from.x) * h, z = F.from.z + (F.to.z - F.from.z) * h;
    const len = Math.hypot(F.to.x - F.from.x, F.to.z - F.from.z);
    if (len > 0.1 && F.wob) {                                                // a curve, not a ruler line: wide for the jellies
      const k = Math.sin(Math.PI * h) * F.wob * F.side * Math.min(1, len) * (1 + 0.3 * Math.sin(F.t * 7 + bug.phase));
      const wx = x - ((F.to.z - F.from.z) / len) * k, wz = z + ((F.to.x - F.from.x) / len) * k;
      if (inRoom(wx, wz, 0.02)) { x = wx; z = wz; }
    }
    let y = F.from.y + (F.cruise - F.from.y) * up; y += (F.to.y - y) * down;
    if (bug.flyer) y += Math.sin(Math.PI * F.t) * 0.02 * Math.sin(H.time * 2.3 + bug.phase);
    const px = bug.pos.x, pz = bug.pos.z;
    bug.pos.set(x, y, z); safeAir(bug.pos, px, pz);
    if (F.t >= 1 && F.land === 'ground') bug.pos.y = Math.max(bug.pos.y, groundAt(bug.pos.x, bug.pos.z) + LIFT);
    return F.t >= 1;
  }
  // A place to fly to: a top, a screen, or the floor somewhere else in the room.
  function flyTarget(bug) {
    const r = Math.random(), screens = L.screens;
    if (screens.length && r < (bug.flyer ? 0.4 : 0.3)) {
      const sc = screens[Math.floor(Math.random() * screens.length)], I = info(sc);
      const su = rand(-I.xm, I.xm), sv = rand(Math.max(I.lo, -I.hh + 0.03), I.hi);
      onGlass(sc, su, sv, GLASS, _v); const F = bug.fl; F.sc = sc; F.su = su; F.sv = sv;
      startFly(bug, _v.x, _v.y, _v.z, 'screen', bug.flyer ? 0.2 : 0.34); return true;
    }
    if (groundTarget(bug, r < 0.7 ? 'top' : 'far', _t, true) || groundTarget(bug, 'far', _t, true)) {
      startFly(bug, _t.x, groundAt(_t.x, _t.z) + LIFT, _t.z, 'ground', bug.flyer ? 0.2 : 0.34); return true;
    }
    return false;
  }

  // ---------- falling, when let go of in the air
  L.drop = (bug, vx, vy, vz) => {
    if (!inRoom(bug.pos.x, bug.pos.z, 0.01) && known) { const s = room.nearestFree(bug.pos.x, bug.pos.z, 0.03); bug.pos.x = s.x; bug.pos.z = s.z; }
    bug.where = 'free'; bug.mode = 'fall'; bug.on = 'air'; bug.task = ''; bug.vel.set(vx, vy, vz);
    bug.fx.scale = 1; bug.fx.hatch = 1; bug.fx.glass = GLASS;
  };
  function fallStep(bug, dt) {
    const p = bug.pos, v = bug.vel; v.y -= 4.5 * dt; v.x *= Math.exp(-1.2 * dt); v.z *= Math.exp(-1.2 * dt);
    let nx = p.x + v.x * dt, nz = p.z + v.z * dt; const ny = p.y + v.y * dt;
    if (!inRoom(nx, nz, 0.01)) { nx = p.x; nz = p.z; v.x = v.z = 0; }        // against a wall it slides down it
    const b = boxAt(nx, nz);
    if (b && ny < b.top && boxAt(p.x, p.z) !== b) { nx = p.x; nz = p.z; v.x = v.z = 0; }   // against the side of furniture, the same
    const g = groundAt(nx, nz);
    if (ny <= g + LIFT) {
      placeGround(bug, nx, nz); bug.task = ''; pause(bug, 'land', rand(0.5, 0.9)); bug.land = 1;
      fx.ring(bug.pos, UP, 0.05, 0.6, 0.6);
      return;
    }
    p.set(nx, Math.min(ny, ceilingY - 0.03), nz);
  }

  // ---------- into a screen, and out of one
  L.dive = (bug, sc, su, sv, placed) => {
    const I = info(sc);
    bug.where = 'free'; bug.mode = 'dive'; bug.on = 'screen'; bug.sc = sc; bug.task = '';
    bug.su = clamp(su, -I.hw + 0.01, I.hw - 0.01); bug.sv = clamp(sv, -I.hh + 0.01, I.hh - 0.01);
    const D = bug.dv; D.t = 0; D.placed = !!placed; D.second = false; D.from.copy(bug.pos);
    onGlass(sc, bug.su, bug.sv, 0, _v); fx.ring(_v, I.nf, 0.07, 0.9, 1);
    if (H.onSound) H.onSound('dive', _v, { volume: 0.7 });
  };
  function diveStep(bug, dt) {
    const D = bug.dv, sc = bug.sc; D.t = Math.min(1, D.t + dt / 0.9);
    bug.fx.glass = GLASS * (1 - ease(D.t)); onGlass(sc, bug.su, bug.sv, bug.fx.glass, _v);
    if (D.t < 0.25) bug.pos.lerpVectors(D.from, _v, ease(D.t / 0.25)); else bug.pos.copy(_v);
    const k = ease((D.t - 0.15) / 0.85); bug.fx.scale = 1 - 0.92 * k; bug.fx.hatch = 1 - 0.9 * k;
    if (D.t >= 0.72 && !D.second) { D.second = true; onGlass(sc, bug.su, bug.sv, 0, _w); fx.ring(_w, sc.life.nf, 0.035, 0.7, 0.8); }
    if (D.t < 1) return;
    bug.where = 'within'; bug.inScreen = sc.life.id; bug.mode = 'pause'; bug.on = 'air'; bug.leader = null;
    bug.until = D.placed ? Infinity : H.time + rand(18, 45); bug.within = H.time; bug.mustDive = false; L.stats.dives++;
    fx.dived(bug, sc, D.placed);
  }
  L.emerge = (bug, sc, su, sv) => {
    const I = info(sc);
    bug.where = 'free'; bug.mode = 'emerge'; bug.on = 'screen'; bug.sc = sc; bug.task = ''; bug.inScreen = null;
    bug.su = clamp(su, -I.xm, I.xm); bug.sv = clamp(sv, -I.hh + 0.02, I.hi);
    bug.dv.t = 0; bug.fx.scale = 0.08; bug.fx.hatch = 0.1; bug.fx.glass = 0; placeGlass(bug); bug.last.copy(bug.pos);
    onGlass(sc, bug.su, bug.sv, 0, _v); fx.ring(_v, I.nf, 0.1, 1.3, 1); L.stats.emerges++;
    if (H.onSound) H.onSound('emerge', _v, { volume: 0.75 });
    fx.moved({ uid: bug.uid, outOf: I.id, screen: sc });
  };
  function emergeStep(bug, dt) {
    const D = bug.dv; D.t = Math.min(1, D.t + dt / 1.1);
    bug.fx.scale = 0.08 + 0.92 * ease(D.t); bug.fx.hatch = 0.1 + 0.9 * ease(D.t / 0.85); bug.fx.glass = GLASS * ease(D.t / 0.6); placeGlass(bug);
    if (D.t >= 1) { bug.play = 1 + Math.floor(Math.random() * 3); pause(bug, 'look', rand(0.6, 1.4)); bug.task = 'screen'; }
  }
  // A point on a screen to come out at: often by a corner, as the creatures on the TVs do.
  L.doorway = (sc, out) => {
    const I = info(sc);
    if (Math.random() < 0.55) { out.su = (Math.random() < 0.5 ? -1 : 1) * (I.xm - rand(0, 0.04)); out.sv = Math.random() < 0.5 ? I.hi - rand(0, 0.04) : Math.max(I.lo, -I.hh + 0.03) + rand(0, 0.04); }
    else { out.su = rand(-I.xm, I.xm); out.sv = rand(Math.max(I.lo, -I.hh + 0.03), I.hi); }
    return out;
  };
  const _door = { su: 0, sv: 0 };

  // ---------- with Aevren: a ring around the orb
  function toOrb(bug) {
    const slot = orbitSlot(bug, _v);
    if (bug.mode === 'orbit') return;
    bug.task = 'orbit'; startFly(bug, slot.x, slot.y, slot.z, 'orbit', 0.45);
  }
  function orbitSlot(bug, out) {
    let n = 0, i = 0;
    for (const b of H.bugs) if (b.where === 'free' && (b.orbiter || b.gatherer)) { if (b === bug) i = n; n++; }
    const a = H.time * 0.9 + (i / Math.max(n, 1)) * TAU, r = (L.calling ? 0.135 : 0.17) + 0.02 * Math.sin(H.time * 1.3 + bug.phase);
    out.set(L.orbPos.x + Math.cos(a) * r, L.orbPos.y + Math.sin(H.time * 1.7 + bug.phase) * 0.05, L.orbPos.z + Math.sin(a) * r);
    return safeAir(out, L.orbPos.x, L.orbPos.z);
  }
  function leaveOrb(bug) {
    bug.task = 'land';
    if (groundTarget(bug, Math.random() < 0.3 ? 'top' : 'orb', _t, true) || groundTarget(bug, 'far', _t, true)) startFly(bug, _t.x, groundAt(_t.x, _t.z) + LIFT, _t.z, 'ground', 0.34);
    else { bug.task = 'orbit'; }
  }

  // ---------- deciding what to do next
  function pick(weights) {
    let sum = 0; for (const k in weights) sum += weights[k];
    let r = Math.random() * sum; for (const k in weights) { r -= weights[k]; if (r <= 0) return k; }
    return 'wander';
  }
  const _w8 = { wander: 0, screen: 0, follow: 0, meet: 0, rest: 0, groom: 0, watch: 0, unit: 0, fly: 0 };
  function decide(bug) {
    bug.hurry = 1; bug.leader = null; bug.partner = null; bug.act = ''; bug.task = ''; bug.fx.spot = 0;
    if (bug.on === 'air') { if (bug.orbiter || bug.gatherer) return toOrb(bug); return leaveOrb(bug); }
    if (bug.orbiter || bug.gatherer) return toOrb(bug);
    if (bug.on === 'climb' || bug.on === 'wall') { pause(bug, 'rest', 0.2); return; }   // finish the climb first
    if (L.invite && (bug.on === 'ground') && Math.hypot(bug.pos.x - L.invite.x, bug.pos.z - L.invite.z) < 1.8) return come(bug);
    if (bug.on === 'screen' && bug.play > 0) return screenPlay(bug);
    if (bug.on === 'screen' && (!bug.sc.life.walk || bug.mustDive)) { if (bug.mustDive) return L.dive(bug, bug.sc, bug.su, bug.sv, false); if (flyTarget(bug)) { bug.task = 'fly'; return; } }
    const likes = LIKES[bug.caste] || LIKES.grazer;
    for (const k in _w8) _w8[k] = likes[k];
    if (bug.flyer) { _w8.fly += 3; _w8.screen += 1.5; }
    if (bug.wings) _w8.fly += 0.5;
    if (!L.screens.length) _w8.screen = 0;
    if (bug.on === 'screen') { _w8.groom = 0; _w8.watch = 0; _w8.unit *= 0.3; }
    const choice = pick(_w8);
    if (choice === 'screen' && visitScreen(bug)) return;
    if (choice === 'follow' && follow(bug)) return;
    if (choice === 'meet' && seek(bug)) return;
    if (choice === 'watch' && watch(bug)) return;
    if (choice === 'unit' && toUnit(bug)) return;
    if (choice === 'fly' && flyTarget(bug)) { bug.task = 'fly'; return; }
    if (choice === 'rest') { bug.task = 'rest'; return pause(bug, bug.caste === 'sleeper' ? 'doze' : 'rest', bug.caste === 'sleeper' ? rand(6, 16) : rand(3, 9)); }
    if (choice === 'groom' && bug.on === 'ground') { bug.task = 'groom'; return pause(bug, 'groom', rand(2.5, 5)); }
    wander(bug);
  }
  function wander(bug) {
    const kind = bug.kind === 'phone' && Math.random() < 0.6 ? 'you' : Math.random() < 0.3 ? 'top' : Math.random() < 0.25 ? 'far' : 'near';
    if (groundTarget(bug, kind, _t) || groundTarget(bug, 'near', _t)) { bug.task = 'go'; goGround(bug, _t.x, _t.z); if (bug.kind === 'msi') bug.hurry = 1.3; return; }
    bug.task = 'rest'; pause(bug, 'rest', rand(1, 3));
  }
  function visitScreen(bug) {
    const screens = L.screens; if (!screens.length) return false;
    const sc = screens[Math.floor(Math.random() * screens.length)], I = info(sc);
    if (bug.on === 'screen' && bug.sc === sc) { bug.task = 'screen'; bug.play = 2 + Math.floor(Math.random() * 3); screenPlay(bug); return true; }
    if (!I.walk || (bug.flyer && Math.random() < 0.5)) return bug.flyer || bug.wings ? flyToGlass(bug, sc) : false;
    const su = rand(-I.xm, I.xm), sv = rand(I.lo, Math.min(I.hi, I.lo + 0.15));
    footOf(sc, su, _v);
    if (!walkable(bug, _v.x, _v.z)) return bug.flyer || bug.wings ? flyToGlass(bug, sc) : false;
    bug.task = 'screen'; bug.play = 2 + Math.floor(Math.random() * 4); goGlass(bug, sc, su, sv);
    return true;
  }
  function flyToGlass(bug, sc) {
    const I = info(sc), su = rand(-I.xm, I.xm), sv = rand(Math.max(I.lo, -I.hh + 0.03), I.hi);
    onGlass(sc, su, sv, GLASS, _v); const F = bug.fl; F.sc = sc; F.su = su; F.sv = sv;
    bug.task = 'screen'; bug.play = 2 + Math.floor(Math.random() * 3); startFly(bug, _v.x, _v.y, _v.z, 'screen', bug.flyer ? 0.2 : 0.34);
    return true;
  }
  // On the glass: walk about on it, tap it, peer in; then dive in, or climb down and go on.
  function screenPlay(bug) {
    const I = bug.sc.life;
    if (bug.play <= 0) {
      let inside = 0; for (const b of H.bugs) if (b.where === 'within') inside++;
      const chance = bug.mustDive ? 1 : (bug.kind === 'tv' ? 0.5 : 0.3) * (inside >= 3 ? 0.2 : 1);
      if ((bug.mustDive || !bug.orbiter) && Math.random() < chance) return L.dive(bug, bug.sc, bug.su, bug.sv, false);
      bug.task = '';
      if (!I.walk) { if (flyTarget(bug)) { bug.task = 'fly'; return; } }
      return wander(bug);
    }
    bug.play--;
    const r = Math.random();
    if (r < 0.42) { bug.task = 'screen'; bug.taps = 1 + Math.floor(Math.random() * 3); bug.tapAt = H.time + 0.25; return pause(bug, 'tap', 0.3 + bug.taps * 0.4); }
    if (r < 0.68) { bug.task = 'screen'; L.stats.peers++; return pause(bug, 'peer', rand(1.8, 3.6)); }
    bug.task = 'screen';
    const su = clamp(bug.su + rand(-0.22, 0.22), -I.xm, I.xm), sv = clamp(bug.sv + rand(-0.14, 0.14), Math.max(I.lo, -I.hh + 0.02), I.hi);
    goGlass(bug, bug.sc, su, sv);
  }
  // Follow another, a few centimetres behind it: two make a pair, more make a line.
  function follow(bug) {
    let best = null, bestS = 2.5;
    for (const b of H.bugs) {
      if (b === bug || b.where !== 'free' || b.orbiter || b.gatherer || (b.mode !== 'walk' && b.mode !== 'pause') || b.on === 'air') continue;
      let n = 0; for (const c of H.bugs) if (c.leader === b) n++;
      if (n >= 1) continue;                                                // one follower each: lines, not crowds
      let loop = false; for (let k = b, i = 0; k && i < 16; k = k.leader, i++) if (k === bug) { loop = true; break; }
      if (loop) continue;
      const d = b.pos.distanceTo(bug.pos), s = d - (b.kind === bug.kind ? 0.5 : 0) - (b.leader ? 0.4 : 0);
      if (d < 2.5 && s < bestS) { best = b; bestS = s; }
    }
    if (!best) return false;
    bug.task = 'follow'; bug.leader = best; bug.taskEnd = H.time + rand(15, 35); bug.retarget = 0; bug.mode = 'walk'; L.stats.follows++;
    behind(bug);
    return true;
  }
  function behind(bug) {                                                     // the spot just behind its leader
    const b = bug.leader;
    if (b.on === 'screen' || b.on === 'wall') {
      const sv = b.on === 'wall' ? b.sc.life.lo : b.sv;
      goGlass(bug, b.sc, clamp(b.su, -b.sc.life.xm, b.sc.life.xm), clamp(sv - 0.05, Math.max(b.sc.life.lo, -b.sc.life.hh + 0.02), b.sc.life.hi));
    } else if (b.on === 'climb') goGround(bug, b.pos.x, b.pos.z);
    else {
      let x = b.pos.x - b.dir.x * 0.055, z = b.pos.z - b.dir.z * 0.055;
      if (!inRoom(x, z, 0.015) || tall(boxAt(x, z))) { x = b.pos.x; z = b.pos.z; }
      goGround(bug, x, z);
    }
  }
  // Go up to another one, to meet it.
  function seek(bug) {
    let best = null, bestD = 1.6;
    for (const b of H.bugs) if (b !== bug && b.where === 'free' && !b.orbiter && !b.gatherer && b.on === bug.on && b.on !== 'air' && (b.on !== 'screen' || b.sc === bug.sc) && H.time - b.met > 15) { const d = b.pos.distanceTo(bug.pos) - (b.mode === 'pause' ? 0.4 : 0); if (d < bestD) { best = b; bestD = d; } }
    if (!best || (best.on === 'ground' && !walkable(bug, best.pos.x, best.pos.z))) return false;
    bug.task = 'seek'; bug.partner = best; bug.taskEnd = H.time + 10; bug.retarget = 0;
    if (best.on === 'screen') goGlass(bug, best.sc, best.su, best.sv); else goGround(bug, best.pos.x, best.pos.z);
    return true;
  }
  // A sentry stands at the edge of a table or a bed and looks out.
  function watch(bug) {
    const seats = known ? room.perches() : NONE; if (!seats.length) return false;
    const o = seats[Math.floor(Math.random() * seats.length)], e = Math.floor(Math.random() * 4);
    let x = rand(o.minX + 0.04, o.maxX - 0.04), z = rand(o.minZ + 0.04, o.maxZ - 0.04);
    if (e === 0) x = o.minX + 0.02; else if (e === 1) x = o.maxX - 0.02; else if (e === 2) z = o.minZ + 0.02; else z = o.maxZ - 0.02;
    if (!walkable(bug, x, z)) return false;
    bug.task = 'watch'; goGround(bug, x, z); return true;
  }
  function toUnit(bug) {
    if (bug.on !== 'ground' || bug.gy > floorY + 0.002) return false;
    let best = null, bestD = 3;
    for (const bot of H.bots) { if (bot.rider) continue; const d = Math.hypot(bot.pos.x - bug.pos.x, bot.pos.z - bug.pos.z); if (d < bestD) { best = bot; bestD = d; } }
    if (!best) return false;
    const d = Math.max(bestD, 1e-3), x = best.pos.x + (bug.pos.x - best.pos.x) / d * 0.13, z = best.pos.z + (bug.pos.z - best.pos.z) / d * 0.13;
    if (!inRoom(x, z, 0.02) || boxAt(x, z) || keepOut(x, z) || !walkable(bug, x, z)) return false;
    bug.task = 'unit'; bug.partner = best; goGround(bug, x, z); return true;
  }
  function come(bug) {                                                       // a hand held down to them: they come and gather under it
    const a = Math.random() * TAU, r = rand(0.04, 0.09), x = L.invite.x + Math.cos(a) * r, z = L.invite.z + Math.sin(a) * r;
    bug.task = 'come'; bug.hurry = 1.3;
    if (inRoom(x, z, 0.02) && !tall(boxAt(x, z))) goGround(bug, x, z); else pause(bug, 'look', 1);
  }
  function flee(bug) {                                                       // too close to your feet: it hurries off, sideways if a wall is behind it
    const base = Math.atan2(bug.pos.z - L.eye.z, bug.pos.x - L.eye.x);
    for (let i = 0; i < 13; i++) {                                           // straight away from you, then turning up to a right angle either way
      const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.26;
      for (let k = 0; k < 2; k++) {
        const r = k ? 0.28 : 0.45, x = bug.pos.x + Math.cos(a) * r, z = bug.pos.z + Math.sin(a) * r;
        if (inRoom(x, z, 0.014) && !boxAt(x, z) && flatToEye(x, z) >= KEEP + 0.04) { bug.task = 'flee'; bug.hurry = 1.8; goGround(bug, x, z); return; }
      }
    }
    bug.task = ''; pause(bug, 'look', 0.5);
  }

  // ---------- each frame
  L.setRoom = (r) => {
    room = r || null; known = !!(room && room.known); floorY = H.floorY; ceilingY = known ? room.ceilingY : floorY + 2.4;
    L.screens = room && room.screens ? room.screens : NONE;
  };
  L.frame = (env) => {
    L.setRoom(env.room);
    L.eye.copy(env.eye); L.orbPos.copy(env.orbPos); L.state = env.state || 'idle';
    for (const sc of L.screens) info(sc);
    // invited: a hand held palm down, low over the floor or a top, for half a second
    let inv = null;
    for (const h of env.hands) {
      if (!h.seen) { h.lowFor = 0; continue; }
      const low = h.normal.y < -0.55 && h.palm.y - groundAt(h.palm.x, h.palm.z) < 0.28 && h.palm.y > floorY;
      h.lowFor = low ? (h.lowFor || 0) + env.dt : 0;
      if (h.lowFor > 0.5) inv = h;
    }
    if (inv) { const g = groundAt(inv.palm.x, inv.palm.z); L.invite = L.inviteSpot || (L.inviteSpot = { x: 0, y: 0, z: 0 }); L.invite.x = inv.palm.x; L.invite.y = g; L.invite.z = inv.palm.z; }
    const wasInvite = L.inviting; L.inviting = !!inv; if (!inv) L.invite = null;
    if (inv && !wasInvite) for (const b of H.bugs) if (b.where === 'free' && !b.orbiter && !b.gatherer && b.on === 'ground' && (b.mode === 'walk' || b.mode === 'pause') && Math.hypot(b.pos.x - inv.palm.x, b.pos.z - inv.palm.z) < 1.8) come(b);
    // when Aevren listens or speaks, a few come closer
    const calling = L.state === 'listening' || L.state === 'speaking';
    if (calling) lastCall = H.time;
    if (calling && !L.calling) {
      let n = 0;
      for (let k = 0; k < 3; k++) {
        let best = null, bestD = 4;
        for (const b of H.bugs) {
          if (b.where !== 'free' || b.orbiter || b.gatherer || b.mode === 'dive' || b.mode === 'emerge' || b.mode === 'fall' || b.on === 'climb' || b.on === 'wall') continue;
          const d = b.pos.distanceTo(L.orbPos); if (d < bestD) { best = b; bestD = d; }
        }
        if (!best) break;
        best.gatherer = true; best.leader = null; toOrb(best); n++;
      }
    }
    L.calling = calling || H.time - lastCall < 3;
    if (!L.calling) for (const b of H.bugs) if (b.gatherer) { b.gatherer = false; if (b.where === 'free' && (b.mode === 'orbit' || b.mode === 'fly')) leaveOrb(b); }
  };
  // One creature living freely (where === 'free').
  L.step = (bug, dt) => {
    const S = bug.seen;
    if (bug.on === 'ground') { if (bug.gy > floorY + 0.002) S.top += dt; else S.floor += dt; }
    else if (bug.on === 'climb') S.face += dt; else if (bug.on === 'wall') S.wall += dt; else if (bug.on === 'screen') S.screen += dt; else S.air += dt;
    bug.fx.mode = '';
    switch (bug.mode) {
      case 'fall': fallStep(bug, dt); return;
      case 'dive': diveStep(bug, dt); return;
      case 'emerge': emergeStep(bug, dt); return;
      case 'orbit': {
        orbitSlot(bug, _v); bug.pos.lerp(_v, 1 - Math.exp(-4 * dt)); safeAir(bug.pos, L.orbPos.x, L.orbPos.z);
        if (!bug.orbiter && !bug.gatherer) leaveOrb(bug);
        return;
      }
      case 'fly': {
        if (bug.fl.land === 'orbit') orbitSlot(bug, bug.fl.to);
        if (!flyStep(bug, dt)) return;
        const F = bug.fl;
        if (F.land === 'orbit') { bug.mode = 'orbit'; return; }
        if (F.land === 'screen' && F.sc && L.screens.indexOf(F.sc) >= 0) {
          bug.on = 'screen'; bug.sc = F.sc; bug.su = F.su; bug.sv = F.sv; bug.fx.glass = GLASS; placeGlass(bug);
          if (bug.task !== 'screen') { bug.task = 'screen'; bug.play = 2; }
          pause(bug, 'look', rand(0.5, 1.2)); return;
        }
        placeGround(bug, bug.pos.x, bug.pos.z); bug.task = ''; pause(bug, 'land', rand(0.6, 1.5)); bug.land = 1;
        fx.ring(bug.pos, UP, 0.04, 0.5, 0.35);
        return;
      }
      case 'walk': walk(bug, dt); return;
      default: still(bug, dt);
    }
  };
  function walk(bug, dt) {
    if (bug.task !== 'flee' && bug.task !== 'come' && bug.on === 'ground' && bug.gy < floorY + 0.002 && keepOut(bug.pos.x, bug.pos.z)) flee(bug);
    if (bug.task === 'follow') {
      const b = bug.leader;
      if (!b || b.where !== 'free' || b.mode === 'fly' || b.mode === 'dive' || b.mode === 'fall' || b.mode === 'orbit' || H.time > bug.taskEnd || ((b.on === 'screen' || b.on === 'wall') && !b.sc.life.walk)) { decide(bug); return; }
      bug.retarget -= dt; if (bug.retarget <= 0) { bug.retarget = 0.3; behind(bug); }
      const d = b.pos.distanceTo(bug.pos);
      bug.hurry = d > 0.15 ? 1.35 : 1;
      if (d < 0.065 && bug.on === b.on) { bug.mode = 'pause'; bug.act = 'trail'; bug.until = H.time + 0.2; return; }
    }
    if (bug.task === 'seek') {
      const b = bug.partner;
      if (!b || b.where !== 'free' || H.time > bug.taskEnd || b.on !== bug.on) { decide(bug); return; }
      bug.retarget -= dt; if (bug.retarget <= 0) { bug.retarget = 0.4; if (b.on === 'screen') goGlass(bug, b.sc, b.su, b.sv); else if (b.on === 'ground') goGround(bug, b.pos.x, b.pos.z); }
    }
    if (bug.task === 'come' && !L.invite) { decide(bug); return; }
    const r = travel(bug, dt);
    if (r === 2) { bug.blocked++; bug.hurry = 1; bug.task = ''; bug.leader = null; pause(bug, 'look', rand(0.3, 0.9)); return; }
    if (r !== 1) return;
    bug.blocked = 0;
    switch (bug.task) {
      case 'screen': screenPlay(bug); return;
      case 'unit': { const bot = bug.partner; if (bot && !bot.rider && Math.hypot(bot.pos.x - bug.pos.x, bot.pos.z - bug.pos.z) < 0.3 && fx.enter(bug, bot, false)) return; decide(bug); return; }
      case 'watch': pause(bug, 'watch', rand(6, 14)); return;
      case 'come': pause(bug, 'look', rand(1.5, 3)); return;
      case 'follow': bug.mode = 'pause'; bug.act = 'trail'; bug.until = H.time + 0.25; return;
      case 'seek': { const b = bug.partner; if (b && greetable(b) && b.on === bug.on && b.pos.distanceTo(bug.pos) < 0.1) { meet(bug, b); return; } pause(bug, 'look', 0.6); return; }
      case 'go': bug.task = ''; return pause(bug, Math.random() < 0.35 ? 'groom' : 'look', rand(1, 4));
      default: decide(bug);
    }
  }
  function still(bug, dt) {
    const fxx = bug.fx;
    switch (bug.act) {
      case 'tap':                                                            // it taps the glass: a ring of light where it touches
        fxx.glass = GLASS - 0.008 * Math.max(0, Math.sin(Math.min(1, (H.time - bug.tapAt + 0.25) / 0.25) * Math.PI));
        if (bug.taps > 0 && H.time >= bug.tapAt) {
          bug.taps--; bug.tapAt = H.time + 0.4; L.stats.taps++;
          onGlass(bug.sc, bug.su, bug.sv + 0.012, 0, _v); fx.ring(_v, bug.sc.life.nf, 0.045, 0.75, 0.9);
          if (H.onSound) H.onSound('bead', _v, { volume: 0.3, rate: 1.3 });
        }
        placeGlass(bug); break;
      case 'peer': fxx.glass = GLASS * 0.45; fxx.spot = Math.min(1, fxx.spot + dt * 2); placeGlass(bug); break;
      case 'groom': {                                                       // small quick shuffles, as if cleaning itself
        const k = Math.sin(H.time * 14 + bug.phase) * 0.0016, j = Math.cos(H.time * 9.3 + bug.phase) * 0.001;
        if (bug.on === 'ground') { bug.pos.x += k * dt * 30; bug.pos.z += j * dt * 30; if (!inRoom(bug.pos.x, bug.pos.z, 0.01) || Math.abs(groundAt(bug.pos.x, bug.pos.z) - bug.gy) > 0.004 || (bug.gy < floorY + 0.002 && keepOut(bug.pos.x, bug.pos.z))) { bug.pos.x -= k * dt * 30; bug.pos.z -= j * dt * 30; } }
        break;
      }
      case 'meet': {                                                         // antennae touch; the seams glow
        const b = bug.partner, age = 1.6 - (bug.until - H.time);
        if (b && age < 0.4 && bug.pos.distanceTo(b.pos) > 0.036) {
          if (bug.on === 'screen') { const dx = b.su - bug.su, dy = b.sv - bug.sv, d = Math.hypot(dx, dy) || 1; bug.su += dx / d * 0.03 * dt; bug.sv += dy / d * 0.03 * dt; placeGlass(bug); }
          else if (bug.on === 'ground') { const dx = b.pos.x - bug.pos.x, dz = b.pos.z - bug.pos.z, d = Math.hypot(dx, dz) || 1, nx = bug.pos.x + dx / d * 0.03 * dt, nz = bug.pos.z + dz / d * 0.03 * dt; if (Math.abs(groundAt(nx, nz) - bug.gy) < 0.004 && inRoom(nx, nz, 0.01) && !(bug.gy < floorY + 0.002 && keepOut(nx, nz))) { bug.pos.x = nx; bug.pos.z = nz; } }
        }
        fxx.glow = Math.sin(Math.PI * clamp(age / 1.6, 0, 1)); fxx.mode = 'gather'; break;
      }
      case 'watch': fxx.mode = 'alert'; break;
      case 'doze': fxx.mode = 'doze'; break;
      case 'trail': {                                                        // waiting for its leader to move on
        const b = bug.leader;
        if (!b || b.where !== 'free') { decide(bug); return; }
        if (H.time > bug.taskEnd) { decide(bug); return; }
        if (b.pos.distanceTo(bug.pos) > 0.085 || b.on !== bug.on) bug.mode = 'walk';
        return;
      }
      default: break;
    }
    if (bug.act !== 'meet') fxx.glow = Math.max(0, fxx.glow - dt * 2);
    if (bug.act !== 'peer') fxx.spot = Math.max(0, fxx.spot - dt * 3);
    if (bug.act !== 'tap' && bug.act !== 'peer' && bug.on === 'screen' && fxx.glass !== GLASS) { fxx.glass = GLASS; placeGlass(bug); }
    if (bug.on === 'climb' || bug.on === 'wall') { bug.mode = 'walk'; return; }
    if (bug.task !== 'come' && bug.on === 'ground' && bug.gy < floorY + 0.002 && keepOut(bug.pos.x, bug.pos.z)) { flee(bug); return; }
    if (bug.task === 'come' && !L.invite) { decide(bug); return; }
    if (H.time >= bug.until) {
      if (bug.act === 'meet') { bug.met = H.time; fxx.glow = 0; }
      if (bug.task === 'screen' && bug.on === 'screen') return screenPlay(bug);
      decide(bug);
    }
  }
  // Two that pass close: now and then they stop and touch antennae.
  L.meetings = () => {
    const bugs = H.bugs, n = bugs.length;
    for (let i = 0; i < n; i++) {
      const a = bugs[i];
      if (!meetable(a)) continue;
      for (let j = i + 1; j < n; j++) {
        const b = bugs[j];
        if (!meetable(b) || a.on !== b.on || (a.on === 'screen' && a.sc !== b.sc) || Math.abs(a.pos.y - b.pos.y) > 0.01 || a.leader === b || b.leader === a) continue;
        if (a.pos.distanceTo(b.pos) > 0.07) continue;
        if (Math.random() < 0.75 || a.partner === b || b.partner === a) meet(a, b);
        else { a.met = b.met = H.time; }
        break;
      }
    }
  };
  function meet(a, b) {
    a.task = ''; b.task = ''; a.partner = b; b.partner = a; a.leader = null; b.leader = null;
    pause(a, 'meet', 1.6); pause(b, 'meet', 1.6); L.stats.meets++;
    if (H.onSound) H.onSound('chitter', a.pos, { volume: 0.45 });
  }
  // One that can be greeted where it stands: walking, looking, resting, grooming, on watch or dozing; not one in the middle of something.
  function greetable(b) {
    return b.where === 'free' && !b.orbiter && !b.gatherer && (b.on === 'ground' || b.on === 'screen') && (b.mode === 'walk' || b.mode === 'pause') && b.act !== 'meet' && b.act !== 'tap' && b.act !== 'peer' && b.task !== 'flee';
  }
  function meetable(b) {
    return b.where === 'free' && !b.orbiter && !b.gatherer && (b.mode === 'walk' || (b.mode === 'pause' && (b.act === 'look' || b.act === 'rest' || b.act === 'trail' || b.act === 'groom')))
      && (b.on === 'ground' || b.on === 'screen') && H.time - b.met > 15 && b.task !== 'flee' && b.task !== 'come';
  }
  // Inside a screen: after a while it comes out again, from that screen or another.
  L.inside = (bug) => {
    if (!L.screens.length && H.time > Math.min(bug.until, bug.within + 20) + 10) {   // no screen left to come out of: it comes out of Aevren
      bug.where = 'free'; bug.inScreen = null; bug.pos.copy(L.orbPos); bug.on = 'air'; bug.task = ''; pause(bug, 'look', 0.1);
      bug.fx.scale = 1; bug.fx.hatch = 1; bug.fx.glass = GLASS; return true;
    }
    if (H.time < bug.until || !L.screens.length) return false;
    let sc = L.screenById(bug.inScreen);
    if (!sc || Math.random() < 0.35) sc = L.screens[Math.floor(Math.random() * L.screens.length)];
    L.doorway(sc, _door); L.emerge(bug, sc, _door.su, _door.sv);
    return true;
  };
  L.decide = decide;
  L.toOrb = toOrb;
  // Out of a unit: a short hop down onto the floor beside it.
  L.hop = (bug, x, z) => {
    bug.where = 'free'; bug.task = 'land'; bug.on = 'air';
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU, r = rand(0.14, 0.26), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (inRoom(px, pz, 0.03) && !boxAt(px, pz) && !keepOut(px, pz)) { startFly(bug, px, floorY + LIFT, pz, 'ground', 0.4); return; }
    }
    L.drop(bug, 0, 0, 0);
  };
  // Asked to go into a screen (by the host): to the nearest one, and in.
  L.sendIn = (bug, sc) => {
    if (!sc) { let best = 1e9; for (const s of L.screens) { const d = s.center.distanceTo(bug.pos); if (d < best) { best = d; sc = s; } } }
    if (!sc) return false;
    bug.mustDive = true; bug.leader = null; bug.gatherer = false;
    if (bug.on === 'screen' && bug.sc === sc && bug.mode !== 'dive') { L.dive(bug, sc, bug.su, bug.sv, false); return true; }
    if (bug.on === 'climb' || bug.on === 'wall') { bug.on = 'air'; }
    bug.task = 'screen'; bug.play = 0; flyToGlass(bug, sc); bug.play = 0;
    return true;
  };
  // The room changed: nobody may be left inside something new, or on a screen that is gone.
  L.revalidate = () => {
    for (const bug of H.bugs) {
      if (bug.where !== 'free') continue;
      if (bug.on === 'wall' || bug.on === 'screen') {
        const sc = bug.sc && bug.sc.life ? L.screenById(bug.sc.life.id) : null;
        if (sc) { bug.sc = sc; if (bug.on === 'screen') placeGlass(bug); else { const y = bug.pos.y; wallAt(bug, bug.pos); bug.pos.y = y; } continue; }
        L.drop(bug, 0, 0, 0); continue;
      }
      if (bug.mode === 'fly' || bug.mode === 'orbit' || bug.mode === 'fall') { safeAir(bug.pos, L.orbPos.x, L.orbPos.z); if (bug.mode === 'fly') { bug.fl.from.copy(bug.pos); bug.fl.t = 0; } continue; }
      let x = bug.pos.x, z = bug.pos.z; const o = boxAt(x, z);
      if (!inRoom(x, z, 0.005) || tall(o) || (bug.on === 'climb' && o)) { const s = known ? room.nearestFree(x, z, 0.05) : { x, z }; x = s.x; z = s.z; }
      placeGround(bug, x, z); bug.task = ''; pause(bug, 'look', rand(0.3, 1));
    }
  };
  return L;
}
