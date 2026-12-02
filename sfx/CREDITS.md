# Sound credits: Aevren Orb, build 7

Every sound in this folder was made from recordings released under **CC0 1.0** (a public domain dedication),
plus a few tones synthesised here. No licence below asks for attribution or limits use; this file records
where each piece came from and what was done to it. Sources were found through OpenGameArt's CC0 licence
filter and each item's own page was checked (and the licence file inside the pack, where it has one).
Downloaded and made on 2026-12-02.

## Sources

| Pack | Author | Licence | OpenGameArt page | Download |
|---|---|---|---|---|
| Bubble Sound Effects | BMacZero | CC0 1.0 | `content/bubble-sound-effects` | single files |
| 80 CC0 creature SFX | rubberduck | CC0 1.0 | `content/80-cc0-creature-sfx` | 80-CC0-creature-SFX_0.zip |
| 80 CC0 creture SFX #2 | rubberduck | CC0 1.0 | `content/80-cc0-creture-sfx-2` | 80-CC0-creature-sfx-2.zip |
| Grasshopper | AntumDeluge (recording by straget, Freesound sound 401939, CC0) | CC0 1.0 | `content/grasshopper` | grasshopper.zip |
| Insect Sounds | fvcalderan | CC0 1.0 | `content/insect-sounds` | insect.zip |
| Kalimba Two-Notes | railkill | CC0 1.0 | `content/kalimba-two-notes` | single files |
| Interface Sounds | Kenney | CC0 1.0 | `content/interface-sounds` | kenney_interfaceSounds.zip |
| 51 UI sound effects (buttons, switches and clicks) | Kenney (Kenney Vleugels) | CC0 1.0 | `content/51-ui-sound-effects-buttons-switches-and-clicks` | UI_SFX_Set.zip |
| 25 CC0 mud sfx | rubberduck | CC0 1.0 | `content/25-cc0-mud-sfx` | 25-CC0-mud-sfx.zip |
| bubbles 'pop' | farfadet46 | CC0 1.0 | `content/bubbles-pop` | single files |
| 3 Pop Sounds | wubitog | CC0 1.0 | `content/3-pop-sounds` | 3pops.zip |
| 100 CC0 SFX | rubberduck | CC0 1.0 | `content/100-cc0-sfx` | 100-CC0-SFX_0.zip |
| 40 CC0 water / splash / slime SFX | rubberduck | CC0 1.0 | `content/40-cc0-water-splash-slime-sfx` | water-splash-slime-sfx.zip |

Original file names are given in backticks below, as they are inside each pack.

## How every file was finished

- Layers are trimmed, re-pitched and filtered in ffmpeg (filters are 24 dB per octave), each brought to the same loudness, then mixed at the levels given.
- Reverb, where named, is a convolution with an impulse response synthesised here (filtered decaying noise, a few early reflections).
- Silence is trimmed, the start and end get short raised-cosine fades (no clicks), DC is removed.
- Level: every one-shot is normalised to the same short-sound loudness (the mean of its loudest 100 ms and loudest 400 ms, K-weighted as in EBU R128): -25.5. True peaks stay below -1.5 dBTP. How loud each sound plays is set in `src/sound.js`, not here.
- Mono, 48 kHz, Ogg Vorbis (quality 4).

## The files

### `press`: press_1.ogg, press_2.ogg, press_3.ogg

Gel button press: a short wet squish, slowed a little so it reads thicker, with a low gel body under it.

- **press_1.ogg**
  - `mud_10.ogg` from "25 CC0 mud sfx", 0.005 s to the end, played at 0.85x speed (lower and slower), filtered above 140 Hz and below 5.2 kHz
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.224 s, played at 0.9x speed (lower and slower), filtered above 90 Hz and below 1.2 kHz, faded out over 0.08 s, -9 dB against the main layer
  - reverb: a small dark space (0.32 s), 8 % wet
- **press_2.ogg**
  - `mud_25.ogg` from "25 CC0 mud sfx", 0.017 s to the end, played at 0.88x speed (lower and slower), filtered above 140 Hz and below 5.2 kHz
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.224 s, played at 0.9x speed (lower and slower), filtered above 90 Hz and below 1.2 kHz, faded out over 0.08 s, -9 dB against the main layer
  - reverb: a small dark space (0.32 s), 8 % wet
