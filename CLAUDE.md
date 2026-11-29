# Pocket Weather Frenzy

A single-screen incremental game: a sealed terrarium jar on a desk with a tiny water cycle inside.

## Read first

- `docs/GDD.md` — the design. It is the source of truth for rules and names.
- `docs/MILESTONES.md` — what to build and in what order. Work on the current milestone only.
- `docs/ART.md` and `art/manifest.json` — the PixelLab art plan.

If code and the GDD disagree, stop and ask which is right. When a design decision changes, update the GDD in the
same piece of work.

## Current state

M1 (first slice) is playable end to end: the water cycle, wind cursor, tiles, thunderheads and Storms, desk
events, Desk Fan and Lightning Rod, Seal the Jar with the Workbench and Shelf, saves and offline progress,
sound and music, a settings dialog, a screen that fills the window (and Full screen), and a first-play tour
with one-time tips and a Help page (GDD section 2, "First play"). PixelLab art is in for everything M1 planned except the jar glass, which
stays drawn in code: tiles, gadgets, icons, clouds, the desk, prop animations, effect strips (bolt, splash,
Bloom pop, Gust streaks), UI frames, nine sound effects and a music loop. Nobody has listened to the audio or
reviewed the art yet.

M2 (The Shelf) is built: every item on its list is ticked and only the exit checks that need a person are
left. In: the Workbench tree (25 nodes: a Bench trunk and Flow, Storm and Land
branches), Shelf lids (Bronze, Silver, Gold) on a Shelf of the best 12 jars, Bulk Order and Standing Order (buy
many, auto-buy), the Dune and Pond tiles, tile perks at levels 5 and 10, the Fog cloud (the Cold Saucer
upgrade and a slider for the share of water kept as fog), four more desk events (Moth, Kettle, Lamp flicker,
Cat) with stacking rules, 70 Stickers (+1% Bloom each, a sheet dialog, squares on the desk), upgrade tiers out
to 200 owned (55 upgrades, 22 of them plain), a Numbers dialog (statistics, and the whole sum behind the
Bloom per second), and the M2 art (a picture for every sticker and Workbench node, the four new desk events,
the Cold Saucer, Shelf jars under their lids, and a dialog that lays out the Shelf and the whole Workbench).
Prices were set at the end of M2: the first Cork costs 2,000,000 Bloom, Gold is 17 Corks, the tree is 972
Corks. Nobody has played the tree, the new tiles, the perks, Fog, the new desk events, the sticker sheet or
the later tiers, read the Numbers pages or looked at the M2 art yet.

M3 (Biomes) is under way. In: biomes as a table, the picker on the Seal dialog (a kind of jar opens after a
number of seals), and the Desert Jar: a quarter-size jar (capacity, starting water and Droppers ×0.25) with
Bloom ×4, Collect ÷3 and ground that dries twice as fast, opening after 3 seals. Its tiles are the Mesa
(earns more the drier the pool) and the Cactus (stores rain in calm weather and spends it at the start of a
Storm). The Island Jar opens after 6 seals: three slots of land with sea either side where rain earns
nothing, everything about water ×1.5, Evaporate ÷4, every Gust bonus ×2 and Gust driving Evaporate too. Its
tiles are the Mangrove (takes in the rain on the sea beside it) and the Reef (earns more the fuller the pool).
The Storm Coast Jar opens after 10: a thunderhead takes a third longer to charge and its Storm lasts twice as
long. Its tiles are the Lighthouse (draws the lightning, and a bolt on it fills the Tidepools beside it) and
the Tidepool (a bolt fills it, the tide ebbs in 6 seconds, and it pays in the Storm while the tide is in).
The Alpine Jar opens after 15 and has temperature: three bands (Ground, Low Sky, High Sky) at five steps,
each driving one flow. It is cold ground under two frozen skies, which comes out level with a Meadow jar.
Hot Springs are its only heat, and Heat Pumps (a gadget, four at most) carry a step between two bands that
touch. Its tiles are the Peak (snow builds on it while the high sky is Frozen and the ground Cold, and its
rain is worth up to ×9 while the snow melts on Mild ground: a Thaw) and the Hot Spring (the ground stands a
step warmer). The Climate box in the left panel shows the bands and moves the heat.
The pacing of all five is in the M3 tables in `docs/MILESTONES.md`, but the Alpine's column was measured
before its snow was last retuned: re-run `npm run balance:biomes` (about 17 minutes) and replace it. The eight biome tiles, the sea and the
snow are drawn in code: the M3 art batch has not been run. Saves are at version 9. 304 tests pass. Nobody
has played a Desert, Island, Storm Coast or Alpine Jar.

