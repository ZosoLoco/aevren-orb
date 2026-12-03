// The weather (build 10). A piece of the orb leaves it, lands on the nearest table, desk or bed top within reach (else
// 60 cm ahead of you at chest height) and grows into a round stage of goo 30 cm across, with the real local weather
// over it in Aevren's own look: goo clouds that bulge and drip, a molten sun or the moon in its real phase, rain,
// snow, hail, fog, lightning, wind; a small readout says what it is and how warm. Pinch the stage (or immersive(true))
// and the weather leaves the stage and fills the room: rain or snow all around you from under the ceiling to the
// floor, low goo clouds drifting under the ceiling, a fog layer over the floor, sunbeams with dust in them, stars on the
// ceiling at night, lightning that briefly brightens the view, wind; a synthesised ambience placed around you. Pinch the
// stage again and it all draws back into it. Display only: it never touches a real light.
//
// Where the weather comes from: GET /api/home/overview through the link (the only thing it asks for), when it appears
// and every 60 s while it shows, never while it is hidden. A weather.* entity's state (Home Assistant's conditions:
// sunny, clear-night, partlycloudy, cloudy, rainy, pouring, lightning, lightning-rainy, snowy, snowy-rainy, fog, windy,
// windy-variant, hail, exceptional) and its attributes when the Core passes them (temperature, unit, humidity, wind);
// else a top-level "weather" block ({ condition, temperature, temperature_unit, humidity }, the Core's household
// summary); else a sensor whose id says weather. A temperature sensor whose id says outdoor or weather fills in a
// missing temperature, and sun.sun says whether it is night. Everything is read defensively; nothing else is used.
//
// From Aevren (over the chat socket; main.js hands them to handle()):
//   { type: 'headset_weather', action: 'diorama' | 'immersive' | 'off', condition?: 'rainy' | ... }
// A condition shows that weather instead of the real one until the weather is put away; without one, the real weather.
// The API (main.js wires it; a menu button can call the same): diorama(on), immersive(on), toggle(), setCondition(name or
// null for the real weather), handle(message), update(dt, frame), pointer(ray, down) (the flat preview: a click on the
// stage does what a pinch does), refresh(), reset() (entering or leaving the headset), wake() (from a tap, for the
// ambience's audio), on.sound(name, at) (one-shots: pluck, splat, spread, pour, gather, press, drip), every (seconds
// between readings), state() and sample(i) for checks.
//
// Comfort: nothing flashes faster than once in 3.5 s (a lightning flash is one smooth pulse, at most +16 % light, and
// only in the room); particles, fog and beams fade out within 60 cm of your eyes; clouds keep clear of your head.
// Cost: every effect is one draw call. Rain, snow, hail, dust and stars share one instanced quad (4000 at most), moved
// in its vertex shader; the clouds are one instanced mesh, the fog one, the sun or moon, its glow, the beams, the bolt
// and the flash one each; at most six of them in the room at once. Per frame the CPU places twelve clouds, fourteen
// wisps and four beams, and nothing per particle.
import * as THREE from '../vendor/three.module.js';
import { GOO_SHADE, TINT, TINTED } from './orb.js?v=10';
import { dropVertex, gooFragment } from './menu.js?v=10';
import { NEARER } from './goo.js?v=10';

// The stage (m): its radius and thickness, the drop it starts from, how far away a table may be (from your eyes, across
// the floor), where it floats with no table (ahead of your eyes, below them), how high over it the weather starts, and
// the radius the diorama's rain falls inside.
export const STAGE = { radius: 0.15, thick: 0.013, drop: 0.019, reach: 2.0, ahead: 0.6, chest: 0.45, sky: 0.125, rain: 0.118 };
// The room (m): its radius around you when its outline is unknown, its height when its ceiling is, how far in from the
// walls rain falls, how far under the ceiling the clouds' middles hang and the rain starts.
export const ROOM = { radius: 3.0, height: 2.5, wall: 0.35, under: 0.36, top: 0.26 };
export const COUNTS = { drops: 4000, clouds: 12, wisps: 14, beams: 4, bolt: 56 };
export const EVERY = 60;                                        // seconds between readings while it shows
export const COMFORT = { gap: 3.5, flash: 0.16, near: 0.25, clear: 0.6 };
export const MOTION = { fly: [0.4, 0.95], rise: 1.1, spread: 2.6 };

// ---------------------------------------------------------------- what the weather is
export const NAMES = ['sunny', 'clear-night', 'partlycloudy', 'cloudy', 'rainy', 'pouring', 'lightning', 'lightning-rainy',
  'snowy', 'snowy-rainy', 'hail', 'fog', 'windy', 'windy-variant', 'exceptional'];
export const LABELS = { sunny: 'Sunny', 'clear-night': 'Clear night', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', rainy: 'Rain',
  pouring: 'Pouring rain', lightning: 'Lightning', 'lightning-rainy': 'Thunderstorm', snowy: 'Snow', 'snowy-rainy': 'Sleet', hail: 'Hail',
  fog: 'Fog', windy: 'Windy', 'windy-variant': 'Windy and cloudy', exceptional: 'Unusual weather' };
// Each condition as a few numbers (0..1). cover: how much of the sky is cloud; pale/dark: fair-weather or storm clouds;
// rain, snow, hail: how hard; bolts: lightning; motes: dust in the sun; gusts: streaks of wind; tint: the light on its rims.
const ZERO = { sun: 0, moon: 0, stars: 0, cover: 0, pale: 0, dark: 0, rain: 0, snow: 0, hail: 0, fog: 0, bolts: 0, wind: 0.1, motes: 0, gusts: 0 };
export const RECIPES = {
  sunny:             { sun: 1, pale: 1, wind: 0.12, motes: 1, tint: 0xffc35a },
  'clear-night':     { moon: 1, stars: 1, wind: 0.06, tint: 0x9db4ff },
  partlycloudy:      { sun: 1, cover: 0.42, pale: 0.9, wind: 0.22, motes: 0.5, tint: 0xffd27a },
  cloudy:            { cover: 0.85, pale: 0.72, dark: 0.1, wind: 0.25, tint: 0xb4c2d6 },
  rainy:             { cover: 0.75, pale: 0.15, dark: 0.55, rain: 0.55, wind: 0.22, tint: 0x6aa8ff },
  pouring:           { cover: 1, dark: 0.85, rain: 1, wind: 0.45, tint: 0x4f86ff },
  lightning:         { cover: 0.85, dark: 0.9, bolts: 1, wind: 0.35, tint: 0xb48cff },
  'lightning-rainy': { cover: 1, dark: 0.95, rain: 0.7, bolts: 1, wind: 0.4, tint: 0xa088ff },
  snowy:             { cover: 0.8, pale: 0.75, snow: 0.7, wind: 0.14, tint: 0xd6f0ff },
  'snowy-rainy':     { cover: 0.85, pale: 0.35, dark: 0.4, rain: 0.35, snow: 0.4, wind: 0.25, tint: 0xa8d4ff },
  hail:              { cover: 0.85, dark: 0.7, hail: 0.45, wind: 0.3, tint: 0xc4e4ff },
  fog:               { pale: 0.85, fog: 1, wind: 0.05, tint: 0xd0d8e2 },
  windy:             { cover: 0.42, pale: 0.75, wind: 1, gusts: 1, tint: 0x9fffd8 },
  'windy-variant':   { cover: 0.72, pale: 0.5, dark: 0.2, wind: 1, gusts: 0.8, tint: 0x9fe6ff },
  exceptional:       { cover: 0.8, dark: 0.6, wind: 0.7, bolts: 0.35, gusts: 0.4, tint: 0xffb347 },
};

