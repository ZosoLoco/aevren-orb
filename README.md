# Aevren Orb

Aevren as a ferrofluid orb in mixed reality. A static WebXR page: open it in the Quest browser and enter mixed reality.

Build 3: the orb, free to change shape, with the hive's units and the colony's creatures, drawn by the same code as on the TVs (`vendor/aevren-colony.js`).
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
