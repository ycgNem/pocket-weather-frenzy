import { BALANCE } from '../src/data/balance';
import { slotOpensIn } from '../src/data/biomes';
import { GADGETS } from '../src/data/gadgets';
import { HEAT_MAX, HEAT_MIN, PUMP_PAIRS } from '../src/data/heat';
import {
  GADGET_IDS,
  TILE_IDS,
  UPGRADE_IDS,
  WORKBENCH_BRANCHES,
  WORKBENCH_IDS,
  type BiomeId,
  type TileId,
  type UpgradeId,
  type WorkbenchBranch,
  type WorkbenchId,
} from '../src/data/ids';
import { TILES, tileRules, type TileDef } from '../src/data/tiles';
import { UPGRADES } from '../src/data/upgrades';
import { WORKBENCH } from '../src/data/workbench';
import { SIM_DT, steadyState, totalWater } from '../src/sim/cycle';
import { catchDeskEvent } from '../src/sim/deskEvents';
import {
  computeIncome,
  fernShare,
  fogEnabled,
  fogTargetShare,
  getRates,
  gustFloor,
  hasFlag,
  hasWorkbench,
  hasWorkbenchEffect,
  heatOn,
  ownWater,
  packTrend,
  patternUnlocked,
  rawHeat,
  slotWeights,
  thawing,
} from '../src/sim/derive';
import {
  buyGadget,
  buyUpgrade,
  gadgetBlocked,
  gadgetCost,
  gadgetVisible,
  levelCost,
  levelTile,
  placeTile,
  pumpHeat,
  slotUnlockCost,
  tileCost,
  tileVisible,
  unlockSlot,
  upgradeVisible,
} from '../src/sim/economy';
import {
  bloomForNextCork,
  branchNodes,
  buyWorkbench,
  canSeal,
  corksOnSeal,
  sealJar,
  workbenchBlocked,
} from '../src/sim/prestige';
import { createGame, random } from '../src/sim/state';
import {
  boltChances,
  boltInterval,
  catchBolt,
  chargeSeconds,
  isRipe,
  releaseStorm,
  stormDuration,
  thunderEnabled,
} from '../src/sim/storm';
import { setFocus, step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';

/**
 * A headless player for balance work. It is not smart: it buys whatever pays back
 * fastest and plays with a fixed level of attention. That is enough to see when
 * each milestone lands and to compare one set of numbers against another.
 */

export interface Profile {
  name: string;
  /** Gust level the player keeps up by sweeping, 0 to 1. */
  gust: number;
  /** Whether they keep the rain aimed at their best tile. */
  aims: boolean;
  /** Chance of catching each desk event. */
  deskEvents: number;
  /** Chance of catching each bolt. */
  bolts: number;
  /** Seconds a ripe thunderhead waits before they notice it. Infinity means never. */
  stormDelay: number;
  /** Whether they replant tiles and set the wind pattern. Without it they only ever add Meadows and levels. */
  layouts: boolean;
  /** Which held clouds they use. Left out, they use whatever the jar offers. */
  build?: Build;
}

/**
 * What a player does with the sky: `rain` keeps every drop falling, `storm` charges thunderheads,
 * `fog` keeps water lying on the tiles, `both` does the two together.
 */
export type Build = 'rain' | 'storm' | 'fog' | 'both';

function usesStorms(profile: Profile): boolean {
  return profile.build === undefined || profile.build === 'storm' || profile.build === 'both';
}

function usesFog(profile: Profile): boolean {
  return profile.build === undefined || profile.build === 'fog' || profile.build === 'both';
}

export const ENGAGED: Profile = { name: 'engaged', gust: 0.5, aims: true, deskEvents: 1, bolts: 0.6, stormDelay: 3, layouts: true };
export const CASUAL: Profile = { name: 'casual', gust: 0.15, aims: false, deskEvents: 0.5, bolts: 0.2, stormDelay: 20, layouts: true };
export const AWAY: Profile = { name: 'away', gust: 0, aims: false, deskEvents: 0, bolts: 0, stormDelay: Infinity, layouts: true };
/** A casual player who never looks at the Land tab beyond Meadows. Shows what ignoring layouts costs. */
export const PLAIN: Profile = { ...CASUAL, name: 'plain', layouts: false };

interface Option {
  label: string;
  cost: number;
  apply(state: GameState): void;
  /** Extra value the settled income cannot see, as a fraction of current income. */
  bonus?: number;
  /** Changes what is planted, so the wind pattern should be set again before judging it. */
  replants?: boolean;
  /** Changes a tile, so what a Storm pays and how much room the jar has may change too. */
  land?: boolean;
  /** The slot this option replants, if it replants one. */
  replantSlot?: number;
  /** Unlocks fog, which is worth what the slider can make of it: judge it with the slider set and nothing else moved. */
  fog?: boolean;
  /** A Heat Pump: worth nothing until it is set to work, so judge it with the pumps set again. */
  heat?: boolean;
}

/**
 * How settled this player's fog is on average, 0 to 1. With no Storms it is fully settled. A Storm
 * tears it down, so someone who lets one go every time the thunderhead ripens only ever sees thin fog.
 */
export function fogCalm(s: GameState, profile: Profile): number {
  const releases = profile.stormDelay < Infinity || hasFlag(s, 'stormBell');
  if (!thunderEnabled(s) || s.stormShare <= 0 || !releases) return 1;
  const delay = hasFlag(s, 'stormBell') ? 0 : profile.stormDelay;
  const calm = chargeSeconds(s) + delay;
  const settle = BALANCE.fog.settleSeconds;
  const settled = calm <= settle ? (calm * calm) / (2 * settle) : settle / 2 + (calm - settle);
  return settled / (calm + stormDuration(s));
}

/** The fog level this player's tiles sit under in calm weather, with their Storm habits counted in. */
function fogFor(s: GameState, profile: Profile): number {
  return fogTargetShare(s) * fogCalm(s, profile);
}

function options(state: GameState, profile: Profile): Option[] {
  const list: Option[] = [];
  for (const id of GADGET_IDS) {
    if (!gadgetVisible(state, id)) continue;
    const blocked = gadgetBlocked(state, id);
    if (blocked === 'max' || blocked === 'full') continue;
    const kind = GADGETS[id].effect.kind;
    list.push({
      label: GADGETS[id].name,
      cost: gadgetCost(state, id),
      apply: (s) => void buyGadget(s, id),
      bonus:
        kind === 'rod' && state.gadgets.lightningRod === 0
          ? 0.08 * (1 - profile.bolts)
          : // A hand that no longer has to sweep is worth something the income figure cannot see.
            kind === 'fan' && state.gadgets.deskFan === 0 && profile.gust > 0
            ? 0.15
            : 0,
      ...(kind === 'heatPump' ? { heat: true } : {}),
    });
  }
  for (const id of UPGRADE_IDS) {
    if (!upgradeVisible(state, id)) continue;
    const effect = UPGRADES[id].effect;
    const flag = effect.kind === 'flag' ? effect.flag : null;
    // A player who has decided against a kind of cloud does not buy what unlocks it.
    if ((flag === 'thunderheads' || flag === 'stormBell') && !usesStorms(profile)) continue;
    if (flag === 'fog' && !usesFog(profile)) continue;
    let bonus = 0;
    if (flag === 'thunderheads') bonus = profile.stormDelay < Infinity ? 0.3 : 0;
    if (flag === 'stormBell') bonus = profile.stormDelay > 5 ? 0.25 : 0.02;
    if (effect.kind === 'dropperMult' || effect.kind === 'dropperRoom') bonus = dropperUpgradeBonus(state, id, profile);
    list.push({
      label: UPGRADES[id].name,
      cost: UPGRADES[id].cost,
      apply: (s) => void buyUpgrade(s, id),
      bonus,
      ...(flag === 'fog' ? { fog: true } : {}),
    });
  }
  state.slots.forEach((slot, i) => {
    if (!slot.unlocked) return;
    const level = levelCost(state, i);
    if (level !== null && slot.tile !== 'dirt') {
      list.push({
        label: `level ${slot.tile}@${i}`,
        cost: level,
        apply: (s) => void levelTile(s, i),
        land: true,
      });
    }
    for (const tile of TILE_IDS) {
      if (tile === 'dirt' || tile === slot.tile || !tileVisible(state, tile)) continue;
      if (!profile.layouts && (tile !== 'meadow' || slot.tile !== 'dirt')) continue;
      list.push({
        label: `plant ${tile}@${i}`,
        cost: tileCost(state, tile),
        apply: (s) => void placeTile(s, i, tile),
        replants: true,
        land: true,
        replantSlot: i,
      });
      // Replanting throws the old levels away, so a person thinks of it as "replant and level it back up".
      // Without this the bot never leaves a layout it has already put levels into.
      // With Cuttings the levels come along, so the plain replant above already says it all.
      const levels = hasWorkbenchEffect(state, 'keepLevels') ? 1 : Math.min(slot.level, 4);
      if (levels > 1) {
        const trial = structuredClone(state);
        trial.bloom = Infinity;
        placeTile(trial, i, tile);
        let cost = tileCost(state, tile);
        for (let n = 1; n < levels; n++) {
          cost += levelCost(trial, i) ?? 0;
          levelTile(trial, i);
        }
        list.push({
          label: `plant ${tile}@${i} to L${levels}`,
          cost,
          apply: (s) => {
            placeTile(s, i, tile);
            for (let n = 1; n < levels; n++) levelTile(s, i);
          },
          replants: true,
          land: true,
          replantSlot: i,
        });
      }
    }
  });
  // Snow pays only once a jar can hold it, melt it and let it build again: a Peak, a Hot Spring to warm the
  // ground, and a pump to send that warmth away. None of the three earns its price alone, so until a jar has
  // all of them the set is judged as one thing, as a person who has read the tiles would judge it.
  const snowTile = TILE_IDS.find((id) => TILES[id].thawBonus !== undefined && tileVisible(state, id));
  const warmTile = TILE_IDS.find((id) => TILES[id].warmth !== undefined && tileVisible(state, id));
  if (heatOn(state) && snowTile && warmTile && gadgetVisible(state, 'heatPump') && profile.layouts) {
    const holds = (i: number): boolean => TILES[state.slots[i]?.tile ?? 'dirt'].thawBonus !== undefined;
    const warms = (i: number): boolean => TILES[state.slots[i]?.tile ?? 'dirt'].warmth !== undefined;
    const open = state.slots.map((slot, i) => (slot.unlocked ? i : -1)).filter((i) => i >= 0);
    const needsPump = state.gadgets.heatPump === 0;
    const complete = open.some(holds) && open.some(warms) && !needsPump;
    if (!complete) {
      for (const i of open) {
        for (const j of open) {
          if (i === j || warms(i) || holds(j)) continue;
          // Tiles already in the right kind of place stay there.
          if ((open.some(holds) && !holds(i)) || (open.some(warms) && !warms(j))) continue;
          const cost =
            (holds(i) ? 0 : tileCost(state, snowTile)) + (warms(j) ? 0 : tileCost(state, warmTile)) + (needsPump ? gadgetCost(state, 'heatPump') : 0);
          list.push({
            label: `snow set ${snowTile}@${i} ${warmTile}@${j}`,
            cost,
            apply: (s) => {
              if (!holds(i)) placeTile(s, i, snowTile);
              if (!warms(j)) placeTile(s, j, warmTile);
              if (needsPump) buyGadget(s, 'heatPump');
            },
            replants: true,
            land: true,
            heat: true,
            replantSlot: i,
          });
        }
      }
    }
  }
  const unlock = slotUnlockCost(state);
  if (unlock !== null) {
    const index = state.slots.findIndex((slot, i) => !slot.unlocked && slotOpensIn(i, state.biome));
    // A bare new slot only spreads the rain thinner, so judge it together with a meadow on it.
    list.push({
      label: `unlock slot ${index} + meadow`,
      cost: unlock + tileCost(state, 'meadow'),
      apply: (s) => {
        unlockSlot(s, index);
        placeTile(s, index, 'meadow');
      },
    });
  }
  return list;
}

/**
 * A Dropper upgrade changes nothing until the next Dropper is bought, so the settled income cannot see it.
 * Its worth is how much more the next few Droppers will add, as a fraction of current income.
 */
function dropperUpgradeBonus(state: GameState, id: UpgradeId, profile: Profile): number {
  const DROPPERS_AHEAD = 3;
  if (gadgetBlocked(state, 'dropper') === 'full') return 0;
  const now = settle(structuredClone(state), profile).income;
  if (!(now > 0)) return 0;
  const gain = (withUpgrade: boolean): number => {
    const trial = structuredClone(state);
    trial.bloom = Infinity;
    if (withUpgrade) buyUpgrade(trial, id);
    for (let n = 0; n < DROPPERS_AHEAD; n++) buyGadget(trial, 'dropper');
    return settle(trial, profile).income;
  };
  return Math.max(0, gain(true) - gain(false)) / now;
}

/**
 * A tile that makes the jar bigger pays nothing until the room is filled, so the settled income cannot
 * see it. This is what the jar's room is worth right now: how much the next few Droppers would add.
 * Zero for a full jar. It is counted for the jar as it stands and for the jar after a change to the
 * land, so planting a Pond gains it and digging one up loses it by the same amount.
 */
function roomValue(state: GameState, profile: Profile): number {
  const DROPPERS_AHEAD = 3;
  if (!gadgetVisible(state, 'dropper')) return 0;
  const before = settle(structuredClone(state), profile).income;
  const trial = structuredClone(state);
  trial.bloom = Infinity;
  for (let n = 0; n < DROPPERS_AHEAD; n++) buyGadget(trial, 'dropper');
  return Math.max(0, settle(trial, profile).income - before);
}

/** Whether anything planted makes the jar hold more. */
function hasRoomTiles(s: GameState): boolean {
  return s.slots.some((slot) => slot.unlocked && TILES[slot.tile].capacity !== undefined);
}

/** Whether anything planted earns more in a Storm than its rain alone would. */
function hasStormTiles(s: GameState): boolean {
  return s.slots.some((slot) => {
    if (!slot.unlocked) return false;
    const rules = tileRules(TILES[slot.tile], slot.level);
    return rules.stormBonus !== undefined || rules.stormValue !== undefined;
  });
}

/** Whether anything planted draws the lightning to itself. */
function drawsBolts(s: GameState): boolean {
  return s.slots.some((slot) => slot.unlocked && tileRules(TILES[slot.tile], slot.level).boltDraw !== undefined);
}

/** What a bolt pays on average for where it lands, as a multiple of a bolt on a plain tile. */
export function boltFactor(s: GameState): number {
  const chances = boltChances(s);
  let worth = 0;
  s.slots.forEach((slot, i) => {
    if (slot.unlocked) worth += (chances[i] ?? 0) * (tileRules(TILES[slot.tile], slot.level).boltMult ?? 1);
  });
  return worth > 0 ? worth : 1;
}

/**
 * How far in the tide stands on this slot, averaged over a Storm of this many seconds. Each bolt fills
 * it with the chance its own draw and the reach of the tiles around it give, and it ebbs in between.
 */
export function tideFill(s: GameState, index: number, seconds: number): number {
  const slot = s.slots[index];
  if (!slot) return 0;
  const def = tileRules(TILES[slot.tile], slot.level);
  const chances = boltChances(s);
  let p = 0;
  s.slots.forEach((other, j) => {
    if (!other.unlocked) return;
    const reach = tileRules(TILES[other.tile], other.level).strikeReach ?? 0;
    if (Math.abs(j - index) <= reach) p += chances[j] ?? 0;
  });
  const gap = boltInterval(s);
  const ebb = def.ebbSeconds ?? 1;
  const floor = def.strikeFloor ?? 0;
  // Bolts land half a gap in, then every gap, until the Storm is nearly over.
  const lastBolt = seconds - BALANCE.storm.boltLifetime * 0.5;
  let sum = 0;
  let samples = 0;
  for (let t = 0.25; t < seconds; t += 0.5) {
    const until = Math.min(t, lastBolt);
    const bolts = until < gap * 0.5 ? 0 : Math.floor((until - gap * 0.5) / gap) + 1;
    let level = 0;
    let none = 1;
    for (let k = 0; k < bolts; k++) {
      const age = t - (gap * 0.5 + (bolts - 1 - k) * gap);
      level += p * none * Math.max(floor, 1 - age / ebb);
      none *= 1 - p;
    }
    sum += level + none * floor;
    samples += 1;
  }
  return samples > 0 ? sum / samples : 0;
}

function openSlots(s: GameState): number[] {
  return s.slots.map((slot, i) => (slot.unlocked ? i : -1)).filter((i) => i >= 0);
}

/**
 * Where this player should aim while a Storm is on, given how dry each tile is right now.
 * Changes `s.focusSlot` to the answer.
 */
function stormFocus(s: GameState, mult: number): number | null {
  let best = { income: -1, focus: null as number | null };
  for (const focus of [null, ...openSlots(s)]) {
    s.focusSlot = focus;
    // A Storm has torn the fog down, so nothing is paid for it while one is on.
    const income = computeIncome(s, 1, slotWeights(s, true), mult, 0).total;
    if (income > best.income) best = { income, focus };
  }
  s.focusSlot = best.focus;
  return best.focus;
}

/**
 * How many times more a millilitre of rain pays this player during a Storm than in calm weather.
 * It is the Storm's own multiplier unless something planted blooms in Storms: a Dune that their
 * usual aim and wind pattern keep dry pays far more, most of all with the rain aimed at it, though
 * aiming at it soaks it as the Storm goes on. Changes `s`, so pass a copy.
 */
export function stormFactor(s: GameState, profile: Profile): number {
  s.focusSlot = profile.aims ? settle(s, profile).focus : null;
  const calmWeights = slotWeights(s, true);
  const calm = computeIncome(s, 1, calmWeights, 1, fogFor(s, profile)).total;
  if (!(calm > 0)) return BALANCE.storm.bloomMult;
  const seconds = stormDuration(s);
  let best = 0;
  for (const focus of profile.aims ? [null, ...openSlots(s)] : [null]) {
    s.focusSlot = focus;
    const weights = slotWeights(s, true);
    s.slots.forEach((slot, i) => {
      const def = tileRules(TILES[slot.tile], slot.level);
      if (def.strikeFill) {
        slot.dry = tideFill(s, i, seconds);
        return;
      }
      if (def.storeShare !== undefined) {
        // A store that their usual weather fills starts the Storm full and is spent in a straight line.
        const burst = def.burstSeconds ?? 1;
        const stored = (calmWeights[i] ?? 0) >= def.storeShare;
        slot.dry = !stored ? 0 : seconds <= burst ? 1 - seconds / (2 * burst) : burst / (2 * seconds);
        return;
      }
      if (def.dryShare === undefined) return;
      const soak = def.soakSeconds ?? 1;
      const dryAtStart = (calmWeights[i] ?? 1) <= def.dryShare;
      const soaking = (weights[i] ?? 0) > def.dryShare;
      // Averaged over the Storm: it starts fully dry and, if soaking, loses dryness in a straight line.
      const soaked = seconds <= soak ? 1 - seconds / (2 * soak) : soak / (2 * seconds);
      slot.dry = !dryAtStart ? 0 : soaking ? soaked : 1;
    });
    best = Math.max(best, computeIncome(s, 1, weights, BALANCE.storm.bloomMult, 0).total);
  }
  return best / calm;
}

/**
 * Settled Bloom per second for this kind of player: their usual Gust, their aim,
 * no desk events. Fog holds what the slider asks for and is as settled as their Storms
 * leave it. Changes `s`, so pass a copy. Also returns the best slot to aim at.
 */
export function settle(s: GameState, profile: Profile, thaw = false): { income: number; focus: number | null } {
  s.gust = Math.max(profile.gust, gustFloor(s));
  s.effects = [];
  const rates = getRates(s);
  // The jar's own water: steam on loan from a Kettle is gone before anything bought now has paid.
  const total = ownWater(s);
  const water = Math.max(0, total - s.water.thunder - fogTargetShare(s) * total);
  const fog = fogFor(s, profile);
  const candidates: (number | null)[] = [null];
  if (profile.aims) {
    s.slots.forEach((slot, i) => {
      if (slot.unlocked) candidates.push(i);
    });
  }
  let best = { income: -1, focus: null as number | null };
  for (const focus of candidates) {
    s.focusSlot = focus;
    const weights = slotWeights(s, true);
    const steady = steadyState(water, rates, fernShare(s, weights));
    const income = computeIncome(s, steady.flow, weights, 1, fog, total > 0 ? steady.water.pool / total : 0, thaw).total;
    if (income > best.income) best = { income, focus };
  }
  return best;
}

/** Every way the jar's Heat Pumps could be set, fewest pumps first. Leaves `s` as it was. */
function pumpSettings(s: GameState): number[][] {
  const keep = s.pumped;
  const span = HEAT_MAX - HEAT_MIN;
  const all: number[][] = [];
  const walk = (pair: number, left: number, setting: number[]): void => {
    if (pair === PUMP_PAIRS.length) {
      all.push([...setting]);
      return;
    }
    const most = Math.min(left, span);
    for (let moved = -most; moved <= most; moved++) {
      setting[pair] = moved;
      walk(pair + 1, left - Math.abs(moved), setting);
    }
  };
  walk(0, s.gadgets.heatPump, []);
  s.pumped = PUMP_PAIRS.map(() => 0);
  const rest = rawHeat(s);
  const legal = all.filter((setting) => {
    s.pumped = setting;
    const raw = rawHeat(s);
    if (!raw || !rest) return false;
    // No band gives what it has not got, and none is pumped past Hot. Hot Springs alone may take the ground past it.
    return PUMP_PAIRS.flat().every((band) => raw[band] >= HEAT_MIN && raw[band] <= Math.max(HEAT_MAX, rest[band]));
  });
  s.pumped = keep;
  const used = (setting: number[]): number => setting.reduce((sum, moved) => sum + Math.abs(moved), 0);
  return legal.sort((a, b) => used(a) - used(b));
}

/** The open tiles that hold snow, with their rules. */
function snowTiles(s: GameState): { index: number; rules: TileDef }[] {
  const list: { index: number; rules: TileDef }[] = [];
  s.slots.forEach((slot, index) => {
    const rules = tileRules(TILES[slot.tile], slot.level);
    if (slot.unlocked && rules.thawBonus !== undefined) list.push({ index, rules });
  });
  return list;
}

/**
 * Where this player keeps the pumps: `warm` is the setting that earns most settled. With tiles that hold
 * snow and someone there to turn the pumps, `cold` is the best setting that lets the snow build and `thaw`
 * the best that melts it.
 */
export interface HeatPlan {
  warm: number[];
  cold: number[] | null;
  thaw: number[] | null;
}

/** Works out the plan. Changes `s`, so pass a copy. */
export function heatPlan(s: GameState, profile: Profile): HeatPlan {
  const settings = pumpSettings(s);
  const keep = s.pumped;
  let warm = keep;
  let best = -1;
  for (const setting of settings) {
    s.pumped = setting;
    const income = settle(s, profile).income;
    if (income > best * 1.0001) {
      best = income;
      warm = setting;
    }
  }
  let cold: number[] | null = null;
  let thaw: number[] | null = null;
  const peaks = snowTiles(s);
  if (peaks.length > 0 && profile.stormDelay < Infinity) {
    let coldBest = -1;
    let thawBest = -1;
    for (const setting of settings) {
      s.pumped = setting;
      if (peaks.some((peak) => packTrend(s, peak.rules) > 0)) {
        const income = settle(s, profile).income;
        if (income > coldBest * 1.0001) {
          coldBest = income;
          cold = setting;
        }
      }
      if (thawing(s)) {
        const income = settle(s, profile).income;
        if (income > thawBest * 1.0001) {
          thawBest = income;
          thaw = setting;
        }
      }
    }
    if (!cold || !thaw) cold = thaw = null;
  }
  s.pumped = keep;
  return { warm, cold, thaw };
}

/**
 * What this player earns a second with the pumps worked to `plan`: the settled income at `warm`, or, if it
 * is more, the average over a round of letting the snow build and then melting it. Someone slow to answer
 * the jar (their Storm delay) leaves a full snowpack lying and a bare mountain warm for that long each round.
 * Changes `s`, so pass a copy.
 */
export function heatValue(s: GameState, profile: Profile, plan: HeatPlan): number {
  const worth = heatWorth(s, profile, plan);
  return Math.max(worth.warm, worth.round);
}

/**
 * The two ways to work the pumps to `plan`, each in Bloom a second: left at `warm`, or turned for rounds of
 * snow (0 when the plan has none). `pack` is how long a round's snow takes to build. Changes `s`.
 */
export function heatWorth(s: GameState, profile: Profile, plan: HeatPlan): { warm: number; round: number; pack: number } {
  s.pumped = plan.warm;
  const warm = settle(s, profile).income;
  if (!plan.cold || !plan.thaw) return { warm, round: 0, pack: 0 };
  s.pumped = plan.cold;
  const packing = snowTiles(s).filter((peak) => packTrend(s, peak.rules) > 0);
  if (packing.length === 0) return { warm, round: 0, pack: 0 };
  const cold = settle(s, profile).income;
  const pack = Math.max(...packing.map((peak) => peak.rules.packSeconds ?? 0));
  const melt = Math.max(...packing.map((peak) => peak.rules.meltSeconds ?? 0));
  s.pumped = plan.thaw;
  for (const slot of s.slots) slot.dry = 0;
  const bare = settle(s, profile).income;
  // The melt is a straight line, so over the whole of it a tile is worth what half its snow is worth.
  for (const peak of packing) {
    const slot = s.slots[peak.index];
    if (slot) slot.dry = (0.5 * (peak.rules.meltSeconds ?? 0)) / melt;
  }
  const melting = settle(s, profile, true).income;
  const delay = profile.stormDelay;
  const round = (cold * (pack + delay) + melting * melt + bare * delay) / (pack + melt + 2 * delay);
  return { warm, round, pack: pack + delay };
}

/**
 * Sets the fog slider where this player earns most, in steps of 5%. Changes `s`.
 * Returns the settled income there. Does nothing in a jar without fog.
 */
export function tuneFog(s: GameState, profile: Profile): number {
  if (!fogEnabled(s)) return settle(s, profile).income;
  if (!usesFog(profile)) {
    s.fogShare = 0;
    return settle(s, profile).income;
  }
  let best = { income: -1, share: 0 };
  for (let step = 0; step <= Math.round(BALANCE.fog.maxShare * 20); step++) {
    s.fogShare = step / 20;
    const income = settle(s, profile).income;
    if (income > best.income * 1.0001) best = { income, share: s.fogShare };
  }
  s.fogShare = best.share;
  return best.income;
}

/**
 * Sets the wind pattern that earns this player the most, by changing one notch at a time until
 * nothing improves, and then the fog slider. Changes `s`. Returns the settled income with both set.
 */
export function tunePattern(s: GameState, profile: Profile): number {
  let best = tuneFog(s, profile);
  if (!patternUnlocked(s) || !profile.layouts) return best;
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;
    for (let i = 0; i < s.pattern.length; i++) {
      if (!s.slots[i]?.unlocked) continue;
      for (let notch = BALANCE.wind.minNotch; notch <= BALANCE.wind.maxNotch; notch++) {
        const before = s.pattern[i] ?? BALANCE.wind.minNotch;
        if (notch === before) continue;
        s.pattern[i] = notch;
        const income = settle(s, profile).income;
        if (income > best * 1.0001) {
          best = income;
          improved = true;
        } else {
          s.pattern[i] = before;
        }
      }
    }
    if (!improved) break;
  }
  return fogEnabled(s) ? tuneFog(s, profile) : best;
}