// A condition's own name from Home Assistant's, or from the free text other integrations use; null when it is none.
export function conditionOf(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim().toLowerCase().replace(/[_\s]+/g, '-');
  if (!t || t.length > 60) return null;
  if (NAMES.includes(t)) return t;
  if (t === 'clear-day' || t === 'clear-sky') return 'sunny';
  const s = t.replace(/-/g, ' ');
  if (/unknown|unavailable|none/.test(s)) return null;
  if (/thunder|lightning|storm/.test(s)) return /rain|shower|drizzle/.test(s) ? 'lightning-rainy' : 'lightning';
  if (/hail/.test(s)) return 'hail';
  if (/sleet|snow.*rain|rain.*snow|freezing/.test(s)) return 'snowy-rainy';
  if (/snow|flurr|blizzard/.test(s)) return 'snowy';
  if (/pour|heavy rain|downpour|torrential/.test(s)) return 'pouring';
  if (/rain|shower|drizzle/.test(s)) return 'rainy';
  if (/fog|mist|haze|smoke/.test(s)) return 'fog';
  if (/wind|breez|gust/.test(s)) return 'windy';
  if (/partly|partial|few clouds|scattered|mostly sunny|mostly clear/.test(s)) return 'partlycloudy';
  if (/cloud|overcast/.test(s)) return 'cloudy';
  if (/night/.test(s)) return 'clear-night';
  if (/sun|clear|fair/.test(s)) return 'sunny';
  if (/exceptional/.test(s)) return 'exceptional';
  return null;
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
const text = (v, n = 16) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
// The weather in an answer from /api/home/overview: { condition, source, temperature, unit, humidity, wind, windUnit,
// sunUp } or null when it holds none.
export function parseWeather(data) {
  if (!data || typeof data !== 'object' || (data.connection_state && data.connection_state !== 'ready')) return null;
  const ents = Array.isArray(data.entities) ? data.entities.filter((e) => e && typeof e === 'object' && typeof e.entity_id === 'string').slice(0, 400) : [];
  const attr = (e, k) => { const a = e.attributes && typeof e.attributes === 'object' ? e.attributes : null; return a && a[k] !== undefined ? a[k] : e[k]; };
  const fromEntity = (e) => ({ condition: conditionOf(String(e.state)), source: e.entity_id.slice(0, 80), temperature: num(attr(e, 'temperature')),
    unit: text(attr(e, 'temperature_unit')) || text(attr(e, 'unit_of_measurement')), humidity: num(attr(e, 'humidity')),
    wind: num(attr(e, 'wind_speed')), windUnit: text(attr(e, 'wind_speed_unit')) });
  let out = null;
  const ws = ents.filter((e) => (e.domain === 'weather' || e.entity_id.startsWith('weather.')) && conditionOf(String(e.state)));
  ws.sort((a, b) => (/home/.test(b.entity_id) ? 1 : 0) - (/home/.test(a.entity_id) ? 1 : 0));    // weather.home / forecast_home first
  if (ws.length) out = fromEntity(ws[0]);
  const top = data.weather && typeof data.weather === 'object' ? data.weather : null;
  if (top && conditionOf(String(top.condition))) {
    const t = { condition: conditionOf(String(top.condition)), source: 'overview', temperature: num(top.temperature), unit: text(top.temperature_unit),
      humidity: num(top.humidity), wind: num(top.wind_speed), windUnit: text(top.wind_speed_unit) };
    if (!out) out = t;
    else for (const k of ['temperature', 'unit', 'humidity', 'wind', 'windUnit']) if (out[k] === null || out[k] === '') out[k] = t[k];
  }
  if (!out) {
    const s = ents.find((e) => e.entity_id.startsWith('sensor.') && /weather|condition/.test(e.entity_id) && conditionOf(String(e.state)));
    if (s) out = fromEntity(s);
  }
  if (!out) return null;
  if (out.temperature === null) {                               // a thermometer outside, when the condition carried none
    const t = ents.find((e) => e.entity_id.startsWith('sensor.') && /temp/.test(e.entity_id) && /outdoor|outside|exterior|weather|forecast|openweathermap|met_no|accuweather|pirate/.test(e.entity_id) && num(e.state) !== null);
    if (t) { out.temperature = num(t.state); out.unit = text(attr(t, 'unit_of_measurement')) || out.unit; }
  }
  if (out.temperature !== null && (out.temperature < -100 || out.temperature > 150)) out.temperature = null;
  if (out.humidity !== null && (out.humidity < 0 || out.humidity > 100)) out.humidity = null;
  if (out.wind !== null && (out.wind < 0 || out.wind > 500)) out.wind = null;
  const sun = ents.find((e) => e.entity_id === 'sun.sun');
  out.sunUp = typeof data.sun_up === 'boolean' ? data.sun_up                         // the Core's own word (headset2), else sun.sun
    : sun ? (sun.state === 'above_horizon' ? true : sun.state === 'below_horizon' ? false : null) : null;
  return out;
}
export function temperatureText(w) {
  if (!w || w.temperature === null || w.temperature === undefined) return '';
  const u = String(w.unit || '').replace(/[°º\s]/g, '').toUpperCase();
  return `${Math.round(w.temperature)}°${u === 'C' || u === 'F' ? u : ''}`;
}
// The moon's phase now: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter.
export function moonPhase(date = new Date()) {
  const days = (date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000;
  return ((days / 29.530588853) % 1 + 1) % 1;
}

// ---------------------------------------------------------------- shaders
const HASH = /* glsl */`
  float hash1(float n) { return fract(sin(n * 127.1 + 0.31) * 43758.5453); }
  float ease01(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
`;
// The fluid's look (orb.js GOO_SHADE, which this includes for its tint), with the overhead strip's sheen as a parameter:
// a stage or a cloud seen from above would otherwise mirror it over its whole top and read grey instead of black.
const SHADE = /* glsl */`
  ${GOO_SHADE}
  vec3 weatherShade(vec3 viewPos, vec3 n, vec3 rim, float glow, float strip) {
    vec3 v = normalize(-viewPos);
    if (dot(n, v) < 0.0) n = -n;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 r = reflect(-v, n);
    float key = pow(max(dot(r, normalize(vec3(0.45, 0.75, 0.5))), 0.0), 90.0);
    float fill = pow(max(dot(r, normalize(vec3(-0.7, 0.2, 0.6))), 0.0), 24.0) * 0.22;
    float st = smoothstep(0.86, 0.97, r.y) * strip;
    vec3 col = vec3(0.012, 0.013, 0.016);
    #ifdef GOO_TINT
    col += uTint * (key * 1.4 + fill + st);
    #else
    col += vec3(1.0) * (key * 1.4 + fill + st);
    #endif
    return col + rim * fres * (0.55 + glow);
  }
`;
// The stage: a round slab of goo with a flat top and a round lip (the pools' profile), drops landing on it, a swell in the
// middle while the weather comes up out of it or goes back in, a ripple where it was pinched, a hollow under a finger.
const baseVertex = /* glsl */`
  uniform float uR;
  uniform float uH;
  uniform float uTime;
  uniform float uSwell;
  uniform vec3 uFinger[2];   // fingertips on the stage (y: height over its top)
  varying vec3 vView;
  varying vec3 vNormal;
  varying float vEdge;
  varying vec2 vQ;           // where on the stage (m)
  varying vec3 vAx;          // the stage's own x and z, in view space (the ripples tilt the normal along them)
  varying vec3 vAz;
  ${NEARER}
  float height(vec2 q) {
    float e = min(length(q) / max(uR, 1e-4), 1.0);
    float h = uH * pow(max(1.0 - pow(e, 7.0), 0.0), 0.42);
    float body = 1.0 - smoothstep(0.72, 0.98, e);
    h += 0.0008 * sin(uTime * 1.3 + q.x * 60.0 + q.y * 45.0) * body;
    h += uSwell * 0.042 * exp(-dot(q, q) / 0.0018) * body;
    for (int i = 0; i < 2; i++) {
      vec3 f = uFinger[i];
      float d = length(q - f.xz), under = f.y - 0.0085 + d * d / 0.027;
      h = min(h, max(under, 0.0006 * (1.0 - e)));
    }
    return h;
  }
  void main() {
    float s = position.x, a = position.y * 6.2831853;
    vec2 q = vec2(cos(a), sin(a)) * s * uR;
    float h = height(q), e = 0.0012;
    vec3 n = normalize(vec3(height(q - vec2(e, 0.0)) - height(q + vec2(e, 0.0)), 2.0 * e, height(q - vec2(0.0, e)) - height(q + vec2(0.0, e))));
    vNormal = normalize(normalMatrix * n); vEdge = s; vQ = q;
    vAx = normalize(normalMatrix * vec3(1.0, 0.0, 0.0)); vAz = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
    vec4 mv = modelViewMatrix * vec4(q.x, h, q.y, 1.0);
    vView = mv.xyz;
    gl_Position = nearer(mv, 0.02);
  }
`;
const baseFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform float uHover;
  uniform float uR;
  uniform float uTime;
  uniform float uRain;
  uniform vec4 uRipple;      // x, z on the stage, age (s), strength
  varying vec3 vView;
  varying vec3 vNormal;
  varying float vEdge;
  varying vec2 vQ;
  varying vec3 vAx;
  varying vec3 vAz;
  ${SHADE}
  ${HASH}
  // a ring wave going out from c: its slope (d height / d q)
  vec2 ring(vec2 q, vec2 c, float k, float w, float t, float a, float fall) {
    vec2 d = q - c; float r = max(length(d), 1e-4), e = exp(-r * fall);
    return d / r * a * e * (k * cos(r * k - t * w) - fall * sin(r * k - t * w));
  }
  void main() {
    float body = 1.0 - smoothstep(0.7, 0.95, vEdge);
    vec2 g = vec2(0.0);
    if (uRain > 0.001) for (int i = 0; i < 6; i++) {          // drops landing on it
      float fi = float(i), cyc = uTime * (1.1 + 0.23 * fi) + fi * 0.37, id = floor(cyc), age = fract(cyc);
      vec2 c = (vec2(hash1(id + fi * 17.3), hash1(id * 1.7 + fi * 31.1)) * 2.0 - 1.0) * uR * 0.62;
      g += ring(vQ, c, 520.0, 26.0, age, 0.0007 * uRain * (1.0 - age), 70.0);
    }
    if (uRipple.w > 0.01 && uRipple.z < 3.0) g += ring(vQ, uRipple.xy, 170.0, 15.0, uRipple.z, 0.0024 * uRipple.w * exp(-uRipple.z * 1.6), 12.0);
    vec3 n = normalize(normalize(vNormal) - (vAx * g.x + vAz * g.y) * body);
    vec3 col = weatherShade(vView, n, uRim, uGlow + uHover * 0.45, 0.07);
    col += uRim * smoothstep(0.84, 0.98, vEdge) * (0.06 + 0.3 * uHover + 0.25 * uGlow);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Clouds: lumps of the orb's goo. Puffs bulge and breathe on top, the underside is flat and drips. Smooth normals are
// taken from the shape itself (two nearby points), so the gloss rolls over the puffs. One instanced mesh for all of them.
const cloudVertex = /* glsl */`
  attribute vec4 aCloud;     // seed, how much it drips, its share of a lightning flash, how much it bulges
  attribute vec2 aShape;     // how much flatter and how much wider than the diorama's (the room's clouds hang under a ceiling)
  uniform float uTime;
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec3 vWorldN;
  varying float vLit;
  // how far from the middle, along n, the surface of a ball at c of radius rho is (where n passes it by: its nearest)
  float ball(vec3 n, vec3 c, float rho) { float b = dot(n, c); return b + sqrt(max(rho * rho - dot(c, c) + b * b, 0.0)); }
  float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
  vec3 surf(vec3 n) {
    float seed = aCloud.x, r = ball(n, vec3(0.0), 0.42);
    for (int i = 0; i < 8; i++) {                               // a row of four puffs, three over them, one on top
      float fi = float(i), h1 = fract(seed * 7.13 + fi * 0.618), h2 = fract(seed * 3.31 + fi * 0.377), h3 = fract(seed * 5.77 + fi * 0.123);
      vec3 c; float rho;
      if (i < 4) { c = vec3(-0.78 + fi * 0.52, -0.02, (h1 - 0.5) * 0.32); rho = 0.34 + 0.12 * h2; }
      else if (i < 7) { c = vec3(-0.52 + (fi - 4.0) * 0.52 + (h1 - 0.5) * 0.16, 0.3 + 0.1 * h3, (h2 - 0.5) * 0.26); rho = 0.38 + 0.12 * h2; }
      else { c = vec3((h1 - 0.5) * 0.45, 0.6 + 0.08 * h2, (h3 - 0.5) * 0.2); rho = 0.34 + 0.1 * h3; }
      rho *= 1.0 + aCloud.w * 0.07 * sin(uTime * (0.5 + 0.4 * h1) + fi * 1.9 + seed * 9.0);   // each puff breathes
      r = smax(r, ball(n, c, rho), 0.24);
    }
    vec3 p = n * r;
    p.y = p.y < -0.15 ? -0.15 + (p.y + 0.15) * 0.25 : p.y;   // flat underneath
    p.y *= aShape.x; p.x *= aShape.y;
    for (int j = 0; j < 2; j++) {                              // drips: they grow under it, hang, and fall away
      float fj = float(j), a = seed * 11.0 + fj * 3.1;
      vec3 c = normalize(vec3(cos(a) * 1.1, -0.45, sin(a) * 0.5));
      float life = fract(uTime * (0.13 + 0.05 * fj) + seed + fj * 0.5);
      float L = smoothstep(0.05, 0.7, life) * (1.0 - smoothstep(0.8, 0.86, life)) * aCloud.y;
      p.y -= L * 0.5 * pow(max(dot(n, c), 0.0), 40.0);
    }
    return p;
  }
  void main() {
    vec3 n = normalize(position);
    vec3 t1 = normalize(cross(n, abs(n.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(n, t1);
    vec3 p = surf(n), pa = surf(normalize(n + t1 * 0.015)), pb = surf(normalize(n + t2 * 0.015));
    vec3 nrm = normalize(cross(pa - p, pb - p));
    if (dot(nrm, p) < 0.0) nrm = -nrm;
    mat3 inst = mat3(instanceMatrix);
    vWorldN = normalize(mat3(modelMatrix) * inst * nrm);
    vNormal = normalize(mat3(viewMatrix) * vWorldN);
    vLit = aCloud.z;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const cloudFragment = /* glsl */`
  uniform vec3 uRim;
  uniform float uGlow;
  uniform float uPale;
  uniform float uDark;
  uniform float uFlash;
  uniform vec3 uFlashC;
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec3 vWorldN;
  varying float vLit;
  ${SHADE}
  void main() {
    float sky = 0.5 + 0.5 * normalize(vWorldN).y;
    vec3 col = weatherShade(vView, normalize(vNormal), uRim * 0.62, uGlow * (0.7 + 0.8 * uDark), 0.1 + 0.15 * uPale);
    col += vec3(0.27, 0.29, 0.33) * uPale * (0.3 + 0.7 * sky);           // fair-weather clouds: a soft silver body
    col *= 1.0 - 0.3 * uDark * (1.0 - sky);                             // storm clouds: heavy underneath
    col += uFlashC * uFlash * vLit * (0.35 + 0.9 * (1.0 - sky));        // lightning inside it
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Rain, snow, hail, dust in the sun, stars and wind, one instanced quad each, all in the vertex shader. Every one has a
// column in the room (and what it lands on) and a column in the diorama's disc; uSpread carries them from one to the
// other, the nearest first, so the weather spreads out from the stage like a wave and draws back the same way.
const dropsVertex = /* glsl */`
  attribute vec3 aRoom;      // x, the height it lands at, z: its column in the room
  attribute vec2 aDisc;      // its column in the diorama (unit disc)
  attribute vec4 aSeed;      // phase, speed, size, rank (which share of them shows)
  uniform float uTime;
  uniform vec3 uPhase;       // fall cycles so far: rain, snow, hail
  uniform float uSpread;
  uniform float uKind;       // 0 rain, snow and hail; 1 dust in the sun; 2 stars; 3 wind
  uniform float uSnow;       // the share that is snow
  uniform float uHail;       // the share that is hail
  uniform float uRate;       // the share of all of them that shows in the room
  uniform float uDio;        // of those, the share that shows in the diorama
  uniform float uOpacity;
  uniform vec4 uStage;       // the stage's top middle, and the radius its rain falls inside
  uniform float uSky;        // how high over the stage the diorama's weather starts
  uniform vec3 uRoomY;       // the room's floor, where its rain starts, its ceiling
  uniform vec3 uWave;        // where the wave starts (x, z) and how far it goes
  uniform vec3 uEye;
  uniform vec3 uWind;        // sideways drift per metre fallen (x, z)
  uniform vec4 uFrom[3];     // the diorama's rain falls from under its clouds: x, the height under it, z, radius
  uniform float uFromN;      // how many of them there are
  varying vec2 vUv;
  varying float vA;
  varying float vShape;      // 0 a streak, 1 a flake, 2 a splash, 3 a glint
  varying float vTw;
  ${NEARER}
  ${HASH}
  // never in your eyes: gone within COMFORT.near of them, whole from COMFORT.clear (the diorama's, a little nearer)
  float nearOf(vec3 p, float s) { return smoothstep(mix(0.07, ${COMFORT.near.toFixed(3)}, s), mix(0.16, ${COMFORT.clear.toFixed(3)}, s), distance(p, uEye)); }
  vec4 sprite(vec3 c, float sz) { vec4 v = viewMatrix * vec4(c, 1.0); v.xy += vec2(position.x, position.y * 2.0 - 1.0) * sz; return projectionMatrix * v; }
  vec4 streak(vec3 head, vec3 tail, float w) {
    vec4 h = viewMatrix * vec4(head, 1.0), t = viewMatrix * vec4(tail, 1.0);
    vec3 side = normalize(cross(t.xyz - h.xyz, h.xyz) + vec3(1e-6, 0.0, 0.0));
    return projectionMatrix * vec4(mix(h.xyz, t.xyz, position.y) + side * position.x * w, 1.0);
  }
  void main() {
    vUv = vec2(position.x, position.y * 2.0 - 1.0); vA = 0.0; vShape = 3.0; vTw = aSeed.z;
    float share = uRate * mix(uDio, 1.0, uSpread);
    if (aSeed.w >= share || uOpacity < 0.002) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    float s = ease01(uSpread * 1.7 - clamp(length(aRoom.xz - uWave.xy) / uWave.z, 0.0, 1.0) * 0.7);
    float big = mix(0.14, 1.0, s), size = mix(0.32, 1.0, s);
    vec3 dB = vec3(uStage.x + aDisc.x * uStage.w, uStage.y, uStage.z + aDisc.y * uStage.w);
    vec3 B = mix(dB, aRoom, s);
    float top = mix(uStage.y + uSky, uRoomY.y, s) + sin(s * 3.14159) * 0.3;
    vec3 p;
    if (uKind < 0.5) {
      if (uFromN > 0.5) {                                     // in the diorama it falls from under one of the clouds
        float j = floor(fract(aSeed.y * 13.7 + aSeed.z * 5.3) * uFromN);
        vec4 c = j < 0.5 ? uFrom[0] : j < 1.5 ? uFrom[1] : uFrom[2];
        vec2 at = c.xz + aDisc * c.w, rel = at - uStage.xz;
        float L0 = length(rel); if (L0 > uStage.w) at = uStage.xz + rel * (uStage.w / L0);
        B = mix(vec3(at.x, uStage.y, at.y), aRoom, s);
        top = mix(c.y, uRoomY.y, s) + sin(s * 3.14159) * 0.3;
      }
      float k = fract(aSeed.x * 7.31 + aSeed.y * 3.7);
      bool snow = k < uSnow, hail = !snow && k > 1.0 - uHail;
      float cyc = snow ? uPhase.y : hail ? uPhase.z : uPhase.x;
      float t = fract(aSeed.x + cyc * (0.8 + 0.4 * aSeed.y));
      float end = snow ? 0.95 : 0.86, f = min(t / end, 1.0), H = max(top - B.y, 0.02);
      vec2 off = -uWind.xz * (snow ? 1.6 : hail ? 0.6 : 1.0) * (1.0 - f) * H;
      float L = length(off), cap = 0.3 * big; if (L > cap) off *= cap / L;
      if (snow) off += vec2(sin(uTime * 0.9 + aSeed.x * 40.0), cos(uTime * 0.7 + aSeed.y * 30.0)) * 0.05 * big * (1.0 - f);
      p = vec3(B.x + off.x, mix(top, B.y, f), B.z + off.y);
      float near = nearOf(p, s);
      if (near < 0.001) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
      if (snow) {
        float sz = 0.0068 * size * (0.7 + 0.6 * aSeed.z);
        p.y += sz * (1.0 - step(t, end));
        vShape = 1.0; vA = 0.9 * near * (1.0 - smoothstep(end, 1.0, t));
        gl_Position = sprite(p, sz);
      } else if (t > end) {
        float sp = (t - end) / (1.0 - end);
        if (hail) {
          vShape = 3.0; vA = 0.9 * near * (1.0 - sp); vTw = 1.0;
          gl_Position = sprite(B + vec3(0.0, 0.003 * size + 0.16 * big * sp * (1.0 - sp), 0.0), 0.0032 * size);
        } else {
          float r = (0.004 + 0.032 * sp) * mix(0.18, 1.0, s);
          vShape = 2.0; vA = 0.75 * near * (1.0 - sp); vTw = sp;
          vec3 c = B + vec3(position.x * r, 0.002 * size, (position.y * 2.0 - 1.0) * r);
          gl_Position = nearer(viewMatrix * vec4(c, 1.0), 0.02);
        }
      } else if (hail) {                                      // a hailstone: a short bright streak, a round head
        vec3 dir = normalize(vec3(uWind.x * 0.6, 1.0, uWind.z * 0.6));
        float w0 = 0.0021 * size * (0.8 + 0.4 * aSeed.z), w = max(w0, length((viewMatrix * vec4(p, 1.0)).xyz) * 0.0012);
        vShape = 4.0; vA = 0.95 * near * clamp(w0 / w, 0.4, 1.0); vUv = vec2(position.x, position.y);
        gl_Position = streak(p, p + dir * 0.04 * big, w);
      } else {
        vec3 dir = normalize(vec3(uWind.x, 1.0, uWind.z));
        float len = 0.12 * big * (0.75 + 0.5 * aSeed.z), w0 = 0.0011 * size, w = max(w0, length((viewMatrix * vec4(p, 1.0)).xyz) * 0.001);
        vShape = 0.0; vA = 0.6 * near * clamp(w0 / w, 0.3, 1.0); vUv = vec2(position.x, position.y);
        gl_Position = streak(p, p + dir * len, w);
      }
      return;
    }
    if (uKind < 1.5) {                                          // dust turning in the sunlight
      float hy = fract(aSeed.x * 3.31 + 0.13);
      p = vec3(B.x, mix(B.y + 0.08 * big, top - 0.12 * big, hy), B.z);
      p += vec3(sin(uTime * 0.13 + aSeed.x * 50.0), 0.5 * sin(uTime * 0.09 + aSeed.y * 40.0), cos(uTime * 0.11 + aSeed.z * 60.0)) * 0.12 * big;
      float near = nearOf(p, s);
      vTw = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeed.y * 2.0) + aSeed.x * 30.0), 3.0);
      vShape = 3.0; vA = 0.85 * near * vTw;
      gl_Position = sprite(p, max(0.0032 * size, length((viewMatrix * vec4(p, 1.0)).xyz) * 0.0016));
      return;
    }
    if (uKind < 2.5) {                                          // stars: a little dome over the stage, the ceiling in the room
      vec3 dS = vec3(dB.x, uStage.y + uSky * (1.2 + 0.7 * aSeed.z), dB.z);
      vec3 rS = vec3(aRoom.x, uRoomY.z - 0.05 - 0.35 * aSeed.z, aRoom.z);
      p = mix(dS, rS, s) + vec3(0.0, sin(s * 3.14159) * 0.3, 0.0);
      float near = nearOf(p, s);
      vTw = 0.55 + 0.45 * sin(uTime * (1.3 + aSeed.y * 2.5) + aSeed.x * 60.0);
      vShape = 3.0; vA = near * (0.55 + 0.45 * aSeed.z) * vTw;
      gl_Position = sprite(p, max(0.003 * size * (0.6 + 0.8 * aSeed.y), length((viewMatrix * vec4(p, 1.0)).xyz) * 0.0021));
      return;
    }
    {                                                           // wind: thin streaks going by
      float hy = fract(aSeed.x * 5.17 + 0.3), t = fract(aSeed.x + uPhase.x * 0.3 * (0.7 + 0.6 * aSeed.y));
      vec2 wd = normalize(uWind.xz + vec2(1e-5, 0.0));
      p = vec3(B.x, mix(B.y + 0.15 * big, top - 0.1 * big, hy), B.z) + vec3(wd.x, 0.0, wd.y) * (t - 0.5) * 0.6 * big;
      p.y += sin(t * 6.2832 + aSeed.y * 9.0) * 0.03 * big;
      float near = nearOf(p, s);
      float w0 = 0.0012 * size, w = max(w0, length((viewMatrix * vec4(p, 1.0)).xyz) * 0.0009);
      vShape = 0.0; vA = 0.75 * near * sin(t * 3.14159) * clamp(w0 / w, 0.3, 1.0); vUv = vec2(position.x, position.y);
      gl_Position = streak(p, p - vec3(wd.x, 0.0, wd.y) * 0.32 * big, w);
    }
  }
`;
const dropsFragment = /* glsl */`
  uniform vec3 uRain;
  uniform vec3 uFlake;
  uniform vec3 uGlint;
  uniform float uOpacity;
  uniform float uFlash;
  varying vec2 vUv;
  varying float vA;
  varying float vShape;
  varying float vTw;
  void main() {
    float a, occ; vec3 c;
    if (vShape > 3.5) {                                       // a hailstone falling
      float x = 1.0 - abs(vUv.x);
      a = x * pow(1.0 - vUv.y, 2.2) * 1.2; c = uFlake; occ = 0.55;
    } else if (vShape < 0.5) {                                       // a streak: bright at its head, gone at its tail
      float x = 1.0 - abs(vUv.x);
      a = x * x * pow(1.0 - vUv.y, 1.4); c = uRain; occ = 0.42;
    } else if (vShape < 1.5) {                                // a flake: soft, six arms
      float r = length(vUv); if (r > 1.0) discard;
      float arms = pow(abs(cos(atan(vUv.y, vUv.x) * 3.0)), 6.0);
      a = smoothstep(1.0, 0.1, r) * (0.5 + 0.5 * arms * smoothstep(1.0, 0.4, r)); c = uFlake; occ = 0.62;
    } else if (vShape < 2.5) {                                // a splash: a ring going out
      float r = length(vUv);
      a = exp(-pow((r - 0.78) / 0.14, 2.0)) * (1.0 - smoothstep(0.95, 1.0, r)); c = uRain; occ = 0.25;
    } else {                                                  // a glint: hail, dust, a star
      float r = length(vUv); if (r > 1.0) discard;
      a = exp(-r * r * 10.0) + 0.28 * exp(-r * r * 2.5) * (1.0 - r); c = uGlint * (0.85 + 0.3 * vTw); occ = 0.0;
    }
    a *= vA * uOpacity;
    if (a < 0.003) discard;
    c += uFlash * vec3(0.75, 0.8, 1.0);
    gl_FragColor = vec4(c * a, a * occ);
  }
`;

// The sun: a molten drop, hotter in the middle, granules crawling over it. The moon: pale, lit from the side the real
// moon is lit from tonight (uLight, in view space), the rest faintly by the earth.
const orbVertex = /* glsl */`
  uniform float uTime;
  uniform float uMoon;
  varying vec3 vView;
  varying vec3 vN;
  varying vec3 vObj;
  void main() {
    vec3 n = normalize(position);
    float w = (1.0 - uMoon) * 0.035 * sin(uTime * 1.3 + n.x * 5.0 + n.y * 4.0) * sin(uTime * 0.9 + n.z * 6.0);
    vObj = n;
    vec4 mv = modelViewMatrix * vec4(n * (1.0 + w), 1.0);
    vView = mv.xyz; vN = normalize(normalMatrix * n);
    gl_Position = projectionMatrix * mv;
  }
`;
const orbFragment = /* glsl */`
  uniform float uTime;
  uniform float uMoon;
  uniform vec3 uLight;
  uniform float uK;
  varying vec3 vView;
  varying vec3 vN;
  varying vec3 vObj;
  void main() {
    vec3 n = normalize(vN), v = normalize(-vView);
    float facing = max(dot(n, v), 0.0);
    float gran = 0.5 + 0.5 * sin(dot(vObj, vec3(9.0, 6.0, 7.0)) + uTime * 0.8 + 2.6 * sin(dot(vObj, vec3(-5.0, 8.0, 4.0)) - uTime * 0.5));
    vec3 sun = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.85, 0.44), pow(facing, 0.75)) * (0.86 + 0.2 * gran);
    sun += vec3(1.0, 0.97, 0.86) * pow(facing, 5.0) * 0.55;
    float lit = smoothstep(-0.06, 0.14, dot(n, normalize(uLight)));
    // the near side's seas, roughly where they are (the moon is turned to face you): Imbrium, Serenitatis, Tranquillitatis,
    // Procellarum, Nubium, Crisium; and Tycho, bright
    float sea = 0.0;
    sea += exp(-dot(vObj - vec3(-0.33, 0.47, 0.82), vObj - vec3(-0.33, 0.47, 0.82)) / 0.05);
    sea += 0.9 * exp(-dot(vObj - vec3(0.24, 0.43, 0.87), vObj - vec3(0.24, 0.43, 0.87)) / 0.03);
    sea += 0.9 * exp(-dot(vObj - vec3(0.4, 0.12, 0.91), vObj - vec3(0.4, 0.12, 0.91)) / 0.035);
    sea += 0.8 * exp(-dot(vObj - vec3(-0.62, 0.05, 0.78), vObj - vec3(-0.62, 0.05, 0.78)) / 0.07);
    sea += 0.6 * exp(-dot(vObj - vec3(-0.16, -0.33, 0.93), vObj - vec3(-0.16, -0.33, 0.93)) / 0.03);
    sea += 0.7 * exp(-dot(vObj - vec3(0.7, 0.3, 0.65), vObj - vec3(0.7, 0.3, 0.65)) / 0.012);
    float tycho = exp(-dot(vObj - vec3(-0.12, -0.62, 0.78), vObj - vec3(-0.12, -0.62, 0.78)) / 0.002);
    vec3 moon = vec3(0.82, 0.86, 0.95) * (1.0 - 0.32 * clamp(sea, 0.0, 1.0) + 0.25 * tycho) * (0.07 + 0.93 * lit);
    moon += pow(1.0 - facing, 3.0) * vec3(0.45, 0.55, 0.9) * 0.35 * lit;
    gl_FragColor = vec4(mix(sun, moon, uMoon) * uK, 1.0);
  }
`;
// Light only (premultiplied, alpha 0): a glow round the sun or moon, with slow rays round the sun.
const haloVertex = /* glsl */`
  uniform vec3 uAt;
  uniform float uSize;
  uniform float uBack;
  varying vec2 vUv;
  void main() { vUv = position.xy; vec4 c = viewMatrix * vec4(uAt, 1.0); c.xyz += normalize(c.xyz) * uBack; c.xy += position.xy * uSize; gl_Position = projectionMatrix * c; }
`;
const haloFragment = /* glsl */`
  uniform vec3 uColor;
  uniform float uK;
  uniform float uRays;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float r = length(vUv); if (r > 1.0) discard;
    float a = atan(vUv.y, vUv.x);
    float glow = exp(-r * r * 7.0) * 0.85 + exp(-r * 3.2) * 0.22;
    float rays = uRays * pow(0.5 + 0.5 * cos(a * 9.0 + uTime * 0.12), 14.0) * exp(-r * 2.6) * 0.38;
    float k = (glow + rays) * (1.0 - smoothstep(0.75, 1.0, r)) * uK;
    gl_FragColor = vec4(uColor * k, 0.0);
  }
`;
// Sunbeams: long soft quads turned about their own axis to face you, light only, fading near your eyes.
const beamVertex = /* glsl */`
  attribute vec3 aA;
  attribute vec3 aB;
  attribute vec2 aW;         // width, seed
  varying vec2 vUv;
  varying float vSeed;
  varying vec3 vWorld;
  void main() {
    vec3 p = mix(aA, aB, position.y);
    vec4 vp = viewMatrix * vec4(p, 1.0);
    vec3 axis = (viewMatrix * vec4(aB - aA, 0.0)).xyz;
    vec3 side = normalize(cross(axis, vp.xyz) + vec3(1e-6, 0.0, 0.0));
    vp.xyz += side * position.x * aW.x * mix(0.55, 1.0, position.y);
    vUv = position.xy; vSeed = aW.y; vWorld = p;
    gl_Position = projectionMatrix * vp;
  }
`;
const beamFragment = /* glsl */`
  uniform vec3 uColor;
  uniform float uK;
  uniform float uTime;
  uniform vec3 uEye;
  varying vec2 vUv;
  varying float vSeed;
  varying vec3 vWorld;
  void main() {
    float across = exp(-vUv.x * vUv.x * 3.2) * (1.0 - smoothstep(0.85, 1.0, abs(vUv.x)));
    float along = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
    float shimmer = 0.72 + 0.28 * sin(vUv.y * 9.0 - uTime * 0.5 + vSeed * 6.0) * sin(vUv.x * 2.5 + uTime * 0.37 + vSeed);
    float k = across * along * shimmer * uK * smoothstep(0.3, 0.9, distance(vWorld, uEye));
    gl_FragColor = vec4(uColor * k, 0.0);
  }
`;
// Fog: soft puffs of mist that face you, wider than tall, thinning toward the bottom where they meet the floor or the
// stage (so the surface does not cut them off hard), drifting.
const fogVertex = /* glsl */`
  attribute vec3 aFog;       // seed, how thick, how near to your eyes it may come (1 the room's, less the diorama's)
  varying vec2 vUv;
  varying float vSeed;
  varying float vA;
  void main() {
    vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float w = length(instanceMatrix[0].xyz), h = length(instanceMatrix[1].xyz);
    vec4 vp = viewMatrix * vec4(c, 1.0);
    vp.xy += position.xy * vec2(w, h) * 0.5;
    vUv = position.xy; vSeed = aFog.x;
    vA = aFog.y * smoothstep(0.3 * aFog.z, 0.95 * aFog.z, length(vp.xyz));
    gl_Position = projectionMatrix * vp;
  }
`;
const fogFragment = /* glsl */`
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uK;
  varying vec2 vUv;
  varying float vSeed;
  varying float vA;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
  void main() {
    float r2 = dot(vUv, vUv);
    float edge = exp(-r2 * 2.4) * (1.0 - smoothstep(0.6, 1.0, r2)) * vA * uK;
    if (edge < 0.003) discard;                                // the corners cost nothing (fill rate, on the headset)
    vec2 q = vUv * vec2(1.3, 1.0) + vec2(uTime * 0.04 + vSeed * 7.0, vSeed * 3.0 - uTime * 0.012);
    float n = noise(q * 1.8) * 0.6 + noise(q * 3.9 + 1.7) * 0.4;
    float a = edge * (0.45 + 0.55 * n) * smoothstep(-0.95, -0.15, vUv.y);
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor * a, a * 0.7);
  }
`;
// The bolt: two crossed ribbons along a jagged path, light only.
const boltVertex = /* glsl */`
  attribute vec2 aUv;
  varying vec2 vUv;
  void main() { vUv = aUv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const boltFragment = /* glsl */`
  uniform vec3 uColor;
  uniform float uK;
  varying vec2 vUv;
  void main() {
    float c = 1.0 - abs(vUv.x), core = smoothstep(0.62, 1.0, c);
    float k = (core * 1.7 + c * c * 0.55) * uK * vUv.y;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), core) * k, 0.0);
  }
`;
// The flash: one triangle over the whole view, light only (in the room, as lightning strikes).
const flashVertex = /* glsl */`void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const flashFragment = /* glsl */`
  uniform vec3 uColor;
  uniform float uK;
  void main() { gl_FragColor = vec4(uColor * uK, 0.0); }
`;

// ---------------------------------------------------------------- geometry
function stageGeometry(rings = 30, segs = 112) {                   // rings out from the middle, the top facing up
  const pos = [], idx = [];
  for (let r = 0; r <= rings; r++) { const s = 1 - Math.pow(1 - r / rings, 1.4); for (let k = 0; k <= segs; k++) pos.push(s, k / segs, 0); }
  for (let r = 0; r < rings; r++) for (let k = 0; k < segs; k++) { const a = r * (segs + 1) + k, b = a + segs + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function welded(geo) {                                             // three's icosahedron repeats every corner per face: share them
  const pos = geo.attributes.position, seen = new Map(), out = [], idx = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    let j = seen.get(key); if (j === undefined) { j = out.length / 3; seen.set(key, j); out.push(x, y, z); }
    idx.push(j);
  }
  geo.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.setIndex(idx); return g;
}
function quadGeometry(count) {                                    // x across (-1..1), y along (0..1), instanced
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = count;
  return g;
}

// ---------------------------------------------------------------- a small rng, so a stage always looks the same
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const fract = (x) => x - Math.floor(x);
const smooth = (a, b, x) => ease((x - a) / (b - a));

// ---------------------------------------------------------------- the weather
// link: src/link.js (getJson, available). opts: { preview: { camera }, sound (src/sound.js, for its mute and volume) }.
export function createWeather(scene, rimUniform, link, opts = {}) {
  const W = {
    open: false, isImmersive: false, mode: 'none', grow: 0, growVel: 0, rise: 0, spread: 0, spreadT: 0, clock: 0,
    condition: null, shown: null, manual: null, manualFrom: '', weather: null, fetches: 0, reading: 'none', every: EVERY,
    useHands: false, headOverride: null, live: false, forceNight: null, flashes: [], strikes: 0, toggles: 0,
    on: { sound: null, change: null }, preview: opts.preview || null, readout: { label: '', temp: '', small: '' }, flashMax: 0,
  };
  const time = { value: 0 };
  const rim = { value: new THREE.Color().copy(rimUniform.value) };   // the mood's colour, leaning to the weather's
  const tintGoal = new THREE.Color(1, 1, 1), tintNow = new THREE.Color(1, 1, 1);
  const root = new THREE.Group(); root.name = 'weather'; scene.add(root);
  const sfx = (name, at) => { if (W.on.sound && at) W.on.sound(name, at); };
  const head = { eye: new THREE.Vector3(0, 1.5, 0.5), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) };
  const orbAt = { pos: new THREE.Vector3(), shown: false, radius: 0.085 };
  let room = null;

  // ---- the stage
  const stage = { pos: new THREE.Vector3(), yaw: 0, on: null, floating: false, top: 0, label: null };
  const baseU = { uR: { value: STAGE.drop }, uH: { value: STAGE.drop }, uTime: time, uRain: { value: 0 }, uSwell: { value: 0 },
    uRipple: { value: new THREE.Vector4(0, 0, 99, 0) }, uFinger: { value: [new THREE.Vector3(9, 9, 9), new THREE.Vector3(9, 9, 9)] },
    uRim: rim, uGlow: { value: 0.12 }, uHover: { value: 0 }, uTint: TINT };
  const baseMat = new THREE.ShaderMaterial({ vertexShader: baseVertex, fragmentShader: baseFragment, uniforms: baseU, defines: TINTED });
  const stageGeo = stageGeometry();
  const base = new THREE.Mesh(stageGeo, baseMat); base.frustumCulled = false; base.visible = false; root.add(base);
  const under = new THREE.Mesh(stageGeo, baseMat); under.frustumCulled = false; under.visible = false; root.add(under);   // its underside, when it floats
  // the drop that flies from the orb and back
  const dropU = { uRim: rim, uGlow: { value: 0.25 }, uTint: TINT, uTime: time, uWobble: { value: 0 } };
  const drop = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ vertexShader: dropVertex, fragmentShader: gooFragment, uniforms: dropU, defines: TINTED }));
  drop.visible = false; drop.frustumCulled = false; root.add(drop);

  // ---- clouds
  const NC = COUNTS.clouds;
  const cloudGeo = welded(new THREE.IcosahedronGeometry(1, 12));
  const cloudAttr = new THREE.InstancedBufferAttribute(new Float32Array(NC * 4), 4); cloudAttr.setUsage(THREE.DynamicDrawUsage);
  cloudGeo.setAttribute('aCloud', cloudAttr);
  const shapeAttr = new THREE.InstancedBufferAttribute(new Float32Array(NC * 2).fill(1), 2); shapeAttr.setUsage(THREE.DynamicDrawUsage); cloudGeo.setAttribute('aShape', shapeAttr);
  const cloudU = { uTime: time, uRim: rim, uGlow: { value: 0.1 }, uPale: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(0xd8e0ff) }, uTint: TINT };
  const clouds = new THREE.InstancedMesh(cloudGeo, new THREE.ShaderMaterial({ vertexShader: cloudVertex, fragmentShader: cloudFragment, uniforms: cloudU, defines: TINTED }), NC);
  clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage); clouds.frustumCulled = false; clouds.visible = false; clouds.count = 0; root.add(clouds);
  const R = rng(20261202);
  const cl = Array.from({ length: NC }, (_, i) => ({ seed: R(), alive: 0, lit: 0.35, room: new THREE.Vector3(), roomS: 0.4, phase: R() * 6.28, yaw: R() * 6.28,
    at: new THREE.Vector3(), s: 0 }));
  // the diorama's three clouds, on the stage (x across, y up, z toward you), and their sizes
  const DIO = [[0.018, 0.13, 0.0, 0.058], [-0.07, 0.112, 0.05, 0.04], [0.075, 0.15, -0.05, 0.042]];
  for (let i = 0; i < NC; i++) { cloudAttr.setXYZW(i, cl[i].seed, 0.3, 0.35, 1); }

  // ---- rain, snow, hail, dust, stars, wind
  const ND = COUNTS.drops;
  const dropsGeo = quadGeometry(ND);
  const aRoom = new THREE.InstancedBufferAttribute(new Float32Array(ND * 3), 3), aDisc = new THREE.InstancedBufferAttribute(new Float32Array(ND * 2), 2),
    aSeed = new THREE.InstancedBufferAttribute(new Float32Array(ND * 4), 4);
  for (let i = 0; i < ND; i++) {
    const r = Math.sqrt(R()), a = R() * Math.PI * 2;
    aDisc.setXY(i, Math.cos(a) * r, Math.sin(a) * r); aSeed.setXYZW(i, R(), R(), R(), R());
  }
  dropsGeo.setAttribute('aRoom', aRoom); dropsGeo.setAttribute('aDisc', aDisc); dropsGeo.setAttribute('aSeed', aSeed);
  const dropsU = { uTime: time, uPhase: { value: new THREE.Vector3() }, uSpread: { value: 0 }, uKind: { value: 0 }, uSnow: { value: 0 }, uHail: { value: 0 },
    uRate: { value: 0 }, uDio: { value: 0.08 }, uOpacity: { value: 0 }, uStage: { value: new THREE.Vector4(0, 0, 0, STAGE.rain) }, uSky: { value: STAGE.sky },
    uRoomY: { value: new THREE.Vector3(0, 2.2, 2.5) }, uWave: { value: new THREE.Vector3(0, 0, 3) }, uEye: { value: head.eye }, uWind: { value: new THREE.Vector3() },
    uRain: { value: new THREE.Color(0.72, 0.84, 1.0) }, uFlake: { value: new THREE.Color(0.96, 0.98, 1.0) }, uGlint: { value: new THREE.Color(1, 0.86, 0.55) }, uFlash: { value: 0 },
    uFrom: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uFromN: { value: 0 } };
  const drops = new THREE.Mesh(dropsGeo, new THREE.ShaderMaterial({ vertexShader: dropsVertex, fragmentShader: dropsFragment, uniforms: dropsU,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true }));
  drops.frustumCulled = false; drops.visible = false; drops.renderOrder = 3; root.add(drops);

  // ---- the sun or the moon, and its glow
  const orbU = { uTime: time, uMoon: { value: 0 }, uLight: { value: new THREE.Vector3(1, 0, 0) }, uK: { value: 1 } };
  const sky = new THREE.Mesh(welded(new THREE.IcosahedronGeometry(1, 6)), new THREE.ShaderMaterial({ vertexShader: orbVertex, fragmentShader: orbFragment, uniforms: orbU }));
  sky.frustumCulled = false; sky.visible = false; root.add(sky);
  const haloU = { uAt: { value: new THREE.Vector3() }, uSize: { value: 0.1 }, uBack: { value: 0 }, uColor: { value: new THREE.Color(1, 0.7, 0.3) }, uK: { value: 0 }, uRays: { value: 1 }, uTime: time };
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: haloVertex, fragmentShader: haloFragment, uniforms: haloU,
    transparent: true, depthWrite: false, premultipliedAlpha: true }));
  halo.frustumCulled = false; halo.visible = false; halo.renderOrder = 4; root.add(halo);
  const sun = { k: 0, kind: -1, moon: 0, at: new THREE.Vector3(), r: 0 };

  // ---- sunbeams
  const NB = COUNTS.beams, beamGeo = quadGeometry(NB);
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(NB * 3), 3), aB = new THREE.InstancedBufferAttribute(new Float32Array(NB * 3), 3), aW = new THREE.InstancedBufferAttribute(new Float32Array(NB * 2), 2);
  for (const a of [aA, aB, aW]) a.setUsage(THREE.DynamicDrawUsage);
  beamGeo.setAttribute('aA', aA); beamGeo.setAttribute('aB', aB); beamGeo.setAttribute('aW', aW);
  const beamU = { uColor: { value: new THREE.Color(1, 0.8, 0.45) }, uK: { value: 0 }, uTime: time, uEye: { value: head.eye } };
  const beams = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({ vertexShader: beamVertex, fragmentShader: beamFragment, uniforms: beamU,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true }));
  beams.frustumCulled = false; beams.visible = false; beams.renderOrder = 4; root.add(beams);
  const beamSeed = Array.from({ length: NB }, () => [R() * 2 - 1, R() * 2 - 1, R()]);

  // ---- fog
  const NF = COUNTS.wisps, fogGeo = new THREE.PlaneGeometry(2, 2);
  const aFog = new THREE.InstancedBufferAttribute(new Float32Array(NF * 3), 3); aFog.setUsage(THREE.DynamicDrawUsage); fogGeo.setAttribute('aFog', aFog);
  const fogU = { uColor: { value: new THREE.Color(0.86, 0.9, 0.95) }, uTime: time, uK: { value: 0 } };
  const fog = new THREE.InstancedMesh(fogGeo, new THREE.ShaderMaterial({ vertexShader: fogVertex, fragmentShader: fogFragment, uniforms: fogU,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true }), NF);
  fog.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fog.frustumCulled = false; fog.visible = false; fog.renderOrder = 2; fog.count = NF; root.add(fog);
  const wisps = Array.from({ length: NF }, (_, i) => ({ seed: R(), ang: (i / 10) * Math.PI * 2 + R() * 0.4, r: 0.02 + R() * 0.085, room: new THREE.Vector3(), w: 1.3 + R() * 0.6, h: 0.65 + R() * 0.3, alive: 0 }));
  for (let i = 0; i < NF; i++) aFog.setXYZ(i, wisps[i].seed, 0, 1);

  // ---- lightning
  const NBS = COUNTS.bolt, boltPos = new Float32Array(NBS * 8 * 3), boltUv = new Float32Array(NBS * 8 * 2), boltIdx = [];
  for (let i = 0; i < NBS * 2; i++) { const a = i * 4; boltIdx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPos, 3).setUsage(THREE.DynamicDrawUsage));
  boltGeo.setAttribute('aUv', new THREE.BufferAttribute(boltUv, 2).setUsage(THREE.DynamicDrawUsage)); boltGeo.setIndex(boltIdx); boltGeo.setDrawRange(0, 0);
  const boltU = { uColor: { value: new THREE.Color(0.78, 0.72, 1.0) }, uK: { value: 0 } };
  const bolt = new THREE.Mesh(boltGeo, new THREE.ShaderMaterial({ vertexShader: boltVertex, fragmentShader: boltFragment, uniforms: boltU,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, forceSinglePass: true }));
  bolt.frustumCulled = false; bolt.visible = false; bolt.renderOrder = 5; root.add(bolt);
  const flashGeo = new THREE.BufferGeometry(); flashGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const flashU = { uColor: { value: new THREE.Color(0.82, 0.86, 1.0) }, uK: { value: 0 } };
  const flash = new THREE.Mesh(flashGeo, new THREE.ShaderMaterial({ vertexShader: flashVertex, fragmentShader: flashFragment, uniforms: flashU,
    transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true }));
  flash.frustumCulled = false; flash.visible = false; flash.renderOrder = 1000; root.add(flash);
  const strike = { t: 99, next: 3, from: new THREE.Vector3(), to: new THREE.Vector3(), cloud: -1, room: false };

  // ---- the readout: what it is and how warm, on a small card at the front of the stage
  const RW = 512, RH = 150;
  const card = document.createElement('canvas'); card.width = RW; card.height = RH;
  const cardTex = new THREE.CanvasTexture(card); cardTex.colorSpace = THREE.SRGBColorSpace; cardTex.anisotropy = 4;
  const readout = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.135 * RH / RW), new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, depthWrite: false, opacity: 0 }));
  readout.frustumCulled = false; readout.visible = false; readout.renderOrder = 6; root.add(readout);
  let cardKey = '', hintUntil = 0;

  W.parts = { root, base, under, drop, clouds, drops, sky, halo, beams, fog, bolt, flash, readout, card };
  W.stage = stage;

  // ---------------------------------------------------------------- the weather it shows
  let goal = { ...ZERO }, P = { ...ZERO };
  const night = () => (W.forceNight !== null ? !!W.forceNight : W.weather && typeof W.weather.sunUp === 'boolean' && !W.manual ? !W.weather.sunUp
    : W.manual ? false : (new Date().getHours() < 6 || new Date().getHours() >= 19));
  function shownCondition() {
    if (W.manual) return W.manual;
    if (W.weather) return W.weather.condition;
    return link && link.available ? null : 'partlycloudy';             // not linked here: a demo
  }
  function recipeOf(name) {
    const r = { ...ZERO, ...(RECIPES[name] || RECIPES.cloudy) };
    if (!name) { r.cover = 0.35; r.pale = 0.5; r.tint = 0x9fd8c4; }    // waiting for a reading: one quiet cloud
    if (r.sun && night()) { r.moon = r.sun; r.sun = 0; r.stars = r.cover < 0.6 ? 1 : 0; r.motes = 0; }
    return r;
  }
  function particlesOf(r) {                                          // which kind the shared particles are, and how many
    const pr = r.rain + r.snow + r.hail;
    if (pr > 0.01) return { kind: 0, rate: clamp(Math.max(r.rain, r.snow, r.hail) + 0.25 * Math.min(r.rain, r.snow), 0, 1), snow: r.snow / pr, hail: r.hail / pr, dio: 0.085 };
    if (r.stars > 0.01) return { kind: 2, rate: 0.3 * r.stars, snow: 0, hail: 0, dio: 0.1 };
    if (r.motes > 0.01) return { kind: 1, rate: 0.25 * r.motes, snow: 0, hail: 0, dio: 0.08 };
    if (r.gusts > 0.01) return { kind: 3, rate: 0.08 * r.gusts, snow: 0, hail: 0, dio: 0.14 };
    return { kind: -1, rate: 0, snow: 0, hail: 0, dio: 0.08 };
  }
  const pk = { kind: -1, rate: 0, snow: 0, hail: 0, dio: 0.08, fade: 0 };

  // ---------------------------------------------------------------- reading the real weather
  const F = { at: -1e9, busy: false };
  W.refresh = async () => {
    if (!link || !link.available || F.busy) return null;
    F.busy = true; F.at = W.clock; W.fetches++;
    try {
      const data = await link.getJson('/api/home/overview');
      const w = parseWeather(data);
      if (w) { W.weather = w; W.reading = 'ok'; } else W.reading = data ? 'none' : 'failed';
      return w;
    } catch (e) { W.reading = 'failed'; return null; } finally { F.busy = false; }
  };

  // ---------------------------------------------------------------- where it goes
  const _e = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
  function placeStage() {
    const eye = head.eye; let best = null, bestScore = Infinity;
    if (room && room.known && typeof room.perches === 'function') for (const o of room.perches()) {
      const d = Math.hypot(clamp(eye.x, o.minX, o.maxX) - eye.x, clamp(eye.z, o.minZ, o.maxZ) - eye.z);
      const score = d + (o.label === 'table' ? 0 : 0.5);              // a desk or a table before a bed or a couch
      if (d < STAGE.reach && score < bestScore) { best = o; bestScore = score; }
    }
    if (best) {
      const ix = Math.min(STAGE.radius + 0.02, (best.maxX - best.minX) / 2), iz = Math.min(STAGE.radius + 0.02, (best.maxZ - best.minZ) / 2);
      stage.pos.set(clamp(eye.x, best.minX + ix, best.maxX - ix), best.top, clamp(eye.z, best.minZ + iz, best.maxZ - iz));
      stage.on = best; stage.label = best.label; stage.floating = false;
    } else {
      _f.copy(head.fwd).setY(0); if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1); _f.normalize();
      stage.pos.copy(eye).addScaledVector(_f, STAGE.ahead); stage.pos.y = eye.y - STAGE.chest;
      if (room && room.known && room.outline && !room.inside(stage.pos.x, stage.pos.z, 0.2)) { const s = room.nearestFree(stage.pos.x, stage.pos.z, 0.2); stage.pos.x = s.x; stage.pos.z = s.z; }
      stage.on = null; stage.label = null; stage.floating = true;
    }
    stage.yaw = Math.atan2(eye.x - stage.pos.x, eye.z - stage.pos.z);  // its front toward you
    stage.top = stage.pos.y;
  }
  // a point on the stage (x across, y over its top, z toward the front) in the world
  function onStage(x, y, z, out) {
    const c = Math.cos(stage.yaw), s = Math.sin(stage.yaw);
    return out.set(stage.pos.x + c * x + s * z, stage.top + y, stage.pos.z - s * x + c * z);
  }
  function toStage(p, out) {                                          // and back
    const c = Math.cos(stage.yaw), s = Math.sin(stage.yaw), dx = p.x - stage.pos.x, dz = p.z - stage.pos.z;
    return out.set(c * dx - s * dz, p.y - stage.top, s * dx + c * dz);
  }

  // ---- the room, for the weather that fills it: floor, ceiling, outline, and every column of rain in it
  const RM = { key: '', floor: 0, ceil: 2.5, top: 2.24, outline: null, cx: 0, cz: 0, reach: 3, minX: -3, maxX: 3, minZ: -3, maxZ: 3, far: new THREE.Vector3() };
  function insideRoom(x, z, margin) {
    if (RM.outline) return room.inside(x, z, margin);
    return Math.hypot(x - RM.cx, z - RM.cz) < ROOM.radius - margin;
  }
  function measureRoom() {
    const known = !!(room && room.known);
    const outline = known && Array.isArray(room.outline) && room.outline.length >= 3 ? room.outline : null;
    const key = known ? `${room.stamp}|${outline ? outline.length : 0}|${room.floorY}|${room.ceilingY}` : `free|${head.eye.x.toFixed(1)}|${head.eye.z.toFixed(1)}`;
    if (key === RM.key) return false;
    RM.key = key; RM.outline = outline;
    RM.floor = known ? room.floorY : W.live ? 0 : head.eye.y - 1.6;
    RM.ceil = known && room.ceilingY > RM.floor + 1.0 ? room.ceilingY : RM.floor + ROOM.height;
    RM.top = RM.ceil - ROOM.top;
    if (outline) {
      let a = 0, cx = 0, cz = 0; RM.minX = RM.minZ = 1e9; RM.maxX = RM.maxZ = -1e9;
      for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        const [xi, zi] = outline[i], [xj, zj] = outline[j], k = xj * zi - xi * zj;
        a += k; cx += (xi + xj) * k; cz += (zi + zj) * k;
        RM.minX = Math.min(RM.minX, xi); RM.maxX = Math.max(RM.maxX, xi); RM.minZ = Math.min(RM.minZ, zi); RM.maxZ = Math.max(RM.maxZ, zi);
      }
      if (Math.abs(a) > 1e-6) { RM.cx = cx / (3 * a); RM.cz = cz / (3 * a); } else { RM.cx = (RM.minX + RM.maxX) / 2; RM.cz = (RM.minZ + RM.maxZ) / 2; }
    } else {
      RM.cx = head.eye.x; RM.cz = head.eye.z;
      RM.minX = RM.cx - ROOM.radius; RM.maxX = RM.cx + ROOM.radius; RM.minZ = RM.cz - ROOM.radius; RM.maxZ = RM.cz + ROOM.radius;
    }
    const rr = rng(77 + (outline ? outline.length : 0));
    const pick = (margin, out) => {                                   // a floor point inside the room, this far in from the walls
      for (const m of [margin, margin * 0.5, 0.05]) for (let t = 0; t < 40; t++) {
        const x = RM.minX + rr() * (RM.maxX - RM.minX), z = RM.minZ + rr() * (RM.maxZ - RM.minZ);
        if (insideRoom(x, z, m)) return out.set(x, 0, z);
      }
      return out.set(RM.cx, 0, RM.cz);
    };
    // every column of rain: where it lands (the floor, or the top of what stands there)
    const arr = aRoom.array;
    for (let i = 0; i < ND; i++) {
      pick(ROOM.wall, _p);
      const o = known ? room.obstacleAt(_p.x, _p.z, 0) : null;
      arr[i * 3] = _p.x; arr[i * 3 + 1] = o ? Math.min(o.top, RM.top - 0.25) : RM.floor; arr[i * 3 + 2] = _p.z;
    }
    aRoom.needsUpdate = true;
    // the clouds under the ceiling, spread apart; the fog over the floor
    const placed = [];
    for (let i = 0; i < NC; i++) {
      let best = null, bestD = -1;
      for (let t = 0; t < 14; t++) {
        pick(0.55, _q); let d = 9; for (const q of placed) d = Math.min(d, Math.hypot(q.x - _q.x, q.z - _q.z));
        d = Math.min(d, Math.hypot(_q.x - head.eye.x, _q.z - head.eye.z) - 0.4);   // not right over your head
        if (d > bestD) { bestD = d; best = _q.clone(); }
      }
      placed.push(best); cl[i].roomS = 0.26 + rr() * 0.12;               // 80 cm to 1.2 m across, 25 to 35 cm deep; its top 5 cm under the ceiling or a little lower
      cl[i].room.set(best.x, RM.ceil - 0.05 - 0.64 * cl[i].roomS - rr() * 0.08, best.z);
    }
    for (let i = 0; i < NF; i++) { pick(0.6, _q); wisps[i].room.set(_q.x, RM.floor + wisps[i].h * 0.5 + 0.02 + rr() * 0.1, _q.z); }   // resting on the floor, never through it
    RM.reach = 0.5;                                                   // how far the wave goes: to the farthest corner from the stage
    const pts = outline || [[RM.minX, RM.minZ], [RM.maxX, RM.minZ], [RM.maxX, RM.maxZ], [RM.minX, RM.maxZ]];
    let farD = -1;
    for (const [x, z] of pts) { const d = Math.hypot(x - stage.pos.x, z - stage.pos.z); RM.reach = Math.max(RM.reach, d); const de = Math.hypot(x - head.eye.x, z - head.eye.z); if (de > farD) { farD = de; RM.far.set(x, 0, z); } }
    return true;
  }

  // ---------------------------------------------------------------- the drop: from the orb to the stage, and home
  const fly = { from: new THREE.Vector3(), to: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 0, T: 0.5 };
  W.flight = fly;
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _tan = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
  function launch(from, to, mode) {
    fly.from.copy(from); fly.to.copy(to); fly.t = 0;
    const d = from.distanceTo(to); fly.T = clamp(0.3 + 0.2 * d, MOTION.fly[0], MOTION.fly[1]);
    fly.ctrl.addVectors(from, to).multiplyScalar(0.5); fly.ctrl.y += Math.min(0.3, 0.08 + 0.12 * d);
    W.mode = mode; drop.visible = true; drop.position.copy(from); dropU.uWobble.value = 1;
    if (mode === 'fly') sfx('pluck', from);
  }
  function source(to) {                                               // where the piece of goo comes from
    if (orbAt.shown && orbAt.pos.distanceTo(to) < 4) return _v.subVectors(to, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.85).add(orbAt.pos);
    return _v.copy(head.eye).addScaledVector(head.fwd, 0.25).addScaledVector(head.up, -0.2);
  }
  function landed() { W.mode = 'stage'; W.grow = 0.08; W.growVel = 2.5; drop.visible = false; baseU.uRipple.value.set(0, 0, 0, 1.2); onStage(0, 0, 0, _p); sfx('splat', _p); sfx('spread', _p); }
  function goHome() {
    onStage(0, 0.01, 0, _p); W.grow = 0; W.growVel = 0;
    if (orbAt.shown && orbAt.pos.distanceTo(_p) < 4) launch(_p.clone(), _q.subVectors(_p, orbAt.pos).normalize().multiplyScalar(orbAt.radius * 0.6).add(orbAt.pos).clone(), 'home');
    else { W.mode = 'pop'; fly.t = 0; drop.visible = true; drop.position.copy(_p); }
  }

  // ---------------------------------------------------------------- opening, closing, filling the room
  W.diorama = (on) => {
    on = on === undefined ? true : !!on;
    if (on === W.open && !(on && (W.mode === 'home' || W.mode === 'pop'))) return W.open;
    W.open = on;
    if (on) {
      F.at = -1e9;                                                    // read the weather as it appears
      if (W.mode === 'none' || W.mode === 'pop') {
        placeStage(); onStage(0, 0, 0, _p); const from = source(_p);
        if (from.distanceTo(_p) < 0.05) landed(); else launch(from.clone(), _p.clone(), 'fly');
      } else if (W.mode === 'home') { onStage(0, 0, 0, _p); launch(drop.position.clone(), _p.clone(), 'fly'); }
      hintUntil = W.clock + 14;
    } else {
      W.isImmersive = false;
      if (W.mode === 'fly') launch(drop.position.clone(), fly.from.clone(), 'home');
      else if (W.mode === 'stage') { onStage(0, 0.02, 0, _p); sfx('gather', _p); }
    }
    return W.open;
  };
  W.immersive = (on) => {
    on = on === undefined ? true : !!on;
    if (on && !W.open) W.diorama(true);
    if (on !== W.isImmersive) {
      W.isImmersive = on; W.toggles++; hintUntil = W.clock + 8;
      onStage(0, 0.02, 0, _p); sfx(on ? 'pour' : 'gather', _p);
      baseU.uRipple.value.set(0, 0, 0, 1.4);
    }
    return W.isImmersive;
  };
  W.toggle = () => W.diorama(!W.open);
  // A condition to show instead of the real weather (from Aevren, or a demo); null, 'live' or 'auto' for the real one.
  W.setCondition = (name, from = 'demo') => {
    if (name === null || name === undefined || name === 'live' || name === 'auto' || name === '') { W.manual = null; W.manualFrom = ''; return null; }
    const c = conditionOf(String(name)); if (!c) return false;
    W.manual = c; W.manualFrom = from; return c;
  };
  // { type: 'headset_weather', action: 'diorama' | 'immersive' | 'off', condition? }. true when it was one of ours.
  W.handle = (m) => {
    if (!m || typeof m !== 'object' || m.type !== 'headset_weather') return false;
    const action = typeof m.action === 'string' ? m.action : '';
    if (!['diorama', 'immersive', 'off'].includes(action)) return false;
    if (action === 'off') { W.diorama(false); W.setCondition(null); return true; }
    if (typeof m.condition === 'string' && m.condition.trim()) { if (W.setCondition(m.condition, 'aevren') === false) W.setCondition(null); }
    else W.setCondition(null);
    if (action === 'diorama') { W.diorama(true); W.immersive(false); } else W.immersive(true);
    return true;
  };
  // Put away at once (entering or leaving the headset).
  W.reset = () => {
    W.open = false; W.isImmersive = false; W.mode = 'none'; W.grow = W.growVel = W.rise = W.spread = W.spreadT = 0; W.manual = null; W.manualFrom = '';
    drop.visible = false; RM.key = ''; strike.t = 99; amb.update(0, { on: false, quick: true });
  };
  // Wake the ambience's sound from a tap or a click (it also starts by itself once the page has been touched).
  W.wake = () => amb.wake();

  // ---------------------------------------------------------------- hands: a pinch on the stage fills the room or calls it back
  const pinchWas = [false, false]; let lastPinch = -9, hover = 0;
  function feel(hands, dt) {
    let near = 9, fired = false;
    const ready = W.mode === 'stage' && W.open && W.grow > 0.85;
    for (let i = 0; i < 2; i++) {
      const h = hands[i], f = baseU.uFinger.value[i];
      if (!ready || !h || !h.seen) { pinchWas[i] = !!(h && h.pinch); f.set(9, 9, 9); continue; }
      toStage(h.tip, _q); f.copy(_q);
      const p = toStage(h.pinch ? h.pinchAt : h.tip, _w), rr = Math.hypot(p.x, p.z);
      near = Math.min(near, Math.hypot(Math.max(0, rr - STAGE.radius), Math.max(0, Math.abs(p.y - 0.01) - 0.02)));
      const over = rr < STAGE.radius + 0.04 && p.y > -0.04 && p.y < 0.07;
      if (h.pinch && !pinchWas[i] && over && !h.holdingBug && W.clock - lastPinch > 0.8) { fired = true; lastPinch = W.clock; baseU.uRipple.value.set(p.x, p.z, 0, 1.2); }
      pinchWas[i] = !!h.pinch;
    }
    hover += ((near < 0.15 ? 1 - near / 0.15 : 0) - hover) * (1 - Math.exp(-8 * dt));
    if (fired) { onStage(0, 0.01, 0, _p); sfx('press', _p); W.immersive(!W.isImmersive); }
  }
  // The flat preview: a click on the stage does what a pinch does. true when it took the press.
  W.pointer = (ray, down) => {
    if (!down || W.mode !== 'stage' || !W.open || W.grow < 0.85) return false;
    const top = stage.top + baseU.uH.value * 0.8;
    if (Math.abs(ray.direction.y) < 1e-4) return false;
    const t = (top - ray.origin.y) / ray.direction.y; if (!(t > 0)) return false;
    const x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t;
    if (Math.hypot(x - stage.pos.x, z - stage.pos.z) > STAGE.radius * 1.08) return false;
    toStage(_p.set(x, top, z), _q); baseU.uRipple.value.set(_q.x, _q.z, 0, 1.2);
    sfx('press', _p.set(x, top, z)); W.immersive(!W.isImmersive);
    return true;
  };

  // ---------------------------------------------------------------- lightning
  function jag(from, to, segs, rough, out) {                          // a jagged path, midpoint displacement
    const pts = [from.clone(), to.clone()];
    let n = 1;
    while (n < segs) {
      for (let i = pts.length - 1; i > 0; i--) {
        const a = pts[i - 1], b = pts[i], m = a.clone().add(b).multiplyScalar(0.5), L = a.distanceTo(b);
        m.x += (Math.random() - 0.5) * L * rough; m.y += (Math.random() - 0.5) * L * rough * 0.5; m.z += (Math.random() - 0.5) * L * rough;
        pts.splice(i, 0, m);
      }
      n *= 2;
    }
    for (const p of pts) out.push(p);
    return pts;
  }
  let boltQuads = 0;
  function ribbon(pts, width, bright) {                               // two crossed ribbons along a path
    for (let i = 0; i + 1 < pts.length && boltQuads + 2 <= NBS * 2; i++) {
      const a = pts[i], b = pts[i + 1], k0 = bright * (1 - i / pts.length * 0.5), k1 = bright * (1 - (i + 1) / pts.length * 0.5);
      _tan.subVectors(b, a).normalize();
      const s1 = _e.crossVectors(_tan, _y); if (s1.lengthSq() < 1e-6) s1.set(1, 0, 0); s1.normalize();
      const s2 = _f.crossVectors(_tan, s1).normalize();
      for (const s of [s1, s2]) {
        const q = boltQuads * 4, w = width * (1 - 0.4 * i / pts.length);
        const corners = [[a, -1, k0], [a, 1, k0], [b, -1, k1], [b, 1, k1]];
        corners.forEach(([p, side, k], j) => { boltPos[(q + j) * 3] = p.x + s.x * side * w; boltPos[(q + j) * 3 + 1] = p.y + s.y * side * w; boltPos[(q + j) * 3 + 2] = p.z + s.z * side * w; boltUv[(q + j) * 2] = side; boltUv[(q + j) * 2 + 1] = k; });
        boltQuads++;
      }
    }
  }
  function strikeNow() {
    if (W.flashes.length && W.clock - W.flashes[W.flashes.length - 1] < COMFORT.gap) return false;   // never closer together than this
    const inRoom = W.spread > 0.5;
    const visible = cl.map((c, i) => i).filter((i) => cl[i].s > 0.01);
    if (!visible.length) return false;
    const ci = visible[Math.floor(Math.random() * visible.length)], c = cl[ci];
    boltQuads = 0; const pts = [];
    if (!inRoom) {                                                    // the diorama: from under its cloud down to the stage
      strike.from.copy(c.at).add(_p.set((Math.random() - 0.5) * c.s * 0.8, -c.s * 0.35, (Math.random() - 0.5) * c.s * 0.5));
      const r = Math.sqrt(Math.random()) * STAGE.radius * 0.55, a = Math.random() * Math.PI * 2;
      onStage(Math.cos(a) * r, 0.004, Math.sin(a) * r, strike.to);
      const main = jag(strike.from, strike.to, 16, 0.55, pts); ribbon(main, 0.0028, 1);
      const bi = 4 + Math.floor(Math.random() * 6), end = main[bi].clone().add(_p.set((Math.random() - 0.5) * 0.05, -0.03, (Math.random() - 0.5) * 0.05));
      ribbon(jag(main[bi], end, 4, 0.6, []), 0.0018, 0.6);
    } else {                                                          // the room: most often from cloud to cloud, under the ceiling
      const other = visible.filter((i) => i !== ci);
      if (other.length && Math.random() < 0.7) {
        const d = cl[other[Math.floor(Math.random() * other.length)]];
        strike.from.copy(c.at).add(_p.set(0, -c.s * 0.25, 0)); strike.to.copy(d.at).add(_q.set(0, -d.s * 0.3, 0));
        const main = jag(strike.from, strike.to, 16, 0.45, pts); ribbon(main, 0.02, 1);
      } else {                                                        // down to the floor, well away from you
        strike.from.copy(c.at).add(_p.set(0, -c.s * 0.3, 0));
        let x = c.at.x, z = c.at.z;
        if (Math.hypot(x - head.eye.x, z - head.eye.z) < 1.5) { _q.set(x - head.eye.x, 0, z - head.eye.z); if (_q.lengthSq() < 1e-4) _q.set(1, 0, 0); _q.normalize(); x = head.eye.x + _q.x * 1.5; z = head.eye.z + _q.z * 1.5; }
        if (!insideRoom(x, z, 0.2)) { x = RM.far.x * 0.6 + RM.cx * 0.4; z = RM.far.z * 0.6 + RM.cz * 0.4; }
        strike.to.set(x, RM.floor + 0.01, z);
        const main = jag(strike.from, strike.to, 32, 0.35, pts); ribbon(main, 0.022, 1);
        const bi = 6 + Math.floor(Math.random() * 10);
        ribbon(jag(main[bi], main[bi].clone().add(_p.set((Math.random() - 0.5) * 0.6, -0.4, (Math.random() - 0.5) * 0.6)), 8, 0.5, []), 0.013, 0.55);
      }
    }
    boltGeo.attributes.position.needsUpdate = true; boltGeo.attributes.aUv.needsUpdate = true; boltGeo.setDrawRange(0, boltQuads * 6);
    for (let i = 0; i < NC; i++) cl[i].lit = i === ci ? 1 : 0.3;
    strike.t = 0; strike.cloud = ci; strike.room = inRoom; W.strikes++; W.flashes.push(W.clock); if (W.flashes.length > 40) W.flashes.shift();
    const far = inRoom ? strike.from.distanceTo(head.eye) : 0;
    amb.thunder(_p.copy(strike.from).lerp(strike.to, 0.4), inRoom ? 0.25 + far * 0.25 : 0.12, inRoom ? 1 : 0.35);
    return true;
  }
  // one smooth pulse: up in 50 ms, then only down (a quick fall and a slower afterglow), so it never flickers
  const pulse = (t) => (t < 0 || t > 1.6 ? 0 : Math.min(1, t / 0.05) * (0.62 * Math.exp(-Math.max(0, t - 0.05) / 0.11) + 0.38 * Math.exp(-Math.max(0, t - 0.05) / 0.45)));
  W.pulse = pulse;

  // ---------------------------------------------------------------- the ambience, synthesised (Web Audio)
  const amb = createAmbience(opts.sound || null);
  W.ambience = amb;

  // ---------------------------------------------------------------- every frame. frame: { hands, xr, eye, fwd, up, orbPos, orbShown, orbRadius, room }
  let warm = 2;
  const _pos = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _quat = new THREE.Quaternion();
  const windDir = new THREE.Vector3(1, 0, 0);                         // which way the wind blows, in the world
  W.update = (dt, frame = {}) => {
    dt = Math.min(Math.max(dt || 0, 0), 0.05); W.clock += dt; time.value += dt;
    const hd = W.headOverride || frame;
    if (hd.eye) { head.eye.copy(hd.eye); if (hd.fwd) head.fwd.copy(hd.fwd).normalize(); head.up.copy(hd.up || _y).normalize(); }
    room = frame.room || null;
    orbAt.shown = !!frame.orbShown; if (frame.orbPos) orbAt.pos.copy(frame.orbPos); orbAt.radius = frame.orbRadius || 0.085;
    W.live = !!(frame.xr || W.useHands);

    // ---- what to show; the real weather is read while it shows
    if (W.open && link && link.available && !F.busy && W.clock - F.at >= W.every) W.refresh();
    const want = shownCondition();
    if (want !== W.condition) { W.condition = want; if (W.on.change) W.on.change(want); }
    goal = recipeOf(want);
    const kp = 1 - Math.exp(-1.6 * dt);
    for (const k of Object.keys(ZERO)) P[k] += (goal[k] - P[k]) * kp;
    tintGoal.set(goal.tint); tintNow.lerp(tintGoal, kp);
    rim.value.copy(rimUniform.value).lerp(tintNow, 0.55);

    // ---- the drop in flight
    if (W.mode === 'fly' || W.mode === 'home') {
      fly.t += dt / fly.T;
      const t = Math.min(fly.t, 1), e = t * t * (3 - 2 * t), de = 6 * t * (1 - t);
      _a.copy(fly.from).lerp(fly.ctrl, e); _b.copy(fly.ctrl).lerp(fly.to, e); drop.position.copy(_a).lerp(_b, e);
      _tan.subVectors(_b, _a).multiplyScalar(2 * de / fly.T);
      const speed = _tan.length(), st = Math.min(1, speed / 3.5), r = STAGE.drop * (W.mode === 'home' ? 0.85 : 1);
      if (speed > 1e-4) drop.quaternion.setFromUnitVectors(_y, _tan.normalize());
      drop.scale.set(r * (1 - 0.22 * st), r * (1 + 0.6 * st), r * (1 - 0.22 * st));
      dropU.uWobble.value = Math.max(0, dropU.uWobble.value - dt * 2);
      if (fly.t >= 1) { if (W.mode === 'fly') landed(); else { W.mode = 'none'; drop.visible = false; sfx('drip', fly.to); } }
    } else if (W.mode === 'pop') {
      fly.t += dt / 0.25; drop.scale.setScalar(STAGE.drop * Math.max(0, 1 - fly.t));
      if (fly.t >= 1) { W.mode = 'none'; drop.visible = false; }
    }

    // ---- the stage: it spreads out of the drop, the weather rises out of it, the room fills; closing, the other way round
    if (W.mode === 'stage') {
      const spreadGoal = W.open && W.isImmersive && W.rise > 0.98 ? 1 : 0;
      if (spreadGoal > 0 || W.spreadT > 0) measureRoom();
      W.spreadT = clamp(W.spreadT + (spreadGoal ? 1 : -1) * dt / MOTION.spread, 0, 1);
      W.spread = W.spreadT * W.spreadT * W.spreadT * (W.spreadT * (W.spreadT * 6 - 15) + 10);
      const riseGoal = W.open && W.grow > 0.7 ? 1 : W.spreadT > 0.02 ? 1 : 0;
      W.rise = clamp(W.rise + (riseGoal ? 1 : -1.6) * dt / MOTION.rise, 0, 1);
      const growGoal = W.open || W.rise > 0.02 ? 1 : 0;
      W.growVel += ((growGoal - W.grow) * (growGoal ? 110 : 200) - W.growVel * (growGoal ? 10 : 24)) * dt;
      W.grow = Math.max(0, W.grow + W.growVel * dt);
      if (!growGoal && W.grow < 0.06) goHome();
    }
    const staged = W.mode === 'stage';
    const g = staged ? W.grow : 0;
    baseU.uR.value = STAGE.drop + (STAGE.radius - STAGE.drop) * g; baseU.uH.value = STAGE.drop * 0.9 + (STAGE.thick - STAGE.drop * 0.9) * clamp(g, 0, 1);
    stage.top = stage.pos.y + baseU.uH.value * 0.92;
    base.visible = staged; under.visible = staged && stage.floating;
    if (staged) {
      base.position.copy(stage.pos); base.rotation.set(0, stage.yaw, 0); base.scale.setScalar(1);
      under.position.copy(stage.pos); under.rotation.set(0, stage.yaw, 0); under.scale.set(1, -0.55, 1);
    }
    const rise = ease(W.rise), up = staged ? rise : 0, S = W.spread;
    baseU.uSwell.value = staged ? Math.sin(Math.min(W.rise * 1.6, 1) * Math.PI) * (W.open ? 1 : 0.6) : 0;
    baseU.uRipple.value.z += dt;
    feel(W.live ? frame.hands || [] : [], dt);
    baseU.uHover.value = hover; baseU.uGlow.value = 0.12 + 0.35 * S + 0.1 * (P.bolts * pulse(strike.t));
    baseU.uRain.value = up * (1 - S) * clamp(P.rain * 1.5 + P.hail, 0, 1);

    // ---- clouds: the diorama's on the stage, the room's under the ceiling; each goes over on its own, an arc up
    const wind = 0.15 + P.wind;
    const dioN = Math.min(3, Math.round(goal.cover * 3)), roomN = Math.min(NC, Math.round(goal.cover * NC));
    let topCloud = 0;
    for (let i = 0; i < NC; i++) {
      const c = cl[i], si = ease(S * 1.6 - (i / NC) * 0.6);
      const target = staged ? (i < dioN ? 1 : i < roomN ? si : 0) : 0;
      c.alive += (target - c.alive) * (1 - Math.exp(-(target > c.alive ? 2.2 : 3.2) * dt));
      if (c.alive < 0.004) { c.s = 0; continue; }
      const d = i < 3 ? DIO[i] : [0, 0.14, 0, 0.012];
      const ri = ease(W.rise * 1.25 - (i < 3 ? i * 0.12 : 0));          // up out of the stage, one after another
      const bob = 0.004 * Math.sin(W.clock * 0.8 + c.phase), sway = 0.006 * Math.sin(W.clock * 0.5 * (0.5 + wind) + c.phase) * wind;
      onStage(d[0] + sway, 0.012 + (d[1] - 0.012) * ri + bob, d[2], _a);
      const ds = d[3] * (0.3 + 0.7 * ri);
      _b.copy(c.room);
      const drift = 0.22 * Math.sin(W.clock * (0.05 + 0.08 * wind) + c.phase);
      _b.x += windDir.x * drift; _b.z += windDir.z * drift; _b.y += 0.03 * Math.sin(W.clock * 0.3 + c.phase);
      c.at.copy(_a).lerp(_b, si); c.at.y += Math.sin(si * Math.PI) * 0.35;
      let sc = Math.exp(Math.log(ds) + (Math.log(c.roomS) - Math.log(ds)) * si) * c.alive;
      const toEye = c.at.distanceTo(head.eye);                         // never into your head
      if (si > 0.1) sc *= clamp((toEye - 0.3) / (sc * 1.5 + 0.3), 0.15, 1);
      c.s = sc;
      _quat.setFromAxisAngle(_y, stage.yaw + c.yaw * si + (i === 0 ? 0.3 : i * 1.3) * (1 - si));
      _m.compose(c.at, _quat, _s.setScalar(Math.max(sc, 1e-5)));
      clouds.setMatrixAt(i, _m);
      cloudAttr.setXYZW(i, c.seed, (0.25 + 0.75 * clamp(P.rain + P.snow * 0.5 + P.dark * 0.4, 0, 1)) * (1 - 0.7 * si), c.lit, 0.6 + 0.4 * P.wind);
      shapeAttr.setXY(i, 1 - 0.42 * si, 1 + 0.3 * si);                 // under a ceiling: flatter and wider
      topCloud = i + 1;
    }
    clouds.count = topCloud; clouds.visible = topCloud > 0 && cl.some((c) => c.s > 1e-4);
    clouds.instanceMatrix.needsUpdate = true; cloudAttr.needsUpdate = true; shapeAttr.needsUpdate = true;
    cloudU.uPale.value = P.pale; cloudU.uDark.value = P.dark; cloudU.uGlow.value = 0.1 + 0.25 * P.dark;
    let fromN = 0;                                                    // the diorama's rain falls from under its clouds
    for (let i = 0; i < 3 && fromN < 3; i++) if (i < dioN && cl[i].s > 0.004) { const c = cl[i]; dropsU.uFrom.value[fromN++].set(c.at.x, c.at.y - 0.2 * c.s, c.at.z, 0.9 * c.s); }
    dropsU.uFromN.value = fromN;

    // ---- lightning: one pulse at a time, never closer together than COMFORT.gap
    strike.t += dt;
    const f = pulse(strike.t);
    if (staged && W.open && W.rise > 0.95 && goal.bolts > 0.3) {
      strike.next -= dt;
      if (strike.next <= 0 && (W.flashes.length === 0 || W.clock - W.flashes[W.flashes.length - 1] >= COMFORT.gap)) {
        strikeNow(); strike.next = (4.5 + Math.random() * 5.5) / Math.max(0.35, goal.bolts);
      }
    } else strike.next = Math.max(strike.next, 1.2);
    cloudU.uFlash.value = f * 1.3;
    for (let i = 0; i < NC; i++) if (f < 0.01) cl[i].lit += (0.35 - cl[i].lit) * 0.1;
    boltU.uK.value = f * 1.4; bolt.visible = f > 0.01 && boltQuads > 0;
    flashU.uK.value = f * COMFORT.flash * (strike.room ? 1 : 0) * clamp(S * 1.5 - 0.5, 0, 1);
    flash.visible = flashU.uK.value > 0.002; W.flashMax = Math.max(W.flashMax, flashU.uK.value);

    // ---- rain, snow, hail, dust, stars, wind: one kind at a time, the old one fading before the new comes
    const pg = particlesOf(goal);
    if (pg.kind !== pk.kind) { pk.fade = Math.max(0, pk.fade - dt * 2.2); if (pk.fade === 0) Object.assign(pk, pg, { fade: 0 }); }
    else { pk.fade = Math.min(1, pk.fade + dt * 1.4); pk.rate += (pg.rate - pk.rate) * kp; pk.snow += (pg.snow - pk.snow) * kp; pk.hail += (pg.hail - pk.hail) * kp; pk.dio = pg.dio; }
    const du = dropsU;
    du.uKind.value = Math.max(0, pk.kind); du.uRate.value = pk.rate; du.uSnow.value = pk.snow; du.uHail.value = pk.hail; du.uDio.value = pk.dio;
    du.uOpacity.value = pk.kind < 0 ? 0 : pk.fade * smooth(0.55, 1, W.rise) * (staged ? 1 : 0);
    du.uSpread.value = S;
    du.uPhase.value.x += dt * (5.0 + (2.6 - 5.0) * S); du.uPhase.value.y += dt * (0.85 + (0.4 - 0.85) * S); du.uPhase.value.z += dt * (6.0 + (3.2 - 6.0) * S);
    onStage(0, 0, 0, _p); du.uStage.value.set(_p.x, stage.top, _p.z, STAGE.rain);
    du.uRoomY.value.set(RM.floor, RM.top, RM.ceil); du.uWave.value.set(stage.pos.x, stage.pos.z, Math.max(RM.reach, 0.5));
    windDir.set(Math.cos(stage.yaw + 0.4 + 0.35 * Math.sin(W.clock * 0.05)), 0, -Math.sin(stage.yaw + 0.4 + 0.35 * Math.sin(W.clock * 0.05)));
    const gust = 1 + 0.35 * Math.sin(W.clock * 0.7) * Math.sin(W.clock * 0.23);
    du.uWind.value.set(windDir.x, 0, windDir.z).multiplyScalar((0.04 + 0.16 * P.wind) * gust);
    du.uFlash.value = f * 0.5 * (strike.room ? S : 1);
    du.uRain.value.setRGB(0.7, 0.82, 1.0).lerp(rim.value, 0.3);
    if (pk.kind === 1) du.uGlint.value.setRGB(1, 0.84, 0.55); else if (pk.kind === 2) du.uGlint.value.setRGB(0.9, 0.94, 1.0); else du.uGlint.value.setRGB(0.85, 0.95, 1.0);
    drops.visible = staged && du.uOpacity.value > 0.002;

    // ---- the sun or the moon: one at a time, the other one going first
    const skyGoal = goal.sun > 0.5 ? 0 : goal.moon > 0.5 ? 1 : -1;
    if (skyGoal < 0 || (sun.k > 0.01 && skyGoal !== sun.kind)) sun.k = Math.max(0, sun.k - dt * 1.8);
    else { sun.kind = skyGoal; sun.k = Math.min(1, sun.k + dt * 1.2); }
    sun.moon = sun.kind === 1 ? 1 : 0;
    const sk = staged ? ease(sun.k) * smooth(0.15, 0.85, W.rise) : 0;
    const sS = ease(S * 1.6 - 0.25);
    onStage(-0.05, 0.015 + 0.175 * ease(W.rise * 1.3 - 0.1), -0.055, _a);
    _b.set(RM.far.x, 0, RM.far.z).lerp(_q.set(RM.cx, 0, RM.cz), 0.35); _b.y = RM.ceil - 0.5;
    if (!RM.key) _b.copy(_a);
    sun.at.copy(_a).lerp(_b, sS); sun.at.y += Math.sin(sS * Math.PI) * 0.3;
    sun.r = (sun.moon > 0.5 ? 0.021 : 0.025) * (1 - sS) + (sun.moon > 0.5 ? 0.16 : 0.2) * sS;
    sky.visible = sk > 0.01; halo.visible = sky.visible;
    if (sky.visible) {
      sky.position.copy(sun.at); sky.scale.setScalar(sun.r * (0.4 + 0.6 * sk)); orbU.uMoon.value = sun.moon; orbU.uK.value = 0.35 + 0.65 * sk;
      sky.lookAt(head.eye);                                           // the moon's face toward you, as the real one is toward the earth
      const ph = moonPhase(), e = ph * Math.PI * 2;                     // the real moon: lit from the right while it waxes
      orbU.uLight.value.set(Math.sin(e), 0.15, -Math.cos(e));
      haloU.uAt.value.copy(sun.at); haloU.uSize.value = sun.r * (sun.moon > 0.5 ? 3.6 : 4.6); haloU.uBack.value = sun.r;
      haloU.uColor.value.set(sun.moon > 0.5 ? 0x8fa8ff : 0xffb45a); haloU.uRays.value = sun.moon > 0.5 ? 0 : 1;
      haloU.uK.value = sk * (sun.moon > 0.5 ? 0.45 * (0.35 + 0.65 * Math.sin(ph * Math.PI)) : 0.8);
    }
    // ---- sunbeams from it, with dust in them
    const bk = staged ? sk * (1 - sun.moon) * clamp(goal.motes, 0, 1) * smooth(0.6, 1, W.rise) : 0;
    beams.visible = bk > 0.01; beamU.uK.value = bk * (0.16 + 0.1 * (1 - S)) * (0.6 + 0.4 * S);
    if (beams.visible) {
      for (let i = 0; i < NB; i++) {
        const [u, v, w] = beamSeed[i];
        onStage(u * 0.06 + 0.02, 0.002, v * 0.05 + 0.01, _a);         // the diorama's land on the stage
        _b.set(RM.cx + u * 1.4, RM.floor + 0.02, RM.cz + v * 1.4);    // the room's on the floor, spread out, kept off you
        _q.set(_b.x - head.eye.x, 0, _b.z - head.eye.z);
        if (_q.length() < 0.9) { if (_q.lengthSq() < 1e-4) _q.set(1, 0, 0); _q.normalize(); _b.x = head.eye.x + _q.x * 0.9; _b.z = head.eye.z + _q.z * 0.9; }
        const si = ease(S * 1.5 - i * 0.1);
        _e.copy(_a).lerp(_b, si);
        aA.setXYZ(i, sun.at.x, sun.at.y, sun.at.z); aB.setXYZ(i, _e.x, _e.y, _e.z); aW.setXY(i, (0.012 + 0.008 * w) * (1 - si) + (0.22 + 0.14 * w) * si, w);
      }
      aA.needsUpdate = aB.needsUpdate = aW.needsUpdate = true;
    }

    // ---- fog: wisps on the stage, a layer over the floor
    const fk = staged ? P.fog * smooth(0.3, 1, W.rise) : 0;
    fog.visible = fk > 0.01 || (warm > 0 && staged);
    fogU.uK.value = fk;
    if (fog.visible) {
      for (let i = 0; i < NF; i++) {
        const wv = wisps[i], si = ease(S * 1.5 - (i / NF) * 0.5);
        const target = i < 10 ? 1 : i < 11 ? si : 0; wv.alive += (target - wv.alive) * (1 - Math.exp(-3 * dt));   // ten on the stage; eleven in the room (fill rate)
        const a = wv.ang + W.clock * 0.06 * (i % 2 ? 1 : -1);
        onStage(Math.cos(a) * wv.r, 0.024 + 0.006 * Math.sin(W.clock * 0.4 + i), Math.sin(a) * wv.r, _a);
        _b.copy(wv.room); const drift = 0.2 * Math.sin(W.clock * 0.07 + wv.seed * 9); _b.x += windDir.x * drift; _b.z += windDir.z * drift;
        _pos.copy(_a).lerp(_b, si);
        const w = (0.12 + 0.05 * wv.seed) * (1 - si) + wv.w * si, h = (0.055 + 0.02 * wv.seed) * (1 - si) + wv.h * si;
        _m.makeScale(w * wv.alive + 1e-5, h * wv.alive + 1e-5, 1).setPosition(_pos);
        fog.setMatrixAt(i, _m); aFog.setXYZ(i, wv.seed, (0.42 + 0.3 * wv.seed) * (1 - 0.35 * si) * wv.alive, 0.25 + 0.75 * si);
      }
      fog.instanceMatrix.needsUpdate = true; aFog.needsUpdate = true;
    }

    // ---- the readout
    readout.visible = staged && W.grow > 0.6;
    if (readout.visible) {
      readout.material.opacity = smooth(0.2, 0.9, W.rise) * (W.open ? 1 : 0.6);
      onStage(0, 0.022, STAGE.radius + 0.028, readout.position);
      _q.set(head.eye.x - readout.position.x, 0, head.eye.z - readout.position.z);
      readout.rotation.set(0, Math.atan2(_q.x, _q.z), 0);
      const tilt = Math.atan2(head.eye.y - readout.position.y, Math.max(0.2, _q.length()));
      readout.rotateX(-clamp(tilt, -0.2, 0.9) * 0.85);
      drawCard();
    }

    // ---- the ambience
    amb.update(dt, { on: staged && W.open && W.rise > 0.2, spread: S, P, stage: _p.copy(stage.pos).setY(stage.top + 0.1), RM, eye: head.eye, fwd: head.fwd, up: head.up });

    // ---- the first two frames draw every part once, out of sight and empty, so their shaders are ready before they are wanted
    if (warm > 0) {
      warm--;
      for (const o of [base, clouds, drops, sky, halo, beams, fog, bolt, flash, readout]) if (!o.visible) {
        o.visible = true;
        if (o === base || o === sky) { o.position.set(0, -50, 0); o.scale.setScalar(1e-4); }
      }
      if (clouds.count === 0) { clouds.count = 1; _m.makeScale(1e-5, 1e-5, 1e-5).setPosition(0, -50, 0); clouds.setMatrixAt(0, _m); clouds.instanceMatrix.needsUpdate = true; }
    }
    return W;
  };

  // ---------------------------------------------------------------- the readout card
  function details() {
    const press = W.live ? 'pinch' : 'click';
    if (W.clock < hintUntil && W.mode === 'stage') return W.isImmersive ? `${press} the stage to bring it back` : `${press} the stage to fill the room`;
    if (W.manual) return W.manualFrom === 'aevren' ? 'shown by Aevren' : 'a demo, not the real weather';
    if (!link || !link.available) return 'a demo (not linked here)';
    if (!W.weather) return W.reading === 'none' ? 'no weather in Aevren\'s home overview' : W.reading === 'failed' ? 'could not read the weather' : 'reading the weather…';
    const w = W.weather, bits = [];
    if (w.humidity !== null) bits.push(`${Math.round(w.humidity)}% humidity`);
    if (w.wind !== null) bits.push(`wind ${Math.round(w.wind)}${w.windUnit ? ' ' + w.windUnit : ''}`);
    return bits.join(' · ') || 'outside now';
  }
  function drawCard() {
    const c = W.condition, label = c ? LABELS[c] : 'Weather', temp = W.manual ? '' : temperatureText(W.weather), small = details();
    const key = [label, temp, small, Math.round(rim.value.r * 8), Math.round(rim.value.g * 8), Math.round(rim.value.b * 8)].join('|');   // the colour coarsely: not every frame of a fade
    if (key === cardKey) return; cardKey = key; W.readout = { label, temp, small };
    const g = card.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, RW, RH);
    g.fillStyle = 'rgba(4, 12, 9, 0.8)'; g.beginPath(); g.roundRect(4, 4, RW - 8, RH - 8, 34); g.fill();
    g.lineWidth = 3; g.strokeStyle = `rgba(${Math.round(rim.value.r * 255)}, ${Math.round(rim.value.g * 255)}, ${Math.round(rim.value.b * 255)}, 0.6)`; g.stroke();
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    let size = 54; g.font = `600 ${size}px system-ui, sans-serif`;
    const tw = temp ? (g.font = `700 ${size}px system-ui, sans-serif`, g.measureText(temp).width + 22) : 0;
    g.font = `600 ${size}px system-ui, sans-serif`;
    while (g.measureText(label).width + tw > RW - 70 && size > 30) { size -= 3; g.font = `600 ${size}px system-ui, sans-serif`; }
    g.fillStyle = '#e6fff4'; g.fillText(label, 34, 78);
    if (temp) { const x = 34 + g.measureText(label).width + 22; g.font = `700 ${size}px system-ui, sans-serif`; g.fillStyle = `#${rim.value.clone().lerp(new THREE.Color(1, 1, 1), 0.35).getHexString()}`; g.fillText(temp, x, 78); }
    g.font = '400 27px system-ui, sans-serif'; g.fillStyle = 'rgba(200, 235, 220, 0.78)';
    let s = small; while (g.measureText(s).width > RW - 68 && s.length > 4) s = s.slice(0, -2);
    g.fillText(s === small ? s : s + '…', 36, 120);
    cardTex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- for checks
  // Where one of the shared particles is now (the same sums as its vertex shader): { shown, kind, x, y, z, near }.
  W.sample = (i) => {
    const du = dropsU, sd = aSeed.array, rm = aRoom.array, dc = aDisc.array;
    const sx = sd[i * 4], sy = sd[i * 4 + 1], sz = sd[i * 4 + 2], rank = sd[i * 4 + 3];
    const share = du.uRate.value * (du.uDio.value + (1 - du.uDio.value) * du.uSpread.value);
    if (rank >= share || du.uOpacity.value < 0.002 || !drops.visible) return { shown: false };
    const st = du.uStage.value, rx = rm[i * 3], ry = rm[i * 3 + 1], rz = rm[i * 3 + 2], wv = du.uWave.value;
    const s = ease(du.uSpread.value * 1.7 - clamp(Math.hypot(rx - wv.x, rz - wv.y) / wv.z, 0, 1) * 0.7), big = 0.14 + 0.86 * s;
    const dB = [st.x + dc[i * 2] * st.w, st.y, st.z + dc[i * 2 + 1] * st.w], B = [dB[0] + (rx - dB[0]) * s, dB[1] + (ry - dB[1]) * s, dB[2] + (rz - dB[2]) * s];
    const top = st.y + du.uSky.value + (du.uRoomY.value.y - st.y - du.uSky.value) * s + Math.sin(s * Math.PI) * 0.3, T = time.value, kind = du.uKind.value;
    let p, k = 'rain';
    if (kind < 0.5) {
      let tp = top;                                                   // where its fall starts
      if (du.uFromN.value > 0.5) {                                    // in the diorama it falls from under one of the clouds
        const j = Math.floor(fract(sy * 13.7 + sz * 5.3) * du.uFromN.value), c = du.uFrom.value[j < 0.5 ? 0 : j < 1.5 ? 1 : 2];
        let ax = c.x + dc[i * 2] * c.w, az = c.z + dc[i * 2 + 1] * c.w; const rx0 = ax - st.x, rz0 = az - st.z, L0 = Math.hypot(rx0, rz0);
        if (L0 > st.w) { ax = st.x + rx0 * st.w / L0; az = st.z + rz0 * st.w / L0; }
        B[0] = ax + (rx - ax) * s; B[1] = st.y + (ry - st.y) * s; B[2] = az + (rz - az) * s;
        tp = c.y + (du.uRoomY.value.y - c.y) * s + Math.sin(s * Math.PI) * 0.3;
      }
      const kk = fract(sx * 7.31 + sy * 3.7), snow = kk < du.uSnow.value, hail = !snow && kk > 1 - du.uHail.value;
      const cyc = snow ? du.uPhase.value.y : hail ? du.uPhase.value.z : du.uPhase.value.x;
      const t = fract(sx + cyc * (0.8 + 0.4 * sy)), end = snow ? 0.95 : 0.86, f = Math.min(t / end, 1), H = Math.max(tp - B[1], 0.02);
      let ox = -du.uWind.value.x * (snow ? 1.6 : hail ? 0.6 : 1) * (1 - f) * H, oz = -du.uWind.value.z * (snow ? 1.6 : hail ? 0.6 : 1) * (1 - f) * H;
      const L = Math.hypot(ox, oz), cap = 0.3 * big; if (L > cap) { ox *= cap / L; oz *= cap / L; }
      if (snow) { ox += Math.sin(T * 0.9 + sx * 40) * 0.05 * big * (1 - f); oz += Math.cos(T * 0.7 + sy * 30) * 0.05 * big * (1 - f); }
      p = [B[0] + ox, tp + (B[1] - tp) * f, B[2] + oz];
      k = snow ? 'snow' : hail ? 'hail' : t > end ? 'splash' : 'rain';
      const size = 0.32 + 0.68 * s, sp = (t - end) / (1 - end);
      if (k === 'splash') p = B;
      else if (snow && t > end) p[1] += 0.0068 * size * (0.7 + 0.6 * sz);                 // a flake resting
      else if (hail && t > end) p = [B[0], B[1] + 0.003 * size + 0.16 * big * sp * (1 - sp), B[2]];   // a hailstone bouncing
    } else if (kind < 1.5) {
      const hy = fract(sx * 3.31 + 0.13), q = 0.12 * big;
      p = [B[0] + Math.sin(T * 0.13 + sx * 50) * q, B[1] + 0.08 * big + (top - 0.12 * big - B[1] - 0.08 * big) * hy + 0.5 * Math.sin(T * 0.09 + sy * 40) * q, B[2] + Math.cos(T * 0.11 + sz * 60) * q];
      k = 'dust';
    } else if (kind < 2.5) {
      const dy = st.y + du.uSky.value * (1.2 + 0.7 * sz), ryy = du.uRoomY.value.z - 0.05 - 0.35 * sz;
      p = [dB[0] + (rx - dB[0]) * s, dy + (ryy - dy) * s + Math.sin(s * Math.PI) * 0.3, dB[2] + (rz - dB[2]) * s];
      k = 'star';
    } else {
      const hy = fract(sx * 5.17 + 0.3), t = fract(sx + du.uPhase.value.x * 0.3 * (0.7 + 0.6 * sy)), wl = Math.hypot(du.uWind.value.x, du.uWind.value.z) || 1;
      p = [B[0] + du.uWind.value.x / wl * (t - 0.5) * 0.6 * big, B[1] + 0.15 * big + (top - 0.1 * big - B[1] - 0.15 * big) * hy + Math.sin(t * 6.2832 + sy * 9) * 0.03 * big, B[2] + du.uWind.value.z / wl * (t - 0.5) * 0.6 * big];
      k = 'wind';
    }
    const d = Math.hypot(p[0] - head.eye.x, p[1] - head.eye.y, p[2] - head.eye.z);
    return { shown: true, kind: k, x: p[0], y: p[1], z: p[2], near: smooth(0.07 + (COMFORT.near - 0.07) * s, 0.16 + (COMFORT.clear - 0.16) * s, d), s };
  };
  W.state = () => ({
    mode: W.mode, open: W.open, immersive: W.isImmersive, grow: +W.grow.toFixed(3), rise: +W.rise.toFixed(3), spread: +W.spread.toFixed(3),
    condition: W.condition, manual: W.manual, reading: W.reading, fetches: W.fetches, kind: pk.kind, rate: +pk.rate.toFixed(3), snow: +pk.snow.toFixed(3),
    hail: +pk.hail.toFixed(3), particles: +dropsU.uOpacity.value.toFixed(3), clouds: cl.filter((c) => c.s > 1e-3).length, sun: sky.visible && sun.moon < 0.5 ? +sun.k.toFixed(2) : 0,
    moon: sky.visible && sun.moon > 0.5 ? +sun.k.toFixed(2) : 0, fog: +fogU.uK.value.toFixed(3), beams: +beamU.uK.value.toFixed(3), strikes: W.strikes,
    stage: { x: +stage.pos.x.toFixed(3), y: +stage.pos.y.toFixed(3), z: +stage.pos.z.toFixed(3), top: +stage.top.toFixed(4), on: stage.label, floating: stage.floating, radius: +baseU.uR.value.toFixed(4) },
    room: { floor: RM.floor, ceil: RM.ceil, top: RM.top, outline: !!RM.outline, cx: RM.cx, cz: RM.cz },
  });
  W.cloudsNow = () => cl.map((c, i) => ({ i, s: c.s, x: c.at.x, y: c.at.y, z: c.at.z })).filter((c) => c.s > 1e-3);
  W.wispsNow = () => wisps.map((w, i) => { fog.getMatrixAt(i, _m); _pos.setFromMatrixPosition(_m); _s.setFromMatrixScale(_m); return { i, x: _pos.x, y: _pos.y, z: _pos.z, w: _s.x, h: _s.y, alive: w.alive }; }).filter((w) => w.alive > 0.05);
  W.sunNow = () => ({ shown: sky.visible, moon: sun.moon > 0.5, x: sun.at.x, y: sun.at.y, z: sun.at.z, r: sun.r, k: sun.k });
  W.draws = () => [clouds, drops, sky, halo, beams, fog, bolt, flash].filter((o) => o.visible).map((o) => (o === clouds ? 'clouds' : o === drops ? 'particles' : o === sky ? 'sun' : o === halo ? 'halo' : o === beams ? 'beams' : o === fog ? 'fog' : o === bolt ? 'bolt' : 'flash'));
  W.strikeNow = () => { if (W.mode !== 'stage') return false; return strikeNow(); };
  return W;
}

