# Milestones

Design reference: [GDD.md](GDD.md). Art reference: [ART.md](ART.md).

Rules for this roadmap:

- Build one milestone at a time. Nothing from a later milestone gets built early.
- A milestone is done when its **exit checks** pass, not when its task list is ticked.
- Every milestone adds one new system, one new automation and new content for the systems already there.
- If a milestone's exit checks fail on fun, fix or cut before moving on. M2 onward assumes M1 is fun.

| # | Name | The player gets | Play length it supports |
|---|---|---|---|
| M0 | Setup | Nothing yet | — |
| M1 | First Slice: One Jar | The whole core loop up to the first seal | 1–3 hours |
| M2 | The Shelf | A real prestige loop, Fog, more tiles, Stickers | Days |
| M3 | Biomes | Jar types, temperature, snow, Labels, the Almanac | 1–2 weeks |
| M4 | Clockwork and Company | Rule automation, challenge jars, Residents | Weeks |
| M5 | Bigger Glass | Vessels, Glass, World in a Bottle, the Atlas | Months |
| M6 | Ship | Steam release | — |

---

## M0 — Setup

Done in the setup session:

- [x] Design doc, milestones, art plan
- [x] TypeScript (strict) + Vite + Vitest skeleton that builds and shows a boot screen
- [x] Palette file and PixelLab asset manifest for M1
- [x] Project rules in `CLAUDE.md`

Still to do before M1 starts:

- [ ] `git init` and first commit (left for the owner: nothing has been committed)
- [x] Generate the two style anchors (art/anchors/). Owner has not reviewed them yet
- [ ] Decide the DOM text font (ART.md, "Fonts")

---

## M1 — First Slice: One Jar

**Goal:** prove the loop is fun from the first sweep to the first seal, and that a second jar feels faster and
different. If this is not fun, nothing after it matters.

**In the slice**

- The four-stage water cycle with visible water
- The wind cursor and Gust
- Five slots, three tile types (plus bare dirt)
- Two cloud types: rain cloud and thunderhead
- Storms with catchable lightning
- Two desk events (Sunbeam, Draft) and the Sunshower combo
- Two automations: Desk Fan, Lightning Rod
- Seal the Jar, Corks, an 8-node Workbench, the Shelf
- Saves, export/import, offline progress

**Deliberately not in the slice:** temperature, Fog, Snow, biomes, the Almanac UI, Clockwork rules, challenge
jars, Residents, Stickers, vessels, music beyond one loop.

### Build order

Each step ends with something you can run.

**1.1 Simulation core** (`src/sim`)
- [x] State shape: water in pool, vapor, cloud, soil, canopy. Bloom, Corks, gadget counts, slots, upgrades
- [x] Rates per stage from base × gadgets × upgrades
- [x] `step(state, dt)` at a fixed 0.1 s. Each stage moves `amount × (1 − e^(−k·dt))`, all computed from the
      pre-step amounts so order cannot matter
- [x] `steadyState(state)`: lap time, flow, and where the water settles
- [x] Fern Grove path: the share of rain landing on ferns goes to `canopy` and returns to vapor at the transpire
      rate. Lap time becomes
      `T = 1/k_cond + 1/k_rain + (1−φ)(1/k_collect + 1/k_evap) + φ/k_transpire`, φ = share of rain on ferns
- [x] Tests: water is conserved to floating-point tolerance over 10,000 steps. Stepping converges to
      `steadyState`. The reported bottleneck is the stage holding the most water

**1.2 Economy** (`src/sim`, `src/data`)
- [x] Bloom from rain per slot, using each tile's rule
- [x] Gadget and upgrade tables as data. Cost curves. Buy functions
- [x] "What will this purchase change" calculation, used by every shop row
- [x] Tests: buying the bottleneck gadget shortens the lap more than buying any other

**1.3 Scene** (`src/render`)
- [x] Layered canvas at 320×288, integer-scaled, drawn from state only
- [x] Placeholder art first: pool height, vapor density, cloud size and soil darkness all follow the numbers
- [x] Swap in PixelLab art batch by batch (tiles, gadgets, clouds, desk, audio, prop animations, effect strips
      and UI frames are in; the jar glass stays drawn in code). None of it has been approved by the owner yet

**1.4 Panels** (`src/ui`)
- [x] Left: Bloom, Bloom/s, lap time, lap bar, water locations, one-line bottleneck with a jump-to-shop link
- [x] Right: tabs generated from data. Gadgets, Tiles, Upgrades
- [x] Tooltips with the full production breakdown
- [x] Number formatting (K, M, B, … then scientific)

**1.5 The wind**
- [x] Gust meter from cursor travel in the sky, with decay
- [x] Rain focus on the slot under the cursor
- [x] Click-to-aim and hold-to-gust alternative
- [x] Vapor wisps and clouds that follow the cursor (render only)

**1.6 Tiles and slots**
- [x] Place, replace and level tiles. Unlock slots 4 and 5
- [x] Meadow, Fern Grove (transpire path, neighbour bonus while watered), Mushroom Village (pays on a limited
      share of the rain, flooding shown clearly)
- [x] Wind pattern: a 1-3 notch per open slot, unlocked by the first Desk Fan

