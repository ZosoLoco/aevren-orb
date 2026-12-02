# Aevren Orb

Aevren as a ferrofluid orb in mixed reality. A static WebXR page: open it in the Quest browser and enter mixed reality.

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

Layout: `src/orb.js` (the body and its shader), `src/behaviour.js` (what it does, no headset calls), `src/hive.js` (units and creatures), `src/goo.js` (the fluid outside the body), `src/soft.js` (gel buttons and panels), `src/cards.js` (captions), `src/link.js` (the link to Aevren), `main.js` (renderer, session, hands, wiring), `orb.css` (the flat page).
Not yet: Aevren steering the orb's shape and travel itself, the device map (blink each light, point at it), immersive YouTube (handing a video to the headset's YouTube app). `AEVREN_HIVE.onMove` reports every move of a creature.
