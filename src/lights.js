// What the room's lights are doing, as Aevren's Core reports them (GET /api/home/overview through the link, read-only).
// Asked every 15 seconds, and only while it is wanted (linked, and the wrist display open); a failed read changes
// nothing. From it: the lights for the wrist (allow-listed first, so the ones Aevren may switch), and the tint the
// fluid's highlights take on: the brightness-weighted colour of the lights that are on, mixed only a little into
// white. White again when the room is unknown, dark, or the link is gone.
import * as THREE from '../vendor/three.module.js';

const EVERY = 15, MAX = 9, MIX = 0.35;
const WARM_WHITE = [255, 209, 163];                       // a light that is on but reports no colour

export function createLights(link) {
  const S = { lights: [], known: false, stamp: 0, tint: new THREE.Color(1, 1, 1), goal: new THREE.Color(1, 1, 1), at: -1e9, busy: false, clock: 0 };
  function read(data) {
    if (!data || data.connection_state !== 'ready' || !Array.isArray(data.entities)) return false;
    const all = [];
    for (const e of data.entities) {
      if (!e || e.domain !== 'light' || typeof e.entity_id !== 'string') continue;
      const rgb = Array.isArray(e.rgb_color) && e.rgb_color.length === 3 && e.rgb_color.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) ? e.rgb_color.slice() : null;
      const pct = Number.isFinite(e.brightness) ? Math.max(0, Math.min(100, e.brightness)) : null;
      all.push({ id: e.entity_id, name: String(e.name || e.entity_id).slice(0, 60), on: e.state === 'on', reachable: e.state === 'on' || e.state === 'off',
                 rgb, pct, allowed: e.allowed === true });
    }
    const allowed = all.filter((l) => l.allowed), room = allowed.length ? allowed : all;   // Aevren's lights are the room's
    S.lights = room.slice(0, MAX);
    // the tint: every one of them that is on, weighted by how bright it is
    let r = 0, g = 0, b = 0, w = 0;
    for (const l of room) {
      if (!l.on) continue;
      const k = (l.pct ?? 100) / 100, c = l.rgb || WARM_WHITE;
      r += c[0] * k; g += c[1] * k; b += c[2] * k; w += k;
    }
    if (w > 0.05) {
      const top = Math.max(r, g, b, 1e-6);
      S.goal.setRGB(1 + (r / top - 1) * MIX, 1 + (g / top - 1) * MIX, 1 + (b / top - 1) * MIX);
    } else S.goal.setRGB(1, 1, 1);
    S.known = true; S.stamp++;
    return true;
  }
  S.read = read;                                            // for checks: the same parsing as a real answer
  S.poll = async () => {
    if (S.busy || !link.available) return false;
    S.busy = true; S.at = S.clock;
    try { return read(await link.getJson('/api/home/overview')); } finally { S.busy = false; }
  };
  // wanted: linked and the display open. dt in seconds.
  S.update = (dt, wanted) => {
    S.clock += dt;
    if (wanted && S.clock - S.at > EVERY) S.poll();
    if (!link.connected) S.goal.setRGB(1, 1, 1);            // nothing to go on: plain white highlights
    S.tint.lerp(S.goal, 1 - Math.exp(-1.2 * dt));
    return S;
  };
  S.soon = () => { S.at = Math.min(S.at, S.clock - EVERY + 1.5); };   // read again in a moment (after a switch)
  return S;
}
