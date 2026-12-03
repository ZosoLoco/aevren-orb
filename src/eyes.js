// The headset camera test (build 9). The owner keeps the camera in a sensitive tier, so the camera is asked for only
// when he presses for it (CAMERA on the menu's LIFE page, held; "camera test" on the flat page), and only to find out
// whether this page can get the headset's frames at all. It counts frames for about eight seconds, notes their size
// and rate and whether they kept coming while mixed reality was running, then turns the camera off: every track is
// stopped, on every path, errors included. No frame is drawn into the scene, put on a canvas, sent or saved: the
// video element that receives them is never added to the page, and only the count and the timing are kept.
// The answer goes in a status window (src/windows.js) and a caption note.
export const SECONDS = 8;                 // how long frames are counted
export const PROMPT_WAIT = 25;            // how long the browser's camera prompt may take (s)
export const STALL = 1.0;                 // no frame for this long while mixed reality runs: the frames stopped (s)
const ID = 'camera-test', TITLE = 'Camera test';

const failure = (name, message) => { const e = new Error(message || name); e.name = name; return e; };
function plainly(e) {                     // what went wrong, in plain words
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError') return 'The camera was not allowed for this page.';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'No camera was found.';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'The camera is busy, or it could not start.';
  if (n === 'PromptTimeout') return `No answer from the camera prompt in ${PROMPT_WAIT} s. It may not show inside mixed reality: try the camera test on the flat page first.`;
  if (n === 'NoFrames') return 'The camera opened but sent no frames.';
  if (n === 'NotSupportedError' || n === 'SecurityError' || n === 'TypeError') return 'This page cannot ask for a camera here.';
  return `The camera test failed${e && e.message ? `: ${String(e.message).slice(0, 120)}` : '.'}`;
}
// A promise for the stream, or a timeout. A stream that turns up after the timeout is stopped at once.
function inTime(promise, ms) {
  return new Promise((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => { over = true; reject(failure('PromptTimeout')); }, ms);
    promise.then((stream) => { if (over) { stream.getTracks().forEach((t) => t.stop()); return; } over = true; clearTimeout(timer); resolve(stream); },
      (e) => { if (over) return; over = true; clearTimeout(timer); reject(e); });
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// opts: { windows (src/windows.js), caption (src/cards.js), presenting () => is an immersive session running }
export function createEyes({ windows = null, caption = null, presenting = () => false, seconds = SECONDS } = {}) {
  const E = { running: false, last: null, runs: 0, stream: null, presenting, seconds, tracks: [] };
  const show = (tone, body, items) => { if (windows) windows.open({ type: 'headset_window', action: 'open', id: ID, title: TITLE, kind: 'status', tone, body, items, place: 'front', size: 'small' }); };
  const say = (text) => { if (caption) caption.say('note', text, 9); };

  // Run the test once. Resolves to the result: { ok, error, frames, seconds, fps, width, height, xr: { ran, seconds,
  // frames, gap, kept }, stopped, summary }. A second press while it runs does nothing.
  E.test = async () => {
    if (E.running) return { ok: false, busy: true, summary: 'The camera test is already running.' };
    E.running = true; E.runs++;
    const r = { ok: false, error: '', frames: 0, seconds: 0, fps: 0, width: 0, height: 0, label: '', backup: 0,
                xr: { ran: false, seconds: 0, frames: 0, gap: 0, kept: false }, stopped: false, summary: '' };
    show('busy', 'Opening the headset camera…', [{ title: 'Only a test', detail: `It counts frames for ${E.seconds} s, then turns the camera off. Nothing is drawn, sent or saved.` }]);
    let stream = null, video = null, call = 0, tick = 0;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw failure('NotSupportedError');
      stream = await inTime(navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }), PROMPT_WAIT * 1000);
      E.stream = stream; E.tracks = stream.getTracks();
      const track = stream.getVideoTracks()[0]; if (!track) throw failure('NotFoundError');
      const set = track.getSettings ? track.getSettings() : {};
      r.label = String(track.label || '').slice(0, 80); r.width = set.width || 0; r.height = set.height || 0;
      video = document.createElement('video');                // never added to the page: nothing is drawn
      video.muted = true; video.playsInline = true; video.srcObject = stream;
      await video.play();
      // ---- count the frames as they come, and watch the clock alongside (mixed reality on or off, frames per the player)
      const t0 = performance.now(), end = t0 + E.seconds * 1000;
      let first = null, last = null, lastXR = null, xrFrom = null, shown = t0, ticked = t0;
      const xrGap = (t) => { if (xrFrom === null) return; r.xr.gap = Math.max(r.xr.gap, t - Math.max(lastXR ?? xrFrom, xrFrom)); };
      const onFrame = (now, meta) => {
        const t = performance.now(); r.frames++;
        if (meta && meta.width) { r.width = meta.width; r.height = meta.height; }
        if (first === null) first = t; last = t;
        if (E.presenting()) { xrGap(t); r.xr.frames++; lastXR = t; }
        call = video.requestVideoFrameCallback(onFrame);
      };
      if ('requestVideoFrameCallback' in video) call = video.requestVideoFrameCallback(onFrame);
      tick = setInterval(() => {
        const t = performance.now(), inXR = E.presenting();
        if (inXR && xrFrom === null) { xrFrom = t; lastXR = null; }
        if (inXR) { r.xr.seconds += (t - (xrFrom > ticked ? xrFrom : ticked)) / 1000; xrGap(t); }
        else if (xrFrom !== null) { xrGap(t); xrFrom = null; }
        if (video.getVideoPlaybackQuality) r.backup = video.getVideoPlaybackQuality().totalVideoFrames;
        ticked = t;
        if (t - shown > 2000) { shown = t; show('busy', `Counting frames… ${r.frames} so far.`, [{ title: 'Only a test', detail: 'The camera turns off when it is done. Nothing is drawn, sent or saved.' }]); }
      }, 100);
      while (performance.now() < end) await wait(50);
      if (xrFrom !== null) xrGap(performance.now());
      if (!('requestVideoFrameCallback' in video)) r.frames = r.backup;   // an older browser: the player's own count
      if (!r.width && video.videoWidth) { r.width = video.videoWidth; r.height = video.videoHeight; }
      r.seconds = first !== null && last > first ? (last - first) / 1000 : 0;
      r.fps = r.seconds > 0 ? (r.frames - 1) / r.seconds : 0;
      r.xr.ran = r.xr.seconds >= 0.5;
      r.xr.kept = r.xr.ran && r.xr.frames > 0 && r.xr.gap / 1000 < STALL;
      if (!r.frames) throw failure('NoFrames');
      if (r.xr.ran && !r.xr.kept) r.error = r.xr.frames ? `Frames stopped while mixed reality was running (after ${r.xr.frames} there).` : 'No frames came while mixed reality was running.';
      r.ok = !r.error;
    } catch (e) {
      r.error = plainly(e); r.errorName = e && e.name;
    } finally {
      clearInterval(tick);
      if (video) { try { if (call && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(call); video.pause(); video.srcObject = null; } catch (e) { /* gone */ } }
      const tracks = stream ? stream.getTracks() : [];
      tracks.forEach((t) => t.stop());                            // the camera is off
      r.stopped = tracks.every((t) => t.readyState === 'ended');
      E.stream = null; E.running = false;
    }
    report(r); E.last = r;
    return r;
  };

  function report(r) {
    const size = r.width && r.height ? `${r.width} × ${r.height}` : 'not known';
    const rate = r.fps ? `${r.fps.toFixed(1)} frames a second` : 'none';
    const xr = !r.xr.ran ? 'not running during the test' : r.xr.kept ? `frames kept coming (${r.xr.frames} in ${r.xr.seconds.toFixed(1)} s)`
      : r.xr.frames ? `frames stopped (longest gap ${(r.xr.gap / 1000).toFixed(1)} s)` : 'no frames came';
    const off = r.stopped ? 'turned off (every track stopped)' : 'not opened';
    if (r.ok) {
      r.summary = `${r.fps.toFixed(1)} fps at ${size}` + (r.xr.ran ? ', and in mixed reality too.' : '.');
      show('ok', `Frames kept coming: ${r.frames} in ${r.seconds.toFixed(1)} s.`,
        [{ title: 'Size', detail: size }, { title: 'Rate', detail: rate }, { title: 'Mixed reality', detail: xr }, { title: 'Camera', detail: off }]);
      say(`Camera test: ${rate} at ${size}${r.xr.ran ? ', in mixed reality too' : ''}. The camera is off again.`);
    } else {
      r.summary = r.error;
      const items = r.frames ? [{ title: 'Size', detail: size }, { title: 'Rate', detail: rate }, { title: 'Mixed reality', detail: xr }] : [];
      items.push({ title: 'Camera', detail: r.stopped && r.frames ? 'turned off (every track stopped)' : r.stopped ? 'off' : 'still on?' });
      show('warn', r.error, items);
      say(`Camera test: ${r.error}${r.stopped ? '' : ' The camera may still be on.'}`);
    }
  }
  return E;
}
