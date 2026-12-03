// The link to Aevren. It only exists when this page is served from Aevren's own address and this browser has been
// paired with it: it uses the sign-in the browser already holds and Aevren's own chat socket, so every rule the
// phone follows applies here as well (the same remote checks, the same approval gate, local speech only).
// Nothing is listened to until you ask: the microphone opens after a deliberate press, for one thing you say,
// and closes when you stop speaking.
const TOKEN_KEYS = ['aevren-phone-token'];          // set by Aevren's pairing page
const SESSION_KEY = 'local-agent-dashboard-token';  // the local dashboard's own sign-in (on the Pi or the laptop)

export function createLink(on = {}) {
  const L = { available: false, connected: false, phase: 'off', agent: 'Aevren', level: 0, mic: 'unknown', error: '', pending: [], speech: null };   // speech: { at, duration } while a reply plays
  let token = null;
  try { for (const k of TOKEN_KEYS) token = token || localStorage.getItem(k); token = token || sessionStorage.getItem(SESSION_KEY); } catch (e) { /* storage closed */ }
  const here = location.pathname.startsWith('/static/orb/');
  L.available = !!token && here;
  L.reason = L.available ? '' : !here ? 'This copy is not served by Aevren.' : 'This browser is not paired with Aevren yet.';
  const emit = (name, ...args) => { try { on[name] && on[name](...args); } catch (e) { console.error('link handler', name, e); } };
  const phase = (p) => { if (L.phase !== p) { L.phase = p; emit('phase', p); } };

  let ws = null, retry = 0, pingTimer = null, turnTimer = null, armTimer = null, closed = false;
  const send = (data) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(data)); return true; } return false; };

  // ---------------- sound out: Aevren's voice, coming from where the orb is
  let out = null, panner = null, analyser = null, playing = null, meter = null;
  function audio() {
    if (out) return out;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    out = new AC(); analyser = out.createAnalyser(); analyser.fftSize = 512; meter = new Float32Array(analyser.fftSize);
    panner = out.createPanner(); panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse'; panner.refDistance = 0.6; panner.rolloffFactor = 0.9; panner.maxDistance = 12;
    analyser.connect(panner); panner.connect(out.destination);
    return out;
  }
  // Call from a tap or a click, so the browser lets sound start later without one.
  L.wake = () => { const a = audio(); if (a && a.state !== 'running') a.resume().catch(() => {}); };
  // Where the orb is and where your head is, so the voice comes from the right place.
  L.place = (orb, eye, forward) => {
    if (!out || !panner) return;
    const t = out.currentTime, l = out.listener;
    if (panner.positionX) { panner.positionX.setTargetAtTime(orb.x, t, 0.05); panner.positionY.setTargetAtTime(orb.y, t, 0.05); panner.positionZ.setTargetAtTime(orb.z, t, 0.05); }
    else panner.setPosition(orb.x, orb.y, orb.z);
    if (l.positionX) {
      l.positionX.setTargetAtTime(eye.x, t, 0.05); l.positionY.setTargetAtTime(eye.y, t, 0.05); l.positionZ.setTargetAtTime(eye.z, t, 0.05);
      l.forwardX.setTargetAtTime(forward.x, t, 0.05); l.forwardY.setTargetAtTime(forward.y, t, 0.05); l.forwardZ.setTargetAtTime(forward.z, t, 0.05);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(eye.x, eye.y, eye.z); l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0); }
  };
  // How loud Aevren's voice is right now, 0..1 (call once a frame).
  L.sample = () => {
    if (!playing || !analyser) { L.level = Math.max(0, L.level - 0.08); return L.level; }
    analyser.getFloatTimeDomainData(meter); let sum = 0; for (let i = 0; i < meter.length; i += 2) sum += meter[i] * meter[i];
    L.level += (Math.min(1, Math.sqrt(sum / (meter.length / 2)) * 4.5) - L.level) * 0.5; return L.level;
  };
  function hush() { L.speech = null; if (playing) { try { playing.onended = null; playing.stop(); } catch (e) { /* already stopped */ } playing = null; } }
  async function play(message) {
    const a = audio();
    if (!a || !['wav', 'mp3'].includes(message.format) || typeof message.audio_base64 !== 'string' || message.audio_base64.length > 12 * 1024 * 1024) { phase('idle'); return; }
    try {
      if (a.state !== 'running') await a.resume();
      const bytes = Uint8Array.from(atob(message.audio_base64), (c) => c.charCodeAt(0));
      const buffer = await a.decodeAudioData(bytes.buffer);
      if (L.phase !== 'thinking' && L.phase !== 'speaking') return;               // it was cancelled while decoding
      hush(); const node = a.createBufferSource(); node.buffer = buffer; node.connect(analyser);
      node.onended = () => { if (playing === node) { playing = null; L.speech = null; phase('idle'); } };
      playing = node; L.speech = { at: performance.now() / 1000, duration: buffer.duration }; phase('speaking'); node.start();
    } catch (e) { emit('note', 'The reply could not be played here. It is in the card.'); phase('idle'); }
  }

  // ---------------- sound in: one thing you say, after a deliberate press
  let stream = null, ctx = null, source = null, worker = null, sink = null, chunks = [], count = 0, voiced = false, silence = 0, floor = Infinity, started = 0, capturing = false;
  function stopCapture() {
    capturing = false; clearTimeout(armTimer);
    if (worker) { worker.port.onmessage = null; try { worker.disconnect(); } catch (e) { /* gone */ } }
    try { source && source.disconnect(); sink && sink.disconnect(); } catch (e) { /* gone */ }
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (ctx) ctx.close().catch(() => {});
    stream = ctx = source = worker = sink = null;
  }
  function wav(parts, rate) {
    const length = parts.reduce((s, c) => s + c.length, 0), data = new ArrayBuffer(44 + length * 2), view = new DataView(data);
    const label = (o, t) => [...t].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    label(0, 'RIFF'); view.setUint32(4, 36 + length * 2, true); label(8, 'WAVE'); label(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    label(36, 'data'); view.setUint32(40, length * 2, true);
    let o = 44; for (const part of parts) for (const s of part) { const v = Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0; view.setInt16(o, v < 0 ? v * 32768 : v * 32767, true); o += 2; }
    return new Uint8Array(data);
  }
  async function capture() {
    if (capturing || L.phase !== 'arming') return; capturing = true; clearTimeout(armTimer);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false });
      L.mic = 'granted';
      if (L.phase !== 'arming') { stopCapture(); return; }
      ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.audioWorklet.addModule('/static/voice-capture-worklet.js'); await ctx.resume();
      if (L.phase !== 'arming') { stopCapture(); return; }
      source = ctx.createMediaStreamSource(stream); worker = new AudioWorkletNode(ctx, 'nova-voice-capture'); sink = ctx.createGain(); sink.gain.value = 0;
      chunks = []; count = 0; voiced = false; silence = 0; floor = Infinity; started = performance.now();
      const rate = ctx.sampleRate;
      worker.port.onmessage = (event) => {
        if (L.phase !== 'listening' || !event.data || !event.data.samples) return;
        const samples = new Float32Array(event.data.samples); chunks.push(samples); count += samples.length;
        let sum = 0; for (const s of samples) sum += s * s; const rms = Math.sqrt(sum / Math.max(1, samples.length));
        L.level = Math.min(1, rms * 5);
        // Follow the room's own noise so a fan does not keep the microphone open, as the dashboard's voice does.
        if (rms < floor) floor = Math.min(0.03, rms); else if (!voiced) floor = Math.min(0.03, floor + (rms - floor) * 0.05);
        const speechOn = Math.max(0.012, floor * 2), speechOff = Math.max(0.012, floor * 1.5);
        if (rms > speechOn) { voiced = true; silence = 0; } else if (rms <= speechOff) silence += samples.length / rate;
        const seconds = count / rate;
        if (voiced && silence > 1.0) L.finish();                                   // you stopped speaking
        else if (!voiced && seconds > 7) { L.cancel(); emit('note', 'I did not hear anything.'); }
        else if (seconds > 19) L.finish();
      };
      source.connect(worker); worker.connect(sink); sink.connect(ctx.destination);
      phase('listening');
    } catch (e) {
      L.mic = e && e.name === 'NotAllowedError' ? 'denied' : L.mic;
      L.cancel(); emit('note', e && e.name === 'NotAllowedError' ? 'The microphone is not allowed for this page yet. Leave the room view and tap Turn on voice.' : 'The microphone could not be opened.');
    }
  }
  // Ask the browser for the microphone once, from a tap on the flat page, so nothing has to ask later inside the room.
  L.prime = async () => {
    L.wake();
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false }); s.getTracks().forEach((t) => t.stop()); L.mic = 'granted'; }
    catch (e) { L.mic = e && e.name === 'NotAllowedError' ? 'denied' : 'unavailable'; }
    return L.mic;
  };
  // Start one spoken turn. Aevren's Core has to agree to listen before the microphone opens.
  L.talk = () => {
    if (!L.connected || L.phase !== 'idle') return false;
    L.wake(); hush(); phase('arming');
    if (!send({ type: 'voice_speaker', enabled: true }) || !send({ type: 'voice_start', explicit_consent: true })) { phase('idle'); return false; }
    armTimer = setTimeout(() => { if (L.phase === 'arming') { L.cancel(); emit('note', 'Aevren did not start listening.'); } }, 9000);
    return true;
  };
  // Stop listening and send what was said.
  L.finish = () => {
    if (L.phase !== 'listening') return;
    const parts = chunks, rate = ctx ? ctx.sampleRate : 16000, any = voiced; chunks = []; stopCapture();
    if (!parts.length || !any) { send({ type: 'voice_cancel' }); phase('idle'); emit('note', 'I did not hear anything.'); return; }
    const bytes = wav(parts, rate); let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    if (!send({ type: 'voice_audio', audio_base64: btoa(binary), sample_rate: rate, format: 'wav' })) { phase('idle'); emit('note', 'The link to Aevren dropped.'); return; }
    phase('thinking');
    clearTimeout(turnTimer); turnTimer = setTimeout(() => { if (L.phase === 'thinking') { phase('idle'); emit('note', 'Aevren has not answered. It may still be working.'); } }, 180000);
  };
  // Drop the turn: nothing is sent.
  L.cancel = () => { stopCapture(); hush(); clearTimeout(turnTimer); if (L.phase === 'arming' || L.phase === 'listening') send({ type: 'voice_cancel' }); if (L.connected) phase('idle'); };
  // Stop Aevren speaking.
  L.hush = () => { hush(); if (L.phase === 'speaking') phase('idle'); };
  // Typed words instead of spoken ones.
  L.say = (text) => { if (!L.connected || L.phase !== 'idle' || !String(text).trim()) return false; if (!send({ type: 'chat_message', content: String(text).trim() })) return false; phase('thinking'); return true; };
  // Answer a tool request. approved must be true or false; nothing is remembered for next time.
  L.decide = (id, approved) => send({ type: 'approval_response', approval_id: id, approved: approved === true, remember: false });

  function handle(m) {
    switch (m.type) {
      case 'connected':
        L.connected = true; retry = 0; L.agent = m.agent_name || 'Aevren'; phase('idle');
        L.pending = Array.isArray(m.pending_approvals) ? m.pending_approvals : [];
        for (const p of L.pending) emit('ask', p);
        emit('link', true); break;
      case 'voice_status':
        if (m.status && m.status.state === 'listening' && L.phase === 'arming') capture();
        else if (m.status && m.status.state === 'error' && (L.phase === 'arming' || L.phase === 'listening')) { L.cancel(); emit('note', m.status.error_message || 'Voice needs attention on Aevren.'); }
        break;
      case 'voice_transcription': emit('heard', String(m.content || '')); break;
      case 'agent_thinking': if (L.phase !== 'speaking') phase('thinking'); break;
      case 'chat_reply': clearTimeout(turnTimer); emit('reply', String(m.content || ''), m); if (L.phase === 'thinking') { /* speech follows for a spoken turn */ setTimeout(() => { if (L.phase === 'thinking' && !playing) phase('idle'); }, 25000); } break;
      case 'chat_control': emit('note', String(m.content || '')); break;
      case 'voice_audio_reply': play(m); break;
      case 'voice_turn_complete': if (L.phase !== 'speaking') phase('idle'); break;
      case 'voice_stopped': case 'voice_wake_idle': L.cancel(); break;
      case 'voice_error': case 'chat_error':
        stopCapture(); clearTimeout(turnTimer); if (L.connected) phase('idle');
        emit('note', m.code === 'agent_busy' ? 'Aevren is busy with something else.' : String(m.error || 'That did not work.')); break;
      case 'approval_required': L.pending.push(m); emit('ask', m); break;
      case 'approval_resolved': L.pending = L.pending.filter((p) => p.approval_id !== m.approval_id); emit('answered', m); break;
      case 'approval_error': emit('note', String(m.error || 'That approval was not accepted.')); break;
      case 'headset_window': case 'headset_sculpt': case 'headset_globe': case 'headset_weather': emit('headset', m); break;   // builds 9 and 10: Aevren's windows, sculptures, globe and weather (display only)
      default: break;
    }
  }
  function open() {
    if (!L.available || closed) return;
    phase('connecting');
    const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws/chat', token);
    ws = socket;
    socket.onmessage = (event) => { if (ws !== socket) return; let m; try { m = JSON.parse(event.data); } catch (e) { return; } if (m && typeof m === 'object') handle(m); };
    socket.onopen = () => { clearInterval(pingTimer); pingTimer = setInterval(() => send({ type: 'ping' }), 25000); };
    socket.onclose = () => {
      if (ws !== socket) return;
      ws = null; clearInterval(pingTimer); stopCapture(); hush(); const was = L.connected; L.connected = false; phase('off');
      if (was) emit('link', false);
      if (!closed) setTimeout(open, Math.min(30000, 3000 * 2 ** Math.min(retry++, 4)));     // it comes back on its own, unhurried
    };
  }
  // The colony as Aevren's Core has it right now (null: unchanged since last asked, or not reachable).
  let etag = null;
  L.colony = async () => {
    if (!L.available) return null;
    try {
      const response = await fetch('/api/culture', { cache: 'no-store', headers: { 'X-Local-Agent-Dashboard-Token': token, ...(etag ? { 'If-None-Match': etag } : {}) } });
      if (response.status !== 200) return null;
      etag = response.headers.get('ETag'); const world = await response.json();
      return Array.isArray(world.microbes) ? world.microbes : null;
    } catch (e) { return null; }
  };
  // ---------------- the room (build 7): read and set only through Aevren's own routes, with this browser's sign-in.
  // Nothing else can be asked for: two paths may be read (build 10: God's Eye), two kinds of request sent, each checked here first.
  const READS = new Set(['/api/home/overview', '/api/gods-eye']);          // build 10: God's Eye, read-only
  L.getJson = async (path) => {
    if (!L.available || !READS.has(path)) return null;
    try {
      const response = await fetch(path, { cache: 'no-store', headers: { 'X-Local-Agent-Dashboard-Token': token } });
      return response.status === 200 ? await response.json() : null;
    } catch (e) { return null; }
  };
  // The PC's God's Eye View (build 10, with the Core's headset2; owner's decision 2026-12-02: view only): one JPEG frame
  // per read from this one path, with this browser's sign-in. { ok, status, blob, retryAfter (s), reason }; never throws.
  const IMAGES = new Set(['/api/gods-eye/view.jpg']);
  L.getImage = async (path) => {
    const none = { ok: false, status: 0, blob: null, retryAfter: 0, reason: '' };
    if (!L.available || !IMAGES.has(path)) return none;
    try {
      const response = await fetch(path, { cache: 'no-store', headers: { 'X-Local-Agent-Dashboard-Token': token } });
      const retryAfter = Math.min(30, Math.max(0, parseFloat(response.headers.get('Retry-After')) || 0));
      if (response.status === 200 && /^image\/jpeg\b/.test(response.headers.get('Content-Type') || '')) return { ok: true, status: 200, blob: await response.blob(), retryAfter, reason: '' };
      let reason = ''; try { const d = await response.json(); reason = d && typeof d.detail === 'string' ? d.detail.slice(0, 160) : ''; } catch (e) { /* no body */ }
      return { ok: false, status: response.status, blob: null, retryAfter, reason };
    } catch (e) { return none; }
  };
  async function post(path, body) {                                  // { ok, status, data, detail }; never throws
    try {
      const response = await fetch(path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Local-Agent-Dashboard-Token': token }, body: JSON.stringify(body) });
      let data = null; try { data = await response.json(); } catch (e) { /* no body */ }
      return { ok: response.ok, status: response.status, data, detail: data && typeof data.detail === 'string' ? data.detail : '' };
    } catch (e) { return { ok: false, status: 0, data: null, detail: '' }; }
  }
  // One of Aevren's fixed room choices, by position in the same list the glasses use: 0 back to normal, 1 to 4 the
  // calm, focused, alert and playful scenes, 5 to 10 off, dim, half, bright, warm and warm 100% for the allow-listed lights.
  // The colony (build 7, with the Core's pluck1): the headset reports in and moves a creature by hand. Only this one
  // path, only with this browser's sign-in; keepalive lets the last "leave" go out while the page is closing.
  L.postCulture = async (body, keepalive) => {
    if (!L.available || !body || typeof body !== 'object') return null;
    try {
      const response = await fetch('/api/culture/events', { method: 'POST', cache: 'no-store', keepalive: !!keepalive,
        headers: { 'Content-Type': 'application/json', 'X-Local-Agent-Dashboard-Token': token }, body: JSON.stringify(body) });
      return response.ok ? await response.json() : null;
    } catch (e) { return null; }
  };
  L.scene = (n) => (L.available && Number.isInteger(n) && n >= 0 && n <= 10 ? post('/api/glasses/scene', { n }) : Promise.resolve(null));
  // One allow-listed light on or off. It goes through Aevren's approval gate like its own light tools, so the
  // question comes back over the chat socket and is answered on the wrist.
  L.lamp = (entityId, on) => (L.available && /^light\.[a-z0-9_]{1,128}$/.test(String(entityId)) && typeof on === 'boolean'
    ? post(`/api/home/lights/${entityId}/action`, { action: on ? 'on' : 'off' }) : Promise.resolve(null));
  L.close = () => { closed = true; stopCapture(); hush(); clearInterval(pingTimer); if (ws) ws.close(); };
  if (L.available) open();
  return L;
}