- **press_3.ogg**
  - `mud_06.ogg` from "25 CC0 mud sfx", 0.011 s to the end, played at 0.84x speed (lower and slower), filtered above 140 Hz and below 5.2 kHz
  - `mud_18.ogg` from "25 CC0 mud sfx", 0.027 s to 0.227 s, played at 0.9x speed (lower and slower), filtered above 90 Hz and below 1.2 kHz, faded out over 0.08 s, -9 dB against the main layer
  - reverb: a small dark space (0.32 s), 8 % wet

### `release`: release_1.ogg, release_2.ogg, release_3.ogg

Gel button release: a soft mouth pop as the dome springs back, with a faint bubble chirp.

- **release_1.ogg**
  - `pop1.ogg` from "3 Pop Sounds", 0.135 s to the end, filtered above 200 Hz and below 4.2 kHz
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.215 s to 0.285 s, played at 1.2x speed (higher and quicker), filtered above 300 Hz and below 5 kHz, -10 dB against the main layer, entering at 0.01 s
  - reverb: a small dark space (0.32 s), 6 % wet
- **release_2.ogg**
  - `pop3.ogg` from "3 Pop Sounds", 0.089 s to the end, played at 1.1x speed (higher and quicker), filtered above 200 Hz and below 4.2 kHz
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.215 s to 0.285 s, played at 1.32x speed (higher and quicker), filtered above 300 Hz and below 5 kHz, -10 dB against the main layer, entering at 0.01 s
  - reverb: a small dark space (0.32 s), 6 % wet
- **release_3.ogg**
  - `pop.ogg` from "bubbles 'pop'", 0.133 s to the end, played at 0.92x speed (lower and slower), filtered above 200 Hz and below 4.2 kHz
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.215 s to 0.285 s, played at 1.1x speed (higher and quicker), filtered above 300 Hz and below 5 kHz, -10 dB against the main layer, entering at 0.01 s
  - reverb: a small dark space (0.32 s), 6 % wet

### `fire`: fire_1.ogg, fire_2.ogg

Gel button fires: a firm recorded switch click on a short low wet thock.

- **fire_1.ogg**
  - `switch10.wav` from "51 UI sound effects (buttons, switches and clicks)", 0.112 s to the end, filtered above 120 Hz and below 9 kHz
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.144 s, played at 0.8x speed (lower and slower), filtered above 80 Hz and below 0.9 kHz, faded out over 0.06 s, -9 dB against the main layer
  - reverb: a small dark space (0.32 s), 5 % wet
- **fire_2.ogg**
  - `switch17.wav` from "51 UI sound effects (buttons, switches and clicks)", 0.102 s to the end, filtered above 120 Hz and below 9 kHz
  - `mud_18.ogg` from "25 CC0 mud sfx", 0.027 s to 0.147 s, played at 0.85x speed (lower and slower), filtered above 80 Hz and below 0.9 kHz, faded out over 0.06 s, -9 dB against the main layer
  - reverb: a small dark space (0.32 s), 5 % wet

### `bracerOpen`: bracer_open_1.ogg, bracer_open_2.ogg

- **bracer_open_1.ogg**: Bracer opens: goo stretching (a tonal slime slurp, slowed, over a second slime), ending in a suction pop.
  - `slime_16.ogg` from "40 CC0 water / splash / slime SFX", 0.013 s to the end, played at 0.8x speed (lower and slower), filtered above 120 Hz and below 4.5 kHz
  - `slime_08.ogg` from "80 CC0 creture SFX #2", 0.022 s to the end, played at 0.9x speed (lower and slower), filtered above 150 Hz and below 5 kHz, -4 dB against the main layer, entering at 0.05 s
  - `pop1.ogg` from "3 Pop Sounds", 0.135 s to the end, played at 0.8x speed (lower and slower), filtered above 150 Hz and below 3.5 kHz, -5 dB against the main layer, entering at 0.46 s
  - reverb: a small dark space (0.32 s), 12 % wet
- **bracer_open_2.ogg**: Bracer opens: goo stretching (two slime slurps, slowed), ending in a suction pop.
  - `slime_02.ogg` from "80 CC0 creture SFX #2", 0.035 s to the end, played at 0.85x speed (lower and slower), filtered above 120 Hz and below 4.5 kHz
  - `slime_09.ogg` from "40 CC0 water / splash / slime SFX", 0.055 s to the end, played at 0.9x speed (lower and slower), filtered above 150 Hz and below 5 kHz, -5 dB against the main layer, entering at 0.04 s
  - `pop.ogg` from "bubbles 'pop'", 0.133 s to the end, played at 0.8x speed (lower and slower), filtered above 150 Hz and below 3.5 kHz, -5 dB against the main layer, entering at 0.50 s
  - reverb: a small dark space (0.32 s), 12 % wet