// ---------------------------------------------------------------- the ambience: rain, wind, crickets and thunder, made here
// Its own small Web Audio graph (nothing is loaded): looping noise through filters, placed in the room (equal-power
// panners: cheap). Around the stage, quietly, while the diorama shows; spread round the room while the weather fills
// it. It follows the orb's mute and volume (sound.muted, sound.volume) and is suspended while silent.
function createAmbience(sound) {
  const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  const A = { ctx: null, goal: 0, playing: false, starts: 0, stops: 0, thunders: 0, levels: { rain: 0, rumble: 0, wind: 0, crickets: 0 }, offAt: 0 };
  let G = null;
  function noise(ctx, seconds, brown) {
    const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w * 0.45; }
    const x = Math.floor(ctx.sampleRate * 0.05);                      // the seam of the loop, crossfaded
    for (let i = 0; i < x; i++) { const k = i / x; d[n - x + i] = d[n - x + i] * (1 - k) + d[i] * k; }
    return b;
  }
  function build() {
    if (G || !AC) return G;
    let ctx; try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { return null; }
    const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const meter = ctx.createAnalyser(); meter.fftSize = 1024; master.connect(meter);
    const white = noise(ctx, 2.7, false), brown = noise(ctx, 3.9, true);
    const spots = [0, 1, 2, 3].map(() => { const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 0.7; p.rolloffFactor = 0.7; p.maxDistance = 30; p.connect(master); return p; });
    const loop = (buf, offset, rate) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, offset % buf.duration); return s; };
    const filter = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    const gain = () => { const g = ctx.createGain(); g.gain.value = 0; return g; };
    const chain = (src, nodes, to) => { let n = src; for (const x of nodes) { n.connect(x); n = x; } n.connect(to); };
    const rain = spots.map((spot, i) => { const g = gain(); chain(loop(white, i * 0.61, 1 - i * 0.03), [filter('highpass', 900), filter('lowpass', 6500), g], spot); return g; });
    const rumble = [0, 2].map((k, i) => { const g = gain(); chain(loop(brown, i * 1.3, 1), [filter('lowpass', 380), g], spots[k]); return g; });
    const wind = [1, 3].map((k, i) => { const g = gain(), bp = filter('bandpass', 500, 0.8); chain(loop(brown, 0.5 + i * 1.7, 1), [bp, g], spots[k]); return { g, bp }; });
    const crick = [0, 3].map((k, i) => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 4300 + i * 260; const g = gain(); o.connect(g); g.connect(spots[k]); o.start(); return { o, g, next: 0 }; });
    G = { ctx, master, meter, spots, brown, white, rain, rumble, wind, crick, data: new Float32Array(1024), gustAt: 0,
      was: { rain: -1, rumble: -1, spots: spots.map(() => [1e9, 1e9, 1e9]) } };
    A.ctx = ctx;
    return G;
  }
  A.wake = () => { if (!build()) return false; if (G.ctx.state !== 'running' && A.goal > 0) G.ctx.resume().catch(() => {}); return true; };
  const set = (param, v, t, tau) => { try { param.setTargetAtTime(v, t, tau); } catch (e) { param.value = v; } };
  const place = (p, x, y, z, t) => { if (p.positionX) { set(p.positionX, x, t, 0.1); set(p.positionY, y, t, 0.1); set(p.positionZ, z, t, 0.1); } else p.setPosition(x, y, z); };
  const _c = { x: 0, y: 0, z: 0 };
  // s: { on, spread, P (the weather now), stage (where it sounds from), RM (the room), eye, fwd, up, quick }
  A.update = (dt, s) => {
    const muted = !!(sound && sound.muted), vol = sound && Number.isFinite(sound.volume) ? sound.volume : 0.8;
    const want = s.on && !muted ? vol : 0;
    if (want > 0 && !G) build();
    if (!G) { A.goal = want; A.playing = false; return; }
    const ctx = G.ctx, t = ctx.currentTime;
    if (want !== A.goal) {
      if (want > 0 && A.goal === 0) A.starts++; else if (want === 0 && A.goal > 0) { A.stops++; A.offAt = t; }
      A.goal = want; set(G.master.gain, want, t, s.quick ? 0.03 : want > 0 ? 0.5 : 0.3);
    }
    if (want > 0 && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (want === 0 && ctx.state === 'running' && t - A.offAt > (s.quick ? 0.15 : 1.6)) { ctx.suspend().catch(() => {}); }
    A.playing = ctx.state === 'running' && want > 0;
    if (!s.on && !A.playing) return;
    const P = s.P || {}, S = s.spread || 0, room = 0.3 + 0.7 * S;
    const L = A.levels;
    L.rain = room * clamp((P.rain || 0) * 0.9 + (P.hail || 0) * 0.7 + (P.snow || 0) * 0.05, 0, 1);
    L.rumble = room * clamp((P.rain || 0) * 0.5 + (P.bolts || 0) * 0.25, 0, 1);
    L.wind = room * clamp(0.05 + (P.wind || 0) * 0.45 + (P.snow || 0) * 0.15 + (P.fog || 0) * 0.08, 0, 1);
    L.crickets = room * clamp((P.stars || 0) * 0.5, 0, 1);
    if (Math.abs(L.rain - G.was.rain) > 0.004) { G.was.rain = L.rain; for (const g of G.rain) set(g.gain, L.rain * 0.5, t, 0.6); }
    if (Math.abs(L.rumble - G.was.rumble) > 0.004) { G.was.rumble = L.rumble; for (const g of G.rumble) set(g.gain, L.rumble * 0.55, t, 0.8); }
    if (t > G.gustAt) {                                               // the wind swells and moves
      G.gustAt = t + 1.5 + Math.random() * 2.5;
      for (const w of G.wind) { set(w.g.gain, L.wind * (0.45 + 0.55 * Math.random()), t, 0.9); set(w.bp.frequency, 260 + 700 * Math.random() * (0.5 + 0.5 * (P.wind || 0)), t, 1.2); }
    }
    for (const c of G.crick) {                                        // crickets on a clear night, chirping in threes
      if (L.crickets < 0.01) { set(c.g.gain, 0, t, 0.05); continue; }
      if (t > c.next - 0.1) {
        const at = Math.max(t + 0.05, c.next), k = L.crickets * 0.05;
        for (let j = 0; j < 3; j++) { const a = at + j * 0.07; c.g.gain.setValueAtTime(0, a); c.g.gain.linearRampToValueAtTime(k, a + 0.012); c.g.gain.linearRampToValueAtTime(0, a + 0.045); }
        c.next = at + 0.9 + Math.random() * 1.6;
      }
    }
    // where it sounds from: round the stage in the diorama, the corners of the room under the ceiling when it fills the room
    const RM = s.RM, st = s.stage;
    G.spots.forEach((p, i) => {
      const ax = i & 1 ? 1 : -1, az = i & 2 ? 1 : -1;
      const dx = st.x + ax * 0.12, dy = st.y, dz = st.z + az * 0.12;
      const rx = RM ? RM.cx + (ax > 0 ? RM.maxX - RM.cx : RM.minX - RM.cx) * 0.7 : dx, rz = RM ? RM.cz + (az > 0 ? RM.maxZ - RM.cz : RM.minZ - RM.cz) * 0.7 : dz, ry = RM ? RM.ceil - 0.4 : dy;
      _c.x = dx + (rx - dx) * S; _c.y = dy + (ry - dy) * S; _c.z = dz + (rz - dz) * S;
      const w = G.was.spots[i];
      if (Math.abs(w[0] - _c.x) + Math.abs(w[1] - _c.y) + Math.abs(w[2] - _c.z) > 0.01) { w[0] = _c.x; w[1] = _c.y; w[2] = _c.z; place(p, _c.x, _c.y, _c.z, t); }
    });
    const l = ctx.listener, e = s.eye, f = s.fwd, u = s.up;
    if (e && f) {
      try {
        if (l.positionX) { l.positionX.value = e.x; l.positionY.value = e.y; l.positionZ.value = e.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z; }
        else { l.setPosition(e.x, e.y, e.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
      } catch (err) { /* a non-finite value: keep the last good one */ }
    }
  };
  // Thunder: a low rumble that rolls, from where the lightning was, after the light (sound is slower).
  A.thunder = (at, delay, k) => {
    if (!G || A.goal <= 0 || G.ctx.state !== 'running') return false;
    const ctx = G.ctx, t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = G.brown; src.playbackRate.value = 0.55 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 150 + Math.random() * 90;
    const g = ctx.createGain(); g.gain.value = 0;
    const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloffFactor = 0.5;
    if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; } else p.setPosition(at.x, at.y, at.z);
    src.connect(lp); lp.connect(g); g.connect(p); p.connect(G.master);
    const peak = 0.9 * k;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.06); g.gain.setTargetAtTime(peak * 0.35, t0 + 0.1, 0.35);
    g.gain.setTargetAtTime(peak * 0.6, t0 + 0.7, 0.15); g.gain.setTargetAtTime(0, t0 + 1.0, 0.9);
    src.start(t0, Math.random() * 2); src.stop(t0 + 5.5);
    src.addEventListener('ended', () => { try { g.disconnect(); p.disconnect(); lp.disconnect(); } catch (e) { /* gone */ } });
    A.thunders++;
    return true;
  };
  // For checks: what it is doing, and how loud it is (RMS of what it puts out).
  A.stats = () => {
    let rms = 0;
    if (G) { G.meter.getFloatTimeDomainData(G.data); let sum = 0; for (const v of G.data) sum += v * v; rms = Math.sqrt(sum / G.data.length); }
    return { built: !!G, state: G ? G.ctx.state : 'none', goal: A.goal, gain: G ? +G.master.gain.value.toFixed(4) : 0, playing: A.playing, starts: A.starts, stops: A.stops,
      thunders: A.thunders, levels: { ...A.levels }, rms: +rms.toFixed(5) };
  };
  return A;
}
