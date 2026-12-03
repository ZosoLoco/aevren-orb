// God's Eye in 3D (build 10). Aevren takes a piece of itself and hangs it in the air: a drop of the orb's goo flies up,
// stops about a metre ahead of your eyes and swells into a globe, a dark glossy sphere of the same fluid with the world's
// coastlines and borders glowing in the mood's colour, a faint graticule, day and night as they are now, turning slowly.
// Beside it four screens of gel spread out of it in an arc, facing you: God's Eye (Aevren's own awareness report: what it
// checked, what is live, stale or unknown, what needs attention), its sources, the room (time and weather), and a place
// held for the photoreal God's Eye View from the PC. Close it and the screens flow back in, the globe shrinks to a drop
// and the drop flies home into the orb. Once placed it stays where it is (world-locked); it never follows your head.
//
// Hands: pinch the globe and drag to spin it (reach it, or pinch while pointing at it: the ray runs from your shoulder
// through the pinch); pinch with both hands and pull apart or together to size it, 0.5x to 2.5x; pinch a country and
// hold still for about 0.6 s to ask Aevren about it ("Tell me about Brazil."), only when linked. A drag never asks.
// The God's Eye screen has a gel CLOSE button; the sources screen scrolls with UP and DOWN.
//
// It reads only through the link (src/link.js): GET /api/gods-eye and GET /api/home/overview, every 20 s while it is
// open and never while it is closed. The PC screen shows the photoreal God's Eye View through the Pi's view-only relay
// (GET /api/gods-eye/view.jpg, the Core's headset2, owner's decision 2026-12-02 15:02): one frame at a time, about four
// a second, only while the globe is open and that screen is out, waiting as long as the Pi's Retry-After asks. A frame
// lives only in memory, on that screen; closing the globe lets it go. Nothing goes back to the PC.
// Coastlines and borders: Natural Earth (public domain) via world-atlas, decoded with topojson-client (vendor/).
//
//   const ge = createGodsEye(scene, uniforms.uRim, link, { note(text), said(text) });
//   ge.open(); ge.close(); ge.toggle(); ge.handle({ type: 'headset_globe', action: 'focus', lat: -10, lon: -55 });
//   ge.update(dt, { hands, xr, eye, fwd, up, orbPos, orbShown, orbRadius });   // once a frame
//   ge.pointer(ray, down);    // the flat preview: down true (press), false (release), undefined (move)
//   ge.on.sound = (name, at) => ...;
import * as THREE from '../vendor/three.module.js';
import { feature as topoFeature, transform as topoTransform } from '../vendor/topojson-client.js?v=10';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=10';
import { gooFragment, dropVertex, sheetVertex, sheetFragment, sheetGeometry } from './menu.js?v=10';
import { createPanel } from './soft.js?v=10';

// The globe (m, rad/s): its radius at 1x, how far ahead of your eyes it hangs, the drop it starts from and ends as,
// how far it may be sized, how fast it turns by itself (a turn in two and a half minutes) and how far it may tilt.
export const GLOBE = { radius: 0.225, ahead: 1.0, drop: 0.022, min: 0.5, max: 2.5, spin: (2 * Math.PI) / 150, tilt: 1.1 };
// The screens, in page metres as the menu's sheet (src/menu.js) uses them: the page's length and width, the gel's margin,
// its thickness, how far the buttons sit over it and the drop each starts as; drawn `scale` times larger. They stand on an
// arc `reach` m from your eyes (within reach of a hand), `gap` rad clear of the globe, `rise` m above and below eye height.
export const SCREEN = { L: 0.13, W: 0.085, M: 0.0085, H: 0.004, lift: 0.0022, drop: 0.011, scale: 2.0, reach: 0.68, gap: 0.05, rise: 0.112 };
// Pinch and hold to ask: how long, and how still (m of the hand, rad of the point on the globe). Along a ray the point
// moves about twice as far as the hand, so a hand's tremor is let off more there.
export const HOLD = { seconds: 0.6, still: 0.015, turn: 0.05, rayStill: 0.02, rayTurn: 0.12 };
// The flat preview's camera looks down at the orb: there it hangs further off and higher than where the camera aims, so
// all of it fits the view, above the orb.
const PREVIEW = { ahead: 1.9, reach: 1.35, lift: 0.26 };
const EVERY = 20;                                      // s between reads while open
const VIEW = { fps: 4, retry: 1, most: 10, stale: 4 };   // the PC's view: frames a second, back-off (s) from and up to, a frame this old is gone
const CW = 1024, CH = Math.round(CW * SCREEN.W / SCREEN.L);
const LAND_W = 1024, LAND_H = 512;
const D2R = Math.PI / 180;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const INK = '#d8fff0', DIM = 'rgba(190, 225, 210, 0.74)', FAINT = 'rgba(165, 205, 188, 0.56)';
const FONT = (px, weight = 500) => `${weight} ${Math.round(px)}px system-ui, sans-serif`;
// What the report's states mean here. live: checked and answered; stale: the answer is old; down: checked and it could
// not answer; unknown: not checked (no claim either way); off: deliberately switched off.
const STATES = {
  down: { label: 'down', title: 'Not answering', colour: '#ff917d' },
  stale: { label: 'stale', title: 'Stale', colour: '#ffcf8a' },
  unknown: { label: 'unknown', title: 'Not checked', colour: '#9fbbe0' },
  live: { label: 'live', title: 'Live', colour: '#7dffb0' },
  off: { label: 'off', title: 'Switched off', colour: 'rgba(175, 196, 190, 0.7)' },
};
const ORDER = ['down', 'stale', 'unknown', 'live', 'off'];
const EVIDENCE = { live_check: 'live check', historical_report: 'stored report', configuration: 'configuration', registration: 'registration' };
// Natural Earth's short names, said in full when Aevren is asked.
const FULL = {
  'W. Sahara': 'Western Sahara', 'Dem. Rep. Congo': 'the Democratic Republic of the Congo', 'Dominican Rep.': 'the Dominican Republic',
  'Falkland Is.': 'the Falkland Islands', 'Fr. S. Antarctic Lands': 'the French Southern and Antarctic Lands', 'Central African Rep.': 'the Central African Republic',
  'Eq. Guinea': 'Equatorial Guinea', 'Solomon Is.': 'the Solomon Islands', 'N. Cyprus': 'Northern Cyprus', 'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'S. Sudan': 'South Sudan', 'United States of America': 'the United States', 'United Arab Emirates': 'the United Arab Emirates', 'United Kingdom': 'the United Kingdom',
  'Bahamas': 'the Bahamas', 'Netherlands': 'the Netherlands', 'Philippines': 'the Philippines', 'Gambia': 'the Gambia', 'Czechia': 'Czechia',
  'Macedonia': 'North Macedonia', 'eSwatini': 'Eswatini',
};
const SHORT = { 'United States of America': 'United States', 'Fr. S. Antarctic Lands': 'French Southern Lands' };

const clean = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const words = (s) => { const t = String(s || '').replace(/[_.-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
export function stateOf(s) {
  s = String(s || '').toLowerCase();
  if (['observed', 'live', 'ok', 'ready', 'fresh', 'healthy', 'running'].includes(s)) return 'live';
  if (s === 'stale') return 'stale';
  if (['unavailable', 'failed', 'down', 'error', 'degraded', 'unreachable', 'blocked'].includes(s)) return 'down';
  if (['disabled', 'off'].includes(s)) return 'off';
  return 'unknown';
}

// ---------------------------------------------------------------- reading the report (defensively: every field may be missing)
function readRow(o) {
  return { id: clean(o.source_id, 80), name: clean(o.name, 64) || clean(o.source_id, 64) || 'Unnamed source', state: stateOf(o.state),
           detail: clean(o.brief, 220) || clean(o.detail, 220), evidence: clean(o.evidence, 40), at: typeof o.observed_at === 'string' ? o.observed_at : null,
           inferred: o.inferred === true, because: clean(o.consequence_of, 80), attention: o.needs_attention === true, guidance: clean(o.guidance, 200) };
}
export function readReport(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const rows = (Array.isArray(d.observations) ? d.observations : []).filter((o) => o && typeof o === 'object').slice(0, 300).map(readRow);
  const attention = Array.isArray(d.attention) ? d.attention.filter((o) => o && typeof o === 'object').slice(0, 60).map(readRow) : rows.filter((r) => r.attention);
  const counts = { live: 0, stale: 0, down: 0, unknown: 0, off: 0 };
  const given = d.counts && typeof d.counts === 'object' && !Array.isArray(d.counts) ? Object.entries(d.counts) : [];
  if (given.length) for (const [k, v] of given) { const n = Number(v); if (Number.isFinite(n) && n > 0) counts[stateOf(k)] += Math.round(n); }
  else for (const r of rows) counts[r.state]++;
  return { rows, attention, counts, summary: clean(d.summary, 300), assessed: typeof d.assessed_at === 'string' ? d.assessed_at : null };
}
const WEATHER = { partlycloudy: 'Partly cloudy', 'clear-night': 'Clear night', 'lightning-rainy': 'Lightning and rain', 'snowy-rainy': 'Sleet', 'windy-variant': 'Windy, clouds', exceptional: 'Exceptional' };
export function readRoom(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.entities)) return null;
  let weather = null, lights = 0, on = 0;
  for (const e of o.entities) {
    if (!e || typeof e !== 'object') continue;
    const id = typeof e.entity_id === 'string' ? e.entity_id : '';
    if (!weather && (e.domain === 'sensor' || e.domain === 'weather') && /weather/i.test(id)) {
      const s = clean(e.state, 40);
      if (s && !['unknown', 'unavailable', 'none'].includes(s.toLowerCase())) {
        const attrs = e.attributes && typeof e.attributes === 'object' ? e.attributes : {};
        const unit = clean(e.unit_of_measurement, 8) || clean(attrs.unit_of_measurement, 8);
        weather = Number.isFinite(Number(s)) && unit ? `${s} ${unit}` : WEATHER[s.toLowerCase()] || words(s);
        const t = Number(attrs.temperature);
        if (typeof attrs.temperature === 'number' && Number.isFinite(t)) weather += ` · ${Math.round(t)}${clean(attrs.temperature_unit, 4) || '°'}`;
      }
    }
    if (e.domain === 'light') { lights++; if (e.state === 'on') on++; }
  }
  // The Core's overview (headset2) also gives the weather on its own, and counts per domain: its entity list stops at
  // 100 and carries no attributes, so these win when they are there.
  const top = o.weather && typeof o.weather === 'object' ? o.weather : null;
  const cond = top ? clean(top.condition, 40) : '';
  if (cond && !['unknown', 'unavailable', 'none'].includes(cond.toLowerCase())) {
    const key = cond.toLowerCase().replace(/ /g, '-'), t = Number(top.temperature);
    weather = WEATHER[key] || WEATHER[key.replace(/-/g, '')] || words(cond);
    if (typeof top.temperature === 'number' && Number.isFinite(t)) weather += ` · ${Math.round(t)}${clean(top.temperature_unit, 4) || '°'}`;
  }
  const lightRow = Array.isArray(o.domains) ? o.domains.find((d) => d && d.domain === 'light') : null;
  if (lightRow && Number.isFinite(lightRow.entity_count) && Number.isFinite(lightRow.active_count)) { lights = lightRow.entity_count; on = lightRow.active_count; }
  return { weather, lights, on, ready: o.connection_state === 'ready' };
}
// Age as the report measures it: observed_at against assessed_at, both from Aevren's clock (never this headset's).
function age(at, assessed) {
  if (!at) return 'no timestamp';
  const a = Date.parse(at), b = Date.parse(assessed || '');
  if (!Number.isFinite(a)) return 'unreadable time';
  if (!Number.isFinite(b)) return 'time given';
  const s = Math.max(0, (b - a) / 1000);
  return s < 60 ? `${Math.round(s)} s old` : s < 3600 ? `${Math.round(s / 60)} min old` : s < 172800 ? `${Math.round(s / 3600)} h old` : `${Math.round(s / 86400)} days old`;
}
const provenance = (r, assessed) => [EVIDENCE[r.evidence] || (r.evidence ? words(r.evidence).toLowerCase() : 'no stated source'), age(r.at, assessed),
  r.inferred ? 'inferred' : '', r.because ? `follows ${r.because}` : ''].filter(Boolean).join(' · ');
const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// The point on the earth under the sun now: latitude and longitude, radians (a short solar formula, good to a fraction of
// a degree, which is all a terminator needs).
export function subsolar(ms = Date.now()) {
  const n = ms / 86400000 - 10957.5;                                  // days from J2000.0
  const L = 280.46 + 0.9856474 * n, g = (357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R, eps = (23.439 - 0.0000004 * n) * D2R;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
  const lon = ra - (280.46061837 + 360.98564736629 * n) * D2R;
  return { lat: dec, lon: Math.atan2(Math.sin(lon), Math.cos(lon)) };
}
// The earth's own frame on the globe: +y the north pole, longitude 0 toward +z (toward you before it turns), east +x.
const earth = (lat, lon, out) => out.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));