### `bracerClose`: bracer_close_1.ogg, bracer_close_2.ogg

- **bracer_close_1.ogg**: Bracer closes: a smooth blob of goo folding back, slowed, sealed by a low thock.
  - `slime_07.ogg` from "80 CC0 creture SFX #2", 0.010 s to the end, played at 0.75x speed (lower and slower), filtered above 100 Hz and below 4 kHz
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.174 s, played at 0.85x speed (lower and slower), filtered above 80 Hz and below 1 kHz, faded out over 0.08 s, -4 dB against the main layer, entering at 0.20 s
  - reverb: a small dark space (0.32 s), 10 % wet
- **bracer_close_2.ogg**: Bracer closes: a slime slurp played backwards (it falls instead of rising), sealed by a low thock.
  - `slime_16.ogg` from "40 CC0 water / splash / slime SFX", 0.013 s to 0.373 s, reversed, played at 0.85x speed (lower and slower), filtered above 120 Hz and below 4 kHz, faded in over 0.03 s
  - `mud_18.ogg` from "25 CC0 mud sfx", 0.027 s to 0.227 s, played at 0.85x speed (lower and slower), filtered above 80 Hz and below 1 kHz, faded out over 0.08 s, -4 dB against the main layer, entering at 0.36 s
  - reverb: a small dark space (0.32 s), 10 % wet

### `bead`: bead_1.ogg, bead_2.ogg, bead_3.ogg

Bead tap: a small glass tick, its ring cut short, with a tiny wet chirp for gloss.

- **bead_1.ogg**
  - `glass_04.ogg` from "100 CC0 SFX", 0.096 s to 0.395 s, filtered above 600 Hz and below 8.5 kHz, faded out over 0.2 s
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.215 s to 0.285 s, played at 1.6x speed (higher and quicker), filtered above 400 Hz and below 7 kHz, -9 dB against the main layer
  - reverb: a brighter, longer space (0.9 s), 6 % wet
- **bead_2.ogg**
  - `glass_05.ogg` from "100 CC0 SFX", 0.137 s to 0.437 s, played at 0.75x speed (lower and slower), filtered above 600 Hz and below 8.5 kHz, faded out over 0.2 s
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.215 s to 0.285 s, played at 1.8x speed (higher and quicker), filtered above 400 Hz and below 7 kHz, -9 dB against the main layer
  - reverb: a brighter, longer space (0.9 s), 6 % wet
- **bead_3.ogg**
  - `glass_02.ogg` from "100 CC0 SFX", 0.004 s to 0.304 s, played at 1.1x speed (higher and quicker), filtered above 600 Hz and below 8.5 kHz, faded out over 0.2 s
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.215 s to 0.285 s, played at 1.4x speed (higher and quicker), filtered above 400 Hz and below 7 kHz, -9 dB against the main layer
  - reverb: a brighter, longer space (0.9 s), 6 % wet

### `pour`: pour_1.ogg, pour_2.ogg

- **pour_1.ogg**: Goo pours out: a low slosh as the stream lands, then thick slowed-down bubbling and glugs, fading as the body runs out.
  - `splash_04.ogg` from "40 CC0 water / splash / slime SFX", 0.011 s to the end, played at 0.8x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz
  - `loop_bubbles_02.ogg` from "40 CC0 water / splash / slime SFX", 0.500 s to 2.900 s, played at 0.75x speed (lower and slower), filtered above 100 Hz and below 2.2 kHz, faded in over 0.25 s, -2 dB against the main layer, entering at 0.08 s
  - `burble_01.ogg` from "80 CC0 creature SFX", 0.058 s to the end, played at 0.7x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz, -3 dB against the main layer, entering at 0.60 s
  - `burble_02.ogg` from "80 CC0 creature SFX", 0.048 s to the end, played at 0.65x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz, -5 dB against the main layer, entering at 1.50 s
  - reverb: a small dark space (0.32 s), 10 % wet
- **pour_2.ogg**: Goo pours out: a heavy splash, then dark slowed-down flowing water, bubbles and a glug, fading out.
  - `splash_03.ogg` from "40 CC0 water / splash / slime SFX", 0.030 s to the end, played at 0.75x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz
  - `loop_water_02.ogg` from "40 CC0 water / splash / slime SFX", 1.000 s to 3.000 s, played at 0.7x speed (lower and slower), filtered above 100 Hz and below 1.4 kHz, faded in over 0.3 s, -4 dB against the main layer, entering at 0.05 s
  - `loop_bubbles_1.ogg` from "40 CC0 water / splash / slime SFX", 0.000 s to 1.900 s, played at 0.7x speed (lower and slower), filtered above 100 Hz and below 2 kHz, -5 dB against the main layer, entering at 0.20 s
  - `burble_02.ogg` from "80 CC0 creature SFX", 0.048 s to the end, played at 0.7x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz, -4 dB against the main layer, entering at 1.00 s
  - reverb: a small dark space (0.32 s), 10 % wet

