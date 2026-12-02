"use strict";
// Aevren colony (2026-11-15, owner go "next update": insectoid creatures with jobs, "a little ecosystem").
// The Core still owns the one world and its evolution (src/local_agent/culture.py). This file only decides how a
// creature LOOKS and what it is SHOWN doing on this screen:
//   phenotype()  the Core's genes (traits, size, glow, look) turned into an insect body: segments, leg pairs, plates
//   drawBug()    a body in Aevren's own three materials (pass 3): black glossy ferrofluid, chrome armour, green goop.
//                A strict alternating gait, snapped turns, a servo settle when it stops. No face, no eyes. The job is
//                told by the silhouette and by what the creature is made of.
//   job()        what it is doing, from real signals only (approvals waiting, the Core working, music playing, the
//                link, a shell to clear). No signal, no job: it idles and says so.
//   behave()     where that job takes it on this screen
// HARD RULE: creatures are messengers and passengers, never actors. This file makes no network request of any kind,
// calls no approval, home-control, scene or robot route, and nothing done to a creature changes anything but the
// drawing. Tapping a sentry can only bring the page's own approval card into view (the owner still decides there).
(() => {
  const TAU = Math.PI * 2, CASTES = Object.freeze(["courier", "sentry", "cleaner", "grazer", "sleeper"]);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const INK = "#020503";
  const NAME_AFTER_S = 6 * 3600;                       // a creature earns a name once it has lived this long
  const SNAP = TAU / 16;                               // headings click to sixteenths of a turn
  const KINDS = Object.freeze(["microbe", "bug", "chimera"]);
  // Kinds of life: the older microbes, the insectoid bugs beside them, and the rare chimera bred from both. An older
  // record with no kind is a microbe on an odd uid and a bug on an even one (the same rule as culture.py).
  const kindOf = (m) => (m && KINDS.includes(m.kind) ? m.kind : (((m && m.uid) | 0) % 2 === 0 ? "bug" : "microbe"));
  // A chimera's body-plan genes (culture.py MIX_BITS), each one a part taken from the microbe side of the family.
  const MIX = Object.freeze({membrane: 1, nucleus: 2, cilia: 4, flagellum: 8, horn: 16, spores: 32});
  const casteOf = (m) => (m && CASTES.includes(m.caste) ? m.caste : CASTES[((((m && m.uid) | 0) - 1) % 5 + 5) % 5]);

  // ---- silhouettes: what each job starts from (everything else is inherited and mutated by the Core) ----
  // Told apart at a glance, small: couriers long and low with many legs; sentries wide with one heavy front plate;
  // cleaners tiny with jaws; grazers one broad dome; sleepers heavy with the legs tucked.
  const BASE = Object.freeze({
    courier: {segments: 5, legPairs: 5, len: 3.0, wide: 0.42, speed: 1.6, armor: 0, antennae: 1.6, scale: 1},
    sentry: {segments: 2, legPairs: 3, len: 1.45, wide: 1.2, speed: 0.7, armor: 2, antennae: 0.3, scale: 1.15},
    cleaner: {segments: 3, legPairs: 3, len: 1.3, wide: 0.62, speed: 1.25, armor: 0, antennae: 0.8, scale: 0.62},
    grazer: {segments: 3, legPairs: 4, len: 1.7, wide: 1.08, speed: 0.85, armor: 1, antennae: 0.9, scale: 1.05},
    sleeper: {segments: 4, legPairs: 2, len: 1.75, wide: 1.0, speed: 0.5, armor: 1, antennae: 0.3, scale: 1.1},
  });
  const PLATES = Object.freeze({dither: "scaled", ascii: "ridged", pixel: "blocky", scan: "banded"});
  const STYLE_HUE = Object.freeze({dither: 0, ascii: 8, pixel: 16, scan: 24});
  const JOB_WORDS = Object.freeze({courier: "courier", sentry: "sentry", cleaner: "cleaner", grazer: "grazer", sleeper: "sleeper"});
  const SHAPE_WORDS = Object.freeze({courier: "long, low and many-legged", sentry: "wide, with a heavy front plate", cleaner: "tiny, with jaws",
    grazer: "broad and domed", sleeper: "heavy, legs tucked"});
  function phenotype(m) {
    const caste = casteOf(m), b = BASE[caste], tr = (m && m.traits) || {}, lv = (k) => clamp(tr[k] | 0, 0, 3), size = clamp(m.size | 0, 0, 2), glow = clamp(m.glow | 0, 0, 2);
    return {
      caste, plate: PLATES[m.body] || "scaled",
      segments: clamp(b.segments + lv("segments"), 2, 8),
      legPairs: caste === "sentry" ? 3 : clamp(b.legPairs + lv("limbs") + (size > 1 ? 1 : 0), 2, 8),   // a beetle has six legs, whatever else it inherits
      len: b.len * (1 + 0.1 * lv("segments")), wide: b.wide * (1 + 0.08 * lv("sacs")),
      armor: clamp(b.armor + lv("shell"), 0, 3), antennae: b.antennae * (1 + 0.35 * lv("antennae")),
      mandibles: caste === "cleaner" || lv("claw") > 0, tail: caste === "courier" || lv("fin") > 0, bristles: lv("cilia"),
      speed: b.speed * (1 + 0.12 * lv("fin") + 0.08 * lv("cilia")) * (1 - 0.08 * size),
      bold: clamp(0.35 + 0.2 * glow + 0.1 * lv("claw") - 0.1 * lv("shell"), 0, 1),
      scale: b.scale * (1 + 0.22 * size), glow,
      // the glow in the seams: inherited, green through teal (never outside it), so kin look related, not cloned
      hue: clamp(136 + glow * 7 + (STYLE_HUE[m.organs] || 0) * 0.75 + clamp(m.hue | 0, 0, 3) * 2, 136, 174),
      dome: caste === "grazer", shield: caste === "sentry",
      // real insects behind the shapes: Hercules beetle horn, cicada wings, treehopper crest, mantis forelimbs,
      // and the assassin bug that wears the shells it has eaten
      kind: kindOf(m), mix: kindOf(m) === "chimera" ? clamp(m.mix | 0, 1, 62) : 0, robot: kindOf(m) === "chimera",
      horn: caste === "sentry" ? 1 + lv("claw") * 0.25 : 0, wings: caste === "sleeper", crest: lv("lobes"), raptor: lv("claw") >= 2,
      shells: caste === "cleaner" ? clamp(m.shells | 0, 0, 3) : 0, shimmer: m.glitch ? 1 : 0,
      parts: partsOf(m, caste, lv, glow),
    };
  }

  // ---- the parts each job starts from, and which slots its line may change (pass 4) ----
  // A slot holds one named part from the library further down (LEGS are kinds of leg; BACK, HEAD, TAIL, WINGS, HINT
  // are drawn parts). The first name in a slot's list is the job's own; the rest are what mutation may swap in, one
  // inherited trait at a time. A slot with a single name never changes: that is what keeps a courier a courier.
  const SLOTS = Object.freeze({
    courier: {legs: ["stilt", "paddle", "tendril"], back: ["caps"], head: ["pits", "snout"], tail: ["filaments", "pincers", "mast"], wings: [null, "dragonfly"], hint: [null, "vents"]},
    sentry: {legs: ["piston"], back: ["shield"], head: [null], tail: [null, "pincers"], wings: [null], hint: ["rivets", "dish"]},
    cleaner: {legs: ["pseudopod", "tendril"], back: [null, "sacs", "pods"], head: ["sickle", "stag", "snout"], tail: ["drip", "filaments"], wings: [null], hint: [null]},
    grazer: {legs: ["tendril", "paddle"], back: ["dome"], head: ["pits", "horn", "snout"], tail: [null, "mast", "drip"], wings: [null], hint: [null, "vents", "dish"]},
    sleeper: {legs: ["stub"], back: ["cocoon"], head: [null, "pits"], tail: [null, "pincers", "mast"], wings: ["cicada", "cases"], hint: [null, "rivets"]},
  });
  // What a chimera may also carry: it is open to the whole library on the slots that do not define its job's outline.
  const WILD = Object.freeze({tail: ["filaments", "pincers", "mast", "drip"], head: ["pits", "horn", "stag", "snout", "sickle"], hint: ["dish", "vents", "rivets"], back: ["sacs", "pods", "fins", "crest"]});
  const PART_NAMES = Object.freeze({legs: ["tendril", "stilt", "piston", "pseudopod", "paddle", "stub"], back: ["caps", "cocoon", "shield", "dome", "sacs", "pods", "fins", "crest"],
    head: ["pits", "horn", "stag", "snout", "sickle"], tail: ["filaments", "pincers", "mast", "drip"], wings: ["cicada", "dragonfly", "cases"], hint: ["dish", "vents", "rivets"]});
  function partsOf(m, caste, lv, glow) {
    const S = SLOTS[caste], pick = (slot, k) => S[slot][Math.min(S[slot].length - 1, Math.max(0, k))], uid = (m && m.uid) | 0, kind = kindOf(m);
    const out = {
      legs: pick("legs", lv("fin") >= 2 ? 1 : lv("limbs") >= 3 ? 2 : 0),
      back: pick("back", lv("sacs") >= 2 ? 1 : lv("cilia") >= 2 ? 2 : 0),
      head: pick("head", lv("claw") >= 2 ? 2 : lv("claw") >= 1 || lv("antennae") >= 3 ? 1 : 0),
      tail: pick("tail", lv("antennae") >= 2 ? 2 : lv("fin") >= 1 ? 1 : 0),
      wings: pick("wings", lv("shell") >= 2 || lv("limbs") >= 3 ? 1 : 0),
      hint: pick("hint", lv("antennae") >= 3 ? 2 : lv("shell") >= 2 ? 1 : 0),
      crest: lv("lobes"), jumper: caste !== "sentry" && caste !== "sleeper" && lv("limbs") >= 2, lantern: glow >= 2,
    };
    // rarely a line carries one part of another job (about one creature in nineteen, fixed by who it is)
    const h = (Math.imul(uid ^ 0x9e3779b9, 2654435761) >>> 0);
    if (kind === "bug" && h % 19 === 0) { const slot = ["tail", "hint", "head"][(h >>> 8) % (caste === "sentry" ? 2 : 3)], list = WILD[slot]; out[slot] = list[(h >>> 12) % list.length]; out.borrowed = slot; }
    if (kind === "chimera") {                                      // open to the library: siblings differ because uid differs
      const mix = clamp(m.mix | 0, 1, 62), k = (Math.imul((uid * 31 + mix) ^ 0x51ed27, 2246822519) >>> 0);
      out.tail = WILD.tail[k % WILD.tail.length];
      if (caste !== "sentry") out.head = WILD.head[(k >>> 4) % WILD.head.length];
      out.hint = WILD.hint[(k >>> 8) % WILD.hint.length];
      { const alt = WILD.back[(k >>> 13) % WILD.back.length]; if (caste !== "sentry" && (k >>> 12) % 2 === 0) out.back = alt; else out.back2 = alt; }   // its own back, or a second growth on it
      if (caste === "courier" && (k >>> 16) % 2) out.wings = "dragonfly";
    }
    return out;
  }

  // ---- a name and a short history, for a creature that has lived long enough to be an individual ----
  const SYL = ["ka", "rix", "tor", "vel", "zek", "chi", "mor", "tak", "sil", "dra", "nyx", "oth", "kre", "vas", "ith", "rok"];
  function hash(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function nameOf(m, seedHash) {
    if (!m || !(m.age_s >= NAME_AFTER_S)) return "";
    let h = hash(String(seedHash || "") + ":" + (m.uid | 0)), out = "";
    for (let i = 0, n = 2 + (h & 1), prev = -1; i < n; i++) { h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0; let k = h % SYL.length; if (k === prev) k = (k + 5) % SYL.length; prev = k; out += SYL[k]; }
    return out[0].toUpperCase() + out.slice(1);
  }
  const BODY_WORDS = Object.freeze({pi: "the Pi", msi: "the laptop", phone: "the phone", tv: "the TVs"});
  function story(m, seedHash) {
    const name = nameOf(m, seedHash), lines = [];
    lines.push(m.parents && m.parents.length === 2 ? `Bred from #${m.parents[0]} and #${m.parents[1]}` : m.parents && m.parents.length === 1 ? `Divided from #${m.parents[0]}` : "Seeded from the vein");
    lines.push(`Born on ${BODY_WORDS[m.species] || "a body"}, generation ${m.gen | 0}`);
    for (const w of (m.mutations || []).slice(-3)) lines.push("Changed: " + String(w).slice(0, 40));
    if (m.at && m.at !== m.species) lines.push("Now visiting " + (BODY_WORDS[m.at] || "another body"));
    if (!name) lines.push("No name yet (it earns one after six hours alive)");
    return lines;
  }

  // ---- jobs: what it is doing, and one plain sentence about it. sig = real signals only; null = no feed ----
  // sig: {approvals:int, online:true|false|null, working:bool, moving:bool, playing:bool, quiet:true|false|null,
  //       lights:bool, looked:bool, jobs:bool}  (quiet, lights, looked and jobs come from the Core's world: see listen().core)
  // ctx: {live:bool, husk:bool, carrying:bool}
  function job(m, sig, ctx) {
    const caste = casteOf(m), s = sig || {}, c = ctx || {}, where = BODY_WORDS[m.at] || "this body";
    if (c.live === false) return {mode: "dormant", words: `Dormant: ${where} is off, so it is not moving.`};
    // the older lifeforms have no job: they roam and feed exactly as they always did
    if (kindOf(m) === "microbe") return {mode: "microbe", words: "Drifting and feeding at its organ, as its kind always has."};
    if (s.online === false) return caste === "sleeper" ? {mode: "asleep", words: "Asleep: the Core is offline."} : {mode: "wait", words: "Waiting: the Core is offline, so there is no work."};
    if (caste === "sleeper") {
      if (s.quiet === true) return {mode: "asleep", words: "Asleep: it is quiet hours."};
      return {mode: "doze", words: "Resting with one antenna up. It sleeps when the Core is offline."};
    }
    if (caste === "sentry") {
      const n = s.approvals | 0;
      if (n > 0) return {mode: "alert", words: `Standing at the approval card: ${n} request${n === 1 ? " waits" : "s wait"} for you.`};
      if ((s.errors | 0) > 0) return {mode: "hunt", words: "Hunting a glitch moth: something reported an error."};
      return {mode: "watch", words: "On watch at the edge. Nothing needs you."};
    }
    if (caste === "courier") {
      if (c.carrying) return {mode: "carry", words: `Carrying a packet along the nerve at ${where}.`};
      if (s.moving) return {mode: "run", words: "Running to the nerve: something is moving between bodies."};
      return {mode: "idle", words: "Idle near the nerve. Nothing is moving right now."};
    }
    if (caste === "cleaner") {
      if (c.husk) return {mode: "clean", words: "Taking apart the shell of one that died here."};
      if (s.jobs) return {mode: "gather", words: "Gathering at the core: a background job is running."};
      if (s.working) return {mode: "gather", words: "Gathering at the core while Aevren works."};
      return {mode: "forage", words: "Foraging. No work and nothing to clear."};
    }
    if (s.looked) return {mode: "feed", at: "eye", words: "Feeding at the eye: the camera just looked at the room."};
    if (s.playing) return {mode: "feed", at: "music", words: "Feeding near the music."};
    if (s.lights) return {mode: "feed", at: "light", words: "Feeding in the room light: the lights just changed."};
    if (s.working) return {mode: "feed", at: "core", words: "Feeding near the core while Aevren works."};
    return {mode: "graze", words: "Grazing around its organ."};
  }
  function describe(m, sig, ctx, seedHash) {
    const name = nameOf(m, seedHash), j = job(m, sig, ctx);
    const kind = kindOf(m), uid = m.uid | 0;
    if (kind === "microbe") return `${name ? name + ", a" : "A"} microbe of the older life (#${uid}). ${j.words}${m.glitch ? " It carries a harmless shimmer." : ""}`;
    const breed = typeof m.breed === "string" && m.breed ? ` of the ${m.breed.slice(0, 24)} breed` : "";
    const what = kind === "chimera" ? `chimera ${JOB_WORDS[casteOf(m)]}${breed}, bred from a bug and a microbe` : JOB_WORDS[casteOf(m)];
    return `${name ? name + ", a" : "A"} ${what} (#${uid}). ${j.words}${kind === "chimera" ? " Robot-capable: a mark only, it can start nothing." : ""}${m.glitch ? " It carries a harmless shimmer." : ""}`;
  }

  // ---- where the job takes it. env: {W, H, t, heart:{x,y,r}|null, husk:{x,y}|null, card:{x,y}|null, music:{x,y}|null, veinUp:bool}
  // Returns null (roam as the culture already does) or {tx, ty, sp, still, vein}. Never changes anything but the sprite.
  function behave(s, m, j, env) {
    const p = phenotype(m), e = env || {}, sp = 22 * p.speed;
    if (!j || j.mode === "microbe") return null;
    if (j.mode === "asleep" || j.mode === "doze" || j.mode === "wait") return {still: true, sp: 0};
    if (j.mode === "alert" && e.card) return {tx: e.card.x + Math.cos((m.uid | 0) * 1.7) * 26, ty: e.card.y + Math.sin((m.uid | 0) * 1.7) * 14, sp: sp * 2.2};
    if (j.mode === "watch" && e.W > 0 && e.H > 0) {
      // a slow beat along one edge of the screen, chosen by who it is; it stops at each end
      const side = (m.uid | 0) % 4, k = 0.5 + 0.42 * Math.sin((e.t || 0) * 0.12 * p.speed + (m.uid | 0)), pad = 18;
      return side === 0 ? {tx: pad, ty: e.H * k, sp} : side === 1 ? {tx: e.W - pad, ty: e.H * k, sp} : side === 2 ? {tx: e.W * k, ty: pad + 40, sp} : {tx: e.W * k, ty: e.H - pad - 60, sp};
    }
    if (j.mode === "hunt" && e.moth) return {tx: e.moth.x, ty: e.moth.y, sp: sp * 2};
    if (j.mode === "clean" && e.husk) return {tx: e.husk.x, ty: e.husk.y, sp: sp * 1.6};
    if (j.mode === "gather" && e.heart) return {tx: e.heart.x + Math.cos((m.uid | 0) * 2.4 + (e.t || 0) * 0.6) * (e.heart.r + 16), ty: e.heart.y + Math.sin((m.uid | 0) * 2.4 + (e.t || 0) * 0.6) * (e.heart.r + 16), sp: sp * 1.4};
    if (j.mode === "feed") {
      const o = (j.at === "eye" ? e.eye : j.at === "music" ? e.music : j.at === "light" ? e.light : null) || e.heart;
      if (o) return {tx: o.x + Math.cos((m.uid | 0) * 1.3) * ((o.r || 20) + 14), ty: o.y + Math.sin((m.uid | 0) * 1.3) * ((o.r || 20) + 14), sp};
    }
    if ((j.mode === "run" || j.mode === "carry") && e.veinUp) return {vein: true, sp: sp * 1.5};
    return {sp};
  }

  // ---- pose: heading that clicks to sixteenths and eases there fast, a gait clock that only runs while it walks ----
  function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function pose(s, dt) {
    const v = Math.hypot(s.vx || 0, s.vy || 0);
    if (s.hd === undefined) s.hd = ((s.ph || 0) * 3) % TAU;
    if (v > 4) {
      const want = Math.round(Math.atan2(s.vy, s.vx) / SNAP) * SNAP;
      s.hd += angDiff(want, s.hd) * Math.min(1, dt * 16);          // snapped, not swept
      // one stance (half a cycle) lasts exactly one stride of travel, so a planted foot stays where it was put
      s.gait = (s.gait || 0) + v * dt * Math.PI / Math.max(3, s.stride || 8); s.still = 0;
    } else s.still = (s.still || 0) + dt;
    return s;
  }
  // The strict gait, as a foot's place along the body (-0.5 .. 0.5 of a stride) for a phase in turns.
  // First half: planted, sliding back under the body at exactly the body's speed. Second half: one fast step forward.
  function foot(turns) { const k = ((turns % 1) + 1) % 1; if (k < 0.5) return 0.5 - 2 * k; const e = (k - 0.5) * 2; return -0.5 + e * e * (3 - 2 * e); }
  // Every leg as hip, knee and foot in the creature's own frame (x forward). Two segments, one knee, strict alternation:
  // neighbouring pairs and the two sides are half a cycle apart. Tucked = folded under the shell, no stride. How far a
  // leg reaches and how long it strides depends on what kind of leg it is (pass 4).
  const SENTRY_HIPS = Object.freeze([0.19, -0.03, -0.25]);          // six legs, evenly spaced under the armour (see sentryPlan)
  const LEG_REACH = Object.freeze({tendril: 0.9, stilt: 1.35, piston: 0.75, pseudopod: 0.62, paddle: 1.2, stub: 0.22});
  const LEG_STRIDE = Object.freeze({tendril: 0.7, stilt: 0.95, piston: 0.5, pseudopod: 0.5, paddle: 0.9, stub: 0});
  function legs(p, s, u, tucked) {
    const L = u * p.len * 2, hw = u * p.wide * 0.72, out = [], type = tucked ? "stub" : (p.parts && p.parts.legs) || "tendril";
    const reach = hw + u * (LEG_REACH[type] || 0.9), stride = u * (LEG_STRIDE[type] || 0);
    const turns = (s.gait || 0) / TAU, span = p.dome ? L * 0.5 : L * 0.66;
    for (let j = 0; j < p.legPairs; j++) {
      const ax = p.caste === "sentry" && p.legPairs === 3 ? L * SENTRY_HIPS[j] : -span / 2 + span * (p.legPairs === 1 ? 0.5 : j / (p.legPairs - 1)) + (p.dome ? -L * 0.06 : 0);
      for (const side of [-1, 1]) {
        const group = (j + (side > 0 ? 1 : 0)) % 2, k = ((turns + group * 0.5) % 1 + 1) % 1;
        const hx = ax, hy = side * hw * 0.5, fx = ax + foot(turns + group * 0.5) * stride + (ax > 0 ? u * 0.18 : -u * 0.18) * (tucked ? 0 : 1), fy = side * reach;
        const l1 = Math.hypot(reach - hw * 0.5, stride * 0.5 + u * 0.18) * (type === "piston" ? 0.52 : type === "stilt" ? 0.6 : 0.56), l2 = l1 * 1.05;   // just long enough to reach: a knee, never a loop
        let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy) || 1e-6; if (d > l1 + l2 - 0.01) d = l1 + l2 - 0.01;
        const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), bend = side * (ax > 0 ? -1 : 1);
        const nx = dx / (Math.hypot(dx, dy) || 1), ny = dy / (Math.hypot(dx, dy) || 1);
        out.push({hx, hy, kx: hx + nx * a - ny * h * bend, ky: hy + ny * a + nx * h * bend, fx, fy, stance: k < 0.5, side, pair: j});
      }
    }
    return {legs: out, stride, reach, L, hw, type};
  }

  const hsl = (h, s, l, a) => (a === undefined ? `hsl(${h}, ${s}%, ${l}%)` : `hsla(${h}, ${s}%, ${l}%, ${a})`);

  // ---- materials (pass 3 and 4, 2026-11-15; owner: "ferro fluid", "silvery material", "green goop") ----
  // Aevren's own three substances, the ones its core, its rings and its goo are already made of:
  //   ferro   black liquid metal, like the spiked core on the home view. Mass first: a black blob, lit from one side
  //           only (a rim pass shifted toward the light, then an ink pass over it), one or two hard speculars, and a
  //           crown of spikes that rises when the creature is alert and melts flat when it is calm.
  //   chrome  silver armour where armour belongs, lit along one edge and dark underneath.
  //   goop    translucent green slime, the organic half: it glows in the seams, strings between plates, drips behind.
  // Green is light and glow, never an outline drawn round everything. No blur and no filter, ever. Gloss, chrome and
  // goo are gradients built once for a drawing context and reused at unit size under a transform, so a creature costs
  // a handful of fills and no allocations. The low tier (TVs, the Pi) is a flat black mass with one highlight.
  const GRADS = new WeakMap();
  function cached(c, name, build) { let m = GRADS.get(c); if (!m) { m = new Map(); GRADS.set(c, m); } if (!m.has(name)) m.set(name, build()); return m.get(name); }
  function stops(g, list, flat) { if (!g || !g.addColorStop) return flat; for (const [k, col] of list) g.addColorStop(k, col); return g; }
  const radial = (c, name, fx, fy, list, flat) => cached(c, name, () => stops(c.createRadialGradient ? c.createRadialGradient(fx, fy, 0, 0, 0, 1) : null, list, flat));
  const linear = (c, name, list, flat) => cached(c, name, () => stops(c.createLinearGradient ? c.createLinearGradient(0, -1, 0, 1) : null, list, flat));
  // Fill the current path with a unit gradient placed at x, y and stretched to rx, ry (the path itself is not moved).
  function paint(c, style, x, y, rx, ry) { c.save(); c.translate(x, y); c.scale(rx, ry); c.fillStyle = style; c.fill(); c.restore(); }
  function palette(c, hue, live, col) {
    if (!live) { const g = col || "#5a6b60"; return {live: false, ink: INK, rim: g, hot: g, goo: "rgba(90,107,96,.22)", gooFlat: "rgba(90,107,96,.22)", gooDeep: "#1c2420", gloss: "rgba(20,30,26,.6)", spec: "rgba(200,215,205,.2)", chrome: "#39433f", gun: "#262d2a", glass: "rgba(90,107,96,.2)", edge: "rgba(200,215,205,.35)", dim: g, sheen: "rgba(200,215,205,.12)", wet: INK, sil: "#6d7a73", bounce: g, leg: "#1a211e"}; }
    const h = Math.round(hue);
    return {live: true, ink: INK, rim: hsl(h, 84, 46), hot: hsl(h, 100, 74), gooFlat: hsl(h, 95, 52, 0.5), gooDeep: hsl(h, 86, 17),
      goo: radial(c, "goo" + h, 0, 0, [[0, hsl(h, 100, 84, 0.95)], [0.42, hsl(h, 96, 54, 0.62)], [1, hsl(h, 90, 40, 0)]], hsl(h, 95, 52, 0.5)),
      gloss: radial(c, "gloss", -0.3, -0.45, [[0, "rgba(222,238,231,.66)"], [0.2, "rgba(108,132,122,.46)"], [0.55, "rgba(30,42,37,.3)"], [1, "rgba(2,5,3,0)"]], "rgba(20,30,26,.6)"),
      spec: radial(c, "spec", 0, 0, [[0, "rgba(255,255,255,.98)"], [0.55, "rgba(240,255,248,.7)"], [1, "rgba(255,255,255,0)"]], "rgba(235,255,245,.5)"),
      chrome: linear(c, "chrome", [[0, "#0b100f"], [0.16, "#5d7069"], [0.33, "#f4fff9"], [0.47, "#a9bbb4"], [0.7, "#2c3835"], [1, "#080c0b"]], "#8fa39a"),
      gun: linear(c, "gun", [[0, "#050706"], [0.2, "#232c29"], [0.35, "#8a9c95"], [0.5, "#323d39"], [0.76, "#101514"], [1, "#040605"]], "#3d4a45"),
      glass: radial(c, "glass" + h, -0.3, -0.36, [[0, hsl(h, 100, 86, 0.62)], [0.5, hsl(h, 92, 46, 0.4)], [1, hsl(h, 85, 20, 0.64)]], hsl(h, 90, 45, 0.4)),
      edge: "rgba(244,255,249,.85)", dim: hsl(h, 72, 27), sheen: "rgba(190,220,206,.55)", wet: "#070c0a", sil: "rgba(216,234,226,.96)", bounce: hsl(h, 92, 44, 0.85), leg: "#222c28"};
  }
  const poly = (c, pts) => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); };
  // A tendril pulled out of the body: thick at the root, thin at the tip. Adds one closed outline to the current path.
  function taper(c, pts, w0, w1) {
    const n = pts.length, A = [], B = [];
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[1] - a[1]; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const k = i / (n - 1), w = (w0 + (w1 - w0) * (k * (2 - k))) / 2; A.push([pts[i][0] - dy * w, pts[i][1] + dx * w]); B.push([pts[i][0] + dy * w, pts[i][1] - dx * w]); }
    c.moveTo(A[0][0], A[0][1]); for (let i = 1; i < n; i++) c.lineTo(A[i][0], A[i][1]); for (let i = n - 1; i >= 0; i--) c.lineTo(B[i][0], B[i][1]); c.closePath();
  }
  // Where the light comes from: up and to the left of the screen, whichever way the creature points. Returned in the
  // creature's own frame, with w = how far the rim pass is shifted toward it.
  const LIGHT = -2.2, LT0 = Object.freeze({x: Math.cos(LIGHT), y: Math.sin(LIGHT), w: 1.3});
  const lightIn = (hd, u) => ({x: Math.cos(LIGHT - (hd || 0)), y: Math.sin(LIGHT - (hd || 0)), w: clamp(u * 0.11, 1.1, 2.6)});
  // Fill the current shape black with light on one side: build(), a rim pass shifted toward the light, build(), an ink pass.
  function lit(c, build, K, lt, rimCol) {
    c.save(); c.translate(-lt.x * lt.w * 0.8, -lt.y * lt.w * 0.8); build(); c.fillStyle = K.bounce; c.fill(); c.restore();   // the green of the goop, bounced up from underneath
    c.save(); c.translate(lt.x * lt.w, lt.y * lt.w); build(); c.fillStyle = rimCol || K.sil; c.fill(); c.restore();       // the lit edge: silver, like wet metal
    build(); c.fillStyle = K.wet; c.fill();                                                                          // ink pass
  }
  // Ferro spikes on one part of the body, mirrored on both flanks, between angles a0 and a1 from the nose. h = height.
  // Each is a cone with hollow sides (base, tip, base, and one control point for both curves), tallest mid-row.
  function spikes(out, q, count, h, a0, a1, t) {
    for (let i = 0; i < count; i++) for (const side of [-1, 1]) {
      const a = side * (a0 + (a1 - a0) * (i + 0.5) / count), da = 0.5 * (a1 - a0) / count * 0.92, bx = Math.cos(a), by = Math.sin(a);
      const hh = h * (0.72 + 0.28 * Math.sin(t * 5 + i * 2.3 + side)) * (0.7 + 0.5 * Math.sin(Math.PI * (i + 0.5) / count));
      out.push([q.x + Math.cos(a - da) * q.rx * 0.97, q.y + Math.sin(a - da) * q.ry * 0.97, q.x + bx * (q.rx + hh), q.y + by * (q.ry + hh), q.x + Math.cos(a + da) * q.rx * 0.97, q.y + Math.sin(a + da) * q.ry * 0.97, q.x + bx * (q.rx + hh * 0.16), q.y + by * (q.ry + hh * 0.16)]);
    }
  }
  // The ferro mass: overlapping parts and their spikes read as one black body. Rim pass toward the light, ink pass,
  // then the gloss and a hard specular on each part.
  function ferro(c, parts, spk, K, low, lt) {
    const d = lt || LT0;
    const build = () => { c.beginPath(); for (const q of parts) { c.moveTo(q.x + q.rx, q.y); c.ellipse(q.x, q.y, q.rx, q.ry, 0, 0, TAU); }
      if (spk) for (const k of spk) { c.moveTo(k[0], k[1]); c.quadraticCurveTo(k[6], k[7], k[2], k[3]); c.quadraticCurveTo(k[6], k[7], k[4], k[5]); c.closePath(); } };
    c.save(); c.translate(-d.x * d.w * 0.8, -d.y * d.w * 0.8); build(); c.fillStyle = K.bounce; c.fill(); c.restore();   // green bounced up from the goop underneath
    c.save(); c.translate(d.x * d.w, d.y * d.w); build(); c.fillStyle = K.sil; c.fill(); c.restore();          // the lit edge: silver, from one side only
    build(); c.fillStyle = K.ink; c.fill();                                                                  // ink pass
    if (low) { let big = parts[0]; for (const q of parts) if (q.rx * q.ry > big.rx * big.ry) big = q;        // one highlight, nothing else
      c.fillStyle = K.live ? "rgba(235,250,242,.6)" : "rgba(200,215,205,.2)"; c.beginPath(); c.ellipse(big.x + d.x * big.rx * 0.36, big.y + d.y * big.ry * 0.42, Math.max(1.2, big.rx * 0.3), Math.max(1, big.ry * 0.16), 0, 0, TAU); c.fill(); return; }
    const ga = c.globalAlpha; c.globalAlpha = ga * 0.3; c.strokeStyle = K.dim; c.lineWidth = 1; c.stroke(); c.globalAlpha = ga;   // the faintest edge, so the dark side still reads on black
    for (const q of parts) {
      if (q.rx * q.ry >= 24) { c.beginPath(); c.ellipse(q.x, q.y, q.rx, q.ry, 0, 0, TAU); paint(c, K.gloss, q.x, q.y, q.rx, q.ry); }   // gloss (a part too small to show it gets the specular only)
      const sx = q.x + d.x * q.rx * 0.36, sy = q.y + d.y * q.ry * 0.44, sw = Math.max(1, q.rx * 0.3), sh = Math.max(0.8, q.ry * 0.15);
      c.beginPath(); c.ellipse(sx, sy, sw, sh, 0, 0, TAU); paint(c, K.spec, sx, sy, sw, sh);                                           // the hard specular
      if (q.rx * q.ry >= 60) { const tx = q.x + d.x * q.rx * 0.62, ty = q.y + d.y * q.ry * 0.66, tr = Math.max(0.8, Math.min(q.rx, q.ry) * 0.07); c.beginPath(); c.ellipse(tx, ty, tr, tr, 0, 0, TAU); paint(c, K.spec, tx, ty, tr, tr); }   // and a second, small
    }
  }
  // Fill and edge the current path as a chrome plate. hh = half its width across the body, cy = its centre line.
  function chromeFill(c, K, hh, dark, low, cy) {
    if (low || !K.live) { c.fillStyle = !K.live ? (dark ? K.gun : K.chrome) : dark ? "#46544f" : "#b4c8bf"; c.fill(); }
    else { c.save(); c.translate(0, cy || 0); c.scale(1, Math.max(1, hh)); c.fillStyle = dark ? K.gun : K.chrome; c.fill(); c.restore(); }
    c.strokeStyle = "#060908"; c.lineWidth = 1; c.stroke();
  }
  function gooBlob(c, K, x, y, rx, ry, a, low) {
    const ga = c.globalAlpha; c.globalAlpha = ga * clamp(a, 0, 1); c.beginPath(); c.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, TAU);
    if (low || !K.live) { c.fillStyle = K.gooFlat; c.fill(); } else paint(c, K.goo, x, y, Math.max(0.5, rx), Math.max(0.5, ry));
    c.globalAlpha = ga;
  }
  // Goop strings across a seam: they stretch and bow outward as the body flexes.
  function strand(c, K, a, b, hw, flex) {
    const ga = c.globalAlpha; c.globalAlpha = ga * (0.4 + 0.4 * flex); c.strokeStyle = K.hot; c.lineWidth = 0.9; c.beginPath();
    for (const side of [-1, 1]) { const y0 = side * hw * 0.44; c.moveTo(a.x + a.rx * 0.5, a.y + y0 * 0.85); c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + y0 * (1.2 + 0.5 * flex), b.x - b.rx * 0.5, b.y + y0 * 0.85); }
    c.stroke(); c.globalAlpha = ga;
  }
  // The trail it leaves while it walks: drops that stay where they fell (one every stride) and thin out behind it.
  function drips(c, p, g) {
    const {L, u, hw, K, s} = g, pitch = g.stride * 2; if (!(pitch > 0)) return;
    const f = ((((s.gait || 0) / TAU) % 1) + 1) % 1, nd = p.mix ? 5 : 3;
    for (let k = 0; k < nd; k++) { const d = (f + k) * pitch, a = clamp(1 - d / (pitch * nd), 0, 1), q = u * (p.mix ? 0.24 : 0.17) * (0.45 + 0.6 * a);
      gooBlob(c, K, -L / 2 - u * 0.2 - d, ((k % 2) - 0.5) * hw * 0.5, q * 1.25, q, 0.55 * a, false); }
  }

  // ---- legs (pass 4): black tendrils rooted in the body mass, thick at the root and drawn to a point, lit on one
  // side. The KIND of leg is a part, so it differs by job and can be inherited:
  //   tendril    the plain ferro leg (grazers)             stilt      long and thin, a high knee (couriers)
  //   piston     short and heavy, a chrome sleeve (sentries) pseudopod a soft goop foot, no knee (cleaners)
  //   paddle     a thin oar with a flat blade (water strider) stub      folded under the shell (sleepers, anything tucked)
  // o.jumper thickens the hind pair into jumping legs (grasshopper). The planted foot never slides: see legs() and foot().
  const LEG_W = Object.freeze({tendril: [0.62, 0.1], stilt: [0.4, 0.07], piston: [0.74, 0.3], pseudopod: [0.6, 0.42], paddle: [0.34, 0.11], stub: [0.46, 0.14]});
  function limbs(c, list, type, u, K, low, lt, o) {
    const W = LEG_W[type] || LEG_W.tendril, w0 = Math.max(3, u * W[0]), w1 = Math.max(0.9, u * W[1]), goo = type === "pseudopod", N = low ? 2 : 6, jump = !!(o && o.jumper);
    const arcs = list.map((g) => {
      const cx = 1.3 * g.kx - 0.15 * (g.hx + g.fx), cy = 1.3 * g.ky - 0.15 * (g.hy + g.fy), pts = [];
      for (let i = 0; i <= N; i++) { const k = i / N, a = (1 - k) * (1 - k), b = 2 * k * (1 - k), d = k * k; pts.push([a * g.hx + b * cx + d * g.fx, a * g.hy + b * cy + d * g.fy]); } return pts; });
    const build = () => { c.beginPath(); arcs.forEach((pts, i) => { const g = list[i], hind = jump && g.pair === 0;
      taper(c, pts, w0 * (hind ? 1.75 : 1), w1);
      if (type === "paddle") { const n = pts.length, a = Math.atan2(pts[n - 1][1] - pts[n - 2][1], pts[n - 1][0] - pts[n - 2][0]), rx = u * 0.46, ry = u * 0.17; c.moveTo(g.fx + Math.cos(a) * rx, g.fy + Math.sin(a) * rx); c.ellipse(g.fx, g.fy, rx, ry, a, 0, TAU); }
      else if (goo) { const r = w1 * 0.8; c.moveTo(g.fx + r, g.fy); c.arc(g.fx, g.fy, r, 0, TAU); } }); };
    c.lineJoin = "round";
    if (!goo) { c.save(); c.translate(-lt.x * lt.w * 0.7, -lt.y * lt.w * 0.7); build(); c.fillStyle = K.bounce; c.fill(); c.restore(); }   // green from underneath
    c.save(); c.translate(lt.x * lt.w, lt.y * lt.w); build(); c.fillStyle = goo ? K.hot : K.sil; c.fill(); c.restore();   // the lit edge
    build(); c.fillStyle = goo ? K.gooDeep : K.leg; c.fill();                                                          // ink pass
    if (low) return;
    if (type === "piston") { c.fillStyle = K.edge; c.beginPath(); for (const g of list) c.rect(g.kx - 1, g.ky - 1, 2, 2); c.fill(); return; }   // a rivet at each knee
    if (goo) { c.fillStyle = K.hot; c.beginPath(); for (const g of list) if (g.stance) { c.moveTo(g.fx + w1 * 0.3, g.fy); c.arc(g.fx, g.fy, w1 * 0.3, 0, TAU); } c.fill(); return; }   // it glows where it grips
    if (u >= 9) { const kr = Math.max(0.9, w0 * 0.15), mid = N >> 1; c.fillStyle = K.edge; c.beginPath(); for (const pts of arcs) { const q = pts[mid]; c.moveTo(q[0] + lt.x * w0 * 0.2 + kr, q[1] + lt.y * w0 * 0.2); c.arc(q[0] + lt.x * w0 * 0.2, q[1] + lt.y * w0 * 0.2, kr, 0, TAU); } c.fill(); }   // one hard glint on each knee
  }

  // ---- the sentry (pass 4: "the sentry looks a little wonky"; pass 3 read as two half shells with a bolt through) ----
  // A Hercules beetle seen from above, strictly mirror-imaged about its long axis. ONE broad shield-shaped chrome
  // carapace with a clear front edge and shoulders wider than the abdomen behind it; a short abdomen plate showing at
  // the back; a small head plate in front, and a thick horn growing OUT of that head plate (it starts at the head and
  // goes forward; nothing runs through the body). A line that inherited claws is a stag beetle instead: a matched pair
  // of jaws and no horn. Every outline is built as one flank and mirrored, so it cannot drift lopsided; a test measures that.
  function sentryPlan(p, u) {
    const L = u * p.len * 2, hw = u * p.wide * 0.72, sw = hw * (1.22 + 0.06 * (p.armor | 0));
    const both = (flank) => flank.concat(flank.slice().reverse().map(([x, y]) => [x, -y]));
    const pronotum = both([[L * 0.33, -hw * 0.36], [L * 0.36, -sw * 0.74], [L * 0.26, -sw], [L * 0.08, -sw * 0.97], [-L * 0.1, -sw * 0.8], [-L * 0.21, -sw * 0.4]]);
    const covers = both([[-L * 0.1, -hw * 0.5], [-L * 0.2, -sw * 0.74], [-L * 0.34, -sw * 0.7], [-L * 0.45, -sw * 0.47], [-L * 0.5, -sw * 0.16]]);
    const plate = both([[L * 0.31, -hw * 0.5], [L * 0.41, -hw * 0.4], [L * 0.45, -hw * 0.16]]);
    const x0 = L * 0.4, hl = u * (1.2 + 0.45 * (p.horn || 1));
    const horn = both([[x0 - u * 0.04, -hw * 0.34], [x0 + hl * 0.3, -hw * 0.27], [x0 + hl * 0.55, -hw * 0.2], [x0 + hl * 0.62, -hw * 0.32], [x0 + hl * 0.78, -hw * 0.13], [x0 + hl, -hw * 0.02]]);
    const jaw = [[x0 - u * 0.04, -hw * 0.38], [x0 + hl * 0.42, -hw * 0.74], [x0 + hl * 0.8, -hw * 0.36], [x0 + hl * 0.86, -hw * 0.1], [x0 + hl * 0.62, -hw * 0.3], [x0 + hl * 0.4, -hw * 0.44], [x0 + u * 0.04, -hw * 0.16]];
    const stag = !!p.mandibles;
    return {L, hw, sw, pronotum, covers, plate, stag, horn: stag ? null : horn, jaws: stag ? [jaw, jaw.map(([x, y]) => [x, -y])] : null,
      head: {x: L * 0.38, y: 0, rx: L * 0.085, ry: hw * 0.5}, hips: SENTRY_HIPS.flatMap((k) => [[L * k, -hw * 0.5], [L * k, hw * 0.5]])};
  }
  function carapace(c, p, g, P) {
    const {L, K, low, live, pulse, lt, fine} = g, sw = P.sw, ga = c.globalAlpha, f = P.pronotum;
    c.lineJoin = "round"; c.lineCap = "round";
    poly(c, P.covers); chromeFill(c, K, sw * 0.76, true, low, 0);                                             // the abdomen plate, gunmetal, narrower than the shoulders
    c.globalAlpha = ga * (live ? 0.55 + 0.45 * pulse : 0.35); c.strokeStyle = K.hot; c.lineWidth = low ? 1.2 : 2;
    c.beginPath(); c.moveTo(-L * 0.22, 0); c.lineTo(-L * 0.48, 0); c.stroke(); c.globalAlpha = ga;             // goop in its one seam
    poly(c, P.plate); chromeFill(c, K, P.hw * 0.5, true, low, 0);                                             // the head plate the horn grows from
    poly(c, f); chromeFill(c, K, sw, false, low, 0);                                                          // the shield: one broad carapace
    c.globalAlpha = ga * (live ? 0.5 + 0.5 * pulse : 0.3); c.strokeStyle = K.hot; c.lineWidth = low ? 1 : 1.6;
    c.beginPath(); c.moveTo(f[5][0], f[5][1]); c.quadraticCurveTo(-L * 0.27, 0, f[5][0], -f[5][1]); c.stroke(); c.globalAlpha = ga;   // goop under its back lip
    if (fine) { c.strokeStyle = K.edge; c.lineWidth = 1.5; c.beginPath(); c.moveTo(f[2][0], f[2][1]); c.lineTo(f[1][0], f[1][1]); c.lineTo(f[0][0], f[0][1]); c.lineTo(f[0][0], -f[0][1]); c.lineTo(f[1][0], -f[1][1]); c.lineTo(f[2][0], -f[2][1]); c.stroke();   // the clear front edge
      c.strokeStyle = "rgba(4,7,6,.6)"; c.lineWidth = 1; c.beginPath(); c.moveTo(L * 0.3, 0); c.lineTo(-L * 0.19, 0);
      for (let i = 1; i <= Math.max(1, p.armor); i++) for (const side of [-1, 1]) { c.moveTo(L * 0.3, side * sw * 0.2 * i); c.quadraticCurveTo(L * 0.1, side * sw * (0.26 + 0.2 * i), -L * 0.14, side * sw * 0.22 * i); } c.stroke(); }   // a keel, and ridges on heavier armour
    const blade = (pts) => { lit(c, () => poly(c, pts), K, lt); };
    if (P.horn) { blade(P.horn); if (fine) { const a = P.horn[0][0], b = P.horn[5][0]; c.strokeStyle = K.edge; c.lineWidth = 1.2; c.beginPath(); c.moveTo(a + (b - a) * 0.06, lt.y * P.hw * 0.12); c.lineTo(a + (b - a) * 0.86, lt.y * P.hw * 0.03); c.stroke(); } }
    else for (const j of P.jaws) { blade(j); if (fine) { c.strokeStyle = K.edge; c.lineWidth = 1; c.beginPath(); c.moveTo(j[1][0], j[1][1] * 0.9); c.lineTo(j[2][0], j[2][1] * 1.1); c.stroke(); } }
  }

  // ---- the mass of each job: the black ferro body under everything else. Returns its parts (ellipses). ----
  const MASS = {
    // courier: a ferro tendril of a body (house centipede, silverfish), one spike on each flank of every segment
    courier(c, p, g) {
      const {L, hw, u, n, K, low, t, live, pulse, al, flex, s, lt, fine} = g, step = L / n, parts = [], spk = [];
      for (let i = 0; i < n; i++) { const k = n === 1 ? 0.5 : i / (n - 1), prof = 0.74 + 0.26 * Math.sin((0.12 + 0.8 * k) * Math.PI);
        parts.push({x: -L / 2 + step * (i + 0.5), y: g.walking ? Math.sin((s.gait || 0) + i * 1.1) * u * 0.07 : 0, rx: step * 0.68, ry: hw * prof * (i === n - 1 ? 1.1 : 1)}); }
      if (!low) for (let i = 0; i < n; i++) spikes(spk, parts[i], 1, u * (0.1 + 0.8 * al), 1.15, 2.0, t + i);
      ferro(c, parts, spk, K, low, lt);
      for (let i = 1; i < n; i++) { const a = parts[i - 1], b = parts[i]; gooBlob(c, K, (a.x + b.x) / 2, (a.y + b.y) / 2, step * 0.2, hw * 0.6, live ? 0.45 + 0.5 * pulse : 0.25, low); if (fine && live) strand(c, K, a, b, hw, flex); }
      return parts;
    },
    // sentry: ferro under heavy chrome; its flanks bristle behind the shield when it is alert
    sentry(c, p, g) {
      const {L, u, K, low, t, al, lt} = g, P = g.P = sentryPlan(p, g.u0), sw = P.sw, spk = [];
      const parts = [{x: L * 0.1, y: 0, rx: L * 0.27, ry: sw * 0.98}, {x: -L * 0.24, y: 0, rx: L * 0.29, ry: sw * 0.8}, {x: P.head.x, y: 0, rx: P.head.rx, ry: P.head.ry}];
      if (!low) spikes(spk, parts[1], 3, u * (0.1 + 0.85 * al), 1.5, 2.75, t);
      ferro(c, parts, spk, K, low, lt);
      return parts;
    },
    // cleaner: mostly goop (ants in a file), with a thin ferro spine and a small ferro head
    cleaner(c, p, g) {
      const {L, hw, n, K, low, t, live, lt} = g, step = L / n, spine = [], out = [];
      for (let i = 0; i < n; i++) { const k = n === 1 ? 0.5 : i / (n - 1), x = -L / 2 + step * (i + 0.5), ry = hw * (0.66 + 0.34 * Math.sin((0.15 + 0.7 * k) * Math.PI)) * (1 + (live ? 0.05 * Math.sin(t * 3 + i) : 0));
        gooBlob(c, K, x, 0, step * 0.8, ry * 1.12, live ? 0.95 : 0.5, low);
        spine.push({x, y: 0, rx: step * 0.42, ry: ry * 0.44}); out.push({x, y: 0, rx: step * 0.74, ry: ry}); }
      spine.push({x: L / 2 - step * 0.1, y: 0, rx: step * 0.36, ry: hw * 0.52});                                // a small ferro head
      ferro(c, spine, null, K, low, lt);
      return out;
    },
    // grazer: one broad ferro body and a small head; the crown of spikes stands all round it when it is alert
    grazer(c, p, g) {
      const {L, hw, u, K, low, t, al, lt} = g, spk = [], body = {x: -L * 0.08, y: 0, rx: L * 0.4, ry: hw * 1.02}, head = {x: L * 0.36, y: 0, rx: L * 0.16, ry: hw * 0.52};
      if (!low) spikes(spk, body, 6, u * (0.1 + 1.0 * al), 0.9, 2.95, t);
      ferro(c, [body, head], spk, K, low, lt);
      return [body, head];
    },
    // sleeper: a heavy chain of ferro under its cocoon; it only bristles a little
    sleeper(c, p, g) {
      const {L, hw, u, n, K, low, t, al, lt} = g, step = L / n, parts = [], spk = [];
      for (let i = 0; i < n; i++) { const k = n === 1 ? 0.5 : i / (n - 1); parts.push({x: -L / 2 + step * (i + 0.5), y: 0, rx: step * 0.7, ry: hw * (0.8 + 0.2 * Math.sin((0.1 + 0.8 * k) * Math.PI)) * 1.04}); }
      if (!low && al > 0.05) for (let i = 0; i < n; i++) spikes(spk, parts[i], 1, u * 0.55 * al, 1.3, 1.85, t + i);
      ferro(c, parts, spk, K, low, lt);
      return parts;
    },
  };

  // ---- the parts library (pass 4; owner: "continue ideas for different parts"). Small procedural parts in ferro,
  // chrome and goop, each sized by the creature's own genes. A job starts from its own set (DEFAULTS); the Core's
  // inherited traits swap or add one at a time (partsOf); a chimera is open to all of them. ----
  // BACK: what is on the body. b = the bounding box of the mass {cx, rx, ry, x0 (front), x1 (back)}.
  const BACK = {
    caps(c, p, g, parts) {                                         // a silver cap on every segment (couriers)
      const {K, low, fine} = g;
      for (const q of parts) { const rx = q.rx * 0.56, ry = q.ry * 0.62; c.beginPath(); c.ellipse(q.x + q.rx * 0.06, q.y, rx, ry, 0, 0, TAU); chromeFill(c, K, ry, false, low, q.y);
        if (fine) { c.strokeStyle = K.edge; c.lineWidth = 1; c.beginPath(); c.ellipse(q.x + q.rx * 0.06, q.y, rx * 0.86, ry * 0.86, 0, -2.5, -0.9); c.stroke(); } }
    },
    cocoon(c, p, g, parts) {                                       // chrome bands with goop in the seams (sleepers)
      const {K, low, live, pulse, asleep, fine} = g;
      parts.forEach((q, i) => { const rx = q.rx * 0.8, ry = q.ry * 0.9; c.beginPath(); c.ellipse(q.x, q.y, rx, ry, 0, 0, TAU); chromeFill(c, K, ry, i % 2 === 1, low, q.y);
        if (fine) { c.strokeStyle = K.edge; c.lineWidth = 1; c.beginPath(); c.ellipse(q.x, q.y, rx * 0.86, ry * 0.86, 0, -2.5, -0.9); c.stroke(); } });
      for (let i = 1; i < parts.length; i++) gooBlob(c, K, (parts[i - 1].x + parts[i].x) / 2, 0, parts[i].rx * 0.24, parts[i].ry * 0.8, !live ? 0.25 : asleep ? 0.3 + 0.3 * pulse : 0.5 + 0.5 * pulse, low);
    },
    shield(c, p, g, parts, b) {                                    // a chrome shield over the front of the back
      if (p.caste === "sentry" && g.P) return carapace(c, p, g, g.P);
      const {K, low, fine} = g, xf = b.x0 - b.rx * 0.2, pts = [[xf, -b.ry * 0.3], [xf - b.rx * 0.08, -b.ry * 0.98], [b.cx + b.rx * 0.1, -b.ry * 1.1], [b.cx - b.rx * 0.3, -b.ry * 0.86], [b.cx - b.rx * 0.42, -b.ry * 0.3]];
      poly(c, pts.concat(pts.slice().reverse().map(([x, y]) => [x, -y]))); chromeFill(c, K, b.ry * 1.1, false, low, 0);
      if (fine) { c.strokeStyle = K.edge; c.lineWidth = 1.2; c.beginPath(); c.moveTo(pts[1][0], pts[1][1]); c.lineTo(pts[0][0], pts[0][1]); c.lineTo(pts[0][0], -pts[0][1]); c.lineTo(pts[1][0], -pts[1][1]); c.stroke(); }
    },
    dome(c, p, g, parts, b) {                                      // a green glass dome with a clear flange (tortoise beetle), a sheen that stays put (jewel beetle)
      const {K, low, live, pulse, s, n, fine} = g, q = parts[0], dx = q.x, rx = q.rx * 1.05, ry = q.ry * 1.1, ga = c.globalAlpha;
      c.globalAlpha = ga * 0.2; c.fillStyle = K.gooFlat; c.beginPath(); c.ellipse(dx, 0, rx * 1.2, ry * 1.2, 0, 0, TAU); c.fill(); c.globalAlpha = ga;
      c.beginPath(); c.ellipse(dx, 0, rx, ry, 0, 0, TAU); if (low || !K.live) { c.fillStyle = K.glass; c.fill(); } else paint(c, K.glass, dx, 0, rx, ry);
      if (!fine) { c.fillStyle = K.edge; c.beginPath(); c.ellipse(dx + g.lt.x * rx * 0.4, g.lt.y * ry * 0.45, Math.max(1.2, rx * 0.26), Math.max(1, ry * 0.14), 0, 0, TAU); c.fill(); return; }
      c.strokeStyle = K.hot; c.lineWidth = 1.3;
      for (let i = 1, rings = clamp(n - 2, 1, 3); i <= rings; i++) { c.globalAlpha = ga * (live ? pulse : 0.3) * (0.8 - i * 0.18); c.beginPath(); c.ellipse(dx, 0, rx * (1 - i * 0.25), ry * (1 - i * 0.25), 0, 0, TAU); c.stroke(); }
      c.globalAlpha = ga; const a0 = -(s.hd || 0) - 2.3;
      c.strokeStyle = K.edge; c.lineWidth = 1.8; c.beginPath(); c.ellipse(dx, 0, rx * 0.84, ry * 0.84, 0, a0, a0 + 0.95); c.stroke();
      const px = dx + Math.cos(a0 + 0.45) * rx * 0.5, py = Math.sin(a0 + 0.45) * ry * 0.5; c.beginPath(); c.ellipse(px, py, rx * 0.2, ry * 0.14, 0, 0, TAU); paint(c, K.spec, px, py, rx * 0.2, ry * 0.14);
    },
    sacs(c, p, g, parts, b) {                                      // goop sacs in pairs along the back; they swell with the pulse
      const {K, low, live, pulse, lt} = g, m = low ? 2 : 3;
      for (let i = 0; i < m; i++) for (const side of [-1, 1]) { const x = b.cx + b.rx * (0.5 - i * 0.5), y = side * b.ry * 0.5, r = b.ry * (0.36 + 0.08 * (live ? pulse : 0.3));
        gooBlob(c, K, x, y, r * 1.2, r, live ? 0.95 : 0.4, low); if (!low) { c.fillStyle = K.edge; c.fillRect(x + lt.x * r * 0.4 - 0.8, y + lt.y * r * 0.4 - 0.8, 1.6, 1.6); } }
    },
    pods(c, p, g, parts, b) {                                      // spore pods: ferro beads with a goop seed in each
      const {K, low, live, t, lt} = g, m = low ? 4 : 7, list = [];
      for (let i = 0; i < m; i++) { const k = i / (m - 1), r = Math.max(1.5, b.ry * 0.2); list.push({x: b.cx + b.rx * (0.62 - 1.24 * k), y: (i % 2 ? 1 : -1) * b.ry * 0.36, rx: r, ry: r}); }
      ferro(c, list, null, K, true, lt);
      list.forEach((q, i) => gooBlob(c, K, q.x, q.y, q.rx * 0.6, q.ry * 0.6, live ? 0.6 + 0.4 * Math.sin(t * 2 + i) : 0.3, low));
    },
    fins(c, p, g, parts, b) {                                      // heat fins: thin chrome blades raked back along each flank
      const {K, low, al} = g, m = low ? 2 : 4, lift = 0.5 + 0.5 * al;
      for (let i = 0; i < m; i++) for (const side of [-1, 1]) { const x = b.cx + b.rx * (0.55 - i * 0.36), y0 = side * b.ry * 0.3, y1 = side * b.ry * (1.0 + 0.5 * lift);
        poly(c, [[x, y0], [x - b.rx * 0.34, y1], [x - b.rx * 0.46, y1 - side * b.ry * 0.12], [x - b.rx * 0.16, y0]]); chromeFill(c, K, b.ry * 1.5, i % 2 === 1, low, 0); }
    },
    crest(c, p, g, parts, b) {                                     // a ferro spike crest down the middle of the back, raked back; it stands up when alert
      const {K, low, al, lt, u} = g, m = low ? 3 : clamp(Math.round(b.rx * 2 / (u * 0.55)), 3, 9), h = b.ry * (0.35 + 0.85 * al), w = b.rx * 1.7 / m;
      lit(c, () => { c.beginPath(); for (let i = 0; i < m; i++) { const x = b.cx + b.rx * 0.8 - w * i, k = 0.7 + 0.3 * Math.sin(Math.PI * (i + 0.5) / m); c.moveTo(x, -b.ry * 0.16); c.quadraticCurveTo(x - w * 0.3, 0, x - w * 0.5 - h * k, 0); c.quadraticCurveTo(x - w * 0.3, 0, x, b.ry * 0.16); c.quadraticCurveTo(x + w * 0.2, 0, x, -b.ry * 0.16); c.closePath(); } }, K, lt);
    },
  };
  // HEAD: what is at the front. x0 = the nose of the mass, hh = half the width of the body there.
  const HEAD = {
    pits(c, p, g, x0, hh) {                                        // a sensor plate: a row of pits and two vent slits (it senses, it does not look)
      const {K, low, u, fine} = g, r = Math.max(2.4, hh * 0.72);
      c.beginPath(); c.ellipse(x0 - r * 0.2, 0, r * 0.8, r, 0, -1.45, 1.45); c.closePath(); chromeFill(c, K, r, true, low, 0);
      if (!fine) return;
      c.fillStyle = INK; for (let i = -2; i <= 2; i++) { const a = i * 0.5, d = Math.max(0.9, u * 0.06); c.fillRect(x0 - r * 0.2 + Math.cos(a) * r * 0.52 - d / 2, Math.sin(a) * r * 0.66 - d / 2, d, d); }
    },
    horn(c, p, g, x0, hh) {                                        // one horn on the centre line
      const {K, lt, u} = g, hl = u * 1.3; lit(c, () => poly(c, [[x0 - u * 0.1, -hh * 0.44], [x0 + hl * 0.55, -hh * 0.2], [x0 + hl, 0], [x0 + hl * 0.55, hh * 0.2], [x0 - u * 0.1, hh * 0.44]]), K, lt);
    },
    stag(c, p, g, x0, hh) {                                        // a matched pair of stag jaws
      const {K, lt, u} = g; lit(c, () => { c.beginPath(); for (const side of [-1, 1]) { c.moveTo(x0 - u * 0.12, side * hh * 0.9); c.quadraticCurveTo(x0 + u * 0.75, side * hh * 1.5, x0 + u * 1.0, side * hh * 0.3); c.lineTo(x0 + u * 0.62, side * hh * 0.5); c.quadraticCurveTo(x0 + u * 0.4, side * hh * 0.8, x0 + u * 0.02, side * hh * 0.28); c.closePath(); } }, K, lt);
    },
    snout(c, p, g, x0, hh) {                                       // a weevil snout: a long ferro tube with two elbowed feelers half way along it
      const {K, lt, u, low} = g, sl = u * (1.3 + 0.2 * p.antennae);
      lit(c, () => { c.beginPath(); taper(c, [[x0 - u * 0.2, 0], [x0 + sl * 0.5, 0], [x0 + sl, 0]], Math.max(2, hh * 0.9), Math.max(1.4, hh * 0.42));
        for (const side of [-1, 1]) taper(c, [[x0 + sl * 0.55, side * hh * 0.2], [x0 + sl * 0.75, side * (hh * 0.4 + u * 0.5)], [x0 + sl * 1.05, side * (hh * 0.4 + u * 0.62)]], Math.max(1.2, u * 0.16), 0.5); }, K, lt);
      if (!low) { c.fillStyle = K.edge; c.fillRect(x0 + sl - 1, -0.8, 1.6, 1.6); }
    },
    sickle(c, p, g, x0, hh) {                                      // antlion jaws: two long sickles that close on what it is eating
      const {K, lt, u, t, live, mode} = g, gape = live && mode === "clean" ? 0.15 + 0.35 * Math.abs(Math.sin(t * 9)) : 0.36;
      lit(c, () => { c.beginPath(); for (const side of [-1, 1]) { c.moveTo(x0 - u * 0.14, side * hh * 0.7); c.quadraticCurveTo(x0 + u * 0.7, side * hh * 1.25, x0 + u * 0.95, side * hh * gape); c.quadraticCurveTo(x0 + u * 0.55, side * hh * 0.75, x0 + u * 0.06, side * hh * 0.24); c.closePath(); } }, K, lt);
    },
  };
  // TAIL: what trails behind. xb = the back of the mass, hh = half the width there.
  const TAIL = {
    filaments(c, p, g, xb, hh) {                                   // mayfly: long ferro threads
      const {K, lt, u, live, s, low} = g, tl = u * (p.caste === "courier" ? 1.6 : 1.0), sway = live && g.walking ? Math.sin((s.gait || 0) * 0.5) * u * 0.12 : 0, w = Math.max(1.4, u * 0.17);
      lit(c, () => { c.beginPath(); for (const side of [-1, 0, 1]) { if (side === 0 && (low || p.caste !== "courier")) continue; taper(c, [[xb + u * 0.15, side * hh * 0.28], [xb - tl * 0.5, side * hh * 0.62 + sway], [xb - tl * (side ? 1 : 1.25), side * hh * (p.caste === "courier" ? 1.0 : 0.5) - sway]], w, 0.5); } }, K, lt);
    },
    pincers(c, p, g, xb, hh) {                                     // earwig: chrome forceps
      const {K, low, u} = g, pl = u * 1.0;
      c.beginPath(); for (const side of [-1, 1]) { c.moveTo(xb + u * 0.1, side * hh * 0.5); c.quadraticCurveTo(xb - pl * 0.7, side * hh * 1.25, xb - pl, side * hh * 0.12); c.quadraticCurveTo(xb - pl * 0.6, side * hh * 0.7, xb + u * 0.1, side * hh * 0.16); c.closePath(); }
      chromeFill(c, K, hh * 1.2, true, low, 0);
    },
    mast(c, p, g, xb, hh) {                                        // an antenna mast: one long spine with a bright bead at its tip, and it ticks
      const {K, lt, u, t, live, low} = g, ml = u * (1.4 + 0.3 * p.antennae), tick = live ? Math.round(Math.sin(t * 2.2) * 2) * 0.04 : 0, tx = xb - ml * Math.cos(tick), ty = ml * Math.sin(tick);
      lit(c, () => { c.beginPath(); taper(c, [[xb + u * 0.1, 0], [(xb + tx) / 2, ty / 2], [tx, ty]], Math.max(1.6, u * 0.2), 0.6); }, K, lt);
      gooBlob(c, K, tx, ty, Math.max(1.6, u * 0.2), Math.max(1.6, u * 0.2), live ? 0.95 : 0.3, low);
    },
    drip(c, p, g, xb, hh) {                                        // a goop drip tail: a string of drops that stretches as it walks
      const {K, low, u, live, flex} = g;
      for (let k = 0; k < (low ? 2 : 4); k++) { const r = Math.max(1, hh * (0.6 - k * 0.12)); gooBlob(c, K, xb - u * (0.2 + k * (0.36 + 0.08 * flex)), 0, r * 1.25, r, live ? 0.9 - k * 0.14 : 0.3, low); }
    },
  };
  // WINGS. "under" ones are drawn before the body, the rest over it. The moth's scanline wings are the glitch moth's alone.
  const WINGS = {
    cicada(c, p, g, parts, b) {                                    // two glassy wings folded over the back
      const {K, low, fine, lt} = g, ga = c.globalAlpha;
      for (const side of [-1, 1]) { const wx = b.cx - b.rx * 0.32, wy = side * b.ry * 0.44, rx = b.rx * 0.84, ry = b.ry * 0.4;
        c.globalAlpha = ga * 0.5; c.beginPath(); c.ellipse(wx, wy, rx, ry, side * 0.16, 0, TAU); if (low || !K.live) { c.fillStyle = K.glass; c.fill(); } else paint(c, K.glass, wx, wy, rx, ry);
        if (fine) { c.strokeStyle = K.edge; c.globalAlpha = ga * 0.55; c.lineWidth = 1; c.beginPath(); c.moveTo(b.cx + b.rx * 0.4, side * b.ry * 0.3); c.lineTo(b.cx - b.rx, side * b.ry * 0.54); c.stroke(); } }
      c.globalAlpha = ga;
    },
    dragonfly(c, p, g, parts, b) {                                 // four long glass wings held out flat; they tremble when it moves
      const {K, low, t, live, lt} = g, ga = c.globalAlpha, sh = live && g.walking ? Math.sin(t * 38) * 0.05 : 0, wl = b.ry * 2.5 + b.rx * 0.5;
      for (const [x, a] of [[b.cx + b.rx * 0.3, 1.38], [b.cx + b.rx * 0.02, 1.86]]) for (const side of [-1, 1]) { const an = side * (a + sh), wx = x + Math.cos(an) * wl * 0.5, wy = Math.sin(an) * wl * 0.5;
        c.globalAlpha = ga * 0.55; c.beginPath(); c.moveTo(wx + Math.cos(an) * wl * 0.5, wy + Math.sin(an) * wl * 0.5); c.ellipse(wx, wy, wl * 0.5, wl * 0.11, an, 0, TAU); if (low || !K.live) { c.fillStyle = K.glass; c.fill(); } else paint(c, K.glass, wx, wy, wl * 0.5, wl * 0.5);
        if (!low) { c.globalAlpha = ga * 0.6; c.strokeStyle = K.edge; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + Math.cos(an) * wl * 0.96, Math.sin(an) * wl * 0.96); c.stroke(); } }
      c.globalAlpha = ga;
    },
    cases(c, p, g, parts, b) {                                     // beetle wing cases: two gunmetal covers that crack open and show the goop glow under them
      const {K, low, al, live, pulse} = g, open = 0.06 + 0.3 * al, x = b.cx + b.rx * 0.2;
      gooBlob(c, K, b.cx - b.rx * 0.3, 0, b.rx * 0.6, b.ry * (0.2 + 0.7 * al), live ? 0.5 + 0.5 * pulse : 0.25, low);
      for (const side of [-1, 1]) { c.save(); c.translate(x, 0); c.rotate(side * open);
        c.beginPath(); c.moveTo(0, side * b.ry * 0.04); c.quadraticCurveTo(-b.rx * 0.2, side * b.ry * 1.25, -b.rx * 0.9, side * b.ry * 0.86); c.quadraticCurveTo(-b.rx * 1.3, side * b.ry * 0.4, -b.rx * 1.2, side * b.ry * 0.04); c.closePath();
        chromeFill(c, K, b.ry * 1.1, true, low, 0); c.restore(); }
    },
  };
  const UNDER_WINGS = Object.freeze({dragonfly: true});
  // HINTS of the machine half: small, on the back, only when there is room to read them.
  const HINT = {
    dish(c, p, g, b) { const {K, low, u} = g, r = Math.max(2.2, u * 0.3), x = b.cx - b.rx * 0.45; c.beginPath(); c.ellipse(x, 0, r, r, 0, 0, TAU); chromeFill(c, K, r, false, low, 0); c.fillStyle = INK; c.fillRect(x + r * 0.2 - 0.8, -r * 0.3 - 0.8, 1.6, 1.6); },
    vents(c, p, g, b) { const {u} = g; c.fillStyle = "rgba(2,5,3,.85)"; for (let i = 0; i < 3; i++) for (const side of [-1, 1]) c.fillRect(b.cx - b.rx * (0.3 + i * 0.16), side * b.ry * 0.5 - 0.6, Math.max(2, u * 0.26), 1.2); },
    rivets(c, p, g, b) { const {K} = g; c.fillStyle = K.edge; for (let i = 0; i < 5; i++) c.fillRect(b.cx + b.rx * (0.6 - i * 0.3) - 0.6, -0.6, 1.2, 1.2); },
  };


  // ---- part specs and the optional sprite path (pass 4) ----
  // Every drawn part has a stable name ("slot.part"), an anchor on the creature (where its pivot sits, in the creature's
  // own frame: x forward, in units of the body's half length hx and half width hw), a bounding box in units of u (the
  // creature's size unit), and a pivot inside that box (0..1). That is all a rendered image needs to replace the
  // procedural drawing: SPRITES[name][mood] may hold an already-loaded local image, set by the page with setSprites();
  // with no image (the case today) the procedural part is drawn. This file never loads anything itself.
  const MOODS = Object.freeze(["calm", "focused", "alert", "playful"]);
  const PART_SPECS = Object.freeze({
    "back.caps": {anchor: [0, 0], box: [1.1, 0.9], pivot: [0.5, 0.5], per: "segment"}, "back.cocoon": {anchor: [0, 0], box: [1.3, 2.0], pivot: [0.5, 0.5], per: "segment"},
    "back.shield": {anchor: [0.1, 0], box: [2.6, 2.6], pivot: [0.5, 0.5]}, "back.dome": {anchor: [-0.16, 0], box: [3.0, 2.6], pivot: [0.5, 0.5]},
    "back.sacs": {anchor: [0, 0], box: [2.6, 1.8], pivot: [0.5, 0.5]}, "back.pods": {anchor: [0, 0], box: [2.8, 1.4], pivot: [0.5, 0.5]},
    "back.fins": {anchor: [0, 0], box: [2.8, 3.2], pivot: [0.5, 0.5]}, "back.crest": {anchor: [0, 0], box: [3.2, 1.6], pivot: [0.5, 0.5]},
    "head.pits": {anchor: [1, 0], box: [1.0, 1.4], pivot: [0.3, 0.5]}, "head.horn": {anchor: [1, 0], box: [1.6, 0.9], pivot: [0.08, 0.5]},
    "head.stag": {anchor: [1, 0], box: [1.4, 2.2], pivot: [0.1, 0.5]}, "head.snout": {anchor: [1, 0], box: [2.0, 1.6], pivot: [0.1, 0.5]}, "head.sickle": {anchor: [1, 0], box: [1.3, 2.0], pivot: [0.1, 0.5]},
    "tail.filaments": {anchor: [-1, 0], box: [2.2, 1.8], pivot: [0.93, 0.5]}, "tail.pincers": {anchor: [-1, 0], box: [1.2, 1.8], pivot: [0.9, 0.5]},
    "tail.mast": {anchor: [-1, 0], box: [2.0, 0.6], pivot: [0.95, 0.5]}, "tail.drip": {anchor: [-1, 0], box: [1.9, 1.0], pivot: [0.92, 0.5]},
    "wings.cicada": {anchor: [-0.3, 0], box: [3.0, 2.2], pivot: [0.5, 0.5]}, "wings.dragonfly": {anchor: [0.15, 0], box: [2.6, 6.4], pivot: [0.5, 0.5]}, "wings.cases": {anchor: [0.2, 0], box: [3.0, 2.8], pivot: [0.85, 0.5]},
    "hint.dish": {anchor: [-0.45, 0], box: [0.7, 0.7], pivot: [0.5, 0.5]}, "hint.vents": {anchor: [-0.5, 0], box: [1.2, 1.2], pivot: [0.5, 0.5]}, "hint.rivets": {anchor: [0, 0], box: [2.4, 0.3], pivot: [0.5, 0.5]},
    "hint.connector": {anchor: [-0.5, 0], box: [0.8, 0.55], pivot: [0.5, 0.5]},
  });
  let SPRITES = null;
  function setSprites(map) { SPRITES = map && typeof map === "object" ? map : null; return !!SPRITES; }
  // Draw the image for a part if the page supplied one for this mood, else run the procedural drawing. Returns true for an image.
  function part(c, name, g, proc) {
    const sp = SPRITES && SPRITES[name], img = sp && (sp[g.mood || "calm"] || sp.calm), k = PART_SPECS[name];
    if (!img || !k || g.low || !(img.width > 0) || typeof c.drawImage !== "function") { proc(); return false; }
    const w = k.box[0] * g.u, h = k.box[1] * g.u; c.drawImage(img, k.anchor[0] * (g.L / 2) - k.pivot[0] * w, k.anchor[1] * g.hw - k.pivot[1] * h, w, h); return true;
  }

  // Draw one creature at the origin's current transform position (the caller translates to its x, y).
  // o: {r, col, lime, live, low, t, dt, mode, carrying, mood, hatch (0..1, 1 = fully out), alert (0..1, optional: a still
  //     picture), parts (optional: the capture stage shows one part at a time)}
  function drawBug(c, m, s, o) {
    const p0 = phenotype(m), live = o.live !== false, t = live ? o.t || 0 : 0, mode = o.mode || "", low = !!o.low, dt = live ? o.dt || 0 : 0;
    // a TV or a slow screen draws fewer parts of the same creature (never a different one)
    const p = low ? Object.assign({}, p0, {segments: Math.min(p0.segments, 4), legPairs: Math.min(p0.legPairs, 3)}) : Object.assign({}, p0);
    p.parts = Object.assign({}, p0.parts, o.parts || null);
    const asleep = mode === "asleep" || mode === "dormant", tucked = asleep || mode === "doze" || mode === "wait" || p.parts.legs === "stub";
    const active = live && (mode === "carry" || mode === "run" || mode === "alert" || mode === "hunt" || mode === "clean" || mode === "feed" || mode === "gather") ? 1 : 0;
    const full = (o.r || 8) * p.scale, u = full * clamp(o.hatch === undefined ? 1 : o.hatch, 0.05, 1), n = p.segments;
    const G = legs(p, s, u, tucked), L = G.L, hw = G.hw;
    s.stride = G.stride; pose(s, dt);
    s.al = clamp((s.al || 0) + (active - (s.al || 0)) * Math.min(1, dt * 5), 0, 1);                      // spikes rise over a fifth of a second, and melt back
    const al = Number.isFinite(o.alert) ? clamp(o.alert, 0, 1) : s.al;
    if (Number.isFinite(o.tintHue)) p.hue = o.tintHue;
    const K = palette(c, p.hue, live, o.col), ga = c.globalAlpha, lt = lightIn(s.hd, u);
    // at on-screen size the fine work would turn to green noise: below this it is a bold black shape, one accent, one glow
    const fine = !low && u >= 12.5;
    // the core's pulse: slow and dim asleep, quick while it works. This is what shows in the goop.
    const pulse = !live ? 0 : asleep ? 0.3 + 0.12 * Math.sin(t * 0.8 + m.uid) : 0.62 + 0.2 * Math.sin(t * (active ? 6.5 : 2.2) + m.uid) + 0.12 * p.glow;
    // servo settle: a short damped overshoot when it stops, then stillness (no organic bobbing)
    const settle = live && !asleep ? 1 + 0.07 * Math.exp(-(s.still || 0) * 6) * Math.cos((s.still || 0) * 34) : 1;
    const walking = live && !tucked && Math.hypot(s.vx || 0, s.vy || 0) > 4, flex = walking ? Math.abs(Math.sin(s.gait || 0)) : 0;
    const g = {L, hw, u, u0: u, n, t, live, low, fine, asleep, tucked, pulse, K, s, al, flex, walking, mode, stride: G.stride, lt, mood: MOODS.includes(o.mood) ? o.mood : "calm"};
    c.save(); c.rotate(s.hd || 0); c.scale(1, settle);
    if (live && !low && o.hatch !== undefined && o.hatch < 1) {                                          // it comes out of a drop of goop
      const R = full * (p.len + 0.6), h = o.hatch; gooBlob(c, K, 0, 0, R * (1.05 - 0.35 * h), R * (0.8 - 0.25 * h), 0.85 * (1 - h), false);
      c.beginPath(); c.ellipse(-R * 0.25, -R * 0.3, R * 0.22, R * 0.1, 0, 0, TAU); c.globalAlpha = ga * (1 - h); paint(c, K.spec, -R * 0.25, -R * 0.3, R * 0.22, R * 0.1); c.globalAlpha = ga; }
    if (live && !low) gooBlob(c, K, 0, 0, L * 0.5 + u * 0.6, hw + u * 0.65, p.mix ? 0.42 : fine ? 0.3 : 0.26, false);   // its own light on the ground: this is what the black body reads against (a chimera is gooier)
    if (walking && fine) drips(c, p, g);
    limbs(c, G.legs, G.type, u, K, low, lt, {jumper: p.parts.jumper && !tucked});
    const tailPart = TAIL[p.parts.tail], hx = L / 2;
    if (tailPart) part(c, "tail." + p.parts.tail, g, () => tailPart(c, p, g, -hx, hw * (p.caste === "sentry" ? 0.5 : 0.8)));
    if (p.parts.wings && UNDER_WINGS[p.parts.wings]) WINGS[p.parts.wings](c, p, g, null, {cx: 0, rx: hx, ry: hw, x0: hx, x1: -hx});
    const parts = MASS[p.caste](c, p, g);
    let x0 = -1e9, x1 = 1e9, by = 0; for (const q of parts) { x0 = Math.max(x0, q.x + q.rx); x1 = Math.min(x1, q.x - q.rx); by = Math.max(by, q.ry); }
    const b = {cx: (x0 + x1) / 2, rx: (x0 - x1) / 2, ry: by, x0, x1};
    if (BACK[p.parts.back]) part(c, "back." + p.parts.back, g, () => BACK[p.parts.back](c, p, g, parts, b));
    if (p.parts.back2 && BACK[p.parts.back2] && p.parts.back2 !== p.parts.back) BACK[p.parts.back2](c, p, g, parts, b);   // a chimera's second growth
    if (p.parts.wings && !UNDER_WINGS[p.parts.wings] && WINGS[p.parts.wings]) part(c, "wings." + p.parts.wings, g, () => WINGS[p.parts.wings](c, p, g, parts, b));
    g.box = p.parts.back === "dome" ? {cx: parts[0].x, rx: parts[0].rx, ry: parts[0].ry * 1.04} : {cx: b.cx, rx: b.rx * 0.94, ry: b.ry * 0.9};
    skin(c, m.body, p, g);
    if (p.parts.lantern && live) { const q = parts[p.caste === "grazer" ? 0 : p.caste === "sentry" ? 1 : 0], lx = q.x - q.rx * 0.5, k = 0.5 + 0.5 * Math.sin(t * 2.4);   // a firefly lantern: every lantern keeps the same beat, so a pair is in step
      gooBlob(c, K, lx, 0, q.rx * (0.7 + 0.5 * k), q.ry * (0.8 + 0.4 * k), 0.35 + 0.6 * k, low); }
    // the core light on the back: a bead of bright goop that beats with the work
    if (live) { const cx = p.parts.back === "dome" ? parts[0].x : p.caste === "sentry" ? L * 0.1 : 0, cr = Math.max(1.8, u * (0.2 + 0.08 * active) * (0.8 + 0.5 * pulse)); gooBlob(c, K, cx, 0, cr * 1.7, cr * 1.7, clamp(0.5 + pulse * 0.6, 0, 1), low);
      c.fillStyle = K.edge; c.fillRect(cx - 0.8, -0.8, 1.6, 1.6); }
    // the front: the head part of its line (the sentry's horn or jaws belong to its carapace), then a crest if it has one
    const headPart = p.caste === "sentry" ? null : HEAD[p.parts.head], nose = p.caste === "cleaner" ? hx + L / n * 0.22 : x0, hh = hw * (p.caste === "grazer" ? 0.52 : p.caste === "courier" ? 0.9 : 0.8);
    if (headPart) part(c, "head." + p.parts.head, g, () => headPart(c, p, g, nose - u * 0.06, hh));
    if (p.parts.crest && fine) {                                   // treehopper: a ferro helmet raked back over the body, with a prong each side
      const k = p.parts.crest, cx0 = x0 - u * 0.3, cl = u * (1.2 + 0.5 * k);
      lit(c, () => { c.beginPath(); c.moveTo(cx0 + u * 0.3, 0); c.quadraticCurveTo(cx0, -hw * 0.5, cx0 - cl, 0); c.quadraticCurveTo(cx0, hw * 0.5, cx0 + u * 0.3, 0); c.closePath();
        for (const side of [-1, 1]) { c.moveTo(cx0, side * hw * 0.3); c.lineTo(cx0 - u * 0.5, side * (hw + u * (0.4 + 0.15 * k))); c.lineTo(cx0 - u * 0.5, side * hw * 0.3); c.closePath(); } }, K, lt);
      c.strokeStyle = K.edge; c.lineWidth = 1; c.beginPath(); c.moveTo(cx0 + u * 0.1, lt.y * hw * 0.12); c.lineTo(cx0 - cl * 0.7, lt.y * hw * 0.06); c.stroke(); }
    // feelers (no eyes, no face): ferro threads with one joint, and they tick rather than sway
    if (p.antennae > 0.2 && p.parts.head !== "snout") {
      const al2 = u * p.antennae * (tucked && mode !== "doze" ? 0.5 : 1), tick = live && !asleep ? Math.round(Math.sin(t * 2.6 + m.uid * 1.9) * 2) * 0.09 : 0, ax = p.caste === "sentry" ? L * 0.4 : nose - 1, yb = p.caste === "sentry" ? 0.5 : 0.25, shown = [];
      for (const side of [-1, 1]) {
        if (mode === "doze" && side < 0) continue;                 // one feeler up
        const a = side * ((p.caste === "courier" ? 0.9 : p.caste === "sentry" ? 1.15 : 0.5) + tick * side);
        shown.push([[ax, side * hw * yb], [ax + Math.cos(a) * al2 * 0.55, side * hw * yb + Math.sin(a) * al2 * 0.55], [ax + Math.cos(a * 1.5) * al2, side * hw * yb + Math.sin(a * 1.5) * al2]]);
      }
      if (shown.length) lit(c, () => { c.beginPath(); for (const pts of shown) taper(c, pts, Math.max(1.5, u * 0.18), 0.5); }, K, lt);
    }
    extras(c, m, p, g);
    if (fine && HINT[p.parts.hint]) part(c, "hint." + p.parts.hint, g, () => HINT[p.parts.hint](c, p, g, b));
    if (o.carrying && live) { c.fillStyle = o.lime || K.hot; c.fillRect(-u * 0.34, -u * 0.34, u * 0.68, u * 0.68); c.strokeStyle = INK; c.lineWidth = 1; c.strokeRect(-u * 0.34, -u * 0.34, u * 0.68, u * 0.68); }
    c.globalAlpha = ga; c.restore();
    return p;
  }

  // Where it was born shows on its shell, in the same four idioms the older life has always worn: the Pi's dither, the
  // laptop's ASCII, the phone's pixels, the TVs' scanlines. It is inherited (body look), so it travels with the creature
  // and a hybrid can wear one idiom on the shell and glow in another's hue.
  function skin(c, style, p, g) {
    const {L, hw, u, t, live, low, K} = g, ga = c.globalAlpha, cx = p.dome ? -L * 0.08 : 0, rx = p.dome ? L * 0.4 : L * 0.5, ry = p.dome ? hw * 1.06 : hw * 0.96;
    if (rx < 5) return;
    c.save(); c.beginPath(); c.ellipse(cx, 0, rx, ry, 0, 0, TAU); c.clip(); c.globalAlpha = ga * (live ? 0.5 : 0.3); c.fillStyle = K.rim; c.strokeStyle = K.rim; c.lineWidth = 1;
    if (style === "scan") { const st = low ? 4 : 3; for (let y = -ry; y <= ry; y += st) c.fillRect(cx - rx, Math.round(y), rx * 2, 1);
      if (live && !low) { c.globalAlpha = ga * 0.9; c.fillStyle = K.hot; const y = -ry + ((((t * 9) % (ry * 2)) + ry * 2) % (ry * 2)); c.fillRect(cx - rx, Math.round(y), rx * 2, 1); } }
    else if (style === "pixel") { const q = Math.max(3, Math.round(u * 0.3)); for (let x = -rx; x < rx; x += q * 2) for (let y = -ry; y < ry; y += q * 2) { const on = ((Math.round((x + rx) / q) + Math.round((y + ry) / q) * 3) % 5) < 2; if (on) c.fillRect(Math.round(cx + x), Math.round(y), q, q); } }
    else if (style === "ascii") {                                 // strokes shaped like + / : = (drawn, never text)
      const q = Math.max(5, u * (low ? 0.8 : 0.55)), h = q * 0.32; c.beginPath(); let k = 0;
      for (let x = -rx + q * 0.5; x < rx; x += q) for (let y = -ry + q * 0.5; y < ry; y += q) { const X = cx + x, g2 = (k++) % 4;
        if (g2 === 0) { c.moveTo(X - h, y); c.lineTo(X + h, y); c.moveTo(X, y - h); c.lineTo(X, y + h); }
        else if (g2 === 1) { c.moveTo(X - h, y + h); c.lineTo(X + h, y - h); }
        else if (g2 === 2) { c.moveTo(X - h, y - h * 0.5); c.lineTo(X + h, y - h * 0.5); c.moveTo(X - h, y + h * 0.5); c.lineTo(X + h, y + h * 0.5); }
        else { c.rect(X - 0.6, y - h, 1.2, 1.2); c.rect(X - 0.6, y + h - 1.2, 1.2, 1.2); } }
      c.stroke(); }
    else { const q = low ? 4 : 3; for (let x = -rx; x < rx; x += q) for (let y = -ry; y < ry; y += q) { if (((Math.round((x + rx) / q) + Math.round((y + ry) / q)) & 1) === 0) c.fillRect(Math.round(cx + x), Math.round(y), 1.2, 1.2); } }   // dither
    c.globalAlpha = ga; c.restore();
  }

  // The parts that come from real insects, from a chimera's microbe side, and the robot-capable mark. Drawn over the
  // body in the creature's own frame, in the same three materials.
  function extras(c, m, p, g) {
    const {L, hw, u, t, live, low, asleep, pulse, K} = g, ga = c.globalAlpha, uid = m.uid | 0;
    c.lineCap = "round"; c.lineJoin = "round";
    const blade = (lw) => { c.strokeStyle = K.rim; c.lineWidth = lw; c.stroke(); c.fillStyle = K.ink; c.fill(); };
    if (!p.shield && (p.mix & MIX.horn)) {                        // a horn from the family's other side: one spike on the centre line
      const x0 = L * 0.5, hl = u * 1.3; lit(c, () => poly(c, [[x0 - u * 0.1, -hw * 0.34], [x0 + hl * 0.6, -hw * 0.16], [x0 + hl, 0], [x0 + hl * 0.6, hw * 0.16], [x0 - u * 0.1, hw * 0.34]]), K, g.lt || LT0); }
    if (p.raptor && !low) {                                       // mantis: folded raptorial forelimbs
      const snap = live && !asleep ? Math.round(Math.sin(t * 1.7 + uid) * 1.4) * 0.12 : 0;
      c.beginPath(); for (const side of [-1, 1]) taper(c, [[L * 0.34, side * hw * 0.5], [L * 0.5 + u * 0.5, side * (hw * 0.95 + snap * u)], [L * 0.5 + u * 0.1, side * hw * 0.5]], Math.max(2, u * 0.3), 0.8);
      blade(1.6); }
    for (let i = 0; i < p.shells; i++) {                          // assassin bug: it wears the shells it has eaten
      c.globalAlpha = ga * 0.9; c.beginPath(); c.ellipse(-L * 0.12 - i * u * 0.2, ((uid + i) % 3 - 1) * hw * 0.2, u * 0.36, u * 0.26, i * 0.9 + uid, 0, TAU); c.fillStyle = low || !K.live ? "#4d5c57" : "#39453f"; c.fill(); c.strokeStyle = K.rim; c.lineWidth = 1; c.stroke(); }
    c.globalAlpha = ga;
    if (p.mix) {                                                  // a chimera: parts of the microbe side on the insect chassis, and more goop
      const wob = live ? Math.sin(t * 1.3 + uid) : 0;
      if (p.mix & MIX.membrane) { gooBlob(c, K, 0, 0, L * 0.6 + u * (0.4 + 0.06 * wob), hw + u * (0.6 - 0.06 * wob), 0.4, low);
        c.globalAlpha = ga * 0.55; c.strokeStyle = K.rim; c.lineWidth = 1; c.beginPath(); c.ellipse(0, 0, L * 0.56 + u * (0.3 + 0.05 * wob), hw + u * (0.5 - 0.05 * wob), 0, 0, TAU); c.stroke(); c.globalAlpha = ga; }
      if (p.mix & MIX.flagellum) { const pts = [[-L / 2, 0]]; for (let k = 1; k <= 8; k++) pts.push([-L / 2 - k * u * 0.24, Math.sin(k * 0.9 + (live ? t * 5 : 0)) * u * 0.24 * (k / 8 + 0.3)]);
        c.beginPath(); if (low) { c.moveTo(pts[0][0], pts[0][1]); for (const q of pts) c.lineTo(q[0], q[1]); } else taper(c, pts, Math.max(1.6, u * 0.24), 0.5); c.strokeStyle = K.rim; c.lineWidth = 1.4; c.stroke(); if (!low) { c.fillStyle = K.ink; c.fill(); } }
      if (p.mix & MIX.cilia) { c.strokeStyle = K.hot; c.lineWidth = 1; c.globalAlpha = ga * 0.8; c.beginPath(); const nc = low ? 10 : 22; for (let k = 0; k < nc; k++) { const a = (k / nc) * TAU, cx = Math.cos(a) * (L * 0.5 + u * 0.1), cy = Math.sin(a) * (hw + u * 0.1), w2 = live ? Math.sin(t * 6 + k) * 0.25 : 0; c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a + w2) * u * 0.4, cy + Math.sin(a + w2) * u * 0.4); } c.stroke(); c.globalAlpha = ga; }
      if (p.mix & MIX.nucleus) { gooBlob(c, K, -L * 0.1, 0, u * 0.7, u * 0.7, 0.45 + 0.35 * pulse, low); ferro(c, [{x: -L * 0.1, y: 0, rx: u * 0.3, ry: u * 0.27}], null, K, low); }
      if (p.mix & MIX.spores) for (let k = 0; k < 5; k++) { const a = k * 1.26 + uid, rr = Math.max(1.4, u * (0.14 + 0.07 * (k % 3))); gooBlob(c, K, Math.cos(a) * L * 0.26, Math.sin(a) * hw * 0.5, rr, rr, 0.55 + 0.4 * Math.sin((live ? t * 2 : 0) + k), low); }
    }
    if (p.robot) {                                                // robot-capable: a chrome connector plate with two pins on the back
      const x = p.dome ? -L * 0.34 : p.shield ? -L * 0.3 : -L * 0.22, w = Math.max(5, u * 0.7), h = Math.max(3.5, u * 0.46);
      c.beginPath(); c.rect(x - w / 2, -h / 2, w, h); chromeFill(c, K, h / 2, false, low, 0); c.strokeStyle = K.hot; c.lineWidth = 1.2; c.stroke();
      c.fillStyle = INK; c.fillRect(x - w * 0.28, -1, 2, 2); c.fillRect(x + w * 0.28 - 2, -1, 2, 2);
    }
    c.lineCap = "butt"; c.lineJoin = "miter";
  }

  // The older life in the same world (pass 3): a goop membrane round it and a ferro nucleus in it. Its own look, and the
  // dither, ASCII, pixel or scan idiom it was born with, are drawn between the two exactly as they always were.
  function membrane(c, m, r, o) {
    const q = o || {}; if (q.live === false) return;
    const K = palette(c, 148 + ((m.uid | 0) % 4) * 6, true), t = q.t || 0, w = 1 + 0.05 * Math.sin(t * 1.7 + (m.uid | 0)), ga = c.globalAlpha;
    gooBlob(c, K, 0, 0, r * 1.55 * w, r * 1.55 / w, 0.4, !!q.low);
    if (!q.low) { c.globalAlpha = ga * 0.5; c.strokeStyle = K.rim; c.lineWidth = 1; c.beginPath(); c.ellipse(0, 0, r * 1.3 * w, r * 1.3 / w, 0, 0, TAU); c.stroke(); c.globalAlpha = ga; }
  }
  function nucleus(c, m, r, o) {
    const q = o || {}, k = Math.max(2, r * 0.3);
    ferro(c, [{x: r * 0.2, y: r * 0.14, rx: k, ry: k * 0.9}], null, palette(c, 150, q.live !== false, q.col), !!q.low);
  }

  // ---- glitch. One helper for every kind of life and for the moth. level 1 = the harmless inherited shimmer (one thin
  // slice, faint); level 2 = a real error nearby (three slices slip sideways, a green and magenta split, a few broken
  // pixels behind). The slip changes 2.5 times a second at most, never flashes the whole shape, and with reduced motion
  // it is one fixed offset. draw(tintHue|null, alpha) renders the creature once at the current transform. ----
  const GLITCH_HZ = 2.5;
  function glitch(c, R, t, level, seed, still, draw) {
    draw(null, 1);
    if (!level) return;
    const step = still ? 0 : Math.floor((t || 0) * GLITCH_HZ), rnd = (k) => { const h = hash(String(seed | 0) + ":" + step + ":" + k); return (h % 1000) / 1000; };
    const bands = level > 1 ? 3 : 1, amp = R * (level > 1 ? 0.34 : 0.12), ga = c.globalAlpha;
    if (level === 1 && !still && rnd(9) < 0.5) return;              // the shimmer comes and goes
    for (let b = 0; b < bands; b++) {
      const y = (rnd(b) * 2 - 1) * R * 0.7, h = R * (0.08 + 0.14 * rnd(b + 3)), dx = (rnd(b + 6) * 2 - 1) * amp;
      c.save(); c.beginPath(); c.rect(-R * 1.5, y - h / 2, R * 3, h); c.clip();
      c.clearRect(-R * 1.5, y - h / 2, R * 3, h);                                        // the slice leaves its place (the canvas is a clear overlay: nothing is painted over the page)
      c.translate(dx, 0); draw(null, 1);
      if (level > 1) { c.globalAlpha = ga * 0.4; c.translate(-amp * 0.5, 0); draw(150, 0.4); c.translate(amp, 0); draw(312, 0.4); c.globalAlpha = ga; }
      c.restore();
    }
    if (level > 1) { c.fillStyle = hsl(312, 90, 62, 0.8); for (let k = 0; k < 5; k++) { const px = -R * (1.1 + rnd(20 + k) * 1.2), py = (rnd(30 + k) * 2 - 1) * R * 0.7, q = 2 + Math.floor(rnd(40 + k) * 3); if (k % 2) c.fillStyle = hsl(150, 90, 60, 0.8); c.fillRect(Math.round(px), Math.round(py), q, q); } }
  }
  const drawLife = (c, m, s, o, level) => glitch(c, (o.r || 8) * 2.4, o.t || 0, level | 0, m.uid | 0, !!o.still, (tint, a) => drawBug(c, m, s, tint === null ? o : Object.assign({}, o, {tintHue: tint, dt: 0})));

  // ---- the glitch moth: the literal bug, and the showpiece (pass 3: "a bigger glitch moth"). Not a member of the
  // colony and never saved: one flutters for each real error and it is gone when the error is. Its broad wings are built
  // from scanline slices that each slip sideways; green and magenta pull apart behind them; a ghost of it lags to one
  // side; broken pixels trail away. The slips change 2.5 times a second at most and nothing ever flashes whole. With
  // reduced motion it is one fixed picture. o: {r, t, still, n (which moth), hd, low} ----
  const MOTH_SCALE = 1.7;                                       // against the pass 2 moth: 2.2 times the wingspan
  function wingsPath(c, u, flap) {
    c.beginPath();
    for (const side of [-1, 1]) {
      c.moveTo(u * 0.4, side * u * 0.12); c.quadraticCurveTo(u * 1.55, side * u * 0.9 * flap, u * 1.15, side * u * 2.25 * flap); c.quadraticCurveTo(u * 0.5, side * u * 2.6 * flap, -u * 0.45, side * u * 1.9 * flap); c.quadraticCurveTo(-u * 0.3, side * u * 0.9 * flap, -u * 0.1, side * u * 0.12); c.closePath();   // forewing
      c.moveTo(-u * 0.1, side * u * 0.12); c.quadraticCurveTo(-u * 0.5, side * u * 1.3 * flap, -u * 0.9, side * u * 1.55 * flap); c.quadraticCurveTo(-u * 1.5, side * u * 1.5 * flap, -u * 1.75, side * u * 0.95 * flap); c.quadraticCurveTo(-u * 1.2, side * u * 0.5 * flap, -u * 0.85, side * u * 0.12); c.closePath();   // hindwing
    }
  }
  function drawMoth(c, o) {
    const low = !!o.low, still = !!o.still, n = o.n | 0, u = (o.r || 9) * MOTH_SCALE, t = o.t || 0, flap = still ? 0.92 : 0.74 + 0.26 * Math.abs(Math.sin(t * 6 + n));
    const step = still ? 0 : Math.floor(t * GLITCH_HZ), rnd = (k) => (hash("moth:" + n + ":" + step + ":" + k) % 1000) / 1000;
    const K = palette(c, 150, true), ga = c.globalAlpha, hd = o.hd || 0, R0 = u * 2.8, bands = low ? 8 : clamp(Math.round(R0 * 2 / 5), 12, 24), pitch = R0 * 2 / bands, amp = u * 0.5;
    c.save(); c.rotate(hd);
    for (let k = 0, nk = low ? 5 : 12; k < nk; k++) {              // the broken pixels it leaves behind
      const far = rnd(50 + k), px = -u * (1.9 + far * 2.6), py = (rnd(70 + k) * 2 - 1) * u * 1.5, q = 2 + Math.floor(rnd(90 + k) * 4);
      c.globalAlpha = ga * (0.85 - far * 0.6); c.fillStyle = k % 3 === 0 ? hsl(312, 92, 62) : k % 3 === 1 ? hsl(150, 95, 60) : "#eafff2"; c.fillRect(Math.round(px), Math.round(py), q, q); }
    if (!low) { c.globalAlpha = ga * 0.13; c.save(); c.translate(-u * 0.55, u * 0.4); wingsPath(c, u, flap); c.fillStyle = hsl(150, 90, 60); c.fill(); c.restore(); }   // the ghost double
    c.globalAlpha = ga; c.restore();
    c.globalAlpha = ga * 0.55;                                    // green and magenta pulled apart, sideways on the screen
    for (const [dx, col] of [[-amp * 0.34, hsl(150, 100, 55)], [amp * 0.34, hsl(312, 95, 58)]]) { c.save(); c.translate(dx, 0); c.rotate(hd); wingsPath(c, u, flap); c.fillStyle = col; c.fill(); c.restore(); }
    c.globalAlpha = ga;
    for (let b = 0; b < bands; b++) {                             // the wings, one scanline slice at a time; the slices lie level with the screen
      const y = -R0 + b * pitch, big = rnd(b) > 0.72, dx = (rnd(b + 20) * 2 - 1) * amp * (big ? 1 : 0.14);
      c.save(); c.beginPath(); c.rect(-R0 * 1.4, y, R0 * 2.8, pitch * 0.82); c.clip(); c.translate(dx, 0);
      c.rotate(hd); wingsPath(c, u, flap); c.fillStyle = b % 2 ? "#06110b" : "#0b2014"; c.fill(); c.strokeStyle = K.rim; c.lineWidth = low ? 1.2 : 1.8; c.stroke();
      if (!low) for (const side of [-1, 1]) { gooBlob(c, K, u * 0.45, side * u * 1.4 * flap, u * 0.44, u * 0.38, 0.85, false); gooBlob(c, K, -u * 1.05, side * u * 0.95 * flap, u * 0.25, u * 0.21, 0.75, false); }
      c.restore();
    }
    c.save(); c.rotate(hd);
    ferro(c, [{x: u * 0.78, y: 0, rx: u * 0.3, ry: u * 0.25}, {x: u * 0.25, y: 0, rx: u * 0.44, ry: u * 0.3}, {x: -u * 0.5, y: 0, rx: u * 0.58, ry: u * 0.23}], null, K, low);   // the body is whole: only the wings break up
    c.strokeStyle = K.rim; c.lineWidth = low ? 1 : 1.4; c.lineCap = "round"; c.beginPath();
    for (const side of [-1, 1]) { c.moveTo(u * 0.98, side * u * 0.1); c.quadraticCurveTo(u * 1.5, side * u * 0.35, u * 1.65, side * u * 0.8);                             // feathered antennae
      if (!low) for (let k = 1; k <= 4; k++) { const ax = u * (1.05 + k * 0.14), ay = side * u * (0.12 + k * 0.16); c.moveTo(ax, ay); c.lineTo(ax + u * 0.14, ay - side * u * 0.13); c.moveTo(ax, ay); c.lineTo(ax - u * 0.07, ay + side * u * 0.16); } }
    c.stroke(); gooBlob(c, K, u * 0.25, 0, u * 0.18, u * 0.18, 0.9, low);
    c.globalAlpha = ga; c.restore();
  }
  // Where moth n is at time t, around a point: a slow uneven orbit (it never lands). Fixed when still.
  function mothAt(n, t, x, y, r, still) { const k = still ? 0 : t, a = k * (0.55 + 0.13 * n) + n * 2.1; return {x: x + Math.cos(a) * (r + 46 + 12 * Math.sin(k * 1.7 + n)), y: y + Math.sin(a * 1.3) * (r * 0.7 + 34), hd: a + Math.PI / 2}; }
  const MOTHS_MAX = 3;
  const mothCount = (sig) => clamp((sig && sig.errors) | 0, 0, MOTHS_MAX);

  // What is left where one died: it melts into a puddle of goop with its ferro plates fallen apart in it, no glow.
  // The cleaners eat it. age 0..1 over the shell's life: the puddle spreads a little and thins.
  function drawHusk(c, h, o) {
    const u = (o.r || 7) * 0.8, age = clamp(o.age || 0, 0, 1), a = clamp(1 - age, 0.15, 1), uid = h.uid | 0, n = h.caste === "courier" ? 4 : 3, K = palette(c, 150, true), ga = c.globalAlpha;
    c.save(); c.rotate((uid * 1.3) % TAU);
    for (let i = 0; i < 4; i++) { const an = i * 1.7 + uid, d = u * 0.55 * (0.6 + 0.4 * age), k = 0.8 + 0.3 * age; gooBlob(c, K, Math.cos(an) * d, Math.sin(an) * d * 0.7, u * (1.0 - i * 0.13) * k, u * (0.68 - i * 0.09) * k, 0.4 * a, false); }
    c.globalAlpha = ga * 0.8 * a; c.fillStyle = INK; c.strokeStyle = o.col || "#5a6b60"; c.lineWidth = 1;
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * u * 0.9, y = ((uid + i * 3) % 3 - 1) * u * 0.25; c.beginPath(); c.ellipse(x, y, u * 0.4, u * 0.55, (i * 0.5) % 1, 0, TAU); c.fill(); c.stroke(); }
    c.beginPath(); for (const side of [-1, 1]) for (let j = -1; j <= 1; j++) { c.moveTo(j * u * 0.7, side * u * 0.4); c.lineTo(j * u * 0.7 + u * 0.2, side * u * 0.7); c.lineTo(j * u * 0.7, side * u * 0.55); } c.stroke();
    c.globalAlpha = ga; c.restore();
  }

  // ---- the page's real signals (browser only). Reads events other scripts already publish; sends nothing. ----
  function listen(doc, now) {
    const sig = {approvals: 0, online: null, working: false, moving: false, playing: false, quiet: null, lights: false, looked: false, jobs: false, errors: 0}, clock = now || (() => Date.now());
    const ERROR_MS = 30 * 60000; let lostAt = -1e12;        // the status line's own rule: an error shows for half an hour
    let busy = false, thinking = false, movedAt = -1e9, lastHome, lastSent, pageApprovals = 0, pagePlaying = false, coreSig = {};
    const refresh = () => {
      sig.working = busy || thinking || coreSig.busy === true; sig.moving = busy || clock() - movedAt < 4000;
      sig.approvals = Math.max(pageApprovals, clamp(coreSig.approvals | 0, 0, 64)); sig.playing = pagePlaying || coreSig.playing === true;
      sig.quiet = coreSig.quiet === true ? true : coreSig.quiet === false ? false : null;
      sig.lights = coreSig.lights === true; sig.looked = coreSig.looked === true; sig.jobs = coreSig.jobs === true;
      // real faults only: this page lost its link to Aevren (now, or in the last half hour), plus what the Core counts
      sig.errors = clamp((sig.online === false || clock() - lostAt < ERROR_MS ? 1 : 0) + clamp(coreSig.errors | 0, 0, 8), 0, 8);
    };
    if (doc) {
      doc.addEventListener("aevren:status", (e) => {
        const d = (e && e.detail) || {};
        if (Array.isArray(d.approvals)) pageApprovals = Math.min(64, d.approvals.length); else if (Number.isFinite(d.approvals)) pageApprovals = clamp(d.approvals | 0, 0, 64);
        if (d.service === "online") sig.online = true; else if (d.service === "unavailable") { if (sig.online !== false) lostAt = clock(); sig.online = false; }
        refresh();
      });
      doc.addEventListener("aevren:bio-state", (e) => { thinking = !!(e && e.detail && e.detail.thinking === true); refresh(); });
      doc.addEventListener("aevren:media-signal", (e) => { pagePlaying = !!(e && e.detail && e.detail.playing === true); refresh(); });
      doc.addEventListener("aevren:core-state", (e) => {
        const d = (e && e.detail) || {}, home = d.home && d.home.device, sent = d.sent && d.sent.seq;
        // something really crossed between bodies: a turn started, Aevren's home body moved, or a view was sent
        if (!!d.busy !== busy || (lastHome !== undefined && home !== lastHome) || (lastSent !== undefined && sent !== lastSent)) movedAt = clock();
        busy = !!d.busy; lastHome = home; lastSent = sent; refresh();
      });
    }
    // What the Core says about the room (the world's `signals`): quiet hours, music, lights, a camera look, a
    // background job, approvals waiting. Read-only facts the Core already had; a screen with no page events (a TV)
    // lives on these alone. Unknown stays unknown: nothing is guessed.
    const core = (w) => { coreSig = w && typeof w === "object" ? w : {}; if (coreSig.online === true || coreSig.online === false) sig.online = coreSig.online; refresh(); return sig; };
    return {sig, refresh, core};
  }

  const api = Object.freeze({CASTES, BASE, NAME_AFTER_S, casteOf, phenotype, nameOf, story, job, describe, behave, pose, foot, legs, drawBug, drawHusk, listen,
    KINDS, MIX, kindOf, glitch, drawLife, drawMoth, mothAt, mothCount, MOTHS_MAX, GLITCH_HZ, MOTH_SCALE, sentryPlan, membrane, nucleus,
    JOB_WORDS, SHAPE_WORDS, SLOTS, WILD, PART_NAMES, PART_SPECS, MOODS, partsOf, setSprites});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.AevrenColony = api;
  else if (typeof globalThis !== "undefined" && typeof module !== "object") globalThis.AevrenColony = api;
})();
