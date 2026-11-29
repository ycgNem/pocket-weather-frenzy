# Pocket Weather Frenzy — Game Design Document

Status: design locked for the first slice (M1). Everything after M1 is direction, not commitment.
All numbers are first-pass and exist so M1 has something to tune from.

---

## 1. Pitch

A sealed terrarium jar sits on a desk. Inside it is a tiny water cycle. You are the wind.

You sweep vapor into clouds, push the clouds over tiny plots of land, and the rain makes the jar bloom.
You buy desk gadgets that run each stage of the cycle for you, grow storms and catch their lightning,
then seal the jar, put it on the shelf, and start a bigger one.

**Genre:** single-screen incremental / idle.
**References:** Cookie Clicker (persistent layout, golden-cookie events, long tail), Leaf Blower Revolution
(the cursor is the tool), Revolution Idle (laps that pay out, layered resets), Clicker Heroes (clean prestige
currency), Roblox rebirth simulators (collection and rebirth cadence), Rusty's Retirement (cozy desk companion).

### Pillars

1. **One number, one machine.** The headline number is **Bloom**. Everything else exists to make more of it.
2. **Water is your principal, the cycle is your interest rate.** Water is never created by accident. It laps the
   jar, and every lap pays.
3. **Decisions come from scarcity, not from shopping.** Five terrain slots, one sky to split between cloud types,
   one heat budget. Buying the next gadget is pacing. Choosing what the rain lands on is the game.
4. **The frenzy is real.** Storms and desk events stack into short windows of absurd output.
5. **Throttle, never brick.** A shortage slows the jar. It can never kill it.
6. **The math is on the screen.** Every rate has a breakdown and every purchase shows what it will change.

### Hard constraints

- One main screen. No character, no walking, no camera, no 3D.
- No particle or fluid simulation in the rules. The scene draws what the numbers say.
- Three currencies at most in the first jar: Water (a material, not money), Bloom, Corks.

---

## 2. The screen

The layout is 640×360 at its smallest and fills the window. It is scaled until that shape just fits, then
stretched to the window's own shape: on a wider window each side panel grows by up to 80 px and the rest goes
around the scene, and on a taller one the panels get taller. The scene grows to fill the room it has, so the
scale is not a whole number. **Full screen** (a button under the left panel, or F) fills the whole screen.
The sizes in the drawing below are the smallest ones.

```
+-----------+------------------------+-----------+
|  LEFT     |        SCENE           |  RIGHT    |
|  160 px   |        320 px          |  160 px   |
|           |                        |           |
| Bloom     |   desk, wall, window   |  tabs:    |
| Bloom/s   |   +----------------+   |  Gadgets  |
| lap time  |   |  sky / clouds  |   |  Tiles    |
| lap bar   |   |                |   |  Upgrades |
| (4 parts) |   |  5 tile slots  |   |  Shelf    |
| where the |   |  soil          |   |  ...      |
| water is  |   |  pool          |   |           |
| bottleneck|   +----------------+   |           |
+-----------+------------------------+-----------+
```

- **Scene (320×288):** the jar in cross-section on a desk. Sky on top, five 48 px terrain slots, a soil band,
  the pool at the bottom. The jar interior is 240×200 so the desk shows around it. Gadgets sit on and around the jar. The desk, lamp and window are where desk events appear.
- **Left panel:** the numbers. Bloom, Bloom per second, lap time, a four-segment **lap bar** showing how much of
  each lap is spent in each stage, and where the water currently sits.
- **Right panel:** tabbed shop and management. Tabs unlock as systems unlock.
- **Numbers** (a button under the left panel, M2): one dialog with two pages, built from the state when a
  page is opened.
  - **Statistics.** This jar and all jars: time, Bloom, Corks, the Shelf and its lids, the Workbench,
    Stickers, Storms and bolts, desk events one by one. A row is left out until the player has met what it
    counts. Bloom is also listed by where it came from (rain, the land under a Storm, bolts caught by hand,
    Lightning Rods, desk events, time away), for this jar and for the account, as an amount and a share. That
    is the page a player reads to learn whether their Storms are paying.
  - **Where Bloom comes from.** The whole sum behind the settled Bloom per second, top to bottom: the water in
    the jar and what the jar's size is made of, what is held back, each stage's share of the lap with
    everything that speeds it up, the rain that comes out, each slot's rain and what it earns from it, every
    Bloom multiplier, and the total. Every line is the same figure the game uses, so the page adds up.

The scene changes as you progress: the jar gets greener, gadgets pile up, the shelf behind the desk fills with
sealed jars, and each vessel tier (section 10) replaces the jar itself.

### First play: the tour, tips and Help

A first look at the screen told the owner nothing ("I really don't know what anything is"), so the game
teaches itself. All of it is data in `src/data/tutorial.ts`, and none of it changes the game.

- **The tour** starts on first load. Nine cards, each beside a ringed part of the screen with the rest dimmed:
  the jar and Bloom, the water cycle and the Lap, the slowest stage, fill the Gust to 60%, hold the rain over
  a Meadow for two seconds, buy a gadget, the Dropper, open the Land tab, and the loop in one line. The four
  with something to do wait until the player has done it on the real jar. Clicks pass through to the game. Every card can skip the step or the
  whole tour. Progress is kept with the settings, not the save, so an import does not replay it.
- **Tips** come after the tour, once each, the first time a system turns up: a ripe thunderhead, a Storm, a
  desk event, Upgrades, the Desk Fan, a full jar, the thunderhead, a jar worth a Cork, Corks to spend, a choice
  of jar, Fog, temperature. A tip rings what it is about without dimming the game. A tip about something
  that passes (a ripe thunderhead, a Storm, a desk event) closes by itself when the moment is over.
- **Help** (under the left panel) is a page of what the words mean and what the keys do, and replays the
  tour. "Erase everything" also starts the tour and the tips again.
- **Pointing explains.** The info box says what any part of the jar is when the pointer is over it (sky,
  each slot, soil, pool, the thunderhead, a desk event), as it already did for shop rows and cycle rows. Each
  gadget's shop row says what it does beside its price ("10 Bloom · faster Evaporate").

---

## 3. The core machine

### The cycle

Water sits in four places and moves through four stages:

```
POOL --evaporate--> VAPOR --condense--> CLOUD --rain--> SOIL --collect--> POOL
```

Each stage has a **rate** `k` (the fraction of its source it moves per second). A stage with rate 0.02 moves 2% of
its water each second, so water waits there 50 seconds on average.

- **Lap time** `T = 1/k_evaporate + 1/k_condense + 1/k_rain + 1/k_collect`
- **Flow** (ml of rain per second, once settled) `F = W / T`, where `W` is total water in the jar
- **Bloom per second** `= F × (average Bloom per ml across the tiles it lands on) × multipliers`

So income is **water mass × laps per second × value per lap**. Three axes that multiply.

### Why this model

- **The bottleneck is visible.** Water piles up in front of the slowest stage. A huge pool and a wisp of cloud
  means evaporation is slow. The scene tells the truth without a tooltip.
- **Every stage always matters.** Speeding up any stage shortens the lap, but the slowest stage gives the most.
  The lap bar shows this, and each shop row shows "lap time 140 s → 115 s" before you buy.
- **It settles to a closed-form answer.** `F = W / T` is exact for the long run, so offline progress is one
  formula instead of a replay. This is a requirement, not a nicety (section 11).
- **Nothing can run dry.** Rates are fractions, so a stage with little water just moves little water.

### Starting numbers (first pass)

| Thing | Value |
|---|---|
| Starting water | 100 ml |
| First jar capacity | 2,000 ml |
| Base rates | evaporate 0.02, condense 0.02, rain 0.05, collect 0.05 |
| Starting lap time | 140 s |
| Starting flow | 0.71 ml/s |
| Starting land | Slots 2, 3 and 4 open: Meadow, Meadow, Bare Dirt |

Passive sunlight is the base evaporation rate. It can never be sold, broken or switched off.