### `spread`: spread_1.ogg

Pool spreading: a slime squelch smeared out to two and a half times its length, over sparse slowed droplets.

- **spread_1.ogg**
  - `slime_03.ogg` from "40 CC0 water / splash / slime SFX", 0.063 s to the end, time-stretched with Rubber Band (pitch x0.8, tempo x0.4), filtered above 150 Hz and below 3.5 kHz, faded in over 0.2 s
  - `loop_water_03.ogg` from "40 CC0 water / splash / slime SFX", 0.300 s to 1.700 s, played at 0.8x speed (lower and slower), filtered above 200 Hz and below 3 kHz, faded in over 0.3 s, faded out over 0.5 s, -6 dB against the main layer
  - reverb: a small dark space (0.32 s), 15 % wet

### `drip`: drip_1.ogg, drip_2.ogg, drip_3.ogg

Drip: one rising bubble chirp (a water drop), raised in pitch, with a tiny wet click.

- **drip_1.ogg**
  - `bubbles-single1.wav` from "Bubble Sound Effects", 0.030 s to 0.200 s, played at 1.8x speed (higher and quicker), filtered above 250 Hz and below 7 kHz, faded out over 0.03 s
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.069 s, filtered above 400 Hz and below 6 kHz, faded out over 0.03 s, -10 dB against the main layer
  - reverb: a small dark space (0.32 s), 8 % wet
- **drip_2.ogg**
  - `bubbles-single2.wav` from "Bubble Sound Effects", 0.362 s to 0.437 s, filtered above 250 Hz and below 7 kHz, faded out over 0.03 s
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.069 s, filtered above 400 Hz and below 6 kHz, faded out over 0.03 s, -10 dB against the main layer
  - reverb: a small dark space (0.32 s), 8 % wet
- **drip_3.ogg**
  - `bubbles-single3.wav` from "Bubble Sound Effects", 0.148 s to 0.298 s, played at 1.4x speed (higher and quicker), filtered above 250 Hz and below 7 kHz, faded out over 0.03 s
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.069 s, filtered above 400 Hz and below 6 kHz, faded out over 0.03 s, -10 dB against the main layer
  - reverb: a small dark space (0.32 s), 8 % wet

### `splat`: splat_1.ogg, splat_2.ogg, splat_3.ogg

Splat: a blob of goo landing on a surface, a soft short wet slap with a little low weight.

- **splat_1.ogg**
  - `mud_24.ogg` from "25 CC0 mud sfx", 0.000 s to 0.190 s, played at 0.9x speed (lower and slower), filtered above 120 Hz and below 6 kHz, faded out over 0.06 s
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.144 s, played at 1.1x speed (higher and quicker), filtered above 90 Hz and below 0.9 kHz, faded out over 0.05 s, -10 dB against the main layer
  - reverb: a small dark space (0.32 s), 6 % wet
- **splat_2.ogg**
  - `splash_10.ogg` from "40 CC0 water / splash / slime SFX", 0.014 s to 0.314 s, played at 0.85x speed (lower and slower), filtered above 120 Hz and below 6 kHz, faded out over 0.06 s
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.144 s, played at 1.1x speed (higher and quicker), filtered above 90 Hz and below 0.9 kHz, faded out over 0.05 s, -10 dB against the main layer
  - reverb: a small dark space (0.32 s), 6 % wet
- **splat_3.ogg**
  - `slime_04.ogg` from "40 CC0 water / splash / slime SFX", 0.013 s to 0.263 s, played at 0.9x speed (lower and slower), filtered above 120 Hz and below 6 kHz, faded out over 0.06 s
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.144 s, played at 1.1x speed (higher and quicker), filtered above 90 Hz and below 0.9 kHz, faded out over 0.05 s, -10 dB against the main layer
  - reverb: a small dark space (0.32 s), 6 % wet

### `splash`: splash_1.ogg, splash_2.ogg, splash_3.ogg

Splash: the orb is poked and flings blobs off, a wet slap with a slimy tail.