/**
 * Sets the wind pattern as `tunePattern` does, then, if something planted blooms in Storms, tries
 * turning that tile's notch down and the others up so it stays dry. `stormShare` is the share of the
 * jar's Bloom that Storms bring and `factorNow` the Storm factor to compare against. Changes `s`.
 * Returns what the player expects to earn per second with Storms counted in, in units where a jar
 * whose Storm factor is `factorNow` earns exactly its settled income.
 */
export function tuneOutlook(s: GameState, profile: Profile, stormShare: number, factorNow: number): number {
  const calm = tunePattern(s, profile);
  if (!(stormShare > 0)) return calm;
  const outlook = (): number =>
    settle(s, profile).income * (1 - stormShare + (stormShare * stormFactor(structuredClone(s), profile)) / factorNow);
  let best = outlook();
  if (!hasStormTiles(s) || !patternUnlocked(s) || !profile.layouts) return best;
  let pattern = [...s.pattern];
  // With a store to fill, leaving the other notches where they are is worth a try as well.
  const stores = s.slots.some((slot) => {
    const rules = tileRules(TILES[slot.tile], slot.level);
    return slot.unlocked && (rules.storeShare !== undefined || rules.strikeFill === true);
  });
  for (const floor of stores ? [1, 2, 3] : [2, 3]) {
    s.pattern = pattern.map((notch, i) => {
      const slot = s.slots[i];
      if (!slot?.unlocked) return notch;
      // Ground that must dry is kept out of the rain, and a store that must fill is kept in it.
      const rules = tileRules(TILES[slot.tile], slot.level);
      if (rules.dryShare !== undefined) return BALANCE.wind.minNotch;
      // A tide pays on the rain it gets in the Storm, so it is kept in the rain as well.
      if (rules.storeShare !== undefined || rules.strikeFill) return BALANCE.wind.maxNotch;
      return Math.max(notch, floor);
    });
    const value = outlook();
    if (value > best * 1.0001) {
      best = value;
      pattern = [...s.pattern];
    }
  }
  s.pattern = pattern;
  return best;
}

