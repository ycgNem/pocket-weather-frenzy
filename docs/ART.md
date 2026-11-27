# Art Plan (PixelLab)

All game art is generated with PixelLab, with two stated exceptions at the bottom of this page.
The machine-readable list for M1 is [art/manifest.json](../art/manifest.json). The palette is
[art/palette.json](../art/palette.json).

Tool limits and prices below come from PixelLab's own help on 2026-11-27. Prices are in generations and can
change, so trust the receipt each call returns over this page.

**Status:** every M1 batch is generated and in the game except the jar glass, which stays drawn in code
(`m1-05`, deferred). In: tiles, gadgets, icons, clouds, desk, five prop animations, four effect strips, the UI
frames, nine sound effects and a music loop. The M2 batch is in too: 70 stickers, 25 Workbench icons, four desk
events, the Cold Saucer and three Shelf jars. The owner has not reviewed any of it yet, and **nobody has
listened to the audio**: it was trimmed and levelled by script and checked only by measurement. Nothing for
M3 has been generated: each biome's sky and soil are colours from its row in `src/data/biomes.ts`, the Island's
sea is drawn in code where its closed slots are, and the eight biome tiles (Mesa, Cactus, Mangrove, Reef,
Lighthouse, Tidepool, Peak, Hot Spring) are drawn in code (`drawTilePlaceholder` in `src/render/scene.ts`) until
the M3 batch. So is the Alpine's weather: rain falls as slow white flakes while the high sky is Frozen, and a
Peak's snowpack is a white cap that comes down the mountain as it builds. Both are amounts from the sim, so
they stay drawn in code after the batch too: the batch needs a bare Peak for the cap to sit on. The Heat Pump
has no picture yet and shows as a lettered square. The `hot_spring` sprite already on disk is the weak one from
M1 and is not used: the Hot Spring is a real tile now, so the M3 batch should make it again.

> **Cost note.** The PixelLab balance moves for reasons outside this project: it fell by 267 generations during
> the first pass (receipts: about 43), by 364 between passes, and by 469 more before the third pass, each time
> with nothing run from here. The account's sound library also holds clips from other projects, so this is other
> work on the same account, not a hidden price. What this project has spent: about 43 on the first pass, 28 on
> the second (1 sprite, 13 sound effects, 14 music), 17 on the third (7 animations, 10 for the UI kit; the
> effects were free), and 20 on the M2 batch (two sheets of 64). The balance was 3,200 before the M2 batch and
> 3,180 after it, on 2026-11-27, so nothing else moved it that time. Still check `get_balance` before and after
> each batch.

---

## Look

- **Subject:** a glass jam jar terrarium on a wooden desk, seen from the side in cross-section.
- **Mood:** cozy, warm, a little silly. Lamp light from the upper left. The weather inside is dramatic, the room
  outside is calm.
- **Rendering:** soft dark-ink outline (never pure black), three-step shading, no dithering on sprites under
  64 px, hue-shifted shadows (shadows lean blue-purple, highlights lean yellow).
- **Readability first:** water, vapor and cloud must be instantly distinct from land at ×2 scale, because the
  scene is how the player reads the bottleneck.

### Palette: "Jam Jar 24"

First pass. Lock it after the style anchors are approved, then pass it as `palette` on every call that accepts one.

| Group | Colours |
|---|---|
| Ink | `#1f1a2b` `#3a3350` |
| Water and glass | `#2f5d8a` `#4f9bc4` `#9fd8e6` `#e3f6f5` |
| Greens | `#23533f` `#3f8f4f` `#7fc65a` `#c9e88b` |
| Earth and wood | `#4a2f27` `#7a4a32` `#b0764a` `#d9a877` |
| Warm light | `#f2d59b` `#fff3d1` |
| Storm | `#4a4a68` `#77779a` `#b4b4cc` |
| Accents | `#f4c13a` (Bloom, lightning) `#f07f3c` (lamp) `#d9456b` (mushroom) `#f5a3b7` (blossom) `#ffffff` |

---

## Sizes

| Thing | Size (px) | Notes |
|---|---|---|
| Whole game | 640×360 | Integer-scaled |
| Scene | 320×288 | Desk background |
| Jar interior | 240×200 | Sky 104, tiles 48, soil 8, pool 40 |
| Terrain tile | 48×48 | Five across |
| Gadget | 32×32 | Fixed anchor points on and around the jar |
| Cloud | 48×32, 64×32, 96×48 | Rain cloud small, medium, large |
| Thunderhead | 96×64 | Normal and lit frames |
| Icon | 16×16 | Drawn at 32 and reduced, or picked from a 32 px batch |
| Resident (M4) | 32×32 | Animated |
| Shelf jar | 32×32 | One per biome plus lid grades |

