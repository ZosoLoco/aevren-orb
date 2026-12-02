# Aevren Orb

Aevren as a ferrofluid orb in mixed reality. A static WebXR page: open it in the Quest browser and enter mixed reality.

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

Layout: `src/orb.js` (the body and its shader), `src/behaviour.js` (what it does, no headset calls), `src/hive.js` (units and creatures), `main.js` (renderer, session, hands).
Not yet: the link to Aevren (chat, voice, and its real colony, so a creature can be taken off a TV), room awareness, the device map. The creatures here are stand-ins: `AEVREN_HIVE.setColony([{uid, kind}])` swaps in real ones and `AEVREN_HIVE.onMove` reports every move.