/**
 * Picks the option that pays for itself soonest, counting the wait to afford it.
 * Slots in `settled` were replanted a moment ago and are left alone, as a person would leave them.
 */
function choose(
  state: GameState,
  profile: Profile,
  liveIncome: number,
  stormShare: number,
  settled: ReadonlySet<number> = new Set(),
  boltShare = 0,
): Option | null {
  // In a jar with temperature a thing is worth what it earns with the pumps worked, snow and all. Only what
  // changes the land or adds a pump has the plan made again: for anything else the settings stay as they are.
  const heat = heatOn(state) ? heatPlan(structuredClone(state), profile) : null;
  const heatFactor = (jar: GameState, plan: HeatPlan): { factor: number; rounds: boolean; pack: number } => {
    const base = settle(structuredClone(jar), profile).income;
    const worth = heatWorth(structuredClone(jar), profile, plan);
    return { factor: base > 0 ? Math.max(worth.warm, worth.round) / base : 1, rounds: worth.round > worth.warm, pack: worth.pack };
  };
  const heatNow = heat ? heatFactor(state, heat) : null;
  const now = settle(structuredClone(state), profile).income * (heatNow?.factor ?? 1);
  const income = Math.max(liveIncome, now, 1e-9);
  // Only worked out when a Storm tile is in the jar or on offer: otherwise every option leaves it alone.
  const storms = stormShare > 0 && (hasStormTiles(state) || TILE_IDS.some((id) => TILES[id].stormBonus !== undefined && tileVisible(state, id)));
  const factorNow = storms ? stormFactor(structuredClone(state), profile) : 1;
  // Where bolts land only moves when something that draws them is planted or on offer.
  const bolts =
    boltShare > 0 && (drawsBolts(state) || TILE_IDS.some((id) => TILES[id].boltDraw !== undefined && tileVisible(state, id)));
  const boltNow = bolts ? boltFactor(state) : 1;
  let roomNow: number | null = null;
  let best: Option | null = null;
  let bestScore = Infinity;
  for (const option of options(state, profile)) {
    if (option.replantSlot !== undefined && settled.has(option.replantSlot)) continue;
    const trial = structuredClone(state);
    trial.bloom = Infinity;
    option.apply(trial);
    let after: number;
    if (storms && option.land && (hasStormTiles(trial) || hasStormTiles(state))) {
      after = option.replants
        ? tuneOutlook(trial, profile, stormShare, factorNow)
        : settle(trial, profile).income *
          (1 - stormShare + (stormShare * stormFactor(structuredClone(trial), profile)) / factorNow);
    } else if (option.fog) {
      // Only the slider is set. Setting the wind pattern again here would credit fog with a gain that is not its own.
      after = tuneFog(trial, profile);
    } else {
      after = option.replants ? tunePattern(trial, profile) : settle(trial, profile).income;
    }
    // Something that starts the rounds of snow pays nothing until the first snowpack has built.
    let startDelay = 0;
    if (heat && heatNow) {
      const worth = heatFactor(trial, option.land || option.heat ? heatPlan(structuredClone(trial), profile) : heat);
      after *= worth.factor;
      if (worth.rounds && !heatNow.rounds) startDelay = worth.pack;
    }
    // Bolts are paid in seconds of settled income, times what the tile they strike makes of them.
    if (bolts && option.land) {
      after += settle(structuredClone(trial), profile).income * boltShare * (boltFactor(trial) / boltNow - 1);
    }
    let gain = after - now + (option.bonus ?? 0) * now;
    if (option.land && (hasRoomTiles(trial) || hasRoomTiles(state))) {
      roomNow ??= roomValue(state, profile);
      gain += roomValue(trial, profile) - roomNow;
    }
    if (!(gain > 0)) continue;
    const wait = Math.max(0, option.cost - state.bloom) / income;
    const score = wait + startDelay + option.cost / gain;
    if (score < bestScore) {
      bestScore = score;
      best = option;
    }
  }
  return best;
}