### Scene layers, back to front

1. Desk background (wall, window, desk, lamp, shelf)
2. Shelf jars
3. Jar back glass tint
4. Sky inside the jar (drawn by code: a gradient that shifts with weather)
5. Clouds and vapor
6. Terrain tiles
7. Soil band and pool (water level drawn by code)
8. Gadgets
9. Jar front glass: highlights, rim, cork
10. Desk events and effects

---

## Which tool for what

| Need | Tool | Why | Cost |
|---|---|---|---|
| Sets of small sprites in one style (tiles, gadgets, icons) | `create_1_direction_object`, `view: "sidescroller"` | One call returns a sheet of candidates: 64 at ≤32 px, 16 at 43–64 px. `item_descriptions` names each one | 10 per call |
| More sprites matching an approved one | `create_1_direction_object` with `style_images`, or `create_image_pro_from_style` | Copies palette, outline and shading | 10 per call |
| Single non-square sprite (clouds) | `create_map_object`, `view: "side"` | Any width and height 32–400, transparent up to 200×200 | 1 each |
| Scene background | `create_image_pixen` 320×288 | Cheapest fit for that canvas. Use `create_image_pro` if it needs a style image | 1 (pro: 15–25) |
| Looping prop animation | `animate_object`, `mode: "pixminimax"`, 4 or 8 frames | Animates an existing object | 1 each |
| Animated creatures (M4) | `create_character_pro_flash` with a creature template, then `animate_character` | Non-humanoid bodies | varies |
| Panels, buttons, tabs | `create_ui_asset` 256×256 with `elements` and a style image | Matches UI to the game art | 10 per call |
| Button states | `create_ui_states` | Hover, pressed, disabled | check receipt |
| Rain, lightning, vapor, sparkles | `vfx_workbench` | Hand-built frame animation, exact control | free |
| Exact-geometry pieces (jar glass overlay) | `pixelart_workbench` | Needs a precise 240×240 window and semi-transparent pixels | free |
| Sound effects | `create_sound_effect` | 0.5–30 s | 1 up to 1.6 s, 2 up to 3.2 s |
| Music | `create_music` then `make_music_loop` | Needs PixelLab Tier 2 or higher | 10 + 4 |

### Three rules that will save credits

1. **A style image sets the output size.** `create_1_direction_object` outputs at the longest side of the largest
   style image. So keep one approved anchor per sprite size (one at 48 px, one at 32 px) and never mix them in a call.
2. **Batch by size.** Sixteen 48 px tiles cost the same 10 generations as one. Fill every slot of a batch with
   something from a later milestone rather than leaving it to chance.
3. **Listing fewer items than the sheet holds does not shrink the sheet.** Unlisted slots come back as extra
   objects made from the general description. Write the general description so those extras are useful.

---

## Pipeline

1. **Anchors.** Run `m1-01` (tiles, 48 px) and `m1-02` (gadgets and icons, 32 px) with the palette and no style
   image. Pick one tile and one gadget as the style anchors. Save them to `art/anchors/`.
2. **Approve.** Nothing else is generated until both anchors are approved. If the palette needs to change, change
   `art/palette.json` now.
3. **Batches.** Run the remaining M1 batches in manifest order, passing the matching anchor as the style image.
4. **Review.** Multi-candidate calls land in review. Pick the keepers, dismiss the rest.
5. **Export.** Save chosen PNGs to the `file` path in the manifest under `public/assets/`. Sprite sheets get a
   matching `.json` with frame rectangles.
6. **Check in the scene.** Every asset is judged in the running game at ×2 next to its neighbours, not on its own.
7. **Record.** Mark the asset `done` in the manifest and note the PixelLab asset id so it can be regenerated.

---

## M1 batches

Full prompts are in the manifest. Summary:

| Batch | Contents | Tool | Est. cost |
|---|---|---|---|
| `m1-01-tiles-48` | Dirt, Meadow, Fern Grove, Mushroom Village, each dry and lush, plus M2 Dune and Pond | `create_1_direction_object` | 10 |
| `m1-02-gadgets-icons-32` | 7 gadgets, shelf jar, cork lid, about 20 icons | `create_1_direction_object` | 10 |
| `m1-03-background` | Desk, wall, window, lamp, empty shelf | `create_image_pixen` | 1–25 |
| `m1-04-clouds` | Rain cloud ×3, thunderhead normal and lit | `create_map_object` | 5 |
| `m1-05-jar-glass` | Back tint, front highlights, rim, cork (deferred, the code-drawn glass stays) | `pixelart_workbench` | 0 |
| `m1-06-animations` | Fan spin, chime swing, dropper drip, lens glint, village lights (done, 7) | `animate_object` | 5 |
| `m1-07-vfx` | Bolt strike, rain splash, Bloom pop, Gust streaks (done, free). Rain, vapor, sunbeam and rainbow stay in code | `vfx_workbench` | 0 |
| `m1-08-ui` | Panel, dialog and button frames cut from one kit (done, 10) | `create_ui_asset` | 10–20 |
| `m1-09-audio` | 9 sound effects, one music loop (done, 27 generations) | `create_sound_effect`, `create_music`, `make_music_loop` | about 30 |