The game is balanced by a headless bot. `npm run balance` (about 15 minutes) plays first jars, runs five players
through the whole Workbench side by side and prints four studies: which tile layouts earn most in calm weather,
what a Dune and a Pond are worth with Storms counted in, one jar played four ways (rain, Storms, Fog, both),
and the next jar of an account played once in every biome at four points in its life (`npm run
balance:biomes` runs that one alone, about 17 minutes). `npm run balance:quick` (under a minute) leaves the
Workbench runs and the biome study out. Re-run after any change to `src/data` and
update the pacing tables in `docs/MILESTONES.md`: M1's table for the first jar, M2's for the tree, M3's for
the biomes.

Checkboxes in `docs/MILESTONES.md` are the record of what is done. Work queue, in order:

1. M3 (Biomes), top to bottom in `docs/MILESTONES.md`: next the two automations (auto-Thaw, saved slot
   layouts per biome), then Labels, the Almanac, the Climate branch and the M3 art. After each item that
   touches `src/data`, re-run the balance bot and read "what to watch" under the M2 and M3 pacing tables.
2. Exit checks that need a person, for M1 and M2: first-time playthrough, reading the bottleneck from the
   scene, the six open questions in GDD section 14, listening to the audio, looking over the art, and whether
   the three branch orders, Storm and Fog builds and holding a jar for Gold feel like choices.
3. Art leftovers, none blocking: the jar glass overlay (`m1-05`, deferred), the weak `hot_spring` sprite (an M2
   tile), four sprites on disk but unused (see `src/render/sprites.ts`).

Before any PixelLab spending, read the cost note in `docs/ART.md`.

Rules that are easy to get wrong:

- Rain lands on all five slots. Locked slots take an even share and earn nothing. The wind pattern (notches 1
  to 3) only splits the open slots' rain between them.
- A Village's limit and a Fern Grove's need are shares of the rain, not amounts in ml/s.
- Corks are one per doubling of the jar's Bloom, not a root.
- Offline pay with a Storm Bell is measured by running a copy of the jar through two Storm cycles.
- No more than half of the upgrades may be plain multipliers (`PLAIN_KINDS` in `src/data/upgrades.ts`, held by
  a test). A new upgrade effect goes in as a `Factor` in `src/sim/derive.ts`: rates and the Bloom multiplier
  are the product of their factors, and the info box prints the same list.
- Pollinators counts kinds of plant next to a tile, not neighbours: two Villages either side count once.
- The sim reads the Workbench by kind of effect (`workbenchEffects` in `src/sim/derive.ts`), never by a node's
  name. A new node is an id in `src/data/ids.ts` and a row in `src/data/workbench.ts`. Each branch is bought in
  the order of `WORKBENCH_IDS`. No more than half of the nodes may be plain (`PLAIN_WORKBENCH_KINDS`, held by a
  test).
- The Shelf holds the best 12 jars and each adds its lid's bonus. Nothing may assume one jar per seal.
- A Dune's dryness lives on the slot (`dry`, 0 to 1) and moves in a straight line (`tickDryness` in
  `src/sim/land.ts`), so one long step equals many short ones. Its Storm bonus applies only while a Storm is
  on and is never part of the settled income.
- Jar capacity is the base, times the Workbench, times one plus what the tiles add, times one plus what the
  gadgets add (`jarCapacity`; Meniscus is the gadget part). Anything that can lower it must call `spillOver`,
  which pours the excess away evenly. `placeTile` does. Anything that raises it by a purchase brings the
  water to match (`buyUpgrade`, `dropperSize`), so a purchase never leaves the jar less full.
- A stage line's tiers take turns, plain then one that reads the jar, at 10, 25, 40, 50, 60, 80, 100, 125, 150
  and 200 owned (a test holds the steps and the turns). A later tier costs three of the gadget that shows it.
- A rate that reads the fog takes the level from its caller (`getRates(state, steady, fog)`): the slider's
  share when settled, the fog on the tiles when live. What rises while the game is closed (Corks the jar is
  worth, Storms this jar) is paid at the rate the jar had when it was left.
- A tile's extra rules are optional fields on its row in `src/data/tiles.ts` (`dryShare`, `capacity`,
  `flowBonus` and so on) and the sim reads the fields, never the tile's name. Perks at levels 5 and 10 replace
  some of those fields, so read a planted tile's rules with `slotRules(slot)` (or `tileRules(def, level)`),
  not straight from `TILES`. A slot's flood limit is `slotComfortShare(state, index)`: its neighbours can raise it.
