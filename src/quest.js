// The headset as a place in Aevren's colony (build 7, with the Core's pluck1 change).
// While mixed reality runs, the page says every 15 s that the headset is here, so creatures can be held in it.
// The owner plucks a creature out of a real screen (it really leaves that screen) and lets it go in the room or puts
// it into a screen. Display and play only: the Core moves where a creature is drawn and nothing else.
// post(path, body, keepalive) is the link's narrow same-origin poster; it carries the sign-in, this file never sees it.

const EVERY_S = 15;
// Which body a real screen belongs to. The room setup only says "screen", so size decides until the owner names
// one: the TVs are the big ones, the Pi's monitor is a desk monitor, the laptop's screen is the small one.
export function bodyOfScreen(screen) {
  if (!screen) return null;
  if (screen.body) return screen.body;                    // named by the owner (or by a later build's device map)
  const w = screen.w || 0;
  return w >= 0.75 ? 'tv' : w >= 0.45 ? 'pi' : 'msi';
}

export function createQuest(post) {
  const Q = { here: false, held: new Set(), last: null, error: '' };
  let timer = null;
  const send = async (events, keepalive) => {
    try { return await post('/api/culture/events', { surface: 'quest', events }, keepalive); }
    catch (e) { Q.error = String(e && e.message || e).slice(0, 80); return null; }
  };
  const first = (r) => (r && Array.isArray(r.moves) ? r.moves[0] : null);
  // presence: call start() when the immersive session begins and stop() when it ends
  Q.start = () => { if (timer) return; Q.here = true; send([]); timer = setInterval(() => send([]), EVERY_S * 1000); };
  Q.stop = () => {
    if (timer) { clearInterval(timer); timer = null; }
    if (Q.here) send([{ kind: 'leave' }], true);           // everyone it held goes home
    Q.here = false; Q.held.clear();
  };
  // the hooks hive.onPluck / hive.onRelease call
  Q.pluck = async ({ screen, u, v, uid }) => {
    const from = bodyOfScreen(screen); if (!Q.here || !from) return null;
    const ev = { kind: 'pluck', from, u: clamp01(u), v: clamp01(v) }; if (uid) ev.uid = uid;
    const m = first(await send([ev])); Q.last = m;
    if (m && m.ok && m.creature) { Q.held.add(m.creature.uid); return m.creature; }
    return null;                                           // refused (empty screen, full hands): the page shows a local one
  };
  Q.release = async ({ screen, uid }) => {
    if (!Q.here || !uid || !Q.held.has(uid)) return null;
    const to = screen ? bodyOfScreen(screen) : 'quest';
    const m = first(await send([{ kind: 'release', uid, to }])); Q.last = m;
    if (m && m.ok && to !== 'quest') Q.held.delete(uid);
    return m;
  };
  return Q;
}
const clamp01 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : undefined);