**M1 total: roughly 75–115 generations**, allowing for one redo of each sprite batch.

---

## M2 batches

Both done on the first run on 2026-11-27, 10 generations each, with the palette and `art/anchors/anchor-32.png`
as the style image. Prompts and PixelLab ids are in the manifest. Every candidate from both sheets is kept in
`art/source/m2` with the prompt list.

| Batch | Contents | Where it shows |
|---|---|---|
| `m2-01-stickers-32` | 70 stickers, one per id in `STICKER_IDS` | The sticker sheet (`public/assets/stickers/<id>.png`) |
| `m2-02-workbench-desk-32` | 25 Workbench icons, Moth, Kettle, Lamp, Cat, the Cold Saucer, Shelf jars under three lids | The Shelf and Workbench dialog (`workbench/<id>.png`, `shelf/jar_<lid>.png`), the scene (`icons/`, `props/`), the Seal dialog |

What this batch taught us:

- **Fill a sheet's spare slots with second tries.** Sheet B had 39 things to draw and 25 slots left, so those
  held a different idea for each of the 25 riskiest stickers on sheet A. Four of them won (a jar squeezed
  between gadgets for No Room for the Jar, a jar of flowers for Jar of Plenty, a sun over mist for Morning
  Mist, and a rod thick with sparks for Copper Rod). The other 21 are spares for the stickers M4 adds.