### New water

Water only enters the jar through named sources: the **Dropper** gadget, some Workbench nodes, some desk events
(temporary), and later biome and vessel features. Total water is capped by jar capacity. Hitting the cap is the
main push toward sealing the jar and starting a bigger one. A Pond tile raises the cap while it is planted;
replanting it pours away whatever no longer fits, evenly from every part of the cycle.

---

## 4. You are the wind

The cursor is the one active verb.

- **Sweep through the sky** to fill the **Gust** meter (0–100%). It decays about 10% per second.
- At full Gust: **condense ×3 and rain ×3**.
- **Where your cursor is, the rain goes.** 35% of all rain lands on the slot under the cursor. The rest follows
  the current wind pattern (even across all five slots by default).
- **Rain falls across the whole jar floor.** Rain that lands on a locked slot completes its lap but earns nothing,
  so two fifths of the rain is wasted in a new jar. That is what makes a new slot worth buying.
- **The wind pattern** (unlocked by the first Desk Fan) is a notch from 1 to 3 on each open slot. It splits the
  open slots' rain between them in proportion to their notches. It never moves rain onto or off locked ground,
  and no notch is zero, so a pattern cannot starve the jar or make four slots pointless by pouring everything
  onto one.

In the first minute this is the whole game: sweep the wisps into a cloud, drag it over the green patches, watch
Bloom pop out. Sweeping is worth roughly +50% flow early and far more through aiming.

**Accessible alternative:** click a slot or press 1–5 to aim, hold Space or the Blow button under the jar to fill the
meter. No dragging needed.

**Automation takes it over:** the Desk Fan holds Gust at a floor and holds a wind pattern. Active play then moves
up a level, from sweeping to timing storms and desk events.

---

## 5. Gadgets

Gadgets are desk-sized contraptions attached to the jar. Cost = base × growth^owned.

| Gadget | Does | Per level | Base cost | Growth |
|---|---|---|---|---|
| Sun Lens | Evaporate | +100% of base rate | 10 | 1.5 |
| Dew Coil | Condense | +100% of base rate | 20 | 1.5 |
| Rain Chime | Rain | +100% of base rate | 50 | 1.5 |
| Drip Channel | Collect | +100% of base rate | 80 | 1.5 |
| Dropper | Adds water | +25 ml (up to capacity) | 30 | 1.3 |
| Desk Fan | Automation | Gust floor +20% (max 5), holds a wind pattern | 1,000 | 4 |
| Lightning Rod | Automation | Auto-catches bolts at 40% value, +5% per extra rod (max 5) | 10,000 | 4 |
| Heat Pump (M3, only in a jar with temperature) | Moves heat | Carries one step of heat between two bands that touch, and can be sent back at any time (max 4). Buying one changes nothing until it is set to work | 2,000 | 5 |

A level adds a fixed amount, so each one matters less than the last while costing half as much again. A first
jar ends with about 15 to 20 of each stage gadget. The big jumps come from upgrades, land and Storms.

**Upgrades** are one-time purchases that appear at ownership thresholds (10, 25 and 40 in a first jar, then on
out to 200: see "Later tiers" below) or Bloom totals. Their prices
are spread across the whole jar on purpose, because they set the pace: about one doubling of income for every
five-fold rise in Bloom earned.

Rule for the content list: **no more than half may be plain multipliers.** The rest must take their size from
another part of the jar, so that buying one changes what the player wants to do next. A test counts them.
The M1 list has 22 upgrades, 10 of them plain (the first and third tier of each stage line, Wide Bulb, Rich Soil).
M2 adds the Cold Saucer, which unlocks Fog (section 7), and 32 later tiers, 12 of them plain: 55 upgrades,
22 plain. The other 12 from M1:

| Upgrade | Appears at | What it links |
|---|---|---|
| Prism | 10 Sun Lenses and 10 Dew Coils | Sun Lenses also help Condense, at a tenth of their strength |
| Root Mat | a Fern Grove planted | Fern Groves breathe 50% faster for each Sun Lens. Without it the Fern shortcut falls behind the pool as the jar speeds up |
| Storm Glass | 5,000 Bloom | Unlocks thunderheads |
| Overflow Lip | a Village planted | Rain above a Village's share spills onto its neighbours |
| Pollinators | 40,000 Bloom | Each tile earns 25% more for each other kind of plant next to it. Two Villages either side of a Meadow count once, a Village and a Fern count twice |
| Storm Bell | 3 Storms | A ripe thunderhead releases itself |
| Pipette Rack | 30 Droppers | Each Dropper also adds 4% of the jar's empty room, so a bigger jar fills faster |
| Pool Mirror | 25 Sun Lenses | Evaporate is faster the fuller the jar, up to ×2.5 when full |
| Wind Fins | 25 Dew Coils | A full Gust speeds Condense up ×6 instead of ×3. Desk Fans count |
| Village Bells | 25 Rain Chimes | Rain is 35% faster for each Mushroom Village |
| Meadow Runnels | 25 Drip Channels | Collect is 25% faster for each Meadow |
| Golden Hour | 1,000,000 Bloom | All Bloom × (2 − the slowest stage's share of the lap), up to ×1.75. An even lap pays most |

Notes on these:

- **A relationship upgrade can be worth nothing when it is bought.** Pollinators does nothing for five Meadows.
  The shop says so ("Would change nothing in the settled jar as it is now"), which turns the upgrade into a
  suggestion: go and plant something else.
- **Golden Hour can never make a purchase hurt.** The bonus is 1 minus the slowest stage's share, and with that
  exact size, speeding up any stage always raises income even when it makes the lap less even. A test checks it.
  It reads the settled lap from what is built, not the Gust of the moment, so sweeping does not make it flicker.
- **The tile upgrades pull in different directions.** Village Bells wants Villages, Meadow Runnels wants Meadows,
  Root Mat wants a Fern, and Pollinators wants them next to each other.
- The first jar reaches Prism, Root Mat, Storm Glass, Overflow Lip, Pollinators, Storm Bell and sometimes Pipette
  Rack. The others need 25 of a gadget or a million Bloom, so they belong to the second jar onward and give
  later jars decisions the first one did not have.
- Every multiplier is listed for the player: the info box shows what makes up the Bloom multiplier, and pointing
  at a stage in the cycle list shows what is speeding it up, including what each relationship upgrade is reading
  ("Pool Mirror ×2.03 (jar 69% full)").

### Later tiers (M2)

Each stage line goes on past 40 owned with seven more tiers, at 50, 60, 80, 100, 125, 150 and 200. They keep
taking turns: a tier that reads the jar, then a plain multiplier (×2 at 60, ×3 at 100, ×4 at 150). A later
tier costs three times the gadget that shows it. A gadget costs half as much again each time, so the 60th
costs about 200 times the 47th that a late M2 jar owns: the tier at 50 is in reach of the longest M2 jars,
60 is the far edge, and the rest belong to the milestones after.

| Owned | Sun Lens (Evaporate) | Dew Coil (Condense) | Rain Chime (Rain) | Drip Channel (Collect) |
|---|---|---|---|---|
| 50 | **Warm Stones**: 40% faster for each Dune | **Dew Point**: ×(1 + 3 × the fog level), so ×2.2 at 40% fog | **Storm Chimes**: 3% faster for each Storm this jar, up to ×2.5 | **Worn Smooth**: 6% faster for each Cork the jar is worth |
| 60 | Quartz Lens ×2 | Copper Windings ×2 | Silver Rods ×2 | Slate Gutters ×2 |
| 80 | **Heat Exchange**: 2% faster for each Dew Coil | **Singing Coils**: 2% for each Rain Chime | **Gutter Song**: 2% for each Drip Channel | **Sun-warmed Stone**: 2% for each Sun Lens |
| 100 | Lens Array ×3 | Double Helix ×3 | Carillon ×3 | Canal Locks ×3 |
| 125 | **Noon Marks**: 4% faster for each level of every planted tile | **Fern Frost**: 40% for each Fern Grove | **Songbook**: 25% for each kind of plant growing | **Reed Beds**: 40% for each Pond |
| 150 | Corona Glass ×4 | Absolute Coil ×4 | Great Bell ×4 | River Delta ×4 |
| 200 | **Second Sun**: all Bloom +1% for each Sun Lens | **Pocket Glacier**: the same for each Dew Coil | **Monsoon Choir**: for each Rain Chime | **Watershed**: for each Drip Channel |

What each row is for:

- **50 picks a side.** Each of the four leans on one of M2's systems: Dunes, Fog, Storms, and staying in the
  jar. A Fog jar wants Dew Coils, a Storm jar wants Rain Chimes, and Worn Smooth is the first thing in the
  game that pays a jar for not being sealed yet.
- **80 is a ring.** Each stage is sped up by the gadgets of the next stage round the cycle, so buying for the
  slowest stage speeds up the one before it too.
- **125 goes back to the land**: tile levels, Fern Groves, kinds of plant, Ponds.
- **200 is the end of the line and not of the gadget.** After it every further gadget of that line adds Bloom,
  so a gadget whose stage is already quick is still worth buying.

The Dropper line goes on at 50, 100, 150 and 200, with no more plain tiers, because a bigger drop is worth
nothing to a full jar:

| Owned | Upgrade | Does |
|---|---|---|
| 50 | **Meniscus** | The jar holds 0.5% more for each Dropper, and the new room arrives full |
| 100 | **Spring Line** | Collect is 1% faster for each Dropper |
| 150 | **Brimful** | All Bloom +0.5% for each Dropper |
| 200 | **Wellspring** | The jar holds another 1% more for each Dropper |

Rules these needed:

- **A bigger jar is never an emptier one.** Buying Meniscus adds water in proportion, so the jar is exactly as
  full as it was, and each Dropper after it brings the water for the room it makes. Without that, Pool Mirror
  (which reads how full the jar is) made Meniscus a purchase that lowered income. A test holds that no later
  tier, and no Dropper bought after Meniscus, ever lowers what the jar earns.
- **With Meniscus a Dropper is never refused for a full jar.** Droppers stop being a thing a jar finishes
  buying: each one is 0.5% more jar for 30% more Bloom than the last.
- **Dew Point reads the fog level the tiles read.** Settled, that is the slider. After a Storm it starts from
  nothing and comes back over the three minutes the fog takes to settle.
- **What grows while the game is closed is paid at the rate the jar had when it was left.** Worn Smooth (Corks
  the jar is worth) and Storm Chimes (Storms this jar) both rise during an absence, as the Workbench's
  Storm-counting nodes already did, and the pay does not chase them. Time away is never paid more than
  watching would have been.

---

## 6. Tiles: the land is your customer

Five slots in a row. Three start unlocked, two of them already Meadows. Each tile turns the rain that lands on
it into Bloom in its own way.
There are no separate contracts. **What a tile wants is the contract.**

| Tile | Bloom per ml | Wants | Cost (×growth per copy) |
|---|---|---|---|
| Bare Dirt | 0.1 | Nothing | free |
| Meadow | 1.0 | Any amount of rain. No limit | 30 (×2.5) |
| Fern Grove | 0.25 | At least 20% of the rain. Its rain returns straight to vapor (skips Collect and Evaporate), and while it is watered its neighbours earn +25% | 800 (×3) |
| Mushroom Village | 3.0 | No more than 12% of the rain. Anything above that floods and earns nothing | 5,000 (×4) |
| Dune (M2, needs Storm Glass) | 0.5 | To be kept dry, then rained on in a Storm. On 15% of the rain or less it dries out over 2 minutes; on more it soaks again in 30 seconds. During a Storm its rain is worth ×(1 + 7 × how dry it is), so ×8 fully dry | 20,000 (×4) |
| Pond (M2, needs 5 Droppers) | 0.5 | Nothing. The jar holds 30% more water (+10% a level) and Evaporate runs 20% faster (+5% a level). Ponds add up | 15,000 (×4) |
| Mesa (M3, Desert Jar only) | 1.5 | A dry pool. It earns ×2 over an empty basin, falling in a straight line to ×1 once the pool holds 40% of the jar's water. Whatever keeps water out of the pool feeds it: a fast Evaporate, a slow Collect, a thunderhead, fog | 600 (×3) |
| Cactus (M3, Desert Jar only) | 1.5 | Rain in calm weather, then a Storm. On 25% of the rain or more it fills a store over 90 seconds, and keeps what it has when it gets less. In a Storm its rain is worth ×(1 + 8 × how full the store is), so ×9 at the first drop, and the store is spent in 10 seconds | 8,000 (×4) |
| Mangrove (M3, Island Jar only) | 1.5 | Sea beside it. It takes in half of the rain that falls on the closed ground next to it and earns from it as its own; two Mangroves either side of the same water split it. Collect runs 20% faster (+5% a level) | 600 (×3) |
| Reef (M3, Island Jar only) | 1.5 | A full pool: the Mesa turned over. It earns ×1 over a dry basin, rising in a straight line to ×2 when the pool holds all of the jar's water. A slow Evaporate feeds it | 2,000 (×3) |
| Lighthouse (M3, Storm Coast Jar only, needs Storm Glass) | 0.5 | Lightning. It is struck 4 times as often as another tile, and a bolt that strikes it fills the Tidepools beside it | 12,000 (×4) |
| Tidepool (M3, Storm Coast Jar only, needs Storm Glass) | 0.75 | To be struck. A bolt fills it and the tide ebbs away over 6 seconds unless another bolt tops it up. During a Storm its rain is worth ×(1 + 8 × how far in the tide is), so ×9 full. In calm weather the tide is out | 15,000 (×4) |
| Peak (M3, Alpine Jar only) | 1.0 | Snow, then a Thaw. While the high sky is Frozen and the ground is Cold a snowpack builds on it over a minute. On ground that is Mild or warmer the snow melts over 30 seconds, and while it melts the tile's rain is worth ×(1 + 8 × how much snow is left), so ×9 at the first drop. With the snow stopped and the ground still Cold, it lies as it is | 3,000 (×4) |
| Hot Spring (M3, Alpine Jar only) | 1.0 | Nothing. It makes heat, the one thing that does: the ground stands a step warmer for each Hot Spring in the jar | 6,000 (×4) |

- A new jar starts with two Meadows, and each Meadow already in the jar raises the price of the next, so the
  first one a player buys costs 188.
- The fourth slot costs 2,000 Bloom and the fifth 40,000. Five is the limit until a bigger vessel. A new slot
  catches rain that was being wasted, so it pays even before anything is planted on it.
- Each tile can be levelled with Bloom, up to level 10 (more Bloom per ml for every tile; a Fern also gets a
  stronger neighbour bonus and a Pond more room and a faster Evaporate). This is the long Bloom sink. At
  levels 5 and 10 a tile gains a perk: a new rule, not a bigger number (table below).
- Position matters because of neighbour effects. A Fern Grove in the middle touches two tiles, on the end only one.

**The tiles pull the rain in different directions, on purpose.**

- A **Village** pays three times what a Meadow does, but only on a small share of the rain. An even spread gives
  every slot 20%, so a Village floods until the wind pattern turns it down or other slots are turned up, and
  aiming the cursor at one wastes the aim.
- A **Fern Grove** only shelters its neighbours as far as it is watered. Below 20% of the rain the bonus
  shrinks in proportion, and a dry Fern gives nothing (it is drawn drooping). Its own rain earns little but
  comes straight back as vapor.
- A **Meadow** takes whatever is left, and everything a Storm throws down.
- A **Dune** wants to be ignored and then drenched. It earns half a Meadow's rate in calm weather, so its
  wind notch goes down anyway, and that is what dries it. When the Storm breaks, the rain belongs on the
  Dune, which soaks it again: fifteen seconds of aimed Storm rain takes a fully dry Dune down to half. Lightning
  strikes other tiles, so clicking bolts drags the rain off the Dune and the L key does not. An even spread
  across five slots is too wet (20%); with the cursor aimed at another tile it is just dry enough (13%), so a
  Dune can dry before the wind pattern is unlocked. How dry it is shows as a small bar on the tile, and a dry
  Dune is drawn in flower while a Storm is on.
- A **Pond** earns little itself. It is planted for the jar: more room for Droppers (and for the Pipette Rack,
  which fills a share of the empty room) and a faster Evaporate.

Both limits are **shares of the rain, not amounts**. An amount in ml per second is outgrown within minutes
because flow rises a hundredfold over a jar, and then the rule either stops mattering or strangles the tile.
A share stays a live decision from the first Village to the last, and the only things that change it are the
player's own: the wind pattern, the cursor, and what is planted where. The Dune's dry line is a share for the
same reason.

Dryness is a straight line with a stop at each end, so a long absence is one sum. The Storm bonus is left out
of the settled income, like everything else about Storms: a jar left alone without a Storm Bell earns the
Dune's plain half rate, and one with a Storm Bell is measured over real Storm cycles, Dune and all.

Measured with `npm run balance` (the layout study, every layout given the same Bloom to spend): around minute
13 the best layout is Meadows around one Fern, 18% ahead of plain Meadows for a player who aims and 2% ahead
for a jar left alone. By minute 18 the aiming player still wants the Fern, and the idle jar wants one Village
with the pattern turned up on its Meadows. By minute 30 Pollinators is owned and the layouts that lead mix
kinds: Village, Meadow, Fern, Village, Meadow for the aiming player and Village, Meadow, Fern, Meadow, Village
for the idle jar, both about 65% ahead of plain Meadows.

That gap is in settled income at one moment. Over a whole first jar it costs much less, because most of a jar's
time is spent before it opens up: a bot that never plants anything but Meadows and never sets a pattern reaches
its first seal at 43.9 minutes, against 40.1 for the same bot using layouts. A new player can ignore all of
this and lose about four minutes.

The layout study leaves Storms out, so the Dune and Pond have their own (`balance/storms.test.ts`, also part of
`npm run balance`): it plays a jar for ten minutes with and without the tile. At minute 25 of a first jar,
swapping the weakest tile for a Dune adds 10% for a player who aims and catches bolts, 7% for a casual one and
8% for a jar left alone with a Storm Bell; a Pond adds 4%, 1% and 1%. By minute 40 the bot has planted both
and the jar is full: its Dune is worth 22%, 18% and 18% over a Meadow at the same level, and its Pond 13 to
14%, or 23 to 25% once the next five Droppers have somewhere to go. So both are late-jar tiles: the Dune pays
most to a player who holds the Storm on it, and the Pond matters when the water runs out of room. (Before
perks the Dune's lead for the attentive player was wider, 25% against 12%. Tall Grass gives the Meadow it
replaces something to do with aimed rain too.)

**Perks (M2).** A level raises what a tile pays. Levels 5 and 10 change what it wants.

| Tile | Level 5 | Level 10 |
|---|---|---|
| Meadow | *Tall Grass.* Rain beyond 30% of the jar's rain is worth ×1.5 here. The mirror of a Village: it wants to be aimed at | *Storm-fed.* In a Storm its rain is worth ×2 |
| Fern Grove | *Understory.* Shelters its neighbours fully on 12% of the rain instead of 20% | *Spores.* Its neighbour bonus reaches two tiles away |
| Mushroom Village | *Stilts.* Takes up to 18% of the rain before it floods | *Lanterns.* Lightning that strikes it pays ×2, caught or taken by the rods |
| Dune | *Hardpan.* Takes 60 seconds to soak instead of 30, so it holds its bloom through a whole Storm | *Mirage.* Dries out on up to 25% of the rain, so an even spread no longer soaks it |
| Pond | *Reeds.* Tiles beside it can take 4% more of the rain before they flood | *Mist.* Speeds up Condense as much as Evaporate |
| Mesa | *Thermals.* Speeds up Evaporate, by 22% at level 5 rising to 37% at level 10, which also dries the pool under it | *Shade.* Tiles beside it earn 30% more |
| Cactus | *Deep Taproot.* Fills its store on 15% of the rain or more, so an even spread is enough | *Long Flowering.* Its store lasts 20 seconds of Storm instead of 10 |
| Mangrove | *Prop Roots.* Takes in all of the rain on the closed ground beside it | *Sea Breeze.* Speeds up Evaporate as much as Collect |
| Reef | *Tide Line.* Speeds up Collect, by 22% at level 5 rising to 37% at level 10, which also fills the pool over it | *Shelter.* Tiles beside it earn 30% more |
| Lighthouse | *Fresnel Lens.* Lightning that strikes it pays ×2, caught or taken by the rods | *Long Beam.* A bolt on it fills Tidepools two tiles away |
| Tidepool | *Rock Pool.* Starts every Storm 30% full and never ebbs below that | *Spring Tide.* The tide takes 12 seconds to ebb instead of 6 |
| Peak | *Snow Line.* The snowpack builds in 30 seconds instead of 60 | *Long Winter.* The melt lasts 60 seconds instead of 30 |
| Hot Spring | *Steam Vents.* Speeds up Evaporate, by 22% at level 5 rising to 37% at level 10 | *Geyser.* Warms the ground two steps instead of one |

- A perk is a set of rule changes laid over the tile's row (`perks` in `src/data/tiles.ts`). The sim reads a
  tile's rules at its level (`slotRules`), so a new perk is data unless it needs a rule no tile has yet.
- Perks go with the level, so replanting loses them and Cuttings keep them: a level 10 Village replanted as a
  Fern Grove is a Fern Grove with Spores.
- Each one bends a share, a reach or a timing that the player already steers with the wind pattern and the
  cursor. None is a flat multiplier. Storm-fed and Lanterns pay only in Storms, so like the Dune's bloom they
  stay out of the settled income.
- A first jar reaches level 5 on one or two tiles before its seal. Level 10 belongs to later jars.
- Each perk shows as a pip on the tile, by name on the button that buys the level, and in the tile's details
  with the next one to come.

**The builds this creates in M1**

- *Steady:* Villages kept at their share, rain clouds, careful wind pattern. Strong idle income.
- *Storm:* Meadows and thunderheads, and from M2 a Dune kept dry between Storms. Lower idle income, huge
  bursts, rewards being present.
- *Fast lap:* Ferns shorten the lap for everything. Low value per ml but more laps.

Later tiles (section 10): Peak, Bog, biome-specific tiles.

---

## 7. Clouds: splitting the sky

Condensed water goes into cloud types according to sliders you control: one for the thunderhead, and from M2
one for fog. What neither takes rains.

### Rain cloud
Rains continuously at the Rain rate. The default.

### Thunderhead (the Storm Glass upgrade, offered at 5,000 Bloom in a jar)
- Stores water and does not rain. It caps at 25% of the jar's water.
- It is **ripe** once it holds 15% of the jar's water and has charged for 90 seconds, so Storms keep a steady
  rhythm however fast the jar laps.
- Stored water is out of circulation, so steady income drops while it charges. That is the price.
- Click the ripe thunderhead to release a **Storm** (section 8).

### Fog (M2: the Cold Saucer upgrade, offered at 4,000,000 Bloom in a jar, price 5,000,000)
Fog does not rain. It lies on the tiles, and Fern Groves and Villages earn more under it. It is the tall, quiet
alternative to Storms.

- A slider says how much of the jar's water to keep as fog, from none to half. While the fog holds less than
  that, half of the new cloud the thunderhead did not take settles into it. If it holds more (the slider came
  down), the extra lifts back into vapor within a few seconds.
- Fog water is out of circulation, like thunderhead water. Less rain falls, on every tile. That is the price.
- **The fog level** is the fog's share of the jar's water times how settled it is. A Fern Grove or Village earns
  ×(1 + 5 × the fog level): with a fifth of the water lying as settled fog, ×2. Meadows, Dunes and Ponds
  get nothing from it.
- **Fog settles in calm air.** It takes three minutes without a Storm to settle fully. Releasing a Storm tears
  it down: the fog's water joins the Storm's rain, none forms while the Storm lasts, and afterwards it has to
  fill and settle again. A Storm Bell ringing every two minutes keeps fog at about a fifth of its strength.
- So the slider has a best position that depends on what is planted. A jar of Villages and Ferns wants about
  40% of its water as fog, a mixed jar less, and to a jar of Meadows fog is only a cost. The Fog box shows
  the settled income at the slider's position beside what the jar would earn with no fog.
- A Storm's bolts are priced from the fog as it lies when the Storm is released. Holding a ripe thunderhead
  until the fog has settled gives one rich Storm in place of several thin ones.
- The slider's position is kept across a seal. The fog itself is not: a new jar starts clear and has to buy
  its Cold Saucer again.

**What this does to builds.** The sky is now a three-way split, and the two held clouds pull against each
other. The balance bot plays one jar four ways, an hour and a half into an account (`npm run balance`):

| Player | Storms | Fog | Both |
|---|---|---|---|
| Engaged: aims, sweeps, catches bolts | ×1.74 | ×2.08 | as Storms |
| Casual | ×1.49 | ×2.06 | as Storms |
| Idle: looks in once a minute | ×1.65 | ×2.08 | as Storms |
| Engaged, four hours in | ×2.62 | ×1.96 | as Storms |

Bloom earned in 40 minutes against the same jar with every drop left to rain. Fog is worth about ×2 to
anyone, at any point in the account. Storms depend on attention and on how much of the Storm branch is built:
×2.9 in a first jar (where there is no fog to compare), behind fog an hour and a half in, and ahead of it
again by hour four for a player who catches bolts. So fog is the steady choice and Storms are the one that
grows, which is the split the game wants. The tile bonus started at ×4 per fog level. Once the
desk events made accounts richer, jars ran out of cheap gadgets sooner and fog's lead settled at ×1.3 to ×1.4,
behind Storms for every kind of player, so it is ×5. The table is one jar on one account and moves by 0.3
either way with what that account owns (before the end-of-M2 re-price the same three rows read ×2.33, ×1.69,
×1.32 for Storms, because the account had more of the Storm branch by then), so what it shows is the shape,
not the decimals. A bot that may use both never buys the Cold Saucer once it
has Storms, because Storms every two minutes leave fog too thin to pay for its water. Whether a person finds
the patient version (fog settled, then one big Storm) is a playtest question. In a first jar the Cold Saucer
arrives after the first Cork, so it changes nothing before the first seal.

Later cloud types (section 10): Snow, High Ice.

---

## 8. The frenzy layer

### Storms
A released thunderhead starts a 15-second Storm:

- The thunderhead empties at 8× the Rain rate.
- **All Bloom ×3** for the duration.
- A **lightning bolt** strikes about every 1.5 s. Clicking a bolt pays 3 seconds of settled income.
  Each catch in a row adds +10% (combo). A miss resets the combo.
- Lightning Rods catch bolts you miss, at reduced value, and do not build combo.

Villages flood during storms unless you aim the wind away or own Overflow Lip. Meadows love them.

### Desk events
Every 3–6 minutes something happens on the desk outside the jar. Click it within 12 seconds to catch it.

| Event | What you see | Effect | Turns up from |
|---|---|---|---|
| Sunbeam | Light through the window crosses the jar | Evaporate ×7 for 30 s | The first jar |
| Draft | The window blows open, curtain flaps | Gust locked at 100% for 45 s | The first jar |
| Moth | A moth lands on the lid | Bloom worth 5 minutes of settled income, at once | 1 jar sealed |
| Kettle | Steam drifts from a kettle | Half again as much water, as steam, for 60 s | 2 jars sealed |
| Lamp flicker | The desk lamp buzzes | The next Storm throws lightning twice as often. The charge keeps for 10 minutes | 3 jars sealed, in a jar with a Storm Glass |
| Cat | A paw nudges the jar | Every stage ×3 for 20 s | 4 jars sealed |

The four M2 events join one at a time, so each new jar early in an account has one new thing on the desk and
a first jar is exactly as it was in M1.

**Kettle steam is a loan.** The steam goes in as vapor, on top of whatever the jar holds, and takes up none
of the room Droppers fill. When the kettle cools the same amount leaves again, out of the water going round,
so a ripe thunderhead stays ripe and settled fog stays where it lies. Water bought while it steams is kept.
Shares of the jar (a ripe thunderhead, the fog's target, how full the jar is) are always shares of its own
water, never of the steam. The settled income shown in the info box ignores steam, because it will be gone.
The first draft of this event gave 10% of the jar's water. That was worth about six seconds of income, which
nobody would cross the screen for, so it is 50%.

**Stacking rules.**
- One event is on the desk at a time. The next is not scheduled until this one is caught or missed.
- Different events run together and their effects multiply: a Sunbeam and a Cat make Evaporate ×21.
- Catching an event that is already running starts its clock again at full length. It never runs twice
  over, and a second Kettle adds no more steam.
- Once three or more kinds can turn up, the same one never comes twice running.
- A Lamp flicker is used up by the next Storm, whoever releases it (a Storm Bell counts).
- Leaving the game ends every running effect, and the steam goes with it. Nothing that is running is paid
  for time away. A seal clears them too.

### Combos
Effects multiply. Releasing a Storm during a Sunbeam is a **Sunshower**: the Storm's Bloom multiplier becomes ×7
and a rainbow appears. Sunshower is the first entry in the Almanac (section 10) and is in M1 as the teaser
that combos exist.

---

## 9. Prestige: seal the jar

- **Seal the Jar** when Bloom earned in this jar reaches 2,000,000. From the third seal on, sealing is also
  where the next jar's biome is chosen (section 10).
- **Corks earned:** one at 2,000,000 Bloom, and one more each time that doubles (4M, 8M, 16M...).
  `Corks = 1 + floor( log2( Bloom this jar / 2,000,000 ) )`
- The sealed jar goes on **the Shelf** and is drawn in the scene. See "The Shelf and its lids" below.
- Corks are spent at **the Workbench**, a permanent upgrade tree.
- Target: first seal at 30–45 minutes. Second jar reaches the same point in about a third of the time.

**Why one Cork per doubling.** Bloom in a jar grows roughly as a high power of time, so any formula that pays a
root of Bloom makes staying in one jar forever the best plan. Paying per doubling means each extra Cork takes
longer than the last, which gives the seal button a real "now, or one more?" decision. It also means every
permanent multiplier adds a few Corks to each later jar instead of multiplying them, so jars stay 10 to 20
minutes long instead of collapsing to seconds. Measured with `npm run balance`: jar one pays 1 or 2 Corks,
the next few pay 7 to 10, and jars late in the Workbench pay 13 to 16.

It also means Cork income is nearly flat however well the jar is played: doubling a jar's income is worth one
more Cork. The Workbench speeds a player up by making jars shorter (head starts, shop automation, bigger
multipliers reaching the same Bloom sooner), not by multiplying Corks. Late nodes are priced with that in mind.

### The Shelf and its lids

- The Shelf holds the **12 best jars**. A full Shelf keeps a new jar only if it beats the worst one there
  (fewest Corks, then least Bloom, then oldest). A jar that does not make the Shelf still pays its Corks.
- Each jar gets a **lid** for the Corks it was sealed for, and the lid sets its Bloom bonus:

| Lid | Jar sealed for | Bloom |
|---|---|---|
| Bronze | 1 Cork or more | +5% |
| Silver | 10 Corks or more | +10% |
| Gold | 17 Corks or more | +20% |

- The bonuses add up, and the Lid Polish node multiplies the total. A Shelf of twelve Gold lids is +240%.
- The Seal dialog says which lid the jar would get, what the next lid takes, and whether the jar would be kept.

**Why lids and a size.** A flat bonus per jar, forever, paid most for sealing as early and as often as possible
and grew without limit. Lids pay for pushing a jar further than the Cork count alone would justify, so the seal
button has a second question behind it: "is this one worth a better lid?" Twelve places make the Shelf something
to improve rather than only fill. Thresholds are set so that a player who seals as soon as the next Cork looks
slow ends the Workbench with a Shelf of Silver; Gold takes deliberate patience. Gold sits one doubling past
the best jar the balance bot ever seals (16 Corks), so it is always a jar somebody chose to hold.

### The Workbench

A short trunk and three branches, 25 nodes. **Bench** nodes can be bought in any order. Each **branch** is
bought top to bottom, and all three open for 2 Corks, so the first real choice comes right after the second seal.
The Shelf tab lists only what can be built next (every unowned Bench node and the next node of each branch),
with what is already built summed up underneath. A button there opens **the Shelf and the Workbench**: the
Shelf's jars under their lids, and the whole tree with a row for each branch. A built node is lit, one that
can be built now has a bright frame, the next one of a branch that is not yet affordable is shown plainly, and
the ones behind it are grey shapes. Clicking a node says what it does, what it costs and what it would change,
and builds it from there if it can be built. The Seal dialog shows the jar under the lid it would get.

| Branch | Node | Effect | Corks |
|---|---|---|---|
| Bench | Polished Glass | All Bloom ×3 | 1 |
| Bench | Starter Kit | Start each jar with five of each stage gadget | 1 |
| Bench | Night Light | Offline cap 8 h → 16 h | 3 |
| Flow | Wind-Up Fan | Start each jar with a Desk Fan | 2 |
| Flow | Bulk Order | Gadgets tab can buy ×10 or as many as the Bloom allows | 4 |
| Flow | Bigger Jar | Jar capacity ×2.5, and each jar starts with 2.5× the water | 8 |
| Flow | Weather Cock | 50% of the rain lands where you aim, up from 35% | 15 |
| Flow | Deep Dropper | Each Dropper adds twice the water | 30 |
| Flow | Standing Order | Stage gadgets buy themselves, cheapest first, while one costs 10% of the Bloom in hand or less. Has an on/off switch | 60 |
| Flow | Trade Winds | Gust also speeds Evaporate and Collect, by half of what it gives Condense | 110 |
| Flow | Demijohn | Capacity and starting water ×2 again | 200 |
| Storm | Bottled Lightning | Start each jar with the Storm Glass | 2 |
| Storm | Quick Charge | Thunderheads charge in 70% of the time | 4 |
| Storm | Copper Rod | Lightning Rods collect 30% more of each bolt | 8 |
| Storm | Long Storm | Storms last 20 s, up from 15 | 15 |
| Storm | Fork Lightning | Bolts strike 1.5 times as often | 30 |
| Storm | Chain Combo | A bolt a Lightning Rod collects no longer breaks the combo | 60 |
| Storm | Static Charge | All Bloom +3% per Storm released in this jar, up to +150% | 150 |
| Land | Cuttings | Replanting a slot keeps its level | 2 |
| Land | Seed Packet | Start each jar with all five slots unlocked | 4 |
| Land | Heirloom Seeds | A new jar starts planted like the sealed one (level 1) with its wind pattern | 8 |
| Land | Wide Eaves | A Village can use 18% of the rain, up from 12% | 15 |
| Land | Deep Roots | Everything a tile earns from its neighbours ×1.5 | 30 |
| Land | Greenhouse Glass | All Bloom +20% per kind of plant growing in the jar | 60 |
| Land | Lid Polish | The Shelf's bonus ×1.5 | 150 |

Rules for the tree:

- No more than half of the nodes may be plain "a number gets bigger" effects (`PLAIN_WORKBENCH_KINDS` in
  `src/data/workbench.ts`, held by a test). Today 9 of 25 are.
- Nodes are data. The sim reads the Workbench by kind of effect and never by a node's name, so a new node with
  an existing kind of effect is one row in the table.
- **Standing Order** is the first shop automation. It only ever buys stage gadgets, it never spends more than a
  tenth of the Bloom in hand on one, and after time away it shops once with what the jar earned (the offline
  summary says how many it bought). It leaves every interesting purchase to the player.

One currency, one tree.

---

## 10. The long game

Summarised here, scheduled in [MILESTONES.md](MILESTONES.md). Each layer reuses the same screen and modifies
systems the player already understands.

### Fog cloud (M2)
Built. Its rules are in section 7.

### Stickers (M2)
Achievements. Each sticker goes on the desk and adds +1% Bloom. Some are hidden and reward odd play.

Built: 70 stickers in eight sets (Bloom, Works, Land, Storms, Fog, The desk, The Shelf, Time), seven of them
hidden.

- Each one earned adds 1% Bloom for good. They add up (30 stickers are ×1.30, the whole sheet ×1.70) and the
  total is one line in the Bloom breakdown. Nothing takes a sticker back, and a seal keeps them all.
- The sheet is looked over once a second of play. Nothing is stuck while the game is closed: what time away
  earned is stuck in the first second back. Offline pay is the rate the jar had when it was left.
- A sticker's test is a kind of condition in the table (`src/data/stickers.ts`), not code of its own: a count
  on the account (Storms released, bolts caught, jars sealed), a total (Bloom, Corks), something about the jar
  as it stands (gadgets, the lap, water, what is planted and how high, the fog level, how many desk events
  are running), the Shelf (jars, lids), the Workbench, or the quickest seal.
- The Stickers button under the left panel opens the sheet: fourteen across, each sticker in its place with a
  line in its set's colour under it. A stuck sticker shows its picture, one still to earn shows only its
  shape, and a hidden one is a question mark until it is earned. Clicking one shows it large and says what
  it wants and how far along it is.
- Earned stickers sit along the front edge of the desk in the order they were earned, as small squares in
  their set's colour (a picture would not read at that size).
- An old save starts with an empty sheet and is given everything its account has already done the first
  second it runs.

Stickers are where the frenzy layer gets a reward that Corks do not give: bolts, combos, Sunshowers, charged
Storms and desk events all have stickers, and a jar sealed early forgoes none of them.

### Biomes and Labels (M3)
When you start a new jar you choose its biome. A biome changes starting conditions and one rule, and brings two
tiles of its own.

| Biome | Opens | Twist | Its tiles |
|---|---|---|---|
| Meadow Jar | From the start | The default | — |
| Desert Jar (built) | After 3 jars sealed | A quarter-size jar: capacity, starting water and Droppers are all ×0.25. Bloom ×4. Collect ÷3 (thirsty sand). Dry ground dries twice as fast | Mesa (earns more the drier the pool), Cactus (stores rain, bursts into flower in a Storm) |
| Island Jar (built) | After 6 jars sealed | Three slots of land with sea either side: rain on the sea earns nothing and nothing can be planted there. The sea is deep: capacity, starting water and Droppers are all ×1.5, and Evaporate ÷4. The wind is strong: every Gust bonus is ×2, and a Gust drives Evaporate as well as Condense and Rain | Mangrove (takes in the rain on the sea beside it), Reef (earns more the fuller the pool) |
| Storm Coast Jar (built) | After 10 jars sealed | Long fronts: a thunderhead takes a third longer to charge, and its Storm lasts twice as long | Lighthouse (draws the lightning, and a bolt on it fills the Tidepools beside it), Tidepool (a bolt fills it, and it pays in the Storm while the tide is in) |
| Alpine Jar (built) | After 15 jars sealed | Temperature. Cold ground under two frozen skies: Evaporate ×0.75, Condense ×2, Rain ×0.8, which comes to about the pace of a Meadow jar. The frozen high sky snows | Peak (snow builds on it and pays as it thaws), Hot Spring (the only source of heat) |

How choosing works (built):

- The choice is made on the Seal dialog. Once a second kind of jar is open, the dialog has a button for each
  open kind and says what the picked one changes. Sealing starts a jar of that kind. Until then the dialog
  says how many more seals the next kind needs, and nothing in the game names a biome.
- The jar being sealed counts toward opening a kind, so the third seal can already start a Desert Jar.
- A biome is a row of rules in `src/data/biomes.ts` (size, Bloom, flow speeds, how fast ground dries, its
  tiles, its colours in the scene), read by field. Its multipliers are lines in the breakdowns like any other.
- A biome's tiles can only be planted in that kind of jar. A kept layout (Heirloom Seeds) leaves behind the
  tiles the next kind of jar cannot grow.
- The Shelf remembers what kind each jar was. Every jar from before biomes was a Meadow Jar.
- A biome can close slots for good (the Island's sea). They are drawn as water, named on the Land tab, and
  can never be bought. Rain falls on them as on any locked slot.
- Where a bolt lands is a chance per open slot. It is even until a tile draws the lightning, and a tile that
  cares shows its share of the bolts in its details.

**Why the Desert is built this way.** The first version had Bloom ×5 and let a Desert Jar take full-size
Droppers. The bot's Desert jars were then ahead of its Meadow jars two minutes in at every stage of an account,
by as much as a hundredfold: five times the Bloom on the same water compounds. So everything about water is a
quarter (the jar fills at the pace any jar does) and Bloom is ×4, which makes a full Desert Jar worth exactly
what a full Meadow Jar is before anything is planted. What the Desert offers is in its rules. The Cactus was
first a flat ×3 in Storms, and two of them went into every Desert jar without a thought, so it now has to be
watered first. The sand holds water back, which leaves the pool dry, which is what a Mesa wants: fixing the slow
Collect is worth doing and costs the Mesas some of their bonus. A Cactus wants rain in calm weather and a Dune
wants none, so the two Storm tiles pull the wind pattern opposite ways. The Mesa first read how empty the jar
was, and the bot dropped it as soon as the jar filled, which every jar does. One thing nobody planned: a Fern
Grove's rain skips Collect, so Ferns are worth more in a jar where Collect is slow, and the bot's Desert jars
are built around them.

**Why the Island is built this way.** The first-pass twist was "three slots, pool ×4, Gust ×2". Three slots
means two fifths of the rain falls in the sea, so the Island has to get something back. As first built it had
a slow sea (Evaporate ÷4) and a strong wind and nothing else, and its jars were one to two Corks behind a
Meadow jar at every minute. The reason was room: with three slots there is no space to spare for a Pond, and
jars stopped at 5,000 ml where Meadow jars held 12,000. Doubling everything about water put the Island three
or four Corks ahead in the first minutes of a jar instead, because a new Meadow jar has only three slots open
too, so early on an Island Jar was simply a jar with twice the water. At ×1.5 it starts level or a Cork ahead
and ends level or a Cork behind: the jar for a quick seal, not for a long hold. The slow sea is the thing to
fix and the wind is the tool. Five Desk Fans, or a Gust held up by hand, make Evaporate faster than a Meadow's.
The Reef softens the slow sea, and its bonus is never steeper than the pool's share of the water, so speeding
Evaporate up never earns less. The Mangrove is what makes the sea worth something: at either end of the land
it earns from rain that would otherwise be lost, and with Prop Roots it takes all of it.

**Why the Storm Coast is built this way.** The first-pass twist was "thunderheads charge ×2, rain clouds
×0.5". Built that way the Coast was the best jar at every stage of an account, by seven or eight Corks at the
one-minute mark late on. Late jars are sealed right after their first Storm, so a jar whose first Storm comes
at half the time is a jar sealed in half the time, and slow rain did nothing to stop it: the bot bought six
more Rain Chimes. Anything that brings the first Storm forward multiplies Corks an hour. So the Coast goes the
other way: its thunderheads are slower and its Storms are twice as long, with twice the bolts to catch. A
Storm pays for about as long as it lasts, so a Coast jar's first Storm is worth a Cork or two more than a
Meadow jar's and ends later. The two tiles are about where the bolts go. A Tidepool was first worth ×11 at
0.75 per ml and was in every jar; at ×7 and 0.5 it was in none; at ×9 it is in every jar again, and usually
next to a Lighthouse, which is the point: alone it is struck by one bolt in five and stands about a third full, and
beside a Lighthouse about four fifths. A flat Storm multiplier that asked for nothing was never tried here,
because the first Cactus was one.

Each biome has a **Label** track: five goals of rising difficulty. Labels are permanent perks and are drawn on the
shelved jar. The Shelf becomes a collection: one jar per biome, each with its labels.

### Temperature and snowpack (M3, built)
A jar with a climate has three bands: Ground, Low Sky, High Sky. Each stands at one of five steps (Frozen,
Cold, Mild, Warm, Hot), and each drives one flow:

| Band | Flow | Frozen | Cold | Mild | Warm | Hot |
|---|---|---|---|---|---|---|
| Ground | Evaporate | ×0.5 | ×0.75 | ×1 | ×1.25 | ×1.5 |
| Low Sky | Condense | ×2 | ×1.5 | ×1 | ×0.75 | ×0.5 |
| High Sky | Rain | ×0.8 | ×0.9 | ×1 | ×1.15 | ×1.3 |

**Heat is moved, never made.** The biome sets where each band starts. A **Heat Pump** carries one step between
two bands that touch (Ground and Low Sky, Low Sky and High Sky), up or down, and can be sent back at any time.
Each pump at work holds one step, no band can be taken below Frozen or pumped above Hot, and a step that
passes through the Low Sky on its way up takes two pumps. The only thing that adds heat is a **Hot Spring**
tile: a step on the ground for each one. Pull a Hot Spring up and any step a pump was carrying away from
ground that no longer has it comes back (`restHeat`).

- The ground and the high sky both want heat and the low sky wants to be rid of it, so heat lying in the low
  sky is always the worst place for it. Whether the ground or the high sky should have a step depends on
  whether Evaporate or Rain is the slow stage: the same slowest-link question as the rest of the jar.
- A Frozen High Sky **snows**. On Cold ground or colder the snow settles on Peak tiles as **snowpack**, a
  meter from 0 to 1 on the tile that builds in a straight line over a minute.
- Ground at Mild or warmer is a **Thaw**: the snowpack melts in a straight line over 30 seconds, and while it
  melts the Peak's rain is worth ×(1 + 8 × the snow left). A Storm during a Thaw multiplies with it. With the snow stopped and the ground still cold
  the snowpack lies as it is.
- So a round of snow takes three things: a Peak to hold it, a Hot Spring whose warmth melts it, and a pump to
  send that warmth up into the low sky while the next snowpack builds. Building costs the jar some speed
  (colder ground, a warmer low sky) and the Thaw pays it back.
- The Thaw is never part of the settled income, like anything else that pays for a short while. Away from the
  game, a snowpack that was building is taken as full, one that was melting is paid for the melt it had left
  (`thawTail`), and from then on the jar earns its settled income. Nothing turns the pumps while the player
  is away: that is the auto-Thaw rule, still to come.
- The snowpack is a meter on the tile, not water held out of the cycle as first written here. Held water would
  have made a Peak a second thunderhead, and made the jar's water, its capacity and its settled state depend
  on the snow. A meter keeps all three as they are in every other jar.

**Why the Alpine Jar is built this way.** Its first climate was Cold ground, a Mild low sky and a Frozen high
sky, with Rain halved by the frost, and pumps that could bring the low sky's heat down. That jar started a
quarter slower than a Meadow jar and was behind it at every stage of an account, three Corks behind at a
minute and a half late on: a slow first minute costs far more than its share, because everything bought in
it is bought later. A jar that starts fast is a head start for the same reason, and so is a pump that makes
the jar faster for a few thousand Bloom at the tenth second. So the climate is now as cold as it can be where
cold helps and where it hurts: two Frozen skies (Condense ×2, Rain ×0.8) over Cold ground (Evaporate ×0.75).
That comes out level with a Meadow jar from the first second, and no pump can improve on it, because the
skies have nothing to give. All the heat there is comes from Hot Springs, which take a slot each.
The Thaw was first set off by Warm ground, two steps above the cold that lets snow settle. That took two Hot
Springs and two pumps before a Peak paid anything, and in the bot's hands no jar planted one. Now the step
above Cold melts it, so one Peak, one Hot Spring and one pump make a round. A snowpack first took two
minutes to build and paid ×11. Measured that way the Alpine was level with a Meadow jar for a casual player
and 5 to 18% behind for an engaged one, because the first Thaw came two and a half minutes into a jar. It
now builds in one minute and pays ×9. That is not yet measured across a whole account: see the M3 pacing
notes in `docs/MILESTONES.md`.

### The Almanac (M3)
A collection of named weather recipes, each a combination of states you make happen. About 30 entries. Each
discovery gives a small permanent bonus and an illustrated page.

Examples: Sunshower (Sunbeam + Storm), Blizzard (Frozen High Sky + Storm), Fog Bank (Fog + Draft), Spring Melt
(full snowpack + Thaw), Heat Lightning (Hot Ground + ripe thunderhead held for 60 s), Double Rainbow (Sunshower
with a 10-bolt combo).

### Clockwork automation (M4)
A rule panel for the jar. Starts as presets, then opens up to custom rules with a growing number of slots.

- *If* thunderhead is ripe *and* a Sunbeam is active → release.
- *If* a Village is flooding → switch to wind pattern 2.
- *If* snowpack is full → start a Thaw.

Automation is only ever given, never taken away to create busywork.

### Challenge jars (M4)
Optional runs with a rule imposed. Each rewards a unique Workbench node or Clockwork part.
Examples: Dry Run (no Dropper), Still Air (no cursor, no Gust), Monoculture (one tile type), Thimble (200 ml
capacity), Glass Cannon (thunderheads only), Speed Seal (seal within 10 minutes).

### Residents (M4)
Small creatures that move into the jar. Eggs drop from Storms and desk events. Three perches are active at once.
Each resident does a job tied to a system, and duplicates level it up.

Examples: Snail (Collect bonus), Frog (catches one bolt every 3 s at full value and keeps your combo),
Firefly (longer offline cap), Moth (desk events come more often), Spider (its web turns Fog into Bloom),
Worm (Fern Groves transpire faster).

No real-money randomness. Drop rates are shown.

### Vessels and Glass (M5, endgame)
When the Shelf holds a labelled jar of every biome you can trade it all for a bigger vessel. This resets Corks,
the Workbench and the Shelf. It keeps the Almanac, Labels, Residents and challenge rewards, and pays **Glass**.

| Vessel | Structural change |
|---|---|
| Jam Jar | The starting vessel |
| Fishbowl | Seven slots |
| Aquarium | A second cloud lane, so two cloud types run at full strength with separate wind |
| Greenhouse | Two rows of terrain. Run-off from the upper row feeds the lower row |
| Biodome | Two biomes side by side under one sky |
| World in a Bottle | Planet dials (below) |

Glass buys the things that make a late game bearable (buy-max, auto-seal, auto-Workbench) and the biggest multipliers.

### World in a Bottle (final layer)
Each world run starts by setting three dials from −2 to +2. They change rules the player already knows.

| Dial | Up | Down |
|---|---|---|
| Gravity | Rain faster, clouds hold less | Rain slower, thunderheads hold more |
| Pressure | Condense faster, Evaporate slower, more bolts | The reverse |
| Sunlight | Evaporate faster, +1 heat budget | Slower, −1 heat budget, snow is easier |

There are 125 dial combinations. Each is a world with its own best score in the **Atlas**. The capstone goals are
filling the Atlas, an exact "Earthlike" target, and "Leave it on the windowsill": a world that runs 24 hours
untouched above a target rate. An endless Workbench node covers play past that.

---

## 11. Technical rules

These are design decisions, not suggestions. They are repeated in [CLAUDE.md](../CLAUDE.md).

- **TypeScript, strict, Vite.** No plain JavaScript source.
- **Simulation and rendering are separate.** `src/sim` never touches the DOM or canvas. `src/render` and `src/ui`
  read state and never change it.
- **Fixed timestep.** The sim advances in 0.1 s steps regardless of frame rate.
- **Aggregate quantities only.** Water is five-ish numbers, not particles. Scene particles are decoration driven
  by those numbers.
- **Data-driven content.** Gadgets, tiles, clouds, upgrades, desk events, Workbench nodes, stickers and biomes are
  data tables in `src/data`. The UI is generated from them. No per-item UI code.
- **Offline progress uses the settled answer.** On return, the game computes the steady-state flow and pays
  `income × elapsed`, capped (8 h base). Absences under 30 seconds are simply played through.
  A thunderhead left charging fills at its usual pace and then sits full, holding its water back.
  Fog lies at what its slider asks for and goes on settling: the stretch it spends settling is paid at the
  fog level half-way through it, and the rest at the settled level. What a tile earns is a straight line in
  the fog level, which makes that exact, until Dew Point ties Condense to the fog as well and it is out by a
  hair for those three minutes.
  With a **Storm Bell** the jar never settles, it charges and bursts in a loop, so its long-run income is
  measured instead: a copy of the jar is run through two whole Storm cycles (a fixed cost, however long the
  absence) and that average is paid. Tests hold both cases to within 3% of leaving the game running. When
  what a Storm pays depends on where its bolts land (a Lighthouse or a Tidepool is planted), twelve cycles
  are run instead of two, and the test allows 10%: the bolts are luck.
  Snow is settled before any of this: a snowpack that was building is full, and one that was melting is
  paid as the area under its straight line and then gone. A test holds a jar left in the cold to within
  1% of leaving it running, and one left in the middle of a Thaw to within 3%.
- **Versioned saves** with migrations from day one, plus export and import as text.
- **Numbers are plain `number`.** Cookie Clicker ships this way. Balance targets keep Bloom under 1e300 through M4.
  Revisit at M5, where each vessel reset can also rebase the scale.
- **Platform:** web build first. Desktop wrapper for Steam at M6.

---

## 12. Timescales

| Scale | What the player is doing |
|---|---|
| Seconds | Sweeping, aiming rain, catching bolts |
| Minutes | Buying gadgets, shortening the lap, releasing Storms, catching desk events |
| Hours | New tiles and cloud types, rearranging the five slots, first seals |
| Days | Workbench tree, biomes, Labels, Almanac pages |
| Weeks | Challenge jars, Residents, vessels, the Atlas |

---

## 13. Names

| Term | Meaning |
|---|---|
| Bloom | The headline currency |
| Lap | One trip of water around the cycle |
| Gust | The meter filled by sweeping |
| Storm | The frenzy state from releasing a thunderhead |
| Fog | Water kept lying on the tiles, where it does not rain but Fern Groves and Villages earn more |
| Desk event | A clickable event outside the jar |
| Seal | The first prestige action |
| Corks | Prestige currency |
| Workbench | Where Corks are spent |
| Shelf | Where sealed jars live |
| Lid | A shelved jar's grade: Bronze, Silver or Gold |
| Label | Biome mastery reward |
| Almanac | Weather recipe collection |
| Snowpack | Snow lying on a Peak, from none to full |
| Thaw | Ground warm enough to melt the snowpack, which pays while it melts |
| Sticker | Achievement |
| Resident | Collectible creature |
| Vessel | Second prestige tier |
| Glass | Vessel currency |

---

## 14. Open questions for M1 playtests

1. Is sweeping fun for five minutes, and is it a relief or a loss when the Desk Fan takes over?
2. Can a new player point at the bottleneck from the scene alone?
3. Is 160 px wide enough for the side panels at ×2, or does the layout need 176 px panels and a narrower scene?
4. Does the Village's share limit read as a rule, or as a bug? (It was an amount in ml/s until 2026-11-27.
   A share is easier to say and to show, but it still needs a playtest.)
5. Do thunderheads feel worth the income they hold back?
6. Is 30–45 minutes to the first seal right, and does the second jar feel fast?
