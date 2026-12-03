# Aevren Orb

Aevren as a ferrofluid orb in mixed reality. A static WebXR page: open it in the Quest browser and enter mixed reality.

Build 10: God's Eye as a globe, and the weather on your desk.

- Globe (`src/godseye.js`): a drop leaves the orb, hangs about a metre ahead and swells into a 0.45 m globe of goo.
  Coastlines and borders glow in the mood's colour (Natural Earth 1:110m through world-atlas and topojson-client,
  vendored; public domain and ISC), with a graticule, a day and night line and a slow spin. Four gel screens spread
  beside it: God's Eye (summary, source counts, attention rows), Sources, Room (time, weather, lights) and PC (the
  photoreal God's Eye View, view only).
- Gestures: pinch and drag spins the globe, two hands size it from 0.5 to 2.5 times, and a 0.6 s pinch hold on a
  country asks Aevren to tell you about it.
- The PC screen reads one picture at a time from Aevren's `GET /api/gods-eye/view.jpg`: about 4 a second, only while the
  globe is open and that screen is out, honouring Retry-After. Pictures stay in memory on that screen; closing the
  globe drops them.
- Weather (`src/weather.js`): a drop lands on the nearest table (or floats ahead) and grows into a 30 cm goo stage with
  the real local weather: clouds, a molten sun or the moon in its phase, rain, snow, sleet, hail, fog, lightning, wind
  and stars. Pinch the stage to fill the room inside its outline; pinch again to draw it back. Its sounds are
  synthesised and follow the orb's mute.
- Menu ORB page: six buttons, TALK, POOL, SHAPE, COME, GLOBE and WEATHER. GLOBE toggles; WEATHER goes desk, room, off.
  Aevren can do the same (`headset_globe`, `headset_weather`).
- Flat page: globe, weather and weather room buttons.
- What it reads from Aevren, with this browser's sign-in and only while the globe or the weather is out:
  `GET /api/gods-eye`, `GET /api/gods-eye/view.jpg`, `GET /api/home/overview`.

Build 9: windows and goo sculptures. Aevren puts things in front of you on sheets of gel and builds shapes out of its
own body.

- Windows (`src/windows.js`): goo sheets drawn on canvas, of five kinds: text, list, image, status and video. They open
  in front of you, beside the orb or on a screen, at most 4 at once. Grab the top edge to move one; its gel buttons
  close it, scroll it and play or pause a video. Closing gathers the sheet into a drop that flies home into the orb.
- Sculptures (`src/sculpt.js`, `vendor/MarchingCubes.js`): a recipe of primitives (shape, at, size, rot, blend, cut)
  meshed once and grown out of a drop of the orb, at most 3 at once. The flat page's sculpt button cycles three demos:
  a mushroom, a jerboa and a mug.
- Camera test (`src/eyes.js`): asks for the headset's camera, counts frames for about 8 seconds, stops every track and
  reports in a window. No frame is drawn or kept. Hold CAMERA on the LIFE page, or use the flat page's button.
- The LIFE page loses MARK (marking a screen by hand tracked badly). Add the TVs in the headset's Space Setup as Screen
  furniture instead, and windows can park on them.
- From Aevren (`src/link.js`): `headset_window` and `headset_sculpt` messages on its chat socket open windows and
  sculptures, only when the page is served by Aevren to a paired browser.
- Video windows play only clips Aevren itself serves; YouTube can't draw inside WebXR.

Build 8: the palm-press menu. The wrist bracer sank into the arm and lost the wrist too often, so the buttons now come
when you call them and wait in the air in front of you.

- Call it (`src/menu.js`): hold your left hand open, palm toward your face, and press the middle of the palm with your
  right thumb (the right index fingertip works too; `?hand=right` swaps the hands). A small bead of goo marks the spot
  while the palm faces you and swells as the thumb comes. A drop leaves the orb, flies over in an arc and spreads into a
  sheet of gel; press again and it gathers back into a drop and flies home into the orb.