- **Name one plain object per slot and all 128 come back usable.** Prompts that worked were a noun and one or
  two details ("brass stopwatch", "umbrella blown inside out"). The two that came back as a full square with a
  background were the two that described a scene ("low white mist over a small green hill at sunrise", "fern
  leaves half hidden in thick white fog"). Mist and fog have no outline, so the model draws the whole tile.
- **A sticker is the sprite plus a white edge added by script**: the 32 px sprite on a 34 px square, with
  every clear pixel that touches it turned white. It reads as a sticker on the dark sheet and costs nothing.
  One still to earn is the same file shown as a black shape.
- **Pictures in panels are named after ids** (`src/ui/art.ts`), so a new sticker or node needs a file and no
  code. A missing file leaves the stand-in the panel had before: a square in the set's colour with a letter.
- **Panel pictures are shown at the size they were drawn**, one sprite pixel to one scene pixel. That is why
  the sticker sheet is fourteen 34 px stickers across (530 px of a 640 px screen) and not a small grid. The
  only enlargement is the picked sticker, shown at exactly twice the size.
- **The Shelf in the scene stays drawn in code.** Its jars are 9 by 14 pixels, twelve in a 38 px corner, and a
  32 px jar does not fit. The jar sprites are used where there is room: the Shelf and Workbench dialog and
  the Seal dialog. The squares on the desk for earned stickers stay code too, at 4 px.

---

## What the first pass taught us

Added after the third pass (animations, effects, UI):

- **`animate_object`: ask for less motion than you want.** The v3 mode kept the fan, dropper and lens on model
  but bent the chime's rods and reshaped the village's mushrooms. A `pixminimax` retry whose prompt said what
  must *not* move ("everything else stays exactly the same") fixed both. Budget one retry for anything thin or
  made of many small shapes.
- **Generated frames need cleaning before they loop.** The fan's later frames filled the cage with dark blue;
  the village frames drew sparkles outside the tile's outline. Both were fixed by script (keep the still
  sprite's outline, keep only the colours that belong). The kept frames and the still sprite sit side by side in
  `art/source/anim`.
- **A strip can replace a still without touching the rules.** `SPRITE_ANIMS` in `src/render/sprites.ts` maps a
  still sprite to its strip, playback order and speed. Calm mode (reduced motion) shows the still.
- **`vfx_workbench` is free and good at exactly the effects that do not follow numbers:** a bolt, a splash, a
  pop, wind streaks. Give it the palette as the `colour` list and size the part to the scene (a 0.62 bolt is
  92 px tall, a 0.17 splash is 13 px wide: the first splash at 0.3 buried the tiles). Rain, vapor, the sunbeam
  and the rainbow stay in code because their amount and position are read from the sim.
- **`create_ui_asset` with `pieces`** draws one frame per rectangle you give it, at the size you give it, so
  ask for the sizes the layout really uses. Frames come out 11 to 14 px thick whatever the piece size, which
  suits panels and dialogs and is too heavy for a 12 px button. Only the thin button frame (3 px) works for
  rows. Use them as CSS border images with the layout border thinner than the picture, so the frame costs
  little room, and keep fill colours in the stylesheet so hover and disabled states still work.

- **Style images carry layout as well as style.** The first tile sheet had ground at different heights. A redo
  using two of its tiles as style images came back with consistent ground.
- **Always post-process tiles.** They arrive with a 1 px transparent margin at each side and often an empty
  bottom row. Close the sides and normalise the ground top to y=22 so five line up.
- **`palette` is exact on `create_1_direction_object`** (no off-palette pixels). `create_map_object` and
  `create_image_pixen` take no palette. Snapping clouds afterwards works if dark sprites are remapped by
  brightness onto the storm colours. Do not snap the background: it turns the wall purple.
- **Negative wording backfires.** "No jar, no text" produced a jar and gibberish text. Leave the words out.
- **"Thunderhead with anvil top" draws a tree.** "Storm cloud floating in the air, only the cloud" works.
- **Unlisted sheet slots come back as useful extras** in the same style (bonus tiles `peak`, `bog`, `hot_spring`
  and ten extra icons are in `public/assets`).
- **Export is a plain download.** Candidate frames are PNGs at `.../<object_id>/rotations/frame_{i}.png`, finished
  objects at `.../rotations/unknown.png`, pixen images at `https://api.pixellab.ai/mcp/images/<job_id>/download`.
- **Clouds fill about 60% of their canvas.** Position them by content, not by canvas.

Known weak sprites to redo: `hot_spring` (floats). The two thunderheads now match: the dark one is a recolour of
the lit one with the glow and bolt painted out (`art/source/clouds` keeps the first version). `village_flooded`
was compared again in the tile row and kept.

### Audio

- Every sound is optional, like sprites. `src/audio/audio.ts` plays a small built-in synth stand-in for any
  effect whose file is missing, so deleting a file from `public/assets/audio` is a safe way to reject it.
- PixelLab effects arrive as 44.1 kHz stereo WAV with up to 190 ms of silence in front. Before shipping, each
  one is mixed to mono, trimmed to its first and last audible sample, faded out over 40 ms, and levelled so its
  loudest 200 ms sits at the same RMS (peak capped at 0.9). Originals are in `art/source/audio`.
- The rain loop is cross-faded into itself over 0.6 s so it repeats without a click.
- Music: `create_music` (two takes, 10 generations) then `make_music_loop` (4 more) on the chosen take. Take 2 of
  the loop was used because the half second after its loop end matches the half second after its loop start
  exactly. The shipped file is the loop section with one second of lead-in and tail, mono 32 kHz MP3 (1.1 MB),
  and the loop points are `MUSIC_LOOP` in `src/audio/audio.ts`. A full-length stereo decode would hold about
  75 MB in memory, which is why it is cut down.
- Wind is a synthesised noise bed that follows Gust. No file.

The jar interior is now 240×200 at (40, 68) in the scene, with sky 104, tiles 48, soil 8, pool 40. The glass is
drawn by code until `m1-05` replaces it.

## Later milestones

| Milestone | New art |
|---|---|
| M2 | Done, see "M2 batches": the Cold Saucer on the jar's lid (the fog itself is drawn in code, because how much there is means something), 4 desk event sprites (kettle, cat paw, moth, lamp), 70 stickers, Shelf jars under three lids, 25 Workbench icons |
| M3 | 4 biome backdrops for the jar interior, 8 biome tiles, snow cloud, snowpack overlay, Heat Pump gadget, thermometer UI, 30 Almanac page illustrations (64 px batch), 20 Label icons |
| M4 | 12 animated Residents with idle and work loops, eggs, perch props, Clockwork panel and rule part icons, 10 challenge badges |
| M5 | 5 vessel overlays (fishbowl, aquarium, greenhouse, biodome, bottle), larger desk scenes to hold them, planet dial UI, Atlas grid |
| M6 | Steam capsule art, logo, trailer title cards |

---

## Exceptions to "all PixelLab"

1. **DOM text font.** Panels are HTML, and PixelLab's `create_font` produces an 80-glyph image atlas with no space
   glyph, not a web font. Panel text uses an open-licensed pixel web font. A PixelLab font atlas can still be used
   for canvas-drawn text such as the logo and big Bloom pop-ups. Decide the web font before M1 step 1.4.
2. **Code-drawn elements.** Sky gradient, pool water level, the lap bar and meters are drawn by code from the
   palette so they can follow the numbers exactly.