export interface Mark {
  label: string;
  seconds: number;
}

export interface RunResult {
  marks: Mark[];
  /** Settled Bloom per second (no Storms or desk events) and Bloom earned so far, at set minutes. */
  curve: { minute: number; income: number; bloomThisJar: number }[];
  /** Bloom earned in the jar, read every quarter of a minute. */
  fine: { seconds: number; bloomThisJar: number }[];
  purchases: string[];
  state: GameState;
  seconds: number;
  /** Corks the jar was worth when the run stopped. */
  corks: number;
}

export interface RunOptions {
  profile: Profile;
  maxSeconds: number;
  /** Stop as soon as the jar can be sealed. */
  stopAtSeal?: boolean;
  /** Stop once the jar is worth a Cork and the next one looks more than this many seconds away. */
  sealWhenNextCorkTakes?: number;
  /** Buy nothing: only play what is there. */
  noShopping?: boolean;
  state?: GameState;
}

/** Share of a jar's Bloom a player expects from Storms before they have seen one finish. */
const STORM_SHARE_GUESS = 0.3;
/** Share of a jar's Bloom bolts would bring someone who caught every one, before they have seen a Storm. */
const BOLT_SHARE_GUESS = 0.15;

const CURVE_MINUTES = new Set([1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60, 90, 120]);