- The press: the other hand's thumb tip or index tip within 3.5 cm of the middle of the palm, between 1.2 cm under and
  3.5 cm over its skin, the palm facing your eyes, for 50 ms. It re-arms only once that finger is 7 cm away, and
  presses are at least 0.7 s apart. The back of the hand, a palm facing away, the same hand's own thumb and a hand
  that is not tracked do nothing.
- Where it opens: upright, 42 cm ahead of your eyes and 16 cm below them, level, facing you; lying back or on your
  side, where you are looking, a little below the middle of your view, upright to your eyes. It stays where it opened:
  it follows neither your arm nor your head. Open but out of sight or reach, a press brings it in front of you instead
  of closing it.
- Either hand's fingertip presses its gel buttons. The pages are build 7's, drawn 1.6 times larger, tabs at the left:
  - ORB: Talk, Pool, Shape, Come, and a watch face beside them: the time, what Aevren is doing as a little drop of goo
    (it breathes, ripples while listening, three drops circle while it thinks, it shakes with the voice), the link,
    and a drop of colour for each of the room's lights, on or off.
  - READ: the whole last exchange, scrolled with two small gel buttons.
  - HOME: Aevren's room scenes, as the glasses pick them (calm, focused, playful; off, dim, warm, bright, regular light,
    back to normal). Hold a button about a third of a second; the result is said in a caption.
  - LAMPS: each allow-listed light, glowing its own colour while on. Hold one to switch it; Aevren asks first, here.
  - LIFE: how many creatures are in the room and in the screens; MARK teaches it a real screen the room setup does not
    know (pinch one corner, then the opposite one).
  - ASK: when Aevren asks to use a tool, the menu opens by itself in front of you on the question, its rim pulses
    amber, the orb goes alert and a caption says the question is in front of you. The build 6 rules stand: approve
    must be held about a second, a tap sends nothing, nothing is remembered, key-like arguments are not shown, and a new
    question disarms the buttons until they are let go of. Answered, it goes back to the page you were on.
- An upturned palm still calls the orb to rest on it, after half a second, and never while the other hand is going for
  it, so a quick press for the menu does not bring the orb over.
- Pages are a registry: `AEVREN_MENU.addPage({ id, tab, order, buttons: [{ id, label, small, u, v, radius, hold }],
  press(id), face(ctx2d, view), update(dt), enter(), leave() })` adds one and its tab; `AEVREN_MENU.zone('face' |
  'main' | 'body')` says where things fit (in page metres), `setSheet()` shows a tall sheet of words through a window,
  `interrupt(id)` / `release(id)` make a page take over (as the question does). `AEVREN_MENU.on.press / toggle / page /
  sound / gesture` are hooks for others (sound). See `src/wrist-pages.js`, which builds the six pages that way.
  `AEVREN_WRIST` still names the menu, for consoles from build 7.
- In the flat preview the menu floats at the top right; the Menu button or the M key puts it away and calls it back,
  and the pointer presses its buttons.