- Whatever pays only during a Storm (a dry Dune, Storm-fed, Lanterns) stays out of the settled income.
- Fog is a reservoir (`water.fog`) held out of circulation like the thunderhead. `state.fogShare` is the share
  of the jar's water the player asks for and `state.fogSettle` (0 to 1) rises over three calm minutes; a Storm
  moves the fog's water into the thunderhead and puts the settle back to 0. Tiles read it through a `fogBonus`
  field and `computeIncome`'s `fog` argument (the fog level: share of water × settle). `steadySnapshot` takes
  fog as settled at the slider unless told `'now'`, which bolt values use. During a Storm the fog level is 0.
- A desk event's effect is read by its kind (`hasEffectKind`, the `effect.kind` on its row in
  `src/data/deskEvents.ts`), never by the event's name. A new event is an id in `src/data/ids.ts` and a row.
  Whatever an effect must undo when it stops goes in `endEffect` in `src/sim/deskEvents.ts`, and effects are
  ended with `clearEffects`, never by emptying `state.effects`.
- Kettle steam is water on loan (`state.steam`, already inside the reservoirs). `jarCapacity` includes it so
  it takes no room. Anything that is a share of the jar uses `ownWater(state)`, not `totalWater`: the ripe
  and full marks of the thunderhead, the fog's target and level, `steadySnapshot`. `removeSteam` takes it
  back out of the water going round, not out of the thunderhead or the fog.
- A sticker's test is a kind of condition on its row in `src/data/stickers.ts`, checked by
  `stickerProgress` in `src/sim/stickers.ts`. A new sticker is an id in `STICKER_IDS` (sheet order) and a
  row. `step` looks the sheet over once a second of play, so a jar that runs in a test earns stickers and its
  Bloom multiplier moves: tests about anything else start from `pinStickers(createGame())` (`tests/pin.ts`).
- Every payment of Bloom goes through `earn(state, amount, from)` and names its source (`BLOOM_SOURCES` in
  `src/data/ids.ts`). `state.earned` (this jar) and `state.earnedAllTime` must add up to `bloomThisJar` and
  `bloomAllTime`, so nothing may add to those totals any other way.
- A figure on the statistics page is a row in `STAT_SECTIONS` in `src/ui/pages.ts`, with a `when` that hides
  it until the player has met what it counts. How a multiplier is written out is `factorLine` in
  `src/ui/text.ts`, shared by the info box and the breakdown page.
- A biome is a row in `src/data/biomes.ts` read by field (`capacity`, `bloom`, `flows`, `drying`, `tiles`),
  never by name. `capacity` scales the jar, a new jar's water and the Dropper together (`biomeCapacity`), so
  a jar of any kind fills at the same pace: full-size drops in a small jar put the Desert a hundredfold
  ahead. A biome's tiles are planted only there (`tileGrowsIn`), and a tile already in the jar stays on offer.
- `sealJar(state, next)` starts the kind of jar asked for if it is open (`biomeOpen`, which counts the jar
  being sealed) and the same kind again otherwise. Bots and tests that pass nothing stay where they are.
- A tile that reads the pool (`dryPool`, the Mesa) is given the pool's share of the jar's own water through
  `computeIncome`'s `pool` argument: what is in the pool when live, where the water settles in
  `steadySnapshot`. Its bonus is never above 1, so speeding a flow up can never earn less (a test sweeps it).
- A slot's `dry` is the tile's meter: how dry a Dune is, or how full a Cactus's store (`storeShare`). A tile
  has one rule or the other. A store fills in calm weather on enough rain, holds what it has on less, and
  is spent by a Storm, all in straight lines (`tickDryness`). It is never part of the settled income.
- A biome can keep slots closed for good (`slots` on its row, asked through `slotOpensIn`). Rain lands
  there as on any locked slot and earns nothing. Whatever opens a slot (buying one, the Workbench's
  starting slots, a kept layout, a save) must ask `slotOpensIn` first.
- A tile with `runoff` (the Mangrove) takes that share of the rain on closed ground beside it and earns
  from it as its own, inside its own flood limit. Two takers either side of the same ground split it.
  `SlotIncome.runoff` says how much, on the taker and on the ground.