// ---------------------------------------------------------------- the atlas: lines, a land mask, and countries to point at
function ringOf(points) {                                             // lon/lat pairs; rings across the 180th meridian unwrapped
  let jumps = 0;
  for (let i = 1; i < points.length; i++) if (Math.abs(points[i][0] - points[i - 1][0]) > 180) jumps++;
  const flat = new Float32Array(points.length * 2), unwrap = jumps > 0 && jumps % 2 === 0;
  let shift = 0, lo = 999, hi = -999;
  for (let i = 0; i < points.length; i++) {
    if (unwrap && i && Math.abs(points[i][0] - points[i - 1][0]) > 180) shift += points[i][0] < points[i - 1][0] ? 360 : -360;
    const x = points[i][0] + (unwrap ? shift : 0);
    flat[i * 2] = x; flat[i * 2 + 1] = points[i][1]; lo = Math.min(lo, x); hi = Math.max(hi, x);
  }
  return { flat, lo, hi, unwrapped: unwrap };
}
function inRing(flat, x, y) {
  let inside = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], yi = flat[i + 1], xj = flat[j], yj = flat[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function buildAtlas(topo) {
  const geoms = topo.objects.countries.geometries;
  // which countries use each arc: one, a coast; two, a border
  const owners = topo.arcs.map(() => []);
  geoms.forEach((g, gi) => {
    const walk = (a) => { if (typeof a === 'number') { const i = a < 0 ? ~a : a; if (!owners[i].includes(gi)) owners[i].push(gi); } else if (Array.isArray(a)) a.forEach(walk); };
    walk(g.arcs);
  });
  const tp = topoTransform(topo.transform);
  const arcs = topo.arcs.map((arc) => arc.map((p, k) => tp(p, k)));
  const pos = [], kind = [], own = [], _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const R = 1.0035;
  const seg = (lonA, latA, lonB, latB, k, o0, o1) => {
    earth(latA * D2R, lonA * D2R, _a).multiplyScalar(R); earth(latB * D2R, lonB * D2R, _b).multiplyScalar(R);
    if (_a.distanceToSquared(_b) < 1e-10) return;                    // the same point either side of the 180th meridian
    pos.push(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z); kind.push(k, k); own.push(o0, o1, o0, o1);
  };
  let coast = 0, border = 0;
  arcs.forEach((pts, i) => {
    const o = owners[i]; if (!o.length) return;
    const k = o.length > 1 ? 1 : 0;
    for (let j = 1; j < pts.length; j++) {
      const [lonA, latA] = pts[j - 1], [lonB, latB] = pts[j];
      if (latA < -84 && latB < -84) continue;                         // Antarctica's cut across the pole is no coast
      seg(lonA, latA, lonB, latB, k, o[0] + 1, (o[1] ?? -1) + 1);
      if (k) border++; else coast++;
    }
  });
  // the graticule: meridians and parallels every 30 degrees (the equator a little brighter)
  for (let lon = -150; lon <= 180; lon += 30) for (let lat = -80; lat < 80; lat += 2) seg(lon, lat, lon, lat + 2, 2, 0, 0);
  for (const lat of [-60, -30, 0, 30, 60]) for (let lon = -180; lon < 180; lon += 2) seg(lon, lat, lon + 2, lat, lat === 0 ? 3 : 2, 0, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  geometry.setAttribute('aOwner', new THREE.Float32BufferAttribute(own, 2));
  geometry.computeBoundingSphere();

  // the countries, for pointing at
  const countries = topoFeature(topo, topo.objects.countries).features.map((f) => {
    const g = f.geometry, polys = !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const name = clean(f.properties && f.properties.name, 60) || 'somewhere';
    const rings = polys.map((p) => p.map(ringOf));
    let lo = 999, hi = -999, south = 90, north = -90;
    for (const p of rings) for (const r of p) { lo = Math.min(lo, r.lo); hi = Math.max(hi, r.hi); for (let i = 1; i < r.flat.length; i += 2) { south = Math.min(south, r.flat[i]); north = Math.max(north, r.flat[i]); } }
    return { name, short: SHORT[name] || name, full: FULL[name] || name, rings, lo, hi, south, north };
  });
  return { geometry, countries, coastArcs: arcs.filter((a, i) => owners[i].length === 1), vertices: pos.length / 3, coast, border };
}
// Which country is at this latitude and longitude (degrees)? null over the sea.
export function countryAt(atlas, lat, lon) {
  if (!atlas) return null;
  if (lat < -84) { const i = atlas.countries.findIndex((c) => c.name === 'Antarctica'); if (i >= 0) return { index: i, ...atlas.countries[i] }; }   // its outline stops short of the pole
  for (let i = 0; i < atlas.countries.length; i++) {
    const c = atlas.countries[i];
    if (lat < c.south - 0.01 || lat > c.north + 0.01) continue;
    for (const x of [lon, lon + 360, lon - 360]) {
      if (x < c.lo - 0.01 || x > c.hi + 0.01) continue;
      for (const poly of c.rings) {
        let inside = false;
        for (const r of poly) if (inRing(r.flat, x, lat)) inside = !inside;   // holes cancel
        if (inside) return { index: i, ...c };
      }
    }
  }
  return null;
}
// An equirectangular mask the globe's shader reads: red, the land (soft edged); green, a glow along the coasts.
function landMask(atlas) {
  const canvas = document.createElement('canvas'); canvas.width = LAND_W; canvas.height = LAND_H;
  const g = canvas.getContext('2d'), X = (lon) => ((lon + 180) / 360) * LAND_W, Y = (lat) => ((90 - lat) / 180) * LAND_H;
  const blur = 'filter' in g;
  g.fillStyle = '#000'; g.fillRect(0, 0, LAND_W, LAND_H);
  g.globalCompositeOperation = 'lighter';
  if (blur) g.filter = 'blur(1.5px)';
  g.fillStyle = '#ff0000';
  for (const c of atlas.countries) for (const poly of c.rings) {
    for (const off of poly.some((r) => r.unwrapped) ? [-360, 0, 360] : [0]) {
      g.beginPath();
      for (const r of poly) { for (let i = 0; i < r.flat.length; i += 2) { const x = X(r.flat[i] + off), y = Y(r.flat[i + 1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); }
      g.fill('evenodd');
    }
  }
  g.fillRect(0, Y(-84), LAND_W, LAND_H - Y(-84));                   // Antarctica, under the cut its outline makes
  const strokeCoasts = (width, alpha) => {
    g.strokeStyle = `rgba(0, 255, 0, ${alpha})`; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round';
    for (const arc of atlas.coastArcs) {
      g.beginPath(); let pen = false;
      for (let i = 0; i < arc.length; i++) {
        const [lon, lat] = arc[i];
        const jump = i && (Math.abs(lon - arc[i - 1][0]) > 180 || (lat < -84 && arc[i - 1][1] < -84));
        if (!pen || jump) g.moveTo(X(lon), Y(lat)); else g.lineTo(X(lon), Y(lat));
        pen = true;
      }
      g.stroke();
    }
  };
  if (blur) { g.filter = 'blur(3px)'; strokeCoasts(3, 1); g.filter = 'blur(1px)'; strokeCoasts(1.2, 0.8); g.filter = 'none'; }
  else { strokeCoasts(7, 0.25); strokeCoasts(3.5, 0.45); strokeCoasts(1.2, 0.8); }
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------- shaders
const globeVertex = /* glsl */`
  uniform float uTime;
  uniform float uWobble;
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec3 vEarth;
  void main() {
    vec3 p = position * (1.0 + uWobble * 0.07 * sin(uTime * 17.0 + position.y * 5.0 + position.x * 3.0));
    vEarth = position;
    vec4 mv = modelViewMatrix * vec4(p, 1.0); vView = mv.xyz; vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;
const globeFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform float uInk;        // 0..1: the land and the light come up once it has swelled
  uniform vec3 uSun;         // toward the sun, in the earth's frame
  uniform sampler2D uLand;   // r: land, g: the coasts' glow
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec3 vEarth;
  ${GOO_SHADE}
  void main() {
    vec3 col = gooShadeN(vView, normalize(vNormal), uRim, uGlow, 0.0);
    vec3 e = normalize(vEarth);
    vec4 m = texture2D(uLand, vec2(atan(e.x, e.z) * 0.15915494 + 0.5, asin(clamp(e.y, -1.0, 1.0)) * 0.31830989 + 0.5));
    float d = dot(e, uSun), lit = smoothstep(-0.1, 0.3, d);
    // inside the goo: the land faintly lit in the mood's colour, its coasts brighter, more of both by day
    vec3 inner = uRim * (0.012 + m.r * (0.05 + 0.09 * lit) + m.g * (0.10 + 0.12 * lit));
    inner += vec3(0.010, 0.014, 0.018) * lit;                             // the day side: the fluid a shade lighter
    inner += vec3(1.0, 0.64, 0.32) * 0.085 * exp(-d * d / 0.0035);       // dawn and dusk
    gl_FragColor = vec4(col + inner * uInk, 1.0);
  }
`;
const lineVertex = /* glsl */`
  attribute float aKind;     // 0 coast, 1 border, 2 graticule, 3 the equator
  attribute vec2 aOwner;     // the one or two countries it bounds (index + 1; 0 none)
  uniform vec3 uSun;
  uniform float uHi;         // the country pointed at (index + 1; 0 none)
  varying float vKind;
  varying float vLit;
  varying float vHi;
  varying vec3 vView;
  varying vec3 vN;
  void main() {
    vec3 e = normalize(position);
    vKind = aKind; vLit = smoothstep(-0.15, 0.25, dot(e, uSun));
    vHi = uHi > 0.5 && (abs(aOwner.x - uHi) < 0.5 || abs(aOwner.y - uHi) < 0.5) ? 1.0 : 0.0;
    vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; vN = normalMatrix * e;
    gl_Position = projectionMatrix * mv;
  }
`;
const lineFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uInk;
  uniform float uHiK;
  varying float vKind;
  varying float vLit;
  varying float vHi;
  varying vec3 vView;
  varying vec3 vN;
  void main() {
    float k = vKind < 0.5 ? 1.0 : vKind < 1.5 ? 0.45 : vKind < 2.5 ? 0.12 : 0.22;
    float facing = abs(dot(normalize(-vView), normalize(vN)));
    vec3 c = uRim * k * (0.3 + 0.7 * smoothstep(0.02, 0.5, facing)) * mix(0.5, 1.15, vLit);
    c = mix(c, vec3(1.0, 0.97, 0.9) * 1.25, vHi * uHiK * step(vKind, 1.5));
    gl_FragColor = vec4(c * uInk, 1.0);
  }
`;
const ringVertex = /* glsl */`
  varying vec2 vP;
  void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const ringFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uK;          // how much it shows
  uniform float uFill;       // 0..1: how far a hold has got
  uniform float uFlash;
  varying vec2 vP;
  void main() {
    float r = length(vP), a = fract(atan(vP.x, vP.y) * 0.15915494 + 1.0);
    float ring = smoothstep(0.62, 0.7, r) * smoothstep(1.0, 0.92, r);
    float dot0 = smoothstep(0.24, 0.16, r);
    float filled = step(a, uFill) * step(0.001, uFill);
    vec3 c = uRim * (ring * (0.35 + 1.3 * filled) + dot0 * 0.9) + vec3(1.0) * uFlash * (ring + dot0);
    gl_FragColor = vec4(c * uK, 1.0);
  }
`;
const labelVertex = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const labelFragment = /* glsl */`
  uniform sampler2D uMap;
  uniform float uK;
  varying vec2 vUv;
  void main() { vec4 t = texture2D(uMap, vUv); gl_FragColor = vec4(t.rgb, t.a * uK); }
`;

// ---------------------------------------------------------------- canvas text
function wrap(g, text, width) {
  const rows = []; let row = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = row ? row + ' ' + word : word;
    if (g.measureText(next).width > width && row) { rows.push(row); row = word; } else row = next;
    while (g.measureText(row).width > width && row.length > 1) { let cut = row.length - 1; while (cut > 1 && g.measureText(row.slice(0, cut)).width > width) cut--; rows.push(row.slice(0, cut)); row = row.slice(cut); }
  }
  if (row) rows.push(row);
  return rows;
}
// A writer for one canvas that remembers what it wrote (for checks).
function writer(canvas, log) {
  const g = canvas.getContext('2d');
  const W = {
    g,
    put(text, x, y, size, colour = INK, weight = 500, align = 'left') {
      g.font = FONT(size, weight); g.fillStyle = colour; g.textAlign = align; g.textBaseline = 'top'; g.fillText(text, x, y); log.push(String(text));
      return g.measureText(text).width;
    },
    // lines of text down a box; returns the y it reached. max: rows at most (the last ends in an ellipsis)
    para(text, x, y, width, size, colour = INK, weight = 500, max = 99, gap = 1.22) {
      g.font = FONT(size, weight);
      const rows = wrap(g, text, width);
      rows.slice(0, max).forEach((row, i) => {
        let t = row;
        if (i === max - 1 && rows.length > max) { while (t.length > 1 && g.measureText(t + '…').width > width) t = t.slice(0, -1); t += '…'; }
        W.put(t, x, y, size, colour, weight); y += Math.round(size * gap);
      });
      return y;
    },
    fit(text, x, y, width, size, colour = INK, weight = 500) {   // one line, cut to fit
      g.font = FONT(size, weight); let t = String(text);
      if (g.measureText(t).width > width) { while (t.length > 1 && g.measureText(t + '…').width > width) t = t.slice(0, -1); t += '…'; }
      return W.put(t, x, y, size, colour, weight);
    },
    dot(x, y, r, colour) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = colour; g.fill(); },
    clear() { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); log.length = 0; },
  };
  return W;
}

// ---------------------------------------------------------------- God's Eye
// link: src/link.js (getJson, say, available, connected, reason). opts: { note(text), said(text) }.
export function createGodsEye(scene, rimUniform, link, opts = {}) {
  const G = { wanted: false, mode: 'none', scale: 1, radius: 0, ink: 0, yaw: 0, pitch: 0.18, every: EVERY, clock: 0, asks: 0, redraws: 0, useHands: false,
              live: false, preview: opts.preview || null, headOverride: null, on: { sound: null, ask: null }, focused: null, pointed: null };
  const time = { value: 0 };
  const sfx = (name, at) => { if (G.on.sound) G.on.sound(name, at); };
  const note = (text) => { if (opts.note) opts.note(text); };

  // ---- where it all is: chosen when it opens, then fixed
  const lay = { eye: new THREE.Vector3(), F: new THREE.Vector3(0, 0, -1), U: new THREE.Vector3(0, 1, 0), R: new THREE.Vector3(1, 0, 0),
                C: new THREE.Vector3(0, 1.5, -1), q: new THREE.Quaternion(), D: GLOBE.ahead, reach: SCREEN.reach, placed: false };
  const head = { eye: new THREE.Vector3(0, 1.5, 0.5), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) };
  const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  function place() {
    const camera = !G.live && !G.headOverride && G.preview && G.preview.camera;
    if (camera) { camera.updateMatrixWorld(true); camera.getWorldPosition(head.eye); camera.getWorldDirection(head.fwd); head.up.set(0, 1, 0).applyQuaternion(camera.quaternion); }
    const { eye, fwd, up } = head;
    lay.eye.copy(eye);
    if (camera) {
      lay.F.copy(fwd).normalize(); lay.U.copy(up).addScaledVector(lay.F, -up.dot(lay.F)).normalize();
      lay.R.crossVectors(lay.F, lay.U).normalize(); lay.F.applyAxisAngle(lay.R, PREVIEW.lift); lay.U.applyAxisAngle(lay.R, PREVIEW.lift);
      lay.D = PREVIEW.ahead; lay.reach = PREVIEW.reach;
    }
    else if (up.y > 0.5 && fwd.y < 0.4) {                             // upright (looking down at a hand included): level, at eye height
      lay.F.copy(fwd).setY(0); if (lay.F.lengthSq() < 0.01) lay.F.copy(up).setY(0); if (lay.F.lengthSq() < 1e-6) lay.F.set(0, 0, -1); lay.F.normalize();
      lay.U.copy(WORLD_UP); lay.D = GLOBE.ahead; lay.reach = SCREEN.reach;
    } else {                                                          // lying back or on your side: where the head looks
      lay.F.copy(fwd).normalize(); lay.U.copy(up).addScaledVector(lay.F, -up.dot(lay.F));
      if (lay.U.lengthSq() < 1e-6) lay.U.copy(WORLD_UP).addScaledVector(lay.F, -lay.F.y);
      lay.U.normalize(); lay.D = GLOBE.ahead; lay.reach = SCREEN.reach;
    }
    lay.R.crossVectors(lay.F, lay.U).normalize();
    lay.C.copy(eye).addScaledVector(lay.F, lay.D);
    lay.q.setFromRotationMatrix(_m.makeBasis(lay.R, lay.U, _z.copy(lay.F).negate()));   // its front (+z) toward you
    lay.placed = true;
  }
  // a screen's spot: s -1 left, +1 right; row +1 upper, -1 lower; with the globe at radius r
  function slot(s, row, r, pos, quat) {
    const half = (SCREEN.L / 2 + SCREEN.M) * SCREEN.scale;
    const th = Math.asin(Math.min(0.95, r / lay.D)) + SCREEN.gap + Math.atan(half / lay.reach);
    _x.copy(lay.F).multiplyScalar(Math.cos(th)).addScaledVector(lay.R, s * Math.sin(th));
    pos.copy(lay.eye).addScaledVector(_x, lay.reach).addScaledVector(lay.U, row * SCREEN.rise);
    _y.subVectors(lay.eye, pos).normalize();                            // its face toward your eyes, its top toward up
    _x.crossVectors(lay.U, _y); if (_x.lengthSq() < 1e-8) _x.copy(lay.R); _x.normalize();
    _z.crossVectors(_x, _y);
    quat.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    return pos;
  }

  // ---- the globe
  const root = new THREE.Group(); root.visible = false; scene.add(root);   // at its middle, its front toward you
  const spin = new THREE.Group(); root.add(spin);                          // the earth's turn and tilt, and its size
  const sun = new THREE.Vector3(0, 0, 1);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;      // no land yet
  const clear = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); clear.needsUpdate = true;        // no sheet of words
  const gu = { uRim: rimUniform, uGlow: { value: 0.12 }, uTint: TINT, uTime: time, uWobble: { value: 0 }, uInk: { value: 0 }, uSun: { value: sun }, uLand: { value: blank } };
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ vertexShader: globeVertex, fragmentShader: globeFragment, uniforms: gu, defines: TINTED }));
  spin.add(globe);
  const lu = { uRim: rimUniform, uInk: { value: 0 }, uSun: { value: sun }, uHi: { value: 0 }, uHiK: { value: 0 } };
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: lineVertex, fragmentShader: lineFragment, uniforms: lu,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  lines.visible = false; lines.renderOrder = 2; spin.add(lines);
  // the drop that flies from the orb and back
  const dropU = { uRim: rimUniform, uGlow: { value: 0.22 }, uTint: TINT, uTime: time, uWobble: { value: 0 } };
  const drop = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: dropU, defines: TINTED }));
  drop.visible = false; drop.frustumCulled = false; scene.add(drop);
  // a bead of goo where Aevren was asked to look (headset_globe focus): it rides the earth
  const beadU = { uRim: rimUniform, uGlow: { value: 0.9 }, uTint: TINT, uTime: time, uWobble: { value: 0.4 } };
  const bead = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: beadU, defines: TINTED }));
  bead.visible = false; spin.add(bead);
  // where a hand or the pointer is aiming on it, and the hold's progress round it
  const ru = { uRim: rimUniform, uK: { value: 0 }, uFill: { value: 0 }, uFlash: { value: 0 } };
  const cursor = new THREE.Mesh(new THREE.RingGeometry(0, 1, 40, 2), new THREE.ShaderMaterial({ vertexShader: ringVertex, fragmentShader: ringFragment, uniforms: ru,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  cursor.visible = false; cursor.renderOrder = 4; cursor.frustumCulled = false; scene.add(cursor);   // just over the skin: hidden by what is in front
  // the name of what is pointed at, over the globe
  const labelCanvas = document.createElement('canvas'); labelCanvas.width = 768; labelCanvas.height = 128;
  const labelTex = new THREE.CanvasTexture(labelCanvas); labelTex.anisotropy = 4;
  const labelU = { uMap: { value: labelTex }, uK: { value: 0 } };
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.04), new THREE.ShaderMaterial({ vertexShader: labelVertex, fragmentShader: labelFragment, uniforms: labelU,
    transparent: true, depthWrite: false }));
  label.visible = false; label.renderOrder = 5; scene.add(label);
  const labelLog = [];
  let labelText = null;
  function drawLabel(text, colour) {
    if (text === labelText) return; labelText = text;
    const w = writer(labelCanvas, labelLog); w.clear(); if (!text) { labelTex.needsUpdate = true; return; }
    const g = w.g; g.font = FONT(54, 600); const tw = Math.min(700, g.measureText(text).width);
    g.fillStyle = 'rgba(3, 8, 7, 0.78)'; g.beginPath(); g.roundRect(384 - tw / 2 - 34, 16, tw + 68, 96, 48); g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(125, 255, 195, 0.35)'; g.stroke();
    w.fit(text, 384 - tw / 2, 36, 700, 54, colour || INK, 600);
    labelTex.needsUpdate = true;
  }

  // ---- the atlas, loaded the first time it opens (nothing is fetched before)
  let atlas = null, atlasLoading = null;
  function loadAtlas() {
    if (atlas || atlasLoading) return atlasLoading;
    atlasLoading = import('../vendor/world-atlas-countries-110m.js?v=10').then((m) => {
      atlas = buildAtlas(m.default);
      lines.geometry.dispose(); lines.geometry = atlas.geometry;
      gu.uLand.value = landMask(atlas);
      G.atlas = atlas;
    }).catch((e) => { console.warn('globe: the map could not be loaded', e); atlasLoading = null; });
    return atlasLoading;
  }

  // ---- the screens: four sheets of the menu's gel, each with a face drawn on a canvas
  const SHEET_GEO = sheetGeometry(14, 96);
  const view = { x: (u) => (u / SCREEN.L) * CW, y: (v) => (0.5 - v / SCREEN.W) * CH, px: (m) => (m / SCREEN.L) * CW };
  function makeScreen(id, s, row) {
    const canvas = document.createElement('canvas'); canvas.width = CW; canvas.height = CH;
    const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 8;
    const u = {
      uSpread: { value: 0 }, uHalf: { value: new THREE.Vector2(SCREEN.L / 2 + SCREEN.M, SCREEN.W / 2 + SCREEN.M) }, uDrop: { value: SCREEN.drop }, uH: { value: SCREEN.H },
      uPage: { value: new THREE.Vector2(SCREEN.L, SCREEN.W) }, uTime: time, uJiggle: { value: 0 }, uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] },
      uRim: rimUniform, uGlow: { value: 0.08 }, uTint: TINT, uFace: { value: tex }, uInk: { value: 0 },
      uSheet: { value: clear }, uSheetRect: { value: new THREE.Vector4() }, uSheetWin: { value: new THREE.Vector2(0, 1) }, uSheetOn: { value: 0 },
      uGlyph: { value: new THREE.Vector4() }, uMood: { value: new THREE.Vector4(1, 0, 0, 0) }, uLevel: { value: 0 }, uScale: { value: new THREE.Vector2(SCREEN.L, SCREEN.W) },
    };
    const mesh = new THREE.Mesh(SHEET_GEO, new THREE.ShaderMaterial({ vertexShader: sheetVertex, fragmentShader: sheetFragment, uniforms: u, defines: TINTED }));
    mesh.visible = false; mesh.frustumCulled = false; mesh.scale.setScalar(SCREEN.scale); scene.add(mesh);
    const texts = [];
    return { id, s, row, canvas, tex, u, mesh, texts, w: writer(canvas, texts), key: '', phase: 'in', t: 0, T: 0.3, delay: 0, grow: 0, growVel: 0,
             pos: new THREE.Vector3(), quat: new THREE.Quaternion(), from: new THREE.Vector3(), ctrl: new THREE.Vector3(), to: new THREE.Vector3() };
  }
  const screens = [makeScreen('main', -1, 1), makeScreen('sources', -1, -1), makeScreen('room', 1, 1), makeScreen('pc', 1, -1)];
  const byId = Object.fromEntries(screens.map((s) => [s.id, s]));
  // the gel buttons on them: CLOSE on God's Eye, UP and DOWN on the sources
  const surface = (u, v, out) => out.set(u - SCREEN.L / 2, SCREEN.H + SCREEN.lift - 0.0008, -v);
  function buttons(screen, specs, onPress) {
    const P = createPanel(scene, rimUniform, { pad: false, bloom: false, buttons: specs.map((b) => ({ id: b.id, label: b.label, radius: b.radius })), onPress });
    P.buttons.forEach((b, i) => { surface(specs[i].u, specs[i].v, b.mesh.position); b.at = specs[i].at; });
    P.screen = screen; return P;
  }
  const closeButtons = buttons(byId.main, [{ id: 'close', label: 'CLOSE', u: SCREEN.L - 0.0125, v: SCREEN.W / 2 - 0.0125, radius: 0.0098, at: 0.9 }], () => G.close());
  const scrollButtons = buttons(byId.sources, [{ id: 'up', label: 'UP', u: SCREEN.L - 0.0105, v: 0.0135, radius: 0.0085, at: 0.85 },
                                               { id: 'down', label: 'DOWN', u: SCREEN.L - 0.0105, v: -0.0215, radius: 0.0085, at: 0.85 }], (id) => scrollBy(id === 'up' ? -3 : 3));
  const panels = [closeButtons, scrollButtons];

  // ---- the data: read while open, every G.every seconds
  const data = { report: null, room: null, readAt: null, reportFailed: false, roomFailed: false, stamp: 0, busy: false, last: -1e9, reads: 0 };
  async function poll() {
    if (data.busy || !link.available) return;
    data.busy = true; data.last = G.clock; data.reads++;
    try {
      const [r, o] = await Promise.all([link.getJson('/api/gods-eye'), link.getJson('/api/home/overview')]);
      const report = readReport(r), room = readRoom(o);
      data.reportFailed = !report; data.roomFailed = !room;
      if (report) data.report = report;
      if (room) data.room = room;
      data.readAt = new Date(); data.stamp++;
    } finally { data.busy = false; }
  }
  G.data = data;
  G.poll = poll;

  // ---- the PC's view: one frame at a time through the Pi's relay, while the globe is open and its PC screen is out
  const pcView = { frames: 0, reads: 0, bitmap: null, at: -1e9, next: 0, busy: false, status: 'idle', reason: '', fails: 0, w: 0, h: 0 };
  G.view = pcView;
  async function pullView() {
    if (pcView.busy || !link.getImage) return;
    pcView.busy = true; pcView.reads++; const started = G.clock;       // the next one is due VIEW.fps after this one set off
    try {
      const r = await link.getImage('/api/gods-eye/view.jpg');
      if (!G.wanted) return;                                          // put away while it was on its way: let it go
      if (r.ok && r.blob) {
        let bmp = null; try { bmp = await createImageBitmap(r.blob); } catch (e) { bmp = null; }
        if (!G.wanted) { if (bmp && bmp.close) bmp.close(); return; }
        if (!bmp) { pcView.fails++; pcView.status = 'error'; pcView.reason = ''; pcView.next = G.clock + VIEW.retry * 2; return; }
        if (pcView.bitmap && pcView.bitmap.close) pcView.bitmap.close();
        pcView.bitmap = bmp; pcView.w = bmp.width; pcView.h = bmp.height; pcView.at = G.clock; pcView.frames++;
        pcView.fails = 0; pcView.status = 'live'; pcView.reason = ''; pcView.next = started + 1 / VIEW.fps;   // one at a time, never two at once
      } else {
        pcView.fails++;
        pcView.status = r.status === 503 ? 'off' : r.status === 429 ? 'wait' : r.status === 401 || r.status === 403 ? 'unpaired' : 'error';
        pcView.reason = r.reason || '';
        pcView.next = G.clock + Math.min(VIEW.most, Math.max(r.retryAfter || 0, VIEW.retry * Math.pow(1.6, Math.min(pcView.fails - 1, 6))));
      }
    } finally { pcView.busy = false; }
  }
  function dropView() {
    if (pcView.bitmap && pcView.bitmap.close) pcView.bitmap.close();
    pcView.bitmap = null; pcView.at = -1e9; pcView.status = 'idle'; pcView.reason = ''; pcView.fails = 0; pcView.next = 0;
  }
  const viewFresh = () => !!pcView.bitmap && G.clock - pcView.at < VIEW.stale;

  // ---- the faces
  const linked = () => link.available && link.connected;
  const linkLine = () => (!link.available ? 'Not linked here' : link.connected ? `Linked to ${link.agent || 'Aevren'}` : 'Reaching Aevren…');
  function chips(w, counts, x, y) {
    for (const k of ['live', 'stale', 'unknown', 'down', 'off']) {
      if ((k === 'down' || k === 'off') && !counts[k]) continue;
      w.dot(x + 11, y + 19, 11, STATES[k].colour);
      x += 32 + w.put(`${counts[k]} ${STATES[k].label}`, x + 30, y, 35, STATES[k].colour, 600) + 24;
    }
  }
  function drawMain(sc) {
    const w = sc.w, X = 44, right = view.x(SCREEN.L - 0.027);
    w.put("God's Eye", X, 24, 60, INK, 700);
    w.put('Only what Aevren checked. A gap shows as a gap.', X, 98, 26, FAINT);
    if (!link.available) {
      let y = w.para('Not linked here.', X, 156, right - X, 40, STATES.stale.colour, 600);
      w.para(`${link.reason || 'This page is not linked to Aevren.'} God's Eye is Aevren's own report: it shows here when this page is opened from Aevren on a paired browser.`, X, y + 12, CW - 2 * X, 31, DIM, 500, 7);
      return;
    }
    const rep = data.report;
    if (!rep) { w.para(data.reportFailed ? 'Could not read the report just now. Trying again.' : 'Reading the report…', X, 160, right - X, 34, DIM); return; }
    let y = w.para(rep.summary || 'The report has no summary.', X, 140, right - X, 35, INK, 500, 2);
    chips(w, rep.counts, X, y + 14); y += 82;
    if (!rep.attention.length) w.para('Nothing needs attention.', X, y, CW - 2 * X, 31, STATES.live.colour, 600);
    else {
      w.put('NEEDS ATTENTION', X, y, 25, DIM, 700); y += 40;
      for (let i = 0; i < rep.attention.length; i++) {
        const a = rep.attention[i], tall = a.detail ? 112 : 78;
        if (y + tall > CH - 50) { w.put(`and ${rep.attention.length - i} more on Sources`, X, y, 26, DIM); break; }
        w.dot(X + 9, y + 19, 9, STATES[a.state].colour);
        const nw = w.fit(a.name, X + 28, y, 600, 32, INK, 600);
        w.put(STATES[a.state].label, X + 28 + nw + 16, y + 5, 27, STATES[a.state].colour, 600);
        if (a.detail) w.fit(a.detail, X + 28, y + 40, CW - 2 * X - 28, 28, DIM);
        w.fit(provenance(a, rep.assessed), X + 28, y + (a.detail ? 74 : 40), CW - 2 * X - 28, 25, FAINT);
        y += tall;
      }
    }
    const at = rep.assessed && Number.isFinite(Date.parse(rep.assessed)) ? clock(new Date(rep.assessed)) : 'no time given';
    w.put(`assessed ${at}` + (data.readAt ? ` · read ${clock(data.readAt)}` : '') + (data.reportFailed ? ' · the last read failed' : ''), X, CH - 46, 25, data.reportFailed ? STATES.stale.colour : FAINT);
  }
  // the sources: a tall sheet of rows, grouped by state, shown through a window and scrolled
  const win = { u0: 0.006, u1: SCREEN.L - 0.024, v0: -SCREEN.W / 2 + 0.006, v1: SCREEN.W / 2 - 0.0145 };
  const winPx = { w: Math.round(view.px(win.u1 - win.u0)), h: Math.round(view.px(win.v1 - win.v0)) };
  const sheetCanvas = document.createElement('canvas'); sheetCanvas.width = winPx.w; sheetCanvas.height = winPx.h;
  const sheetLog = [];
  let sheetTex = null, sheetStamp = -1, off = 0, goal = 0;
  const STEP = 40;
  function drawSheet() {
    const rows = [], rep = data.report;
    const g0 = sheetCanvas.getContext('2d');
    if (!link.available) rows.push({ text: 'Not linked: nothing to list.', size: 32, colour: DIM, h: 52 });
    else if (!rep) rows.push({ text: data.reportFailed ? 'Could not read the report.' : 'Reading…', size: 32, colour: DIM, h: 52 });
    else if (!rep.rows.length) rows.push({ text: 'The report lists no sources.', size: 32, colour: DIM, h: 52 });
    else for (const k of ORDER) {
      const list = rep.rows.filter((r) => r.state === k); if (!list.length) continue;
      rows.push({ head: `${STATES[k].title.toUpperCase()} · ${list.length}`, colour: STATES[k].colour, h: 58 });
      for (const r of list) {
        g0.font = FONT(27); const det = r.detail ? wrap(g0, r.detail, winPx.w - 64).slice(0, 2) : [];
        rows.push({ row: r, det, h: 46 + det.length * 33 + 40, assessed: rep.assessed });
      }
    }
    const need = Math.min(4096, Math.max(winPx.h, rows.reduce((s, r) => s + r.h, 0) + 16));
    if (!sheetTex || need !== sheetCanvas.height) { sheetCanvas.height = need; if (sheetTex) sheetTex.dispose(); sheetTex = new THREE.CanvasTexture(sheetCanvas); sheetTex.anisotropy = 8; }
    const w = writer(sheetCanvas, sheetLog); w.clear();
    let y = 6;
    for (const r of rows) {
      if (y + r.h > need) break;
      if (r.text) w.put(r.text, 12, y + 8, r.size, r.colour);
      else if (r.head) { w.put(r.head, 12, y + 18, 25, r.colour, 700); w.g.fillStyle = r.colour; w.g.globalAlpha = 0.35; w.g.fillRect(12, y + 52, winPx.w - 24, 2); w.g.globalAlpha = 1; }
      else {
        w.dot(23, y + 21, 8, STATES[r.row.state].colour);
        w.fit(r.row.name, 44, y + 4, winPx.w - 60, 32, INK, 600);
        let yy = y + 46;
        for (const d of r.det) { w.put(d, 44, yy, 27, DIM); yy += 33; }
        w.fit(provenance(r.row, r.assessed), 44, yy + 2, winPx.w - 60, 25, FAINT);
      }
      y += r.h;
    }
    sheetTex.needsUpdate = true; G.redraws++; sheetStamp = data.stamp + (link.available ? 0.5 : 0); goal = Math.min(goal, most()); off = Math.min(off, most());
    const su = byId.sources.u;
    su.uSheet.value = sheetTex; su.uSheetOn.value = 1;
    su.uSheetRect.value.set(win.u0 / SCREEN.L, 0.5 + win.v0 / SCREEN.W, win.u1 / SCREEN.L, 0.5 + win.v1 / SCREEN.W);
    su.uSheetWin.value.y = Math.min(1, winPx.h / need);
  }
  const most = () => Math.max(0, sheetCanvas.height - winPx.h);
  function scrollBy(n) { goal = Math.max(0, Math.min(most(), goal + n * STEP * 2)); }
  G.scrollBy = scrollBy;
  G.scroll = () => ({ off, goal, most: most(), height: sheetCanvas.height, view: winPx.h });
  function drawSources(sc) {
    const w = sc.w, rep = data.report;
    const tw = w.put('Sources', 44, 22, 52, INK, 700);
    const n = rep ? rep.rows.length : 0, att = rep ? rep.attention.length : 0;
    w.put(!link.available ? 'not linked' : !rep ? '' : `${n} listed · ${att ? `${att} need${att === 1 ? 's' : ''} attention` : 'nothing flagged'}`, 44 + tw + 22, 40, 29, DIM);
  }
  function drawRoom(sc) {
    const w = sc.w, X = 44, now = new Date(), room = data.room;
    w.put('The room', X, 24, 52, INK, 700);
    w.put(clock(now), X, 84, 150, INK, 300);
    w.put(now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), X, 250, 33, DIM);
    const weather = room && room.weather ? room.weather : 'unknown';
    w.put('WEATHER', X, 322, 25, FAINT, 700);
    w.fit(weather, X, 352, CW - 2 * X, 44, room && room.weather ? INK : DIM, 500);
    w.put('LIGHTS', X, 432, 25, FAINT, 700);
    w.put(room && room.ready && room.lights ? `${room.on} of ${room.lights} on` : 'unknown', X, 462, 40, room && room.ready && room.lights ? INK : DIM);
    w.dot(X + 10, CH - 35, 10, linked() ? STATES.live.colour : DIM);
    w.fit(linkLine() + (data.roomFailed && link.available ? ' · could not read the room' : ''), X + 30, CH - 52, CW - 2 * X - 30, 28, linked() ? STATES.live.colour : DIM);
  }
  function drawPc(sc) {
    const w = sc.w, g = w.g, X = 44;
    w.put("God's Eye View (PC)", X, 24, 50, INK, 700);
    const fx = X, fy = 100, fw = CW - 2 * X, fh = CH - fy - 78;               // where the picture goes
    if (viewFresh()) {                                                       // the PC's view, the whole frame, letterboxed
      const k = Math.min(fw / pcView.w, fh / pcView.h), dw = pcView.w * k, dh = pcView.h * k;
      g.save(); g.beginPath(); g.roundRect(fx, fy, fw, fh, 22); g.clip();
      g.fillStyle = 'rgba(0, 8, 6, 0.6)'; g.fillRect(fx, fy, fw, fh);
      g.drawImage(pcView.bitmap, fx + (fw - dw) / 2, fy + (fh - dh) / 2, dw, dh); g.restore();
      w.dot(X + 10, CH - 35, 10, STATES.live.colour);
      w.fit('Live from the PC · view only', X + 30, CH - 52, CW - 2 * X - 30, 28, STATES.live.colour);
      return;
    }
    // no picture: an empty frame with a faint globe drawn in it, and why
    const ex = X, ey = 104, ew = 384, eh = 216;
    g.save(); g.setLineDash([14, 10]); g.lineWidth = 3; g.strokeStyle = 'rgba(160, 230, 200, 0.4)'; g.beginPath(); g.roundRect(ex, ey, ew, eh, 22); g.stroke(); g.restore();
    const cx = ex + ew / 2, cy = ey + eh / 2, r = 80;
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(125, 255, 195, 0.45)'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(125, 255, 195, 0.25)';
    for (const k of [0.35, 0.72]) { g.beginPath(); g.ellipse(cx, cy, r * k, r, 0, 0, Math.PI * 2); g.stroke(); }
    for (const k of [-0.5, 0, 0.5]) { const yy = cy + k * r, hw = Math.sqrt(1 - k * k) * r; g.beginPath(); g.moveTo(cx - hw, yy); g.lineTo(cx + hw, yy); g.stroke(); }
    const why = !link.available ? ['The photoreal globe from the PC shows here when this page is paired with Aevren.', '']
      : pcView.status === 'off' ? ["The PC's view is not coming through right now.", pcView.reason || 'The God\'s Eye View on the PC may be closed.']
      : pcView.status === 'unpaired' ? ['Aevren did not take this headset\'s sign-in for the view.', 'Pair the headset again.']
      : pcView.status === 'error' ? ["The PC's view could not be read.", 'Trying again in a moment.']
      : pcView.bitmap ? ["The PC's view paused.", 'Waiting for the next frame.']
      : ["Reaching the PC's view…", 'It comes through the Pi, view only.'];
    w.para(why[0], ex + ew + 32, ey, CW - ex - ew - 32 - X + 8, 34, INK, 500, 4);
    if (why[1]) w.para(why[1], X, ey + eh + 34, CW - 2 * X, 30, DIM, 500, 3);
  }
  const DRAW = { main: drawMain, sources: drawSources, room: drawRoom, pc: drawPc };
  function keyOf(sc) {
    const base = `${link.available}|${linked()}|${data.stamp}|${data.reportFailed}|${data.roomFailed}`;
    if (sc.id === 'room') { const d = new Date(); return `${base}|${d.getHours()}:${d.getMinutes()}|${d.getDate()}`; }
    if (sc.id === 'pc') return `${base}|${pcView.frames}|${pcView.status}|${pcView.reason}|${viewFresh()}`;
    return base;
  }
  G.text = (id) => (id === 'sources-sheet' ? sheetLog.slice() : id === 'label' ? labelLog.slice() : byId[id] ? byId[id].texts.slice() : []);

  // ---- opening and closing
  const orbAt = { pos: new THREE.Vector3(), shown: false, radius: 0.085 };
  const fly = { from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 0, T: 0.5 };
  const _src = new THREE.Vector3(), _tan = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _yAxis = new THREE.Vector3(0, 1, 0);
  let r = 0, rVel = 0, hang = 0, lastSun = -1e9;
  function source(to) {
    if (orbAt.shown && orbAt.pos.distanceTo(to) < 4) return _src.subVectors(to, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.85).add(orbAt.pos);
    return _src.copy(head.eye).addScaledVector(head.fwd, 0.25).addScaledVector(head.up, -0.15);
  }
  function launch(from, to, mode) {
    fly.from.copy(from); fly.to.copy(to); fly.t = 0;
    fly.homing = mode === 'home' && orbAt.shown && orbAt.pos.distanceTo(to) < 0.5 ? new THREE.Vector3().subVectors(from, orbAt.pos).normalize() : null;   // the side of the orb it goes into
    const d = from.distanceTo(to); fly.T = THREE.MathUtils.clamp(0.3 + 0.24 * d, 0.4, 0.85);
    fly.ctrl.addVectors(from, to).multiplyScalar(0.5).addScaledVector(WORLD_UP, Math.min(0.3, 0.08 + 0.14 * d));
    G.mode = mode; drop.visible = true; drop.position.copy(from); dropU.uWobble.value = 1;
    if (mode === 'fly') sfx('pluck', from);
  }
  G.open = () => {
    loadAtlas();
    if (G.wanted) return G;
    G.wanted = true; data.last = -1e9;                               // read at once
    if (G.mode === 'none' || G.mode === 'pop') { place(); launch(source(lay.C).clone(), lay.C, 'fly'); }
    else if (G.mode === 'home') { place(); launch(drop.position.clone(), lay.C, 'fly'); }
    // 'globe': still here, closing: it swells again and the screens come back out
    return G;
  };
  G.close = () => {
    if (!G.wanted) return G;
    G.wanted = false; release(true);
    if (G.mode === 'fly') launch(drop.position.clone(), source(drop.position).clone(), 'home');
    else if (G.mode === 'globe') sfx('bracerClose', lay.C);
    return G;
  };
  G.toggle = () => (G.wanted ? G.close() : G.open());
  // Put away at once, nothing flying (entering or leaving the headset: where it was means nothing in the new space).
  G.snap = () => {
    G.wanted = false; G.mode = 'none'; G.ink = 0; G.focused = null; r = 0; rVel = 0; hang = 0; release(true);
    drop.visible = false; root.visible = false; cursor.visible = false; label.visible = false; lay.placed = false;
    for (const sc of screens) { sc.phase = 'in'; sc.grow = 0; sc.growVel = 0; sc.delay = 0; sc.mesh.visible = false; }
    for (const P of panels) { P.hide(); P.group.visible = false; }
    return G;
  };
  function goHome() {
    root.visible = false; r = 0; rVel = 0;
    drop.position.copy(lay.C); drop.scale.setScalar(GLOBE.drop);
    if (orbAt.shown && orbAt.pos.distanceTo(lay.C) < 4) launch(lay.C, _src.subVectors(lay.C, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.6).add(orbAt.pos).clone(), 'home');
    else { G.mode = 'pop'; fly.t = 0; drop.visible = true; }
  }
  // Aevren's messages for the headset: { type: 'headset_globe', action: 'open' | 'close' | 'focus', lat, lon }
  G.handle = (m) => {
    if (!m || typeof m !== 'object' || m.type !== 'headset_globe') return false;
    if (m.action === 'open') { G.open(); return true; }
    if (m.action === 'close') { G.close(); return true; }
    if (m.action === 'focus') {
      const lat = m.lat, lon = m.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
      G.focus(lat, lon); return true;
    }
    return false;
  };
  // Turn the globe so that latitude, longitude (degrees) faces you, and mark it for a while.
  G.focus = (lat, lon) => {
    G.open();
    const want = -lon * D2R; let yaw = want + Math.round((G.yaw - want) / (2 * Math.PI)) * 2 * Math.PI;   // the short way round
    G.focused = { lat, lon, yaw, pitch: THREE.MathUtils.clamp(lat * D2R, -GLOBE.tilt, GLOBE.tilt), until: G.clock + 25 };
    spinVel = 0;
    earth(lat * D2R, lon * D2R, bead.position).multiplyScalar(1.012);
    return G;
  };

  // ---- hands and the pointer on the globe
  // A grab: a pinch (or the preview's pointer) that began on the globe. One turns it, two size it; one held still asks.
  const newAim = () => ({ ok: false, dir: new THREE.Vector3(), point: new THREE.Vector3(), via: '' });
  const grabs = [0, 1, 2].map(() => ({ on: false, was: false, dir: new THREE.Vector3(), start: new THREE.Vector3(), startDir: new THREE.Vector3(), at: new THREE.Vector3(),
    t: 0, moved: 0, turned: 0, drag: false, asked: false, blocked: false, joined: false, via: '', aim: newAim() }));
  let spinVel = 0, two = null, hoverIdx = -1, hoverAt = -1, hoverK = 0, fill = 0, flash = 0, askName = '', askUntil = 0;
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _hit = { ok: false, dir: new THREE.Vector3(), point: new THREE.Vector3(), via: '' };
  const pointerRay = { ray: new THREE.Ray(), down: false, set: false };
  // Where a hand aims at the globe: touching it (the pinch inside its skin, or close) or along a ray from the shoulder
  // through the pinch. keep: an ongoing grab may slide past the edge (the nearest point of the ray then).
  // via: how the grab under way began ('touch' or 'ray'); it keeps to it, so a hand leaving the skin mid-drag never jumps.
  function aimHand(h, keep, via, out) {
    out.ok = false;
    const R = Math.max(r, 1e-3);
    const P = h.pinch ? h.pinchAt : h.thumbSeen ? _p.addVectors(h.thumbTip, h.tip).multiplyScalar(0.5) : h.tip;
    _d.subVectors(P, lay.C);
    const dist = _d.length();
    if (keep ? via === 'touch' : dist < R * 1.18) { out.ok = true; out.via = 'touch'; out.dir.copy(dist > 1e-5 ? _d.divideScalar(dist) : _d.subVectors(lay.eye, lay.C).normalize()); out.point.copy(lay.C).addScaledVector(out.dir, R); return out; }
    if (keep && via !== 'ray') return out;
    if (!keep && orbAt.shown && P.distanceTo(orbAt.pos) < 0.18) return out;     // a pinch at the orb belongs to the orb
    const side = h.side === 'left' ? -1 : h.side === 'right' ? 1 : 0;
    _x.crossVectors(head.fwd, head.up).normalize();
    _o.copy(head.eye).addScaledVector(head.up, -0.15).addScaledVector(_x, side * 0.17).addScaledVector(head.fwd, -0.04);   // a shoulder
    const reach = _d.subVectors(P, _o).length(); if (reach < 0.15) return out;
    return aimRay(_q0.set(_o, _d.divideScalar(reach)), keep, out, reach * 0.5);
  }
  const _q0 = new THREE.Ray();
  function aimRay(ray, keep, out, after = 0) {
    out.ok = false;
    const R = Math.max(r, 1e-3);
    _a.subVectors(ray.origin, lay.C);
    const b = _a.dot(ray.direction), c = _a.lengthSq() - R * R, disc = b * b - c;
    if (disc >= 0) {
      const t = -b - Math.sqrt(disc);
      if (t > after) { out.ok = true; out.via = 'ray'; out.point.copy(ray.origin).addScaledVector(ray.direction, t); out.dir.subVectors(out.point, lay.C).normalize(); return out; }
    }
    if (keep) { const t = Math.max(0, -b); out.ok = true; out.via = 'ray'; out.point.copy(ray.origin).addScaledVector(ray.direction, t); out.dir.subVectors(out.point, lay.C).normalize(); out.point.copy(lay.C).addScaledVector(out.dir, R); }
    return out;
  }
  const _inv = new THREE.Quaternion(), _l0 = new THREE.Vector3(), _l1 = new THREE.Vector3();
  const local = (dir, out) => out.copy(dir).applyQuaternion(_inv.copy(lay.q).invert());   // into the globe's own frame (before its turn)
  function toEarth(dir, out) {                                       // a world direction from the middle -> the earth's frame
    _q.copy(lay.q).multiply(spin.quaternion).invert();
    return out.copy(dir).applyQuaternion(_q);
  }
  const _e = new THREE.Vector3();
  function placeAt(dir) {                                            // latitude, longitude (degrees) under a world direction
    toEarth(dir, _e); return { lat: Math.asin(THREE.MathUtils.clamp(_e.y, -1, 1)) / D2R, lon: Math.atan2(_e.x, _e.z) / D2R };
  }
  G.placeAt = placeAt;
  G.countryAt = (lat, lon) => { const c = countryAt(atlas, lat, lon); return c ? c.name : null; };
  function ask(dir) {
    const at = placeAt(dir), c = countryAt(atlas, at.lat, at.lon);
    if (!c) return false;
    flash = 1; hoverIdx = c.index;
    const question = `Tell me about ${c.full}.`;
    if (!link.available) { note(`Not linked: Aevren cannot be asked about ${c.short} here.`); askName = `${c.short} · not linked`; askUntil = G.clock + 2.5; sfx('denied', lay.C); return true; }
    if (link.say(question)) {
      G.asks++; askName = `Asking about ${c.short}`; askUntil = G.clock + 3; sfx('fire', lay.C);
      if (opts.said) opts.said(question); if (G.on.ask) G.on.ask(question, c.name);
    } else { note(link.connected ? 'Aevren is busy. Ask again in a moment.' : 'Still reaching Aevren. Ask again in a moment.'); askName = `${c.short} · Aevren is busy`; askUntil = G.clock + 2.5; }
    return true;
  }
  function release(all) {
    for (const g of grabs) { if (g.on && g.drag) spinVel = THREE.MathUtils.clamp(spinVel, -6, 6); g.on = false; g.joined = false; if (all) g.blocked = true; }
    two = null; fill = 0;
  }
  // one source of pinches: i (0, 1 the hands, 2 the pointer), pinching now?, its aim, where the hand is
  function grabStep(i, pinching, aim, handAt, dt) {
    const g = grabs[i];
    if (!pinching) { if (g.on && g.drag && !two) {/* let go with a turn: it keeps turning */} g.on = false; g.joined = false; g.blocked = false; g.was = false; return; }
    if (!g.was) {                                                     // the pinch begins
      g.was = true;
      const other = grabs.find((o, j) => j !== i && o.on && !o.joined);
      if (G.mode !== 'globe' || !G.wanted || r < 0.6 * GLOBE.radius * G.scale || g.blocked) { g.blocked = true; return; }
      if (aim.ok || other) {
        g.on = true; g.joined = !aim.ok; g.via = aim.ok ? aim.via : ''; g.t = 0; g.moved = 0; g.turned = 0; g.drag = false; g.asked = false;
        g.dir.copy(aim.ok ? aim.dir : other.dir); g.startDir.copy(g.dir); g.start.copy(handAt); g.at.copy(handAt);
        spinVel = 0; G.focused = null;                               // caught: it stops turning
        if (other) { other.asked = true; other.drag = true; }        // a second hand: sizing, never asking
      } else g.blocked = true;
      return;
    }
    if (!g.on) return;
    g.t += dt; g.at.copy(handAt);
    g.moved = Math.max(g.moved, handAt.distanceTo(g.start));
    if (aim.ok) g.turned = Math.max(g.turned, aim.dir.angleTo(g.startDir));
    if (g.via === 'ray' ? g.moved > HOLD.rayStill || g.turned > HOLD.rayTurn : g.moved > HOLD.still || g.turned > HOLD.turn) g.drag = true;
  }
  function interact(dt, hands) {
    const live = G.live && G.mode === 'globe';
    for (let i = 0; i < 2; i++) {
      const h = live ? hands[i] : null;
      if (!h || !h.seen || h.holdingBug) { grabs[i].aim.ok = false; grabStep(i, false, null, null, dt); continue; }
      const aim = aimHand(h, grabs[i].on, grabs[i].via, grabs[i].aim);
      grabStep(i, !!h.pinch, aim, h.pinch ? h.pinchAt : h.tip, dt);
    }
    {                                                                 // the preview's pointer
      const aim = grabs[2].aim; aim.ok = false;
      if (pointerRay.set && !G.live) aimRay(pointerRay.ray, grabs[2].on, aim);
      grabStep(2, pointerRay.down && G.mode === 'globe' && !G.live, aim, aim.ok ? aim.point : pointerRay.ray.origin, dt);
    }
    const on = grabs.filter((g) => g.on);
    if (on.length >= 2) {                                             // two pinches: size it by how far apart they are
      const d = on[0].at.distanceTo(on[1].at);
      if (!two) two = { d0: Math.max(d, 0.02), s0: G.scale };
      G.scale = THREE.MathUtils.clamp(two.s0 * d / two.d0, GLOBE.min, GLOBE.max);
      for (const g of on) { g.asked = true; if (g.aim && g.aim.ok) g.dir.copy(g.aim.dir); }
      fill = 0;
    } else {
      if (two) { two = null; for (const g of on) if (g.aim && g.aim.ok) g.dir.copy(g.aim.dir); }
      const g = on[0];
      if (g && g.aim && g.aim.ok) {                                  // one: the point under it follows it round
        local(g.dir, _l0); local(g.aim.dir, _l1);
        let dy = Math.atan2(_l1.x, _l1.z) - Math.atan2(_l0.x, _l0.z); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const dp = Math.asin(THREE.MathUtils.clamp(_l0.y, -1, 1)) - Math.asin(THREE.MathUtils.clamp(_l1.y, -1, 1));
        const yaw = dy / Math.max(0.4, Math.cos(G.pitch));
        G.yaw += yaw; G.pitch = THREE.MathUtils.clamp(G.pitch + dp, -GLOBE.tilt, GLOBE.tilt);
        spinVel += (yaw / Math.max(dt, 1e-3) - spinVel) * Math.min(1, dt * 12);
        g.dir.copy(g.aim.dir);
        // held still on a country: ask, once a pinch
        if (!g.drag && !g.asked && !g.joined) {
          fill = Math.min(1, g.t / HOLD.seconds);
          if (g.t >= HOLD.seconds) { g.asked = true; fill = 0; if (!ask(g.aim.dir)) { askName = 'Open sea'; askUntil = G.clock + 1.5; } }
        } else fill = 0;
      } else fill = 0;
    }
    // what is pointed at: the grab, else the nearest aim
    let aim = null;
    const lead = grabs.find((g) => g.on && g.aim && g.aim.ok);
    if (lead) aim = lead.aim;
    else for (const g of [grabs[0], grabs[1], grabs[2]]) if (g.aim && g.aim.ok && (!aim || g.aim.via === 'touch')) aim = g.aim;
    G.pointed = aim && aim.ok ? aim : null;
  }

  // ---- the flat preview's pointer
  G.pointer = (ray, down) => {
    if (G.live) return false;
    if (down === false) { for (const P of panels) P.pointer(ray, false); pointerRay.down = false; return false; }
    if (ray) { pointerRay.ray.copy(ray); pointerRay.set = true; }
    if (down !== true) return false;
    for (const P of panels) if (P.shown && P.pointer(ray, true)) return true;
    if (G.mode !== 'globe' || !G.wanted) return false;
    const hit = aimRay(ray, false, _hit);
    if (hit.ok) { pointerRay.down = true; grabs[2].was = false; return true; }
    for (const sc of screens) if (sc.phase === 'sheet' && hitScreen(ray, sc)) return true;   // on a screen: nothing under it is pressed
    return false;
  };
  const _pl = new THREE.Plane(), _n = new THREE.Vector3(), _ip = new THREE.Vector3();
  function hitScreen(ray, sc) {
    _n.set(0, 1, 0).applyQuaternion(sc.mesh.quaternion); _pl.setFromNormalAndCoplanarPoint(_n, sc.mesh.position);
    if (!ray.intersectPlane(_pl, _ip)) return false;
    _ip.sub(sc.mesh.position).applyQuaternion(_q.copy(sc.mesh.quaternion).invert()).divideScalar(SCREEN.scale);
    return Math.abs(_ip.x) < SCREEN.L / 2 + SCREEN.M && Math.abs(_ip.z) < SCREEN.W / 2 + SCREEN.M;
  }

  // ---- every frame
  const _local = new THREE.Vector3(), _mi = new THREE.Matrix4();
  const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
  G.update = (dt, frame = {}) => {
    dt = Math.min(dt, 0.05); G.clock += dt; time.value += dt;
    const hands = frame.hands || [], hd = G.headOverride || frame;
    if (hd.eye && hd.fwd) { head.eye.copy(hd.eye); head.fwd.copy(hd.fwd).normalize(); head.up.copy(hd.up || WORLD_UP).normalize(); }
    orbAt.shown = !!frame.orbShown; if (frame.orbPos) orbAt.pos.copy(frame.orbPos); orbAt.radius = frame.orbRadius || 0.085;
    G.live = !!(frame.xr || G.useHands);

    // ---- the drop in flight: along an arc, stretched the way it goes
    if (G.mode === 'fly' || G.mode === 'home') {
      if (G.mode === 'home' && orbAt.shown && fly.homing) fly.to.copy(orbAt.pos).addScaledVector(fly.homing, orbAt.radius * 0.6);
      fly.t += dt / fly.T;
      const t = Math.min(fly.t, 1), e = t * t * (3 - 2 * t), de = 6 * t * (1 - t);
      _a.copy(fly.from).lerp(fly.ctrl, e); _b.copy(fly.ctrl).lerp(fly.to, e); drop.position.copy(_a).lerp(_b, e);
      _tan.subVectors(_b, _a).multiplyScalar((2 * de) / fly.T);
      const speed = _tan.length(), st = Math.min(1, speed / 3.5), rr = GLOBE.drop * (G.mode === 'home' ? 0.85 : 1);
      if (speed > 1e-4) drop.quaternion.setFromUnitVectors(_yAxis, _tan.normalize());
      drop.scale.set(rr * (1 - 0.22 * st), rr * (1 + 0.6 * st), rr * (1 - 0.22 * st));
      dropU.uWobble.value = Math.max(0, dropU.uWobble.value - dt * 2);
      if (fly.t >= 1) {
        drop.visible = false;
        if (G.mode === 'fly') { G.mode = 'globe'; r = GLOBE.drop; rVel = 0; hang = 0.25; gu.uWobble.value = 1; root.visible = true; G.landedAt = G.clock; }
        else { G.mode = 'none'; sfx('drip', fly.to); }
      }
    } else if (G.mode === 'pop') {
      fly.t += dt / 0.2; drop.scale.setScalar(GLOBE.drop * Math.max(0, 1 - fly.t));
      if (fly.t >= 1) { G.mode = 'none'; drop.visible = false; }
    }
    if (G.mode === 'none') {                                          // put away: nothing to do, nothing drawn, nothing read
      root.visible = false; cursor.visible = false; label.visible = false; G.radius = 0; G.pointed = null;
      if (grabs.some((g) => g.on)) release(false);
      return G;
    }

    // ---- the globe: it hangs a moment as a drop, swells on a spring that overshoots, settles; closing, the reverse
    if (G.mode === 'globe') {
      const home = screens.every((s) => s.phase === 'in');
      const want = G.wanted ? (hang > 0 ? GLOBE.drop : GLOBE.radius * G.scale) : home ? GLOBE.drop * 0.9 : Math.max(r, GLOBE.drop);
      if (hang > 0) { hang -= dt; if (hang <= 0 && G.wanted) { rVel = 2.2; sfx('bracerOpen', lay.C); } }
      if (two) { r = want; rVel = 0; }
      else {
        const k = G.wanted ? 105 : 170, c = G.wanted ? 9.5 : 27;
        rVel += ((want - r) * k - rVel * c) * dt; r = Math.max(GLOBE.drop * 0.5, r + rVel * dt);
      }
      gu.uWobble.value = Math.max(0, gu.uWobble.value - dt * 1.4);
      const full = GLOBE.radius * G.scale;
      G.ink = G.wanted && hang <= 0 && r > 0.8 * full ? Math.min(1, G.ink + dt * 2.2) : !G.wanted ? Math.max(0, G.ink - dt * 5) : G.ink;
      if (!G.wanted && home && r < GLOBE.drop * 1.25) { G.ink = 0; goHome(); }
    }
    G.radius = G.mode === 'globe' ? r : 0;

    // ---- the screens: out of the globe as drops, spreading at their spots; back the same way
    const ready = G.mode === 'globe' && G.wanted && hang <= 0 && r > 0.7 * GLOBE.radius * G.scale;
    for (let i = 0; i < screens.length; i++) {
      const sc = screens[i];
      slot(sc.s, sc.row, GLOBE.radius * G.scale, sc.to, sc.quat);
      if (sc.phase === 'in') {
        if (ready) { sc.delay += dt; if (sc.delay > i * 0.07) { sc.phase = 'out'; sc.t = 0; sc.T = 0.32; sc.from.copy(sc.to).sub(lay.C).normalize().multiplyScalar(r * 0.85).add(lay.C); } }
        else sc.delay = 0;
      } else if (sc.phase === 'out' || sc.phase === 'back') {
        if (sc.phase === 'out' && !G.wanted) { sc.phase = 'back'; sc.from.copy(sc.pos); sc.t = 0; sc.T = 0.24; }
        else if (sc.phase === 'back' && ready) { sc.phase = 'out'; sc.from.copy(sc.pos); sc.t = 0; sc.T = 0.24; }
        sc.t += dt / sc.T;
        const t = Math.min(sc.t, 1), e = t * t * (3 - 2 * t);
        const end = sc.phase === 'out' ? sc.to : _p.copy(sc.to).sub(lay.C).normalize().multiplyScalar(r * 0.8).add(lay.C);
        sc.ctrl.addVectors(sc.from, end).multiplyScalar(0.5).addScaledVector(lay.U, 0.035);
        _a.copy(sc.from).lerp(sc.ctrl, e); _b.copy(sc.ctrl).lerp(end, e); sc.pos.copy(_a).lerp(_b, e);
        if (sc.t >= 1) {
          if (sc.phase === 'out') { sc.phase = 'sheet'; sc.grow = 0.02; sc.growVel = 3; sc.u.uJiggle.value = 1; if (i === 0) sfx('spread', sc.to); }
          else { sc.phase = 'in'; sc.delay = 0; }
        }
      } else if (sc.phase === 'sheet') {
        const want = G.wanted ? 1 : 0;
        sc.growVel += ((want - sc.grow) * (want ? 120 : 210) - sc.growVel * (want ? 11 : 25)) * dt;
        sc.grow = Math.max(0, sc.grow + sc.growVel * dt);
        sc.pos.lerp(sc.to, 1 - Math.exp(-10 * dt));                    // it makes room as the globe grows
        if (!want && sc.grow < 0.07) { sc.phase = 'back'; sc.from.copy(sc.pos); sc.t = 0; sc.T = 0.22; sc.grow = 0; }
      }
      sc.mesh.visible = sc.phase !== 'in';
      sc.mesh.position.copy(sc.pos); sc.mesh.quaternion.copy(sc.quat); sc.mesh.updateMatrixWorld(true);
      sc.u.uSpread.value = sc.phase === 'sheet' ? sc.grow : 0;
      sc.u.uInk.value = THREE.MathUtils.smoothstep(sc.phase === 'sheet' ? sc.grow : 0, 0.55, 0.95);
      sc.u.uJiggle.value = Math.max(0, sc.u.uJiggle.value - dt * 2.5);
    }

    // ---- the data: read while it is open, never while it is closed
    if (G.wanted && G.mode !== 'none' && link.available && G.clock - data.last >= G.every) poll();
    if (G.wanted && G.mode === 'globe' && link.available && byId.pc.phase === 'sheet' && G.clock >= pcView.next) pullView();   // the PC's view
    else if (!G.wanted && (pcView.bitmap || pcView.status !== 'idle')) dropView();
    if (G.wanted && G.clock - lastSun > 60) {                          // where the sun is, once a minute
      lastSun = G.clock; const s = subsolar(); earth(s.lat, s.lon, sun); G.sun = s;
    }

    // ---- turning: by itself, by a hand, toward what Aevren was asked to show; and pointing
    if (G.mode === 'globe') {
      interact(dt, hands);
      const held = grabs.some((g) => g.on);
      if (G.focused && !held) {
        const f = G.focused, k = 1 - Math.exp(-3.2 * dt);
        G.yaw += (f.yaw - G.yaw) * k; G.pitch += (f.pitch - G.pitch) * k;
        if (G.clock > f.until) G.focused = null;
      } else if (!held) {
        spinVel += (GLOBE.spin - spinVel) * (1 - Math.exp(-1.6 * dt));    // a flick dies down into the slow turn
        G.yaw += spinVel * dt;
      }
      if (G.yaw > 50 || G.yaw < -50) G.yaw = Math.atan2(Math.sin(G.yaw), Math.cos(G.yaw));
    } else { release(false); G.pointed = null; }
    root.position.copy(lay.C); root.quaternion.copy(lay.q);
    spin.rotation.copy(_euler.set(G.pitch, G.yaw, 0, 'XYZ')); spin.scale.setScalar(Math.max(r, 1e-4));
    root.visible = G.mode === 'globe'; root.updateMatrixWorld(true);
    gu.uInk.value = G.ink; lu.uInk.value = G.ink;
    lines.visible = !!atlas && G.ink > 0.005 && root.visible;
    gu.uGlow.value = 0.1 + 0.25 * gu.uWobble.value;
    bead.visible = !!G.focused && root.visible && G.ink > 0.5;
    if (bead.visible) bead.scale.setScalar((0.0075 / Math.max(r, 0.01)) * (1 + 0.25 * Math.sin(G.clock * 5)));

    // ---- the cursor, the name and the country lit
    const aim = G.pointed;
    let idx = -1;
    if (aim && atlas && G.ink > 0.5) {
      if (G.clock - hoverAt > 0.08 || grabs.some((g) => g.on)) { hoverAt = G.clock; const at = placeAt(aim.dir), c = countryAt(atlas, at.lat, at.lon); hoverIdx = c ? c.index : -1; }
      idx = hoverIdx;
    } else hoverIdx = -1;
    hoverK += ((idx >= 0 ? 1 : 0) - hoverK) * (1 - Math.exp(-10 * dt));
    if (idx >= 0) lu.uHi.value = idx + 1;
    lu.uHiK.value = Math.min(1, hoverK * 0.85 + flash);
    flash = Math.max(0, flash - dt * 1.6);
    cursor.visible = !!aim && root.visible && G.ink > 0.5;
    if (cursor.visible) {
      cursor.position.copy(lay.C).addScaledVector(aim.dir, r * 1.008);
      cursor.quaternion.setFromUnitVectors(_z.set(0, 0, 1), aim.dir);
      cursor.scale.setScalar(0.011 * (1 + 0.4 * flash) * Math.max(0.8, Math.min(1.6, r / GLOBE.radius)));
      ru.uK.value = 1; ru.uFill.value = fill; ru.uFlash.value = flash;
    }
    const text = G.clock < askUntil ? askName : idx >= 0 && atlas ? (fill > 0 ? `${atlas.countries[idx].short} · hold to ask` : atlas.countries[idx].short) : '';
    if (text) drawLabel(text, G.clock < askUntil ? STATES.live.colour : INK);
    labelU.uK.value += ((text && root.visible ? 1 : 0) - labelU.uK.value) * (1 - Math.exp(-12 * dt));
    label.visible = labelU.uK.value > 0.02 && root.visible;
    if (label.visible) {
      label.position.copy(lay.C).addScaledVector(lay.U, r + 0.045);
      label.quaternion.copy(lay.q);
      label.scale.setScalar(Math.min(1.5, Math.max(0.8, label.position.distanceTo(head.eye) / 0.9)));
    }

    // ---- the faces: drawn only when what they show has changed
    for (const sc of screens) {
      if (sc.phase === 'in' && sc.key) continue;
      const key = keyOf(sc);
      if (key !== sc.key) { sc.key = key; sc.w.clear(); DRAW[sc.id](sc); sc.tex.needsUpdate = true; G.redraws++; }
    }
    if (byId.sources.phase !== 'in' && sheetStamp !== data.stamp + (link.available ? 0.5 : 0)) drawSheet();
    off += (goal - off) * (1 - Math.exp(-9 * dt));
    byId.sources.u.uSheetWin.value.x = off / Math.max(sheetCanvas.height, 1);
    scrollButtons.enable('up', goal > 0.5); scrollButtons.enable('down', goal < most() - 0.5);

    // ---- fingertips dent the screens, and press their buttons
    const tips = G.live ? hands.filter((h) => h && h.seen).slice(0, 2) : [];
    for (const sc of screens) {
      const near = sc.phase === 'sheet' && tips.length > 0;
      if (near) _mi.copy(sc.mesh.matrixWorld).invert();
      for (let i = 0; i < 2; i++) {
        const f = sc.u.uFinger.value[i], o = near ? tips[i] : null;
        if (!o) { f.set(9, 9, 9); continue; }
        _local.copy(o.tip).applyMatrix4(_mi); f.set(_local.x, -_local.z, _local.y);
      }
    }
    for (const P of panels) {
      const sc = P.screen, up = sc.phase === 'sheet' && sc.grow > 0.6 && G.wanted;
      if (up) P.show(); else P.hide();
      P.group.position.copy(sc.mesh.position); P.group.quaternion.copy(sc.mesh.quaternion); P.group.scale.setScalar(SCREEN.scale);
      P.update(up ? tips : [], dt);
      const g = sc.phase === 'sheet' ? sc.grow : 0;
      for (const b of P.buttons) {
        const k = THREE.MathUtils.clamp((g - 0.8 * (b.at ?? 0.5)) / 0.2, 0, 1);
        b.uniforms.uGrow.value *= k; b.mesh.scale.setScalar(0.3 + 0.7 * k); b.mesh.visible = k > 0.01;
      }
      P.group.visible = sc.phase === 'sheet' && (P.shown || P.grow > 0.01);
    }
    return G;
  };

  // ---- for a console, and checks
  G.parts = { root, spin, globe, lines, drop, bead, cursor, label, screens: Object.fromEntries(screens.map((s) => [s.id, s.mesh])), close: closeButtons, scroll: scrollButtons };
  G.buttons = closeButtons; G.scroller = scrollButtons;
  G.layout = lay; G.flight = fly; G.head = head; G.grabs = grabs;
  G.screens = byId;
  G.loadAtlas = loadAtlas;
  G.state = () => ({ open: G.wanted, mode: G.mode, radius: +r.toFixed(4), scale: +G.scale.toFixed(3), ink: +G.ink.toFixed(2), yaw: +G.yaw.toFixed(3), pitch: +G.pitch.toFixed(3),
    screens: screens.map((s) => `${s.id}:${s.phase}:${s.grow.toFixed(2)}`), reads: data.reads, asks: G.asks, atlas: !!atlas, lines: atlas ? atlas.vertices : 0 });
  return G;
}