export function playJar(opts: RunOptions): RunResult {
  const { profile } = opts;
  const state = opts.state ?? createGame(12345);
  const marks: Mark[] = [];
  const curve: RunResult['curve'] = [];
  const fine: RunResult['fine'] = [];
  const purchases: string[] = [];
  const seen = new Set<string>();
  const mark = (label: string, t: number): void => {
    if (seen.has(label)) return;
    seen.add(label);
    marks.push({ label, seconds: t });
  };

  // A player with a build in mind sets the sky up for it before anything else.
  if (profile.build !== undefined) {
    state.stormShare = usesStorms(profile) ? BALANCE.thunder.defaultShare : 0;
    if (!usesFog(profile)) state.fogShare = 0;
  }

  const stepsPerSecond = Math.round(1 / SIM_DT);
  let ripeFor = 0;
  let target: Option | null = null;
  let liveIncome = 0;
  let seconds = 0;
  // What the rain paid while a Storm was on, out of everything earned since thunderheads arrived.
  let stormBloom = 0;
  let thunderBloom = 0;
  let wasStorm = false;
  // Nobody replants the same slot twice in two minutes. Keeps a misjudged pair of options from trading places.
  const REPLANT_REST = 120;
  const replantedAt = new Map<number, number>();
  const stormShare = (): number => {
    if (!thunderEnabled(state) || state.stormShare <= 0) return 0;
    if (state.stats.stormsThisJar > 0 && thunderBloom > 0) return stormBloom / thunderBloom;
    return profile.stormDelay < Infinity || hasFlag(state, 'stormBell') ? STORM_SHARE_GUESS : 0;
  };
  // What bolts and rods have paid, out of the same. Before the first Storm it is a guess, like the Storm's share.
  const boltShare = (): number => {
    if (!thunderEnabled(state) || state.stormShare <= 0) return 0;
    if (state.stats.stormsThisJar > 0 && thunderBloom > 0) return (state.earned.bolts + state.earned.rods) / thunderBloom;
    return stormShare() > 0 ? BOLT_SHARE_GUESS * (profile.bolts + (1 - profile.bolts) * BALANCE.storm.rodBase) : 0;
  };

  // Heat: where the pumps stand, and whether this player is working a snowpack.
  let plan: HeatPlan | null = null;
  let snowRounds = false;
  let heatPhase: 'pack' | 'thaw' = 'pack';
  let heatWait = 0;
  const setPumps = (want: readonly number[]): void => {
    for (let guard = 0; guard < 24; guard++) {
      let moved = false;
      // Steps that come back go first: they free a pump for the ones that go out.
      for (const freeing of [true, false]) {
        PUMP_PAIRS.forEach((_, pair) => {
          const at = state.pumped[pair] ?? 0;
          const to = want[pair] ?? 0;
          if (at === to) return;
          const down = to > at;
          if (Math.abs(at + (down ? 1 : -1)) < Math.abs(at) !== freeing) return;
          if (pumpHeat(state, pair, down)) moved = true;
        });
      }
      if (!moved) break;
    }
  };

  for (let second = 0; second < opts.maxSeconds; second++) {
    if (heatOn(state)) {
      if (!plan || second % 10 === 0) {
        const scratch = structuredClone(state);
        plan = heatPlan(scratch, profile);
        const warm = heatValue(scratch, profile, { warm: plan.warm, cold: null, thaw: null });
        snowRounds = plan.cold !== null && heatValue(scratch, profile, plan) > warm * 1.02;
      }
      if (!snowRounds || !plan.cold || !plan.thaw) setPumps(plan.warm);
      else {
        const peaks = snowTiles(state);
        if (heatPhase === 'pack') {
          setPumps(plan.cold);
          const full = peaks.every((peak) => (state.slots[peak.index]?.dry ?? 0) >= 0.999 || packTrend(state, peak.rules) <= 0);
          heatWait = full ? heatWait + 1 : 0;
          // Someone who aims the rain keeps a full snowpack for the next Storm: the melt and the Storm multiply.
          const forStorm = profile.aims && thunderEnabled(state) && state.stormShare > 0;
          if (full && (forStorm ? state.storm !== null : heatWait > profile.stormDelay)) {
            heatPhase = 'thaw';
            heatWait = 0;
          }
        } else {
          setPumps(plan.thaw);
          const bare = peaks.every((peak) => (state.slots[peak.index]?.dry ?? 0) <= 0.001);
          heatWait = bare ? heatWait + 1 : 0;
          if (bare && heatWait > profile.stormDelay) {
            heatPhase = 'pack';
            heatWait = 0;
          }
        }
      }
    }
    // Attention.
    const storming = state.storm !== null;
    if (storming && profile.aims) stormFocus(state, state.storm?.mult ?? 1);
    else if (second % 5 === 0 || wasStorm !== storming) {
      setFocus(state, profile.aims ? settle(structuredClone(state), profile).focus : null);
    }
    wasStorm = storming;
    if (state.deskEvent && state.deskEvent.expiresIn < BALANCE.deskEvents.catchWindow - 2) {
      if (random(state) < profile.deskEvents) catchDeskEvent(state);
      else state.deskEvent.expiresIn = 0;
    }
    if (isRipe(state)) {
      ripeFor += 1;
      if (ripeFor >= profile.stormDelay) {
        releaseStorm(state);
        ripeFor = 0;
      }
    } else ripeFor = 0;

    let earned = 0;
    for (let i = 0; i < stepsPerSecond; i++) {
      state.gust = Math.max(state.gust, profile.gust);
      const before = state.bloomThisJar;
      const storm = state.storm;
      if (storm) {
        for (const bolt of [...storm.bolts]) {
          if (bolt.ttl < BALANCE.storm.boltLifetime * 0.5 && bolt.ttl >= BALANCE.storm.boltLifetime * 0.5 - SIM_DT) {
            if (random(state) < profile.bolts) catchBolt(state, bolt.id);
          }
        }
      }
      const inStorm = state.storm !== null;
      const beforeStep = state.bloomThisJar;
      step(state);
      if (thunderEnabled(state)) {
        thunderBloom += state.bloomThisJar - before;
        if (inStorm) stormBloom += state.bloomThisJar - beforeStep;
      }
      earned += state.bloomThisJar - before;
    }
    liveIncome += (earned - liveIncome) * 0.2;

    // Shopping: keep buying while the chosen option is affordable.
    for (let guard = 0; guard < 20 && !opts.noShopping; guard++) {
      if (!target || second % 10 === 0) {
        const resting = new Set([...replantedAt].filter(([, at]) => second - at < REPLANT_REST).map(([slot]) => slot));
        target = choose(state, profile, liveIncome, stormShare(), resting, boltShare());
      }
      if (!target || state.bloom < target.cost) break;
      // Nobody digs up two tiles for a first Peak and Hot Spring in the middle of a Storm.
      if (target.heat && target.replants && state.storm) break;
      target.apply(state);
      if (target.replantSlot !== undefined) replantedAt.set(target.replantSlot, second);
      purchases.push(`${(second / 60).toFixed(1)}m ${target.label}`);
      plan = null;
      // Anyone who plants a Village turns its wind notch down. Keep the pattern and the fog set as a person would.
      if (patternUnlocked(state) || fogEnabled(state)) {
        const tuned = structuredClone(state);
        tuneOutlook(tuned, profile, stormShare(), 1);
        state.pattern = tuned.pattern;
        state.fogShare = tuned.fogShare;
      }
      target = null;
    }

    // Milestones.
    const t = second + 1;
    if (state.bloomAllTime > 0) mark('first Bloom', t);
    if (GADGET_IDS.some((id) => state.gadgets[id] > 0)) mark('first gadget', t);
    if (state.gadgets.sunLens && state.gadgets.dewCoil && state.gadgets.rainChime && state.gadgets.dripChannel) {
      mark('all four stage gadgets', t);
    }
    if (state.gadgets.deskFan > 0) mark('first Desk Fan', t);
    if (state.upgrades.includes('stormGlass')) mark('thunderheads', t);
    if (state.stats.stormsThisJar > 0) mark('first Storm', t);
    if (fogEnabled(state)) mark('fog', t);
    if (state.gadgets.heatPump > 0) mark('first Heat Pump', t);
    if (state.earned.thaw > 0) mark('first Thaw', t);
    if (state.slots.filter((slot) => slot.unlocked).length >= 4) mark('fourth slot', t);
    if (state.slots.every((slot) => slot.unlocked)) mark('fifth slot', t);
    if (state.bloomThisJar >= 100_000) mark('100K Bloom', t);
    if (canSeal(state)) mark('seal available', t);
    if (t % 15 === 0) fine.push({ seconds: t, bloomThisJar: state.bloomThisJar });
    if (t % 60 === 0 && CURVE_MINUTES.has(t / 60)) {
      const settled = settle(structuredClone(state), profile).income;
      curve.push({ minute: t / 60, income: settled, bloomThisJar: state.bloomThisJar });
    }
    seconds = t;

    if (opts.stopAtSeal && canSeal(state)) break;
    if (opts.sealWhenNextCorkTakes !== undefined && canSeal(state)) {
      // Income is still climbing, so the real wait is shorter than today's rate suggests.
      const eta = (bloomForNextCork(state) - state.bloomThisJar) / Math.max(liveIncome * 1.5, 1e-9);
      if (eta > opts.sealWhenNextCorkTakes) break;
    }
  }
  return { marks, curve, fine, purchases, state, seconds, corks: corksOnSeal(state) };
}