- A tile that reads a full pool (`fullPool`, the Reef) is the Mesa turned over, and its bonus may never be
  steeper than the pool's share (a test holds `bonus <= share`), so speeding a flow up never earns less.
- What a Gust adds to a flow comes from `gustBonus`, which reads the biome's `gust` and `gustFlows`. Never
  read `BALANCE.gust` for it directly.
- Where a bolt lands is `struckSlot(state, roll)`, one random number against `boltChances` (a `boltDraw`
  tile is struck that many times as often). With nothing drawing, it is the same pick the game always made.
- A third use of a slot's `dry`: the tide of a `strikeFill` tile (the Tidepool). `releaseStorm` sets it to
  the tile's floor, a bolt within reach fills it (`strike` in `src/sim/storm.ts`, `strikeReach` on the
  struck tile), it ebbs in a straight line in `tickDryness`, and it is 0 in calm weather. Like a store, it
  is never part of the settled income.
- Offline pay samples 12 Storm cycles, not 2, when an open tile has `strikeFill` or `boltDraw`: where the
  bolts land is luck, and two Storms are too few to average it.
- Nothing about a biome may bring a jar's first Storm forward. Late in an account a jar is sealed right
  after its first Storm, so a first Storm at half the time is twice the Corks an hour (the Storm Coast's
  first build charged twice as fast and was best everywhere). A biome's `capacity` above 1 is a head
  start for the same kind of reason: it scales Droppers, and a new jar of any kind has three slots open.
- In `hydrate` a Storm in progress is restored last. Its bolts are valued from the settled income, which
  reads the stickers, the Shelf and the desk, so they must be loaded first.
- Compare kinds of jar by the Corks a jar is worth at the same minute, not by Corks an hour under the bot's
  own sealing rule: a jar that keeps paying is held longer and looks slower than it is.
- The balance bot counts where bolts land (`boltFactor`, `boltShare` in `balance/bot.ts`) only when a tile
  that draws them is planted or on offer, so runs in jars without one are unchanged, and it gives a Tidepool
  the tide it would hold on average (`tideFill`).
- The balance bot must value a thing the same way whether it is being bought or given up. A one-sided bonus
  makes it swap two options back and forth for the whole jar, which shows up as a run ten times slower.
- A jar has temperature when its biome row has `heat` (`heatOn`). A band's step is the climate, plus tile
  `warmth` on the ground, plus what the pumps have moved (`rawHeat`, kept on the scale by `bandStep`), and it
  reaches its flow as a `heat` Factor. Bands, steps and their tables are in `src/data/heat.ts`.
- Heat is moved, never made. `state.pumped[i]` is the steps brought down across `PUMP_PAIRS[i]` (below zero,
  sent up), changed only by `pumpHeat`, which `canPump` allows while a pump is free and neither band leaves
  the scale. Only a `warmth` tile adds heat. Whatever can take heat off the ground (`placeTile`, `hydrate`)
  calls `restHeat`, which brings back any step the ground no longer has to give.
- A climate must start a jar level with a Meadow jar (a new jar's stages take about 50, 50, 20 and 20
  seconds), and no pump setting may beat the climate as it stands. A pump costs what a late account earns in
  ten seconds, so a gain from it is a head start, and a slow first minute cost the first Alpine three Corks.
- A fourth use of a slot's `dry`: the snowpack on a `thawBonus` tile (the Peak). `packTrend` says whether it
  is building, lying or melting and `tickDryness` moves it in straight lines. The Thaw's pay is
  `computeIncome`'s `thaw` argument, which only the live tick passes (`thawing(state)`), and it is earned
  under the source `thaw`. It is never part of the settled income. Away from the game, `sampleStormCycles`
  puts each snowpack where the temperature is taking it and `thawTail` pays a melt that was in progress.
- In a jar with temperature the balance bot judges everything with the pumps worked (`heatPlan`, `heatValue`
  in `balance/bot.ts`), judges the first Peak, Hot Spring and pump as one purchase (no one of them pays
  alone, and it counts the wait for the first snowpack), and plays the rounds of snow for real, slow to turn
  the pumps by its Storm delay. The engaged bot keeps a full snowpack for the next Storm.
- Standing Order only buys stage gadgets and is switched off inside the copy that offline progress measures.
- The screen fills the window (`fit` in `src/main.ts`). `VIEW` is the smallest layout, not a fixed one: the
  panels widen, the frame stretches and the canvas is shown at whatever size fits. Nothing may assume the
  frame is 640×360 or the canvas is drawn at 320×288 on screen; map pointer positions through
  `getBoundingClientRect`, as `src/ui/input.ts` does.