- **splash_1.ogg**
  - `splash_09.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to the end, played at 0.95x speed (lower and slower), filtered above 120 Hz and below 8 kHz
  - `slime_15.ogg` from "40 CC0 water / splash / slime SFX", 0.007 s to 0.357 s, filtered above 150 Hz and below 6 kHz, faded out over 0.1 s, -5 dB against the main layer
  - reverb: a small dark space (0.32 s), 10 % wet
- **splash_2.ogg**
  - `splash_14.ogg` from "40 CC0 water / splash / slime SFX", 0.011 s to the end, played at 0.9x speed (lower and slower), filtered above 120 Hz and below 8 kHz
  - `mud_13.ogg` from "25 CC0 mud sfx", 0.023 s to 0.373 s, filtered above 150 Hz and below 6 kHz, faded out over 0.1 s, -5 dB against the main layer
  - reverb: a small dark space (0.32 s), 10 % wet
- **splash_3.ogg**
  - `splash_03.ogg` from "40 CC0 water / splash / slime SFX", 0.030 s to the end, played at 0.95x speed (lower and slower), filtered above 120 Hz and below 8 kHz
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.359 s, filtered above 150 Hz and below 6 kHz, faded out over 0.1 s, -5 dB against the main layer
  - reverb: a small dark space (0.32 s), 10 % wet

### `gather`: gather_1.ogg, gather_2.ogg

- **gather_1.ogg**: Gather: bubbling played backwards so it swells, a reversed slosh rising into the end, and the body re-forming with a smooth blob.
  - `loop_bubbles_02.ogg` from "40 CC0 water / splash / slime SFX", 3.000 s to 4.700 s, reversed, played at 0.8x speed (lower and slower), filtered above 100 Hz and below 2.2 kHz, faded in over 1.2 s
  - `splash_04.ogg` from "40 CC0 water / splash / slime SFX", 0.011 s to 0.811 s, reversed, played at 0.85x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz, faded in over 0.3 s, -1 dB against the main layer, entering at 1.15 s
  - `slime_07.ogg` from "80 CC0 creture SFX #2", 0.010 s to the end, played at 0.85x speed (lower and slower), filtered above 100 Hz and below 4 kHz, -2 dB against the main layer, entering at 2.02 s
  - reverb: a small dark space (0.32 s), 10 % wet
- **gather_2.ogg**: Gather: a glug and flowing water played backwards (swelling), a slurp and a pop as it closes up.
  - `burble_01.ogg` from "80 CC0 creature SFX", 0.058 s to the end, reversed, played at 0.75x speed (lower and slower), filtered above 100 Hz and below 2.5 kHz, faded in over 0.6 s, entering at 0.60 s
  - `loop_water_02.ogg` from "40 CC0 water / splash / slime SFX", 2.000 s to 3.400 s, reversed, played at 0.75x speed (lower and slower), filtered above 100 Hz and below 1.5 kHz, faded in over 1 s, -5 dB against the main layer
  - `slime_16.ogg` from "40 CC0 water / splash / slime SFX", 0.013 s to the end, played at 0.85x speed (lower and slower), filtered above 120 Hz and below 4 kHz, -2 dB against the main layer, entering at 1.80 s
  - `pop3.ogg` from "3 Pop Sounds", 0.089 s to the end, played at 0.85x speed (lower and slower), filtered above 150 Hz and below 3.5 kHz, -6 dB against the main layer, entering at 2.12 s
  - reverb: a small dark space (0.32 s), 10 % wet

### `ask`: ask_1.ogg

Approval request: the two kalimba notes (a rising fifth), raised a major third, over a soft bubble bloop.

- **ask_1.ogg**
  - `kalimba.wav` from "Kalimba Two-Notes", 0.003 s to the end, played at 1.25x speed (higher and quicker), filtered above 120 Hz and below 6.5 kHz
  - `bubbles-single2.wav` from "Bubble Sound Effects", 0.035 s to 0.335 s, played at 1.25x speed (higher and quicker), filtered above 200 Hz and below 3 kHz, faded out over 0.1 s, -12 dB against the main layer
  - reverb: a small dark space (0.32 s), 18 % wet

### `approved`: approved_1.ogg

Approved: the request chime answered an octave higher, so the phrase completes upward, with a bubble lift.

- **approved_1.ogg**
  - `kalimba.wav` from "Kalimba Two-Notes", 0.003 s to the end, played at 1.25x speed (higher and quicker), filtered above 120 Hz and below 6.5 kHz
  - `kalimba.wav` from "Kalimba Two-Notes", 0.003 s to the end, played at 2.5x speed (higher and quicker), filtered above 200 Hz and below 7 kHz, -3 dB against the main layer, entering at 0.13 s
  - `bubbles-single3.wav` from "Bubble Sound Effects", 0.148 s to 0.298 s, played at 1.3x speed (higher and quicker), filtered above 250 Hz and below 4 kHz, faded out over 0.05 s, -12 dB against the main layer
  - reverb: a small dark space (0.32 s), 15 % wet

### `denied`: denied_1.ogg

Denied: the request chime played backwards (the fifth falls and draws back in), muffled, closed by a low gel thock.

- **denied_1.ogg**
  - `kalimba.wav` from "Kalimba Two-Notes", 0.003 s to the end, reversed, played at 1.25x speed (higher and quicker), filtered above 120 Hz and below 2.4 kHz, faded in over 0.05 s
  - `mud_11.ogg` from "25 CC0 mud sfx", 0.024 s to 0.174 s, played at 0.8x speed (lower and slower), filtered above 80 Hz and below 0.9 kHz, faded out over 0.08 s, -8 dB against the main layer, entering at 0.60 s
  - reverb: a small dark space (0.32 s), 12 % wet

### `link`: link_1.ogg

Link connected: a bell swells in backwards and rings out, tuned an octave over a kalimba fifth.

- **link_1.ogg**
  - `bell_01.ogg` from "100 CC0 SFX", 0.000 s to 0.450 s, reversed, played at 0.636x speed (lower and slower), filtered above 300 Hz and below 4 kHz, faded in over 0.3 s
  - `bell_01.ogg` from "100 CC0 SFX", played at 0.636x speed (lower and slower), filtered above 300 Hz and below 6 kHz, faded out over 0.6 s, -2 dB against the main layer, entering at 0.70 s
  - `kalimba.wav` from "Kalimba Two-Notes", 0.003 s to the end, played at 1.5x speed (higher and quicker), filtered above 150 Hz and below 6.5 kHz, -3 dB against the main layer, entering at 0.68 s
  - reverb: a brighter, longer space (0.9 s), 12 % wet

### `listenStart`: listen_start_1.ogg

Listening starts: three rising bubble bloops, a little higher than recorded.

- **listen_start_1.ogg**
  - `bubbles-single3.wav` from "Bubble Sound Effects", 0.030 s to 0.380 s, played at 1.3x speed (higher and quicker), filtered above 200 Hz and below 6 kHz
  - reverb: a small dark space (0.32 s), 10 % wet

### `listenStop`: listen_stop_1.ogg

Listening stops: the same bloops backwards (falling, drawn in), closed by a soft pop.

- **listen_stop_1.ogg**
  - `bubbles-single3.wav` from "Bubble Sound Effects", 0.030 s to 0.380 s, reversed, played at 1.3x speed (higher and quicker), filtered above 200 Hz and below 5 kHz, faded in over 0.02 s
  - `pop1.ogg` from "3 Pop Sounds", 0.135 s to the end, played at 0.85x speed (lower and slower), filtered above 200 Hz and below 3 kHz, -8 dB against the main layer, entering at 0.26 s
  - reverb: a small dark space (0.32 s), 10 % wet

### `hum`: hum.ogg

Thinking hum (loop, 6 s): deep bubbling slowed to 0.6 and filtered dark, made seamless with a 1 s crossfade, under a soft drone we synthesised (147, 220.5, 294.5 and 441 Hz, slowly swelling) whose every partial repeats exactly in 6 s.

- **hum.ogg**: Thinking hum (loop, 6 s): deep bubbling slowed to 0.6 and filtered dark, made seamless with a 1 s crossfade, under a soft drone we synthesised (147, 220.5, 294.5 and 441 Hz, slowly swelling) whose every partial repeats exactly in 6 s.
  - bed: `loop_bubbles_02.ogg` from "40 CC0 water / splash / slime SFX", 0.200 s to 4.500 s, played at 0.6x speed (lower and slower), filtered above 80 Hz and below 0.7 kHz, looped seamlessly over 6 s with a 1 s equal-power crossfade, -5 dB against the drone
  - drone: a tone synthesised here with ffmpeg (our own, CC0), filtered above 100 Hz and below 1.2 kHz; partials at 147, 220.5, 294.5 and 441 Hz, slowly swelling; every partial and swell repeats exactly in 6 s

### `chitter`: chitter_1.ogg, chitter_2.ogg, chitter_3.ogg, chitter_4.ogg

- **chitter_1.ogg**: Chitter: four grasshopper stridulation pulses lowered in pitch, with an insect click burst.
  - `grasshopper.flac` from "Grasshopper", 0.450 s to 0.710 s, played at 0.62x speed (lower and slower), filtered above 1500 Hz and below 9 kHz
  - `bug_02.ogg` from "80 CC0 creature SFX", 0.029 s to 0.178 s, played at 1.15x speed (higher and quicker), filtered above 800 Hz and below 8 kHz, -4 dB against the main layer, entering at 0.02 s
- **chitter_2.ogg**: Chitter: grasshopper pulses lowered in pitch, with a tiny synthetic tick for the mechanical half.
  - `grasshopper.flac` from "Grasshopper", 1.100 s to 1.320 s, played at 0.55x speed (lower and slower), filtered above 1500 Hz and below 9 kHz
  - `tick_004.ogg` from "Interface Sounds", 0.015 s to the end, filtered above 800 Hz and below 7 kHz, -10 dB against the main layer, entering at 0.03 s
- **chitter_3.ogg**: Chitter: a pulsed insect call, raised, with two grasshopper pulses after it.
  - `bug_10.ogg` from "80 CC0 creture SFX #2", 0.010 s to the end, played at 1.1x speed (higher and quicker), filtered above 1000 Hz and below 9 kHz
  - `grasshopper.flac` from "Grasshopper", 1.520 s to 1.600 s, played at 0.6x speed (lower and slower), filtered above 1500 Hz and below 9 kHz, -4 dB against the main layer, entering at 0.12 s
- **chitter_4.ogg**: Chitter: a short insect call, raised, with two grasshopper pulses after it.
  - `bug_08.ogg` from "80 CC0 creture SFX #2", played at 1.15x speed (higher and quicker), filtered above 1000 Hz and below 9 kHz
  - `grasshopper.flac` from "Grasshopper", 1.690 s to 1.780 s, played at 0.65x speed (lower and slower), filtered above 1500 Hz and below 9 kHz, -4 dB against the main layer, entering at 0.10 s

### `step`: step_1.ogg, step_2.ogg, step_3.ogg, step_4.ogg

Footstep tick: one tiny click, softened (a leg on a hard surface).

- **step_1.ogg**
  - `bug_01.ogg` from "80 CC0 creature SFX", 0.082 s to 0.112 s, played at 1.3x speed (higher and quicker), filtered above 1200 Hz and below 8 kHz, faded out over 0.015 s
- **step_2.ogg**
  - `grasshopper.flac` from "Grasshopper", 1.242 s to 1.268 s, played at 0.5x speed (lower and slower), filtered above 1200 Hz and below 8 kHz, faded out over 0.015 s
- **step_3.ogg**
  - `tick_002.ogg` from "Interface Sounds", played at 0.8x speed (lower and slower), filtered above 1200 Hz and below 8 kHz, faded out over 0.015 s
- **step_4.ogg**
  - `bug_13.ogg` from "80 CC0 creture SFX #2", 0.002 s to 0.032 s, played at 1.4x speed (higher and quicker), filtered above 1200 Hz and below 8 kHz, faded out over 0.015 s

### `buzz`: buzz_1.ogg, buzz_2.ogg

- **buzz_1.ogg**: Wing buzz: an insect hiss lowered and pulsed at a 190 Hz wingbeat, over a faint harmonic buzz we synthesised.
  - `insect3.ogg` from "Insect Sounds", 0.000 s to the end, played at 0.8x speed (lower and slower), filtered above 1500 Hz and below 8 kHz, pulsed at 190 Hz (tremolo)
  - a tone synthesised here with ffmpeg (our own, CC0), filtered above 150 Hz and below 2.2 kHz, faded in over 0.05 s, faded out over 0.15 s, -15 dB against the main layer
- **buzz_2.ogg**: Wing buzz: an insect hiss lowered and pulsed at a 220 Hz wingbeat, over a faint harmonic buzz we synthesised.
  - `insect0.ogg` from "Insect Sounds", 0.250 s to 0.700 s, played at 0.75x speed (lower and slower), filtered above 1500 Hz and below 8 kHz, pulsed at 220 Hz (tremolo)
  - a tone synthesised here with ffmpeg (our own, CC0), filtered above 150 Hz and below 2.2 kHz, faded in over 0.05 s, faded out over 0.15 s, -15 dB against the main layer

### `emerge`: emerge_1.ogg, emerge_2.ogg

- **emerge_1.ogg**: Emerging from a screen: a glass ring played backwards (a rising swell) through a phaser ripple, breaking out with a wet pop and a short ting.
  - `glass_04.ogg` from "100 CC0 SFX", 0.096 s to 0.596 s, reversed, played at 0.9x speed (lower and slower), filtered above 400 Hz and below 9 kHz, phaser ripple, faded in over 0.1 s
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.130 s, filtered above 300 Hz and below 6 kHz, -5 dB against the main layer, entering at 0.53 s
  - `glass_02.ogg` from "100 CC0 SFX", 0.004 s to 0.204 s, played at 1.2x speed (higher and quicker), filtered above 600 Hz and below 9 kHz, faded out over 0.12 s, -8 dB against the main layer, entering at 0.54 s
  - reverb: a brighter, longer space (0.9 s), 15 % wet
- **emerge_2.ogg**: Emerging from a screen: a bright glass ring backwards through a flanger, a rising bubble and a wet pop.
  - `glass_05.ogg` from "100 CC0 SFX", 0.137 s to 0.687 s, reversed, played at 0.8x speed (lower and slower), filtered above 400 Hz and below 9 kHz, flanger, faded in over 0.1 s
  - `bubbles-single3.wav` from "Bubble Sound Effects", 0.148 s to 0.298 s, played at 1.5x speed (higher and quicker), filtered above 300 Hz and below 6 kHz, -6 dB against the main layer, entering at 0.50 s
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.130 s, filtered above 300 Hz and below 6 kHz, -5 dB against the main layer, entering at 0.66 s
  - reverb: a brighter, longer space (0.9 s), 15 % wet

### `dive`: dive_1.ogg, dive_2.ogg

- **dive_1.ogg**: Diving into a screen: a smooth wet blob, a glass ting as it meets the surface, and a phaser ripple ringing out.
  - `slime_07.ogg` from "80 CC0 creture SFX #2", 0.010 s to the end, played at 1.2x speed (higher and quicker), filtered above 200 Hz and below 5 kHz, -2 dB against the main layer
  - `glass_04.ogg` from "100 CC0 SFX", 0.096 s to 0.696 s, played at 0.9x speed (lower and slower), filtered above 400 Hz and below 9 kHz, phaser ripple, faded out over 0.3 s, entering at 0.03 s
  - reverb: a brighter, longer space (0.9 s), 20 % wet
- **dive_2.ogg**: Diving into a screen: a pop, a lowered glass ting through a flanger, and a falling bubble.
  - `pop3.ogg` from "3 Pop Sounds", 0.089 s to the end, played at 0.9x speed (lower and slower), filtered above 200 Hz and below 4 kHz, -3 dB against the main layer
  - `glass_05.ogg` from "100 CC0 SFX", 0.137 s to 0.737 s, played at 0.8x speed (lower and slower), filtered above 400 Hz and below 9 kHz, flanger, faded out over 0.3 s, entering at 0.02 s
  - `bubbles-single3.wav` from "Bubble Sound Effects", 0.148 s to 0.298 s, reversed, played at 1.1x speed (higher and quicker), filtered above 300 Hz and below 5 kHz, -8 dB against the main layer, entering at 0.05 s
  - reverb: a brighter, longer space (0.9 s), 20 % wet

### `pluck`: pluck_1.ogg, pluck_2.ogg

- **pluck_1.ogg**: Pluck: a slime slurp raised in pitch (the stretch), snapping off with a pluck and a wet click.
  - `slime_16.ogg` from "40 CC0 water / splash / slime SFX", 0.013 s to the end, played at 1.25x speed (higher and quicker), filtered above 200 Hz and below 6 kHz
  - `pluck_002.ogg` from "Interface Sounds", filtered above 300 Hz and below 5 kHz, -6 dB against the main layer, entering at 0.28 s
  - `slime_12.ogg` from "40 CC0 water / splash / slime SFX", 0.009 s to 0.089 s, filtered above 400 Hz and below 6 kHz, -6 dB against the main layer, entering at 0.28 s
  - reverb: a small dark space (0.32 s), 8 % wet
- **pluck_2.ogg**: Pluck: a smooth slime stretch raised in pitch, snapping off with a pluck and a pop.
  - `slime_07.ogg` from "80 CC0 creture SFX #2", 0.010 s to the end, played at 1.15x speed (higher and quicker), filtered above 200 Hz and below 6 kHz
  - `pluck_001.ogg` from "Interface Sounds", filtered above 300 Hz and below 5 kHz, -6 dB against the main layer, entering at 0.25 s
  - `pop1.ogg` from "3 Pop Sounds", 0.135 s to the end, played at 1.2x speed (higher and quicker), filtered above 200 Hz and below 4.5 kHz, -6 dB against the main layer, entering at 0.25 s
  - reverb: a small dark space (0.32 s), 8 % wet