const TILE_LETTERS: Record<TileId, string> = {
  dirt: '.',
  meadow: 'm',
  fern: 'f',
  village: 'v',
  dune: 'D',
  pond: 'P',
  mesa: 'A',
  cactus: 'C',
  mangrove: 'G',
  reef: 'R',
  lighthouse: 'L',
  tidepool: 'T',
  peak: 'K',
  hotSpring: 'H',
};

/** One line describing what the jar has in it. */
export function describeJar(state: GameState): string {
  const g = state.gadgets;
  const tiles = state.slots
    .map((slot, i) => (slot.unlocked ? `${TILE_LETTERS[slot.tile]}${slot.level}` : slotOpensIn(i, state.biome) ? '-' : '~'))
    .join(' ');
  return (
    `lens ${g.sunLens} coil ${g.dewCoil} chime ${g.rainChime} channel ${g.dripChannel} dropper ${g.dropper} ` +
    `fan ${g.deskFan} rod ${g.lightningRod} | water ${Math.round(totalWater(state.water))} | tiles ${tiles} | ` +
    `upgrades ${state.upgrades.length}/${UPGRADE_IDS.length} | storms ${state.stats.stormsThisJar}` +
    (fogEnabled(state) ? ` | fog ${Math.round(state.fogShare * 100)}%` : '')
  );
}