- The tour, the tips and the Help page are rows in `src/data/tutorial.ts`. A card points at a `data-tour`
  anchor (`row-<key>` on every shop row, `tab-<tab>` on the tabs, and the names set in `src/ui/panels.ts`) or
  at an area of the scene. A tip's moment is a kind checked by `tipDue` in `src/ui/tour.ts`. Their progress
  lives in the settings (`tourStep`, `tipsSeen`), never in the save. Texts give no prices, so a balance
  change cannot make them wrong; a renamed anchor or a new system needs its row checked.
  Offline pay never includes anything bought while away: it shops once, afterwards.

## Hard rules

- TypeScript with `strict: true`. No plain JavaScript source files.
- One screen. No character, no camera, no 3D, no particle or fluid simulation in the rules.
- `src/sim` is pure: no DOM, no canvas, no timers, no `Date.now()` (time is passed in). It must run in a test.
- `src/render` and `src/ui` read state and never change it. They ask the sim to act through functions.
- The sim advances in fixed steps (`TICK_HZ` in `src/config.ts`).
- Content is data. Gadgets, tiles, clouds, upgrades, desk events, Workbench nodes, biomes and the rest are tables in
  `src/data`, and the UI is generated from them. No per-item UI code.
- Every system must have a steady-state answer that can be computed directly, because offline progress uses it.
- Saves are versioned. Any change to the state shape adds a migration and a test that loads an older save.
- Shortages slow the jar down. No reachable state may have zero income and no way out.
- Every rate shown to the player has a breakdown, and every purchase shows what it will change.
- Numbers in the GDD are first-pass. Balance values live in `src/data`, never scattered through logic.

## Layout

```
src/
  config.ts   fixed layout and timing constants
  game.ts     the handle shared by scene, panels and input
  main.ts     entry point and frame loop
  audio/      sound: optional recorded files with synth stand-ins
  sim/        cycle (water maths), derive (rates, income), economy, land (what tiles and fog do over time), storm,
              deskEvents, tick (one step), prestige, offline, state
  data/       ids, balance numbers, heat (bands and steps), and one table per kind of content
  render/     scene (canvas), sprites (optional images with placeholders)
  ui/         panels (DOM), pages (statistics and the breakdown), text (shared wording), art (pictures in
              panels), input (pointer and keys), tour (the first-play tour and tips), dom (helpers)
  save/       serialise, hydrate, migrate, export/import
  util/       number formatting
tests/        Vitest, sim and save only
balance/      the headless bot, Workbench runs and the layout, Storm, builds and biome studies behind `npm run balance` (measures, asserts nothing)
art/          palette, manifest, anchors, sources (not shipped)
public/assets/  exported game art (shipped)
docs/         design, milestones, art plan
```

In the dev server the game object is on `window.pwf` for poking at state from the console. If a script
writes the same source file several times in a row, the dev server can keep serving the first write: `touch`
the file afterwards.

## Art

- All art comes from PixelLab, following `docs/ART.md`. Generating costs credits: never generate without being asked.
- Pass the palette from `art/palette.json` on every call that accepts one.
- Update `art/manifest.json` when an asset is approved (status and PixelLab id).
- Judge art in the running game at ×2 scale, not on its own.
- Animated props and effects are strips listed in `SPRITE_ANIMS` and `VFX` in `src/render/sprites.ts`. They are
  decoration only. Anything whose amount or position means something (rain, vapor, the pool) is drawn in code
  from the sim's numbers.
- Panel, dialog and button frames are CSS border images at the top of `src/style.css`.
- Pictures in panels (stickers, Workbench nodes, Shelf jars) are files named after the thing's id, found by
  `src/ui/art.ts`. A new sticker or node needs a file and no code, and a missing file leaves a lettered square.
  They are shown one sprite pixel to one scene pixel, never scaled to fit.

## Commands

```
npm run dev        start the dev server
npm run typecheck  type check
npm test           run tests
npm run balance    play jars with the bot: first-jar pacing, the whole Workbench, tile layouts, Storm tiles, builds
npm run balance:quick  the same without the Workbench runs and the biome study
npm run balance:biomes the biome study alone
npm run build      type check and build
```

## Names

Use the terms from GDD section 13 in code, UI text and docs: Bloom, Lap, Gust, Storm, Desk event, Seal, Corks,
Workbench, Shelf, Lid, Label, Almanac, Sticker, Resident, Vessel, Glass.