- What the menu may call (all existing routes, with this browser's sign-in, through `src/link.js` only):
  `GET /api/home/overview`; `POST /api/glasses/scene {"n": 0..10}` (the same fixed list the glasses use; the Core
  logs these as the glasses); `POST /api/home/lights/<light id>/action {"action": "on" | "off"}` (Aevren's approval
  gate decides, as for its own light tools). Nothing else. Not on the menu: TV power or input, the laptop's windows
  and media; those have no route a paired browser may use.

Still from build 7:

- Captions (`src/cards.js`) never cut off: the card grows to about nine lines in smaller type, then the words scroll,
  paced to the voice while Aevren speaks (`link.speech`) or to reading speed, never backward, and hold at the end. A
  note (Approved.) sits in a strip under the words instead of replacing them.
- The room's light (`src/lights.js`, read-only): every 15 seconds, only while linked and the menu is open, the page
  reads Aevren's light overview. The fluid's highlights (orb, pools, buttons, menu) take on the lit lights' colour, a
  little; plain white when unknown or unlinked.
- Under the orb and every pool (`src/ground.js`): a soft contact shadow and a faint glow in the mood's colour, on the
  floor or the bed or table top, fading as it rises.
- Public domain sounds (`src/sound.js`, `sfx/`, credits in `sfx/CREDITS.md`), placed in the room around your head.

Build 7: life. The colony's creatures live in the room now, not only around the orb, and the real screens are doors.

- Exploring (`src/life.js`): they walk the floor and the tops of the furniture, climb up and down the sides, and wander
  between places: a table, a bed, a unit, near you, near the orb, a screen. They rest, groom, doze, stand watch at the
  edge of a table (the sentries), follow one another in pairs and lines, and stop to meet: antennae touch and the
  seams glow. The jellies (and the winged sleepers now and then) fly. Each caste has its own temper, each body its pace.
  A card lies flat on whatever its creature walks on (floor, top, the side it climbs, the glass); in the air it faces you.
- Never inside furniture, a wall or under the floor (checked over minutes of simulated life). Tops higher than 1.3 m are
  walls to them. On the floor they keep about 0.4 m from your head (your feet) and slip away sideways if you step
  close; hold a hand palm down low over the floor or a table and they come and gather under it.
- With Aevren: three always stay with the orb (the ferro spores first). When Aevren listens or speaks, three more come
  close; a few seconds after it falls quiet they go back down into the room. They still move into the units by
  themselves, and you can still drop one into a unit.
- The screens (`room.screens`): they climb up to a screen (up its stand, or up the wall under a screen hung on a wall
  and out over its lower edge), walk on the glass, tap it (a ring of light where they touch, in the frames' colour),
  peer in (the glass glows under them), and some dive in (they shrink into the glass with a ring) and later climb out
  of that screen or another, often by a corner, as the creatures on the TVs do.
- Pulling one out (`src/glass.js` draws it): pinch on the glass or just in front of it (within about 4 cm) and pull
  away. A gooey strand stretches out of the screen, the screen's light gathering at its foot, thins, and snaps at
  about 15 cm, throwing a few beads; the creature is in your pinch. Let go too soon and it slips back in. Let go of a
  held creature in the air and it drops, lands and goes off exploring; let go of it against a screen and it dives in.
- Marking a screen by hand, for a room set up without screens: `AEVREN_HIVE.startMarkScreen()` (for a button), then
  pinch two opposite corners of the real screen. It is kept for the session (`room.markScreen`, `room.marked`).
- For the host (the Core's side, not wired yet): `hive.onPluck = async ({ screen, u, v }) => record | null` (u, v from
  the picture's top left; a record that comes back is the creature that comes out, null or no hook: one of the
  headset's own), `hive.onRelease = async ({ screen, uid }) => {}` (a held creature was put into that screen, or slipped
  back), `hive.emerge(record, screen, u, v)`, `hive.dive(uid, screen)`, `hive.rim` (the colour of the light on the
  glass), `hive.onMove` (now also `{ uid, into: 'screen-1', screen, placed }` and `{ uid, outOf: 'screen-1', screen }`).
- Cost: as build 6. At most 14 creatures, one draw call each; the light on the glass is one instanced draw, the strand
  one, and none of them draw while nothing is lit. Pictures are redrawn every other frame while moving and close,
  less often when still or far (at most 8 a frame).

Build 6: things you touch. Gel buttons that give under a fingertip, goo that pools on real surfaces, and the link to Aevren.

- Gel buttons (`src/soft.js`): a small dock floats below your view and follows lazily, tilted toward you. Each button is a
  soft dome: a fingertip dents it, it squashes and spreads, fires at about half depth, and springs back with a wobble.
  A hand that happens to be there when a panel appears presses nothing.
- The dock: TALK (then SEND, or HUSH while it speaks), POOL (GATHER while it is out), SHAPE, COME.
- Goo (`src/goo.js`): POOL sends the orb to the nearest table or bed top (else the floor ahead), where it pours out into a
  pool that spreads to the size its volume asks for and stops at the edge. Poured near an edge it runs over, and the drip
  lands on the floor as a second pool. GATHER or COME pulls every drop back up; nothing is ever lost (the volume is
  conserved and tested). A fingertip poke flings off small blobs that land as splats and creep home. A touch in the pool
  wakes it, and when you start talking it gathers itself. Left on a perch it sometimes melts by itself for a while.
- Asking (Aevren's approvals): when Aevren wants to use a tool, the dock is put away and a card shows what it asks, with
  DENY and APPROVE. Approve must be held for about a second; a tap sends nothing. Nothing is remembered for next time,
  and argument names that look like keys or passwords are not shown.
- Captions (`src/cards.js`): what it heard you say and what it answered, on a card beside the orb.
- The link (`src/link.js`): only when this page is served by Aevren itself (`/static/orb/`) to a browser already paired
  with it. It uses that browser's sign-in and Aevren's own chat socket, so every rule the phone follows applies here too.
  The microphone opens only after a press, for one thing you say, and closes when you stop speaking. The reply is spoken
  from where the orb is. The creatures are Aevren's real colony.
- Served anywhere else (GitHub Pages, a file) it is the same orb without the link.

Build 4: the orb roams the room, knows the furniture and the screens, and real hands and bodies hide what is behind them.

- Room (`src/room.js`): reads the headset's room setup (floor, walls, furniture, screens). Units drive only on free floor,
  never through furniture or walls; the Skiff flies over furniture and under the ceiling; creatures can go and sit on a
  bed or table top. Only boxes, outlines and labels are kept; no camera image is read.
- The orb moves: it glides between you, the real screens and the furniture, rising over what is in the way. An open palm
  held up calls it back. While listening, thinking or speaking it stays with you. Each real screen gets a faint frame
  that glows while the orb is at it. `AEVREN_ORB.goTo('screen', AEVREN_ROOM.screens[0])` sends it somewhere.
- Occlusion: with the headset's depth sensing on, hands, body and furniture hide the orb, the units and the creatures.
- The creatures are drawn by the same code as on the TVs (`vendor/aevren-colony.js`).
- A hand nearby: spikes rise toward it and the orb leans in.
- An open palm held out: it settles onto the palm and rides it.
- A fingertip poke: it flinches, jumps back and reforms.
- A pinch at its surface: pulls out a thread that snaps back when released.
- Both hands pinched at once: steps through idle, listening, thinking, speaking (a stand-in until Aevren is wired in).

- Shape: it is not bound to a sphere. It blends between orb, puddle, pillar, cube, drop, twin, amoeba and shard, and picks for itself unless given one (`AEVREN_ORB.setForm('cube')`, `setForm('free')`).
- Hive: three Mites, a Skiff and a Perch dock at real size on the floor. The colony's creatures circle the orb.
  Pinch a creature and let go over a unit to put it inside; pinch a unit's light to take it out. Left alone, creatures
  also move into empty units by themselves and leave again. Each kind drives differently: spores patrol a ring around
  the orb, mites dart, plankton keep near you, jellies drift. One you placed stays until you take it out.

On a desktop the page is a preview: the pointer is a fingertip, and the buttons switch state and mood.

Layout: `src/orb.js` (the body and its shader), `src/behaviour.js` (what it does, no headset calls), `src/hive.js` (units and creatures), `src/life.js` (where the creatures go and what they do), `src/glass.js` (light and goo on the glass), `src/goo.js` (the fluid outside the body), `src/soft.js` (gel buttons and panels), `src/menu.js` (the palm-press menu and its page registry), `src/wrist-pages.js` (its pages), `src/lights.js` (the room's lights, read-only), `src/ground.js` (shadow and glow under it), `src/cards.js` (captions), `src/windows.js` (windows), `src/sculpt.js` (sculptures), `src/eyes.js` (the camera test), `src/godseye.js` (the God's Eye globe), `src/weather.js` (the weather), `src/sound.js` (sounds), `src/quest.js` (the headset as a place in Aevren's colony), `src/link.js` (the link to Aevren), `main.js` (renderer, session, hands, wiring), `orb.css` (the flat page).

Not yet: Aevren steering the orb's shape and travel itself, the device map (blink each light, point at it), immersive YouTube (handing a video to the headset's YouTube app). `AEVREN_HIVE.onMove` reports every move of a creature.