**1.7 Thunderheads and Storms**
- [x] Cloud split slider. Thunderhead reservoir, ripe at 15%, cap 25%
- [x] Storm state: 15 s, ×3 Bloom, fast release
- [x] Bolts: spawn timing, click to catch, combo, miss
- [x] Screen treatment: darken the sky, flash, shake the jar slightly, big number pop-ups

**1.8 Desk events**
- [x] Event scheduler (every 3–6 minutes, 12 s to catch), data-driven effects with durations
- [x] Sunbeam and Draft
- [x] Sunshower: Storm released during a Sunbeam gets ×7
- [x] Rainbow drawn in the scene during a Sunshower

**1.9 Automation**
- [x] Desk Fan: Gust floor and held wind pattern
- [x] Lightning Rod: auto-catch at reduced value, no combo
- [x] Storm Bell upgrade: full thunderheads release themselves

**1.10 Prestige**
- [x] Seal the Jar: confirmation screen showing Corks earned and what resets
- [x] Workbench with the 8 M1 nodes
- [x] Shelf: sealed jars drawn in the scene, +10% each

**1.11 Saves and offline** (`src/save`)
- [x] Versioned save with a migration table. Autosave every 30 s and on tab hide
- [x] Export and import as text
- [x] Offline: steady-state income × elapsed time, capped at 8 h, with a "while you were away" summary
- [x] Tests: save round-trip. A save with unknown or missing fields loads safely. Offline pay matches stepping the
      sim for the same time within 1%

**1.12 Feel and balance**
- [x] Upgrades: no more than half are plain multipliers (10 of 22, held by a test). Eight plain ×2 upgrades
      became links between systems (GDD section 5), each with a test, and the info box lists what makes up
      every rate and the Bloom multiplier
- [x] Sound: wind that follows Gust, rain loop, purchase, bolt catch, thunder, seal, one music loop (in and wired; the owner still needs to listen and approve)
- [x] Balance pass against the targets below (bot in `balance/`, run with `npm run balance`)
- [x] Settings: volume, music on/off, reduced motion (no shake or flash), number format