/** Which branch a player favours on the Workbench, or none for whatever is cheapest. */
export type Leaning = WorkbenchBranch | 'none';

/** A favoured branch's prices feel this much smaller. The Bench is cheap and useful to everyone, so it counts too. */
const LEANING_WEIGHT = 0.4;

/**
 * The node this player wants next: the cheapest on offer, with the favoured branch counted
 * as cheaper than it is. They save for it rather than buy something else, which is how a
 * person with a plan behaves. Null once everything is owned.
 */
function wantedNode(state: GameState, leaning: Leaning): WorkbenchId | null {
  let best: WorkbenchId | null = null;
  let bestScore = Infinity;
  for (const id of WORKBENCH_IDS) {
    const blocked = workbenchBlocked(state, id);
    if (blocked === 'owned' || blocked === 'locked') continue;
    const def = WORKBENCH[id];
    const score = def.cost * (def.branch === leaning || def.branch === 'bench' ? LEANING_WEIGHT : 1);
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/** Seals and spends Corks on what the player wants, for as long as they can afford it. */
export function sealAndSpend(state: GameState, leaning: Leaning = 'none', next: BiomeId = state.biome): WorkbenchId[] {
  sealJar(state, next);
  const bought: WorkbenchId[] = [];
  for (;;) {
    const id = wantedNode(state, leaning);
    if (id === null || !buyWorkbench(state, id)) break;
    bought.push(id);
  }
  return bought;
}

export interface CampaignJar {
  minutes: number;
  corks: number;
  bought: WorkbenchId[];
  sealAvailableAt: number | null;
  /** Hours of play so far when this jar was sealed. */
  hoursSoFar: number;
}

export interface Campaign {
  jars: CampaignJar[];
  hours: number;
  done: boolean;
  /** Hours of play when the last node of each branch was bought. Missing if it never was. */
  branchDone: Partial<Record<WorkbenchBranch, number>>;
  state: GameState;
}

/** Plays jar after jar until every Workbench node is owned or time runs out. */
export function playCampaign(profile: Profile, maxHours: number, leaning: Leaning = 'none'): Campaign {
  let state = createGame(12345);
  const jars: CampaignJar[] = [];
  const branchDone: Campaign['branchDone'] = {};
  let total = 0;
  const limit = maxHours * 3600;
  while (total < limit && state.workbench.length < WORKBENCH_IDS.length) {
    const run = playJar({ profile, maxSeconds: limit - total, sealWhenNextCorkTakes: 240, state });
    total += run.seconds;
    state = run.state;
    const available = run.marks.find((m) => m.label === 'seal available');
    const corks = run.corks;
    const bought = corks >= 1 ? sealAndSpend(state, leaning) : [];
    jars.push({
      minutes: run.seconds / 60,
      corks,
      bought,
      sealAvailableAt: available ? available.seconds / 60 : null,
      hoursSoFar: total / 3600,
    });
    for (const branch of WORKBENCH_BRANCHES) {
      if (branchDone[branch] === undefined && branchNodes(branch).every((id) => hasWorkbench(state, id))) {
        branchDone[branch] = total / 3600;
      }
    }
    if (corks < 1) break;
  }
  return { jars, hours: total / 3600, done: state.workbench.length >= WORKBENCH_IDS.length, branchDone, state };
}

export function formatMarks(marks: Mark[]): string {
  return marks.map((m) => `  ${m.label.padEnd(24)} ${(m.seconds / 60).toFixed(1).padStart(6)} min`).join('\n');
}