**1.13 First play** (added 2026-11-29, after the owner's first look: "I really don't know what anything is")
- [x] The game fills the window, and Full screen (button or F) fills the screen (GDD section 2)
- [x] A nine-step tour on first load that the player does on the real jar: sweep a Gust, aim the rain, buy a
      Sun Lens, open the Land tab. Skippable, and replayed from Help
- [x] One-time tips the first time each system turns up (thunderhead, Storm, desk event, Upgrades, a full jar,
      a Cork, and the M2 and M3 systems), a Help page of words and keys, every part of the jar explained in the
      info box when pointed at, and what each gadget does on its shop row

### Pacing targets

Measured with `npm run balance` on 2026-11-27, after the end-of-M2 re-price. "Active" is a bot that sweeps, aims,
catches most things and buys whatever pays back fastest, so it is close to the best a person can do. "Casual"
barely sweeps and never aims. Both replant tiles and set the wind pattern when it pays. A real first-time
player should land between the two.

| Moment | Target time | Active bot | Casual bot |
|---|---|---|---|
| First Bloom | Under 10 seconds | 1 s | 1 s |
| First gadget | Under 1 minute | 0.3 min | 0.6 min |
| All four stage gadgets owned | 3–5 minutes | 3.8 min | 6.7 min |
| First Desk Fan ("it runs without me") | 8–12 minutes | 10.7 min | 17.9 min |
| Thunderheads unlock | 12–18 minutes | 14.4 min | 23.2 min |
| First seal available | 30–45 minutes | 30.4 min | 43.8 min |
| Second seal | 10–15 minutes into jar two | 7.7 min | 13.9 min |

The first Cork costs 2,000,000 Bloom (it was 1,000,000). Stickers had brought the first seal forward to 27.2
and 40.1 minutes, under the floor for the active bot, and doubling the price puts both players back inside
the target. The active second seal is still under its target at 7.7 minutes. That bot is the best possible
play and takes two Corks from jar one, so a person will be slower, and the second jar is meant to feel
quick. Nothing before the first Storm moved. A jar left completely alone reaches its first seal in 50.3
minutes. A casual player who only ever plants Meadows and never sets a wind pattern gets there in 50.7. Re-run the bot after any change to `src/data`
(`npm run balance:quick` covers this table in under a minute). The Workbench row moved to M2's pacing table
when the tree grew from 8 nodes to 25.

### Exit checks

- [ ] A new player reaches the first seal with no instructions beyond what is on screen
- [ ] Shown a paused jar, a player can say which stage is the bottleneck by looking at the scene
- [x] At least two different five-slot layouts are each the best choice under some condition (active vs away).
      Measured by the layout study in `npm run balance`: at minute 13 Meadows around a Fern lead; at 18 an
      aiming player keeps the Fern while an idle jar wants one Village and a wind pattern; at 30, with
      Pollinators, an aiming player wants Village, Meadow, Fern, Village, Meadow and an idle jar wants three
      Villages around two Meadows. A person still has to confirm it feels like a choice
- [x] Closing the tab for 8 hours and returning pays what leaving it open and untouched would have paid, within 5%.
      Tests hold offline pay to within 1% of the running jar without a Storm Bell and 3% with one
- [x] No state the player can reach has zero income and no way to recover. A seeded random-play test
      (`tests/fuzz.test.ts`) checks income, water and numbers after every move, and a save cannot load into one
- [ ] Playtesters ask to keep playing after the first seal
- [ ] The six open questions in GDD section 14 each have an answer

---

## M2 — The Shelf

**Goal:** turn one good run into a loop people play for days.

**New system:** the full Workbench tree and Shelf grades.
**New automation:** buy-max and auto-buy for stage gadgets (Workbench nodes).

- [x] Workbench grows to about 25 nodes in three branches (Flow, Storm, Land), with choices that matter early.
      25 nodes: a 3-node Bench trunk, Flow 8, Storm 7, Land 7. All three branches open for 2 Corks. The table
      is in GDD section 9. Nodes are data with a kind of effect; 9 of 25 are plain multipliers
- [x] Shelf grades: a jar's bonus depends on how far it got (Bronze, Silver, Gold lid), not a flat 5%.
      +5%, +10%, +20% at 1, 10 and 17 Corks. The Shelf holds the best 12 jars and the scene colours each lid
- [x] Bulk Order (buy ×10 or max) and Standing Order (stage gadgets buy themselves) as Flow nodes, with a
      buy-amount picker and an on/off switch on the Gadgets tab
- [x] Save version 2: Standing Order's switch, old Workbench prices refunded, the Shelf cut to its size
- [x] Fog cloud: sits on tiles, multiplies Fern and Village Bloom. Three-way cloud split. The Cold Saucer
      upgrade, a slider for the share of the water kept as fog, three calm minutes to settle, torn down by a
      Storm. Drawn in code from the sim's numbers. Save version 4. Rules and the builds study are in GDD section 7
- [x] Tiles: Dune (pays more the longer it stayed dry, loves Storms), Pond (adds capacity, evaporates from its surface).
      The Dune dries on 15% of the rain or less and a dry one pays ×8 in a Storm; the Pond adds 30% capacity
      and 20% Evaporate. Rules and measured worth are in GDD section 6. Save version 3 (a dryness on every slot)
- [x] Tile levelling expanded to 10 levels with a behaviour change at 5 and 10. Ten perks, two a tile, each a
      change of rule rather than a multiplier (table in GDD section 6). Shown as pips on the tile
- [x] Desk events: Kettle, Cat, Moth, Lamp flicker. Event stacking rules. They join one at a time as jars are
      sealed (1, 2, 3 and 4), the Kettle lends half the jar's water as steam and takes it back, and the same
      event never comes twice running. Running effects show in the header. Save version 5. Stand-in circles
      on the desk until the M2 art batch. Table and rules in GDD section 8
- [x] Stickers: 70 in eight sets, shown on the desk, +1% Bloom each, seven hidden. Tests are kinds of
      condition in the table. A sheet dialog built from the table, with progress. Save version 6, and an old
      save is given what it had already done. Coloured squares until the M2 art batch. Rules in GDD section 10
- [x] Upgrade tiers out to 200 owned, keeping the "half change behaviour" rule. Seven more tiers on each stage
      line (50, 60, 80, 100, 125, 150, 200) and four on the Dropper line: 32 upgrades, 12 of them plain, which
      makes 55 with 22 plain. Seven new kinds of effect (kinds of plant, tile levels, Storms this jar, Corks
      the jar is worth, the fog level, Bloom for each gadget, a bigger jar for each Dropper). Tables and rules
      in GDD section 5. No change to the save
- [x] Statistics page and full production breakdown page. One Numbers dialog with a page for each. The
      statistics are rows in a table, hidden until the player has met what they count. Bloom is counted by
      where it came from (six sources, for the jar and for the account): save version 7, and an older save's
      Bloom is all put down to rain. A save the loader cannot read, or that makes it fall over, is set aside
      before the next autosave
- [x] Offline summary lists which automations fired (Storm Bell Storms and Standing Order purchases, the two
      automations there are so far. Each new one adds its own line)
- [x] Art: M2 batch (ART.md). 103 sprites from two sheets, 20 generations: 70 stickers, 25 Workbench icons,
      Moth, Kettle, Lamp and Cat, the Cold Saucer (drawn on the jar's lid once a jar has one) and Shelf jars
      under Bronze, Silver and Gold lids. The sticker sheet shows the pictures, a new dialog lays out the Shelf
      and the whole Workbench, and the Seal dialog shows the jar under its lid. Nobody has reviewed the art

### Pacing, M2

Measured with `npm run balance` on 2026-11-27 with everything M2 adds to the rules in (the Workbench tree,
Shelf lids, the Dune and Pond, tile perks, Fog, all six desk events, Stickers, the upgrade tiers) and after
the end-of-M2 re-price. The bot seals once the next Cork looks more than four minutes away and saves for the node it
wants. "Favouring" a branch counts that branch's prices as 40% of what they are.

| Player | Own branch finished | Whole tree | Jars | Shelf at the end |
|---|---|---|---|---|
| Active, cheapest first | | 8.4 h | 74 | 12 Silver |
| Active, favouring Flow | 6.5 h | 8.1 h | 75 | 12 Silver |
| Active, favouring Storm | 5.7 h | 8.5 h | 77 | 12 Silver |
| Active, favouring Land | 5.8 h | 8.0 h | 74 | 12 Silver |
| Casual, cheapest first | | 9.4 h | 75 | 12 Silver |

Targets: Bench and all three openers inside the first 90 minutes (met: 0.9 h active, 1.1 h casual), a first
whole branch at 5 to 7 hours (met by all three), the whole tree at 8 to 12 hours of play, which is a week of
daily sessions (met by all five).

How the numbers got here. Each piece of M2 content makes a jar worth more, so the tree gets quicker:

| Content in | Active, whole tree | Casual, whole tree | Prices |
|---|---|---|---|
| Tree and lids only | 8.3 h | 8.8 h | 679 Corks in all, Silver at 8, Gold at 14 |
| + Dune and Pond | 7.3 h | 8.1 h | the same |
| + tile perks | 6.7 h | 7.7 h | the same |
| + tile perks, re-priced | 8.4 h | 10.3 h | 892 Corks in all, Silver at 10, Gold at 16 |
| + Fog and four more desk events | 8.3 h | 9.5 h | the same |
| + Stickers | 7.3 h | 8.4 h | the same |
| + upgrade tiers | 7.0 h | 7.9 h | the same |
| + re-priced for the end of M2 | 8.4 h | 9.4 h | 972 Corks in all, Silver at 10, Gold at 17, first Cork 2M Bloom |

The re-price doubles the upper half of each branch node by node (15, 30, 60, 110, and 200 for the Demijohn)
where it used to go 14, 25, 45, 80, 140. With the old thresholds every Shelf ended all Gold.

Fog does not move this table. The players in it use Storms, and a bot with Storms never buys the Cold Saucer
(GDD section 7). The four new desk events do: a Moth is five minutes of income every twenty or so, and the
others add a little. They are worth about 8% to a casual player (10.3 to 9.5 hours) and 1 to 6% to an active
one, who was already near the Corks-per-doubling ceiling. A first jar is untouched, because the new events
only join once a jar has been sealed. What Fog is worth is in the builds study (`balance/builds*.test.ts`):
against a jar left to rain, about ×2.0 over 40 minutes for any player, where Storms gave ×1.3 to ×2.3
depending on attention when this was measured (the figures after the re-price are in the notes below). Those figures move by 0.3 either way with what the account owns at the hour and a
half mark, so read the order (who should prefer which), not the decimals.

Stickers are worth about 12% of the tree's hours to every kind of player, and they moved the Shelf more than
the clock: jars crossed 16 Corks often enough that most Shelves ended mostly Gold, where they had ended mostly
Silver. The upgrade tiers took another 4 to 6% off, and with them every Shelf ended all Gold.

The end-of-M2 re-price is three changes. The first Cork costs 2,000,000 Bloom, which puts the first seal
back inside 30 to 45 minutes and takes one Cork off every later jar. The last node of the Storm and Land
branches (Static Charge, Lid Polish) costs 150 Corks, up from 110, so that a favoured Storm or Land branch
takes five to six hours like Flow does (they took 4.3 to 4.5). Gold is 17 Corks: the bot's best jar in any
run is 16, so its Shelves end all Silver and a Gold lid is always a jar somebody held on purpose. A first
try with Gold at 18 and the two nodes left at 110 gave a 7.7-hour tree and branches at 4.7 and 4.9 hours.

What the numbers say, and what to watch as the rest of M2 lands:

- The three branch orders finish within 6% of each other (8.0 to 8.5 hours). No order is a mistake, which is the point, but it
  also means the choice is about how the jar plays (Storm chasing, layouts, a shop that runs itself), not
  about speed. A person has to say whether that feels like a choice.
- Active and casual play are 44% apart on the first seal and 12% apart on the whole tree (22% before the
  new desk events, 6% before the Dune, the perks and the dearer late nodes). Corks still pay one per doubling, so the frenzy layer
  needs its own reward late on. Stickers and the Almanac are where that should come from.
- From hour four the bot's jars last three to seven minutes and pay 13 to 16 Corks, with a node every eight
  to twelve jars. A jar that short owns about 50 of each stage gadget, so it meets the tiers at 50 and
  sometimes 60 and never the ones from 80 up. The later tiers are for a jar somebody holds for a Gold lid,
  and nobody has tried that yet. If held jars turn out dull, the tiers from 80 are where to look.
- The builds study changed shape with the re-price. An hour and a half in, Fog (×2.1) now leads Storms (×1.5
  to ×1.7) for every kind of player, because the account has less of the Storm branch by then. By hour four
  an engaged player's Storms are at ×2.6 against Fog's ×2.0. Storms still lead in a first jar (×2.9, no fog
  yet). Watch whether a person who likes Storms feels pushed into Fog in jars three to ten. If so, the fog
  bonus on tiles (×5) is the number to lower, not anything on the Storm side.
- No bot Shelf holds a Gold lid, so the Shelf's top third is untested by the bot. Lid Polish and a Shelf of
  Gold together are +360% against the +180% the bot ends on. A held jar needs one more doubling than the
  bot's best, which should be 10 to 20 minutes late on. A person has to say whether that is worth it.
- The campaign bots never choose Fog, so the tree's hours say nothing about a Fog player. If a casual player's
  campaign is wanted with Fog, the bot has to learn to give up Storms for it once the Cold Saucer is in reach.
- The full run now takes about 15 minutes, most of it the bot weighing replants. `balance:quick` is the one
  to use while tuning tiles.

**Exit checks**

- [ ] Three Workbench branch orders are each defensible, and playtesters disagree about which is best.
      The bot finishes the tree in 8.0 to 8.5 hours whichever branch it favours, and its own branch in 5.7 to
      6.5. Playtesters still have to disagree
- [ ] Storm builds and Fog builds both beat a plain rain build somewhere in the first ten jars.
      The bot says yes for the jar an hour and a half in (about the sixth): Storms ×1.5 to ×1.7 and Fog ×2.1
      over 40 minutes, with Storms back in front (×2.6 against ×2.0) by hour four for a player who catches
      bolts. A person has to confirm it
- [ ] A player returning daily for a week has a new unlock every session
- [ ] Median session count before dropping the game is above 10 in a small test

---

## M3 — Biomes

**Goal:** make a reset mean "try something different", not "do it again faster".

**New system:** temperature and the heat budget.
**New automation:** auto-Thaw and saved slot layouts per biome.

- [x] Biome picker on a new jar: buttons on the Seal dialog once a second kind of jar is open, and a line
      that says how many seals the next kind needs until then. Biomes are a table (`src/data/biomes.ts`),
      the Shelf remembers what kind each jar was, and saves are at version 8
- [x] Desert Jar, opening after 3 seals: a quarter-size jar (capacity, starting water and Droppers ×0.25),
      Bloom ×4, Collect ÷3, ground dries twice as fast. Mesa (earns more the drier the pool) and Cactus
      (stores rain in calm weather, spends it at the start of a Storm), each with two perks
- [x] Island Jar, opening after 6 seals: three slots of land with sea either side, everything about water
      ×1.5, Evaporate ÷4, every Gust bonus ×2 and Gust driving Evaporate too. Mangrove (takes in the rain on
      the sea beside it) and Reef (earns more the fuller the pool), each with two perks
- [x] Storm Coast Jar, opening after 10 seals: a thunderhead takes a third longer to charge and its Storm
      lasts twice as long. Lighthouse (draws the lightning and fills the Tidepools beside it) and Tidepool
      (a bolt fills it, and it pays in the Storm while the tide is in), each with two perks
- [x] Alpine Jar, opening after 15 seals: cold ground under two frozen skies (Evaporate ×0.75, Condense ×2,
      Rain ×0.8), level with a Meadow jar at the start. Peak (snow builds on it and pays as it thaws) and Hot
      Spring (the ground stands a step warmer), each with two perks
- [x] Temperature: three bands, five steps, each band driving one flow. Heat is moved and never made, except
      by Hot Springs. Heat Pump gadget (four at most) and a Climate box in the left panel that shows the
      bands and moves a step up or down, with what each move would do to the settled income. Saves are at
      version 9
- [x] Snow, snowpack and the Thaw. A Frozen high sky snows, snow settles on Peaks on Cold ground, and Mild
      ground melts it over 30 seconds while the Peak's rain is worth up to ×9. The snowpack is a meter on
      the tile, not held water (the GDD says why). There is no Snow cloud to split off: the rain itself
      falls as snow
- [ ] Label tracks: five goals per biome, permanent perks, drawn on shelved jars
- [ ] The Almanac: about 30 weather recipes, a page each, permanent bonuses, hints for undiscovered ones
- [x] Steady-state formulas extended for heat and snow so offline stays exact: heat is a factor on three
      flows, a snowpack that was building is taken as full, and a melt in progress is paid as the area under
      its line. Tests hold a jar left in the cold to 1% and one left mid-Thaw to 3%
- [ ] Auto-Thaw (a Thermostat that turns the pumps when the snowpack is full and when it is gone) and saved
      slot layouts per biome
- [ ] Workbench: a Climate branch
- [ ] Art: M3 batch (four biome backdrops and tile sets, the Heat Pump, Almanac pages). Until it is run each
      biome has a sky and soil of its own colours, and its tiles, the Island's sea and the Alpine's snow are
      drawn in code

### Pacing: the biomes

Measured with `npm run balance:biomes` on 2026-11-27. One account is played in Meadow Jars, and at four
points its next jar is played once in every biome for twelve minutes, whether that account has opened it yet
or not (the Island opens after 6 seals and the Storm Coast after 10, so at 1.5 hours neither is really on
offer). The figure is the best Corks an hour the jar could have been sealed for if starting the next one
costs a minute: Meadow / Desert / Island / Storm Coast. The best moment is looked for every quarter of a
minute. Corks come whole, so read who is ahead, not by how much.

| Into the account | Engaged | Casual |
|---|---|---|
| 1.5 hours | 74 / 71 / 84 / 89 | 34 / 39 / 53 / 39 |
| 3 hours | 135 / 153 / 153 / 180 | 99 / 93 / 113 / 103 |
| 5 hours | 240 / 240 / 216 / 240 | 160 / 120 / 135 / 200 |
| 7 hours | 240 / 267 / 196 / 240 | 240 / 240 / 196 / 240 |

Corks the jar is worth at minutes 2, 4, 8 and 12, engaged player:

| Into the account | Meadow | Desert | Island | Storm Coast |
|---|---|---|---|---|
| 1.5 hours | 0, 4, 10, 11 | 0, 5, 10, 11 | 2, 7, 10, 11 | 0, 7, 11, 12 |
| 3 hours | 6, 9, 12, 13 | 7, 10, 12, 13 | 7, 10, 12, 13 | 9, 11, 13, 14 |
| 5 hours | 10, 13, 15, 15 | 10, 12, 14, 15 | 10, 12, 14, 14 | 12, 14, 15, 16 |
| 7 hours | 11, 13, 14, 15 | 12, 13, 15, 16 | 9, 12, 14, 15 | 12, 14, 16, 16 |

And the casual player:

| Into the account | Meadow | Desert | Island | Storm Coast |
|---|---|---|---|---|
| 1.5 hours | 0, 0, 4, 7 | 0, 0, 5, 7 | 0, 1, 7, 9 | 0, 0, 5, 8 |
| 3 hours | 2, 7, 11, 12 | 3, 7, 10, 12 | 3, 8, 11, 12 | 1, 8, 11, 12 |
| 5 hours | 7, 11, 13, 14 | 5, 8, 11, 13 | 6, 9, 11, 13 | 10, 12, 14, 15 |
| 7 hours | 10, 13, 14, 15 | 11, 14, 15, 16 | 9, 11, 13, 13 | 12, 14, 15, 16 |

What each jar had planted at the end (f Fern Grove, v Village, m Meadow, P Pond, D Dune, C Cactus, A Mesa,
G Mangrove, R Reef, L Lighthouse, T Tidepool, ~ sea):

| Into the account | Meadow | Desert | Island | Storm Coast |
|---|---|---|---|---|
| 1.5 hours, engaged | v P f m f | P f A C f | ~ P R G ~ | f v T f P |
| 3 hours, engaged | P v P D v | f m C f P | ~ D P G ~ | L T v P P |
| 5 hours, engaged | f m v f P | f C v f P | ~ G R P ~ | P f T L f |
| 7 hours, engaged | P v D m P | m f m C P | ~ R m P ~ | P T L f m |
| 1.5 hours, casual | v P v v P | P f C f f | ~ G f G ~ | L T P v D |
| 3 hours, casual | v m P v m | f f C f P | ~ P v G ~ | T v L T P |
| 5 hours, casual | v f f v P | A P f f C | ~ v R G ~ | f P T L f |
| 7 hours, casual | f P v f D | f v C f P | ~ v R G ~ | T P f v D |

How the numbers got here:

| Desert rules | Measured (Meadow against Desert) | What it showed |
|---|---|---|
| Bloom ×5, full-size Droppers, a Cactus worth a flat ×3 in Storms and +25% jar, a Mesa reading how full the jar is | Engaged at 1.5 hours, sealing by the bot's rule: 11 Corks in 9.8 minutes against 12 in 8.1 | The Desert jar ended with two Cacti and no Mesa. A jar fills, so the Mesa's bonus was gone in minutes |
| The Mesa reads the pool instead | The same jar: 11 Corks in 9.8 minutes against 11 in 5.5 | A Mesa in some jars. Two Cacti and a Dune in the rest: a Storm multiplier that asks for nothing |
| The Cactus stores rain and spends it | Bloom at two minutes, casual at 1.5 hours: 38,000 against 4,130,000. Ahead at two minutes at all eight points | The lead was never the tiles. Five times the Bloom on full-size drops compounds |
| Droppers ×0.25 | Best Corks an hour, engaged: 69 / 77, 135 / 140, 200 / 200, 220 / 220 | Level. But no Desert jar ended with a Cactus, and one in four with a Mesa |
| Mesa 1.5 per ml (was 1.2), Cactus 1.5 per ml and ×9 (was 0.75 and ×7), Thermals lowered | Engaged: 69 / 77, 135 / 160, 200 / 220, 220 / 240 | Every Desert jar ends with a Cactus. The Desert a Cork ahead in seven cells of eight |
| Bloom ×4 | The table above | Level again, with the Desert's own tiles in use |

The first three rows were read with the bot's own sealing rule (seal when the next Cork is four minutes
off). That rule holds a jar that keeps paying, so a richer jar could look slower: at seven hours it showed
the Desert a third behind while the Desert jar was ahead at every minute. From the fourth row on, jars are
compared by what they are worth at the same minute.

The Island and the Storm Coast went through the same kind of turns. The Meadow figures in this table are
Corks at minutes 2 and 12 for the engaged player 5 hours in (10 and 15), then the jar in question:

| Rules | Measured | What it showed |
|---|---|---|
| Island: Evaporate ÷4, Gust ×2 and on Evaporate, nothing else | 9 and 14. One to two Corks behind at every minute at every stage | Room, not rain: with three slots there is no place for a Pond, and jars stopped at 5,000 ml where Meadow jars held 12,000 |
| Island: everything about water ×2 | 11 and 15. Earlier in an account, three and four Corks ahead in the first minutes | A new Meadow jar has three slots open too, so early on this was a jar with twice the water |
| Island: water ×1.5, Mangrove 1.5 per ml (was 1) | 10 and 14 | Ahead for a quick seal early in an account, behind late. A Mangrove in seven jars of eight |
| Coast: thunderheads charge ×2, Rain ÷2, Tidepool ×11 at 0.75 per ml | 13 and 17, and 11 against 3 at one minute | A first Storm at half the time is a jar sealed in half the time. Best everywhere. Slow rain cost six Rain Chimes |
| Coast: Storms twice as long instead, Rain ÷2 | 13 and 17 | Still a Cork or two ahead. A Storm pays for about as long as it lasts |
| Coast: Tidepool ×7 at 0.5 per ml | 12 and 16 | No Tidepool in any jar |
| Coast: thunderheads a third slower, Rain back to normal, Tidepool ×9 at 0.75 per ml | 12 and 16 | The table above. A Tidepool in every jar, beside a Lighthouse in six of eight |

Until the last row the best Corks an hour was read at whole minutes, which could not tell a Storm that ends
at 1:15 from one that ends at 1:45. Read every quarter minute, a late Coast jar is sealed half a minute
after a Meadow jar for two Corks more, and comes out level.

What the numbers say, and what to watch:

- No kind of jar is the best place to earn Corks at every stage. The Island is ahead while jars are still
  several minutes long (to about 3 hours) and behind once they are sealed inside two minutes. The Storm Coast
  is ahead in the middle (3 hours engaged, 5 hours casual) and level late. The Desert and the Meadow are
  level late, and the Desert trails for a casual player at 5 hours.
- Each kind of jar is built differently. Desert jars end with a Cactus and two or three Fern Groves, Island
  jars with a Mangrove at one end and usually a Reef or a Pond, Coast jars with a Tidepool and usually a
  Lighthouse beside it, Meadow jars with Villages and Ponds.
- The Island is the jar for a quick seal and the Coast is the jar for a long hold: an Island jar starts a
  Cork or two ahead and ends level or behind, and a Coast jar is behind until its first Storm is over and
  level or ahead from then on. Whether a person feels that, or just picks the newest jar, is a play test.
- The Coast's lead at minute 2 in the tables is partly the grid: its first Storm is over just before the
  two-minute mark and a Meadow jar's second has not started. Corks an hour is the fairer read.
- Island jars without a Pond stop at 7,500 ml (casual at 5 and 7 hours) and those are its worst rows. If the
  Island needs help late, give it room (the Reef could hold water), not a bigger starting jar: `capacity`
  above 1 is a head start that compounds.
- The Ferns in the Desert were not planned: a Fern Grove's rain skips Collect, and Collect is the slow stage
  in sand. If a person finds "plant Ferns" is the whole answer to the Desert, the place to push back is the
  Fern's share of the rain it needs there, not the Desert's Bloom.
- The Mesa ends up in about one Desert jar in three, and the Reef in five Island jars of eight. Both are
  cheap and offered early, so they may be doing their work in the first minutes, which this table does not
  show. Nobody has checked. If one turns out to be unused, raise what it pays before touching its rule.
- Bloom multipliers move this table very little. Taking the Desert from ×5 to ×4 was worth a third of a
  Cork. What a biome does to the first two minutes of a jar (starting water, Droppers, the first Storm,
  anything that compounds) moves it a great deal. Keep that in mind for the Alpine Jar's snow.
- The campaign bots stay in Meadow Jars, so the tree's hours above are unchanged by biomes, and say nothing
  about an account that moves between kinds of jar.
- The study plays each account once and copies it at each mark. It takes about 17 minutes for two players
  and five biomes.

#### The Alpine Jar

Added later on 2026-11-27. The same study with the Alpine as a fifth jar gave the other four the figures
above, to the Cork. Best Corks an hour, Meadow against Alpine:

| Into the account | Engaged | Casual |
|---|---|---|
| 1.5 hours | 74 / 70 | 34 / 37 |
| 3 hours | 135 / 114 | 99 / 101 |
| 5 hours | 240 / 196 | 160 / 144 |
| 7 hours | 240 / 200 | 240 / 240 |

**This column is out of date.** It was measured with a snowpack that took two minutes to build and paid
×11. After it, the snowpack was cut to one minute at ×9, the bot was taught to count the wait for the first
snowpack and not to plant its first Peak in the middle of a Storm, and the engaged bot to keep a full
snowpack for the next Storm. Only a short check was run after that, on another pair of accounts at 2 and 5
hours: engaged 98 and 213 an hour (Meadow 96 and 240), casual 71 and 160 (Meadow 80 and 160). Re-run
`npm run balance:biomes` and replace this table, the minute-by-minute tables and the layouts above.

How the numbers got here:

| Rules | Measured | What it showed |
|---|---|---|
| Cold ground, Mild low sky, Frozen high sky. Rain ×0.5 when Frozen. Pumps can bring the low sky's heat down. Thaw on Warm ground | Engaged 86 against 96 at 2 hours, 168 against 240 at 5 | A quarter slower from the first second. Three Corks behind at a minute and a half |
| Cold ground under two Frozen skies, Rain ×0.7 when Frozen. Heat only from Hot Springs. Thaw on Warm ground | Level at one minute. No Peak in any jar | A Thaw took two Hot Springs and two pumps before a Peak paid anything |
| Rain ×0.8 when Frozen. Thaw on Mild ground. Bot judges Peak, Hot Spring and pump as one purchase | The table above | A Peak and a Hot Spring in every jar. The first Thaw came too late for a short jar |
| Snowpack in one minute at ×9 (was two at ×11) | The short check above | Not measured across an account |

What to watch:

- The Alpine is not the best jar anywhere in the table, and that may still be true. If the re-run says so,
  the first things to try are what the Hot Spring is worth (it is a slot that earns 1 per ml and nothing
  else) and whether it should hold water: half the Alpine jars had no Pond and stopped at 5,000 ml.
- A Storm during a Thaw multiplies with it. Only the engaged bot aims for that, and what the settled income
  and the bot's own estimate say about a Peak leaves it out. If the Alpine turns out far ahead for an
  engaged player, this is where it comes from.
- Every Alpine jar ended with one Peak and one Hot Spring at level 9: the bot stops short of the Geyser,
  which would take a second pump to cool the ground. Whether a person reads that the same way is a play test.
- A casual player gets rounds of snow only by turning the pumps twice a round. Auto-Thaw is next on the list.

**Exit checks**

- [ ] Each biome's best layout differs from every other biome's. The five built do (table above; Alpine jars
      end with a Peak, a Hot Spring and a Dune)
- [ ] A player can explain the heat budget after one Alpine jar
- [ ] No biome is strictly the best place to earn Corks at every stage of progress. Of the first four, each
      is ahead somewhere and behind somewhere else, by the bot's measure. The Alpine was ahead nowhere when
      last measured in full
- [ ] Offline accuracy check from M1 still passes with snow and heat in play. It passes for a Desert Jar
      with Mesas and a Cactus and an Island Jar with a Mangrove and a Reef (within 1% of leaving it running
      for an hour), and for a Storm Coast Jar with a Lighthouse and Tidepools under a Storm Bell (within
      10% over four hours: where the bolts land is luck), and for an Alpine Jar left in the cold (1%) and
      left in the middle of a Thaw (3%)

---

## M4 — Clockwork and Company

**Goal:** mastery systems for players who have seen every biome.

**New system:** Residents.
**New automation:** the Clockwork rule panel.

- [ ] Clockwork: preset rules first, then custom if/then rules. 2 slots growing to 6
- [ ] Rule conditions and actions as data, so new systems add new rule parts
- [ ] Challenge jars: 10 challenges, each with a unique reward
- [ ] Residents: 12 creatures, eggs from Storms and desk events, 3 perches, duplicate levelling, visible drop rates
- [ ] Residents move around the scene (render only)
- [ ] Sticker set expanded for challenges and Residents
- [ ] Art: M4 batch (12 animated creatures, Clockwork panel)

**Exit checks**

- [ ] A fully automated jar can run a Storm build unattended at 70% or more of an attentive player's rate
- [ ] Every challenge is beatable with more than one approach
- [ ] At least four different three-Resident teams are in use across playtesters

---

## M5 — Bigger Glass (endgame)

**Goal:** a second prestige tier that changes the board, and a real ending.

**New system:** vessels and Glass.
**New automation:** auto-seal and auto-Workbench (Glass tree).

- [ ] Vessel reset: requirements, what it keeps, Glass formula
- [ ] Fishbowl (7 slots), Aquarium (second cloud lane), Greenhouse (two terrain rows with run-off),
      Biodome (two biomes under one sky)
- [ ] Glass tree: quality-of-life first, then multipliers
- [ ] World in a Bottle: Gravity, Pressure and Sunlight dials, 125 worlds
- [ ] The Atlas: best score per world, completion rewards
- [ ] Capstones: Earthlike target, "Leave it on the windowsill" (24 hours untouched above a target rate)
- [ ] Endless Workbench node for play past the capstones
- [ ] Decide on number range: stay on plain numbers with a rebase per vessel, or move to a big-number library
- [ ] Art: M5 batch (five vessel scenes, Atlas)

**Exit checks**

- [ ] Each vessel changes the best layout, not just the size of the numbers
- [ ] The dials produce at least five clearly different ways to play
- [ ] A player who has finished the Atlas has no dominant strategy they used for every world
- [ ] Saves from every earlier milestone still load

---

## M6 — Ship

- [ ] Desktop wrapper and Steam build. Steam achievements mapped from Stickers. Cloud saves
- [ ] Free demo: M1 content, save carries into the full game
- [ ] Store page: capsule art, a trailer built around a Storm, five screenshots that each show a different vessel
- [ ] Windowsill mode: a small always-on-top jar for the corner of the screen
- [ ] Full audio pass
- [ ] Accessibility: reduced motion, colour-blind check of the palette, full keyboard play, text size
- [ ] Text pulled into one strings file so it can be translated
- [ ] Final balance pass and a hard look at the first ten minutes

---

## What gets cut first

If scope has to shrink, cut in this order. Each item can go without breaking what is above it.

1. Windowsill mode
2. Biodome vessel
3. Residents
4. Greenhouse vessel
5. Custom Clockwork rules (keep presets)
6. Island and Storm Coast biomes (both are built now: cutting them means taking out two rows and four tiles)
