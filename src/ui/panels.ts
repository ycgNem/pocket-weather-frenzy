import { BALANCE } from '../data/balance';
import { BIOMES, FIRST_BIOME, slotOpensIn } from '../data/biomes';
import { DESK_EVENTS } from '../data/deskEvents';
import { GADGETS } from '../data/gadgets';
import { BANDS, BANDS_TOP_DOWN, HEAT, HEAT_MAX, HEAT_MIN, PUMP_PAIRS, bandMult, stepName } from '../data/heat';
import {
  GADGET_IDS,
  STICKER_IDS,
  TILE_IDS,
  UPGRADE_IDS,
  WORKBENCH_BRANCHES,
  type BandId,
  type BiomeId,
  type FlowId,
  type GadgetId,
  type ReservoirId,
  type StickerId,
  type WorkbenchId,
} from '../data/ids';
import { STICKERS, STICKER_BLOOM, STICKER_SETS, type StickerTest } from '../data/stickers';
import {
  PERK_LEVELS,
  TILES,
  tileCapacity,
  tileFlowBonus,
  tileFogMult,
  tileNeighborBonus,
  tilePerkAt,
  tilePerks,
  tileRules,
  tileStormMult,
  tileThawMult,
  tileValue,
  tileWatered,
  type TileDef,
} from '../data/tiles';
import { UPGRADES } from '../data/upgrades';
import { GLOSSARY, KEYS } from '../data/tutorial';
import { BRANCH_NAMES, WORKBENCH } from '../data/workbench';
import type { Game, ScenePart } from '../game';
import { hasSticker, stickerProgress } from '../sim/stickers';
import { totalWater, waitFor } from '../sim/cycle';
import {
  bandStep,
  bloomFactors,
  comfortShare,
  slotComfortShare,
  dropperSize,
  flowFactors,
  focusShare,
  gustFloor,
  fogEnabled,
  fogLevel,
  fogTargetShare,
  hasWorkbench,
  hasWorkbenchEffect,
  heatOn,
  jarBonus,
  jarCapacity,
  ownWater,
  jarGrowth,
  lidGrade,
  packTrend,
  patternUnlocked,
  pumpsInUse,
  rawHeat,
  rodEfficiency,
  shelfBonus,
  slotRules,
  snowing,
  steadySnapshot,
  thawing,
} from '../sim/derive';
import {
  applyGadget,
  buyGadgets,
  buyUpgrade,
  canBuyMany,
  canPump,
  gadgetBulk,
  gadgetBlocked,
  gadgetCost,
  gadgetVisible,
  levelCost,
  levelTile,
  placeTile,
  previewChange,
  pumpHeat,
  setAutoBuy,
  setFogShare,
  setPatternNotch,
  setStormShare,
  slotUnlockCost,
  tileCost,
  tileVisible,
  unlockSlot,
  upgradeVisible,
  type Preview,
} from '../sim/economy';
import type { OfflineReport } from '../sim/offline';
import {
  applyWorkbenchStart,
  bloomForCorks,
  bloomForNextCork,
  branchNodes,
  buyWorkbench,
  corksOnSeal,
  nextBiome,
  openBiomes,
  workbenchBlocked,
  workbenchVisible,
  wouldShelve,
} from '../sim/prestige';
import { boltChances, isRipe, releaseStorm, ripeAmount, thunderEnabled } from '../sim/storm';
import type { GameState } from '../sim/types';
import { formatGain, formatNumber, formatPercent, formatTime, NUMBER_FORMATS, setNumberFormat } from '../util/format';
import { lidArt, picture, stickerArt, workbenchArt } from './art';
import { breakdownPage, statisticsPage } from './pages';
import { FLOW_NAMES, factorLine, tileShort } from './text';
import { h, meter, rowList, setShown, setText, setWidth, type Meter, type RowSpec } from './dom';

/** The DOM around the scene: headline numbers, the cycle read-out, and the shop tabs. */

export interface PanelActions {
  save(): void;
  exportText(): string;
  importText(text: string): boolean;
  reset(): void;
  /** Seals the jar and starts one of this kind, or of the same kind again when none is given. */
  seal(biome?: BiomeId): number;
  /** Starts the tour again from the first step. */
  restartTour(): void;
  /** Enters or leaves the browser's full screen. */
  toggleFullscreen(): void;
}

export interface Mounts {
  frame: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
  top: HTMLElement;
  bottom: HTMLElement;
}

export interface Panels {
  update(): void;
  showOffline(report: OfflineReport): void;
}

interface CycleRow {
  flow: FlowId;
  reservoir: ReservoirId;
  label: string;
  gadget: GadgetId | null;
}

const CYCLE_ROWS: CycleRow[] = [
  { flow: 'evaporate', reservoir: 'pool', label: 'Pool › Evaporate', gadget: 'sunLens' },
  { flow: 'condense', reservoir: 'vapor', label: 'Vapor › Condense', gadget: 'dewCoil' },
  { flow: 'rain', reservoir: 'cloud', label: 'Cloud › Rain', gadget: 'rainChime' },
  { flow: 'collect', reservoir: 'soil', label: 'Soil › Collect', gadget: 'dripChannel' },
  { flow: 'transpire', reservoir: 'canopy', label: 'Ferns › Breathe', gadget: null },
];

/** How far along a sticker is, in the units its test counts in. */
function stickerProgressText(test: StickerTest, now: number, needed: number): string {
  if (test.kind === 'lapUnder') return now > 0 ? `The lap takes ${formatTime(1 / now)} now.` : '';
  if (test.kind === 'fastSeal') return now > 0 ? `Quickest seal so far: ${formatTime(1 / now)}.` : 'No jar sealed yet.';
  if (test.kind === 'fogLevel') return `${formatPercent(now)} of ${formatPercent(needed)}`;
  if (test.kind === 'stat' && (test.stat === 'playTime' || test.stat === 'timeAway')) {
    return `${formatTime(now)} of ${formatTime(needed)}`;
  }
  return `${formatNumber(Math.floor(now))} of ${formatNumber(needed)}`;
}

/** What fog does for a tile, in the player's terms: Bloom gained per point of the jar's water lying as settled fog. */
function fogTrait(def: TileDef): string {
  return `Under fog: +${formatNumber(def.fogBonus ?? 0)}% Bloom for each 1% of the jar's water lying as settled fog.`;
}

/** What a tile does beyond turning rain into Bloom, at this level. One line per thing. `fog` once the jar has fog. */
function tileTraits(def: TileDef, level: number, fog = false): string[] {
  const lines: string[] = [];
  if (fog && def.fogBonus !== undefined) lines.push(fogTrait(def));
  if (def.dryShare !== undefined) {
    lines.push(
      `Dries out on ${formatPercent(def.dryShare)} of the rain or less. Fully dry, its rain in a Storm is worth ×${formatNumber(tileStormMult(def, 1))}.`,
    );
  }
  if (def.storeShare !== undefined) {
    lines.push(
      `Fills its store in ${formatTime(def.storeSeconds ?? 0)} of calm weather. In a Storm a full store is worth ` +
        `×${formatNumber(tileStormMult(def, 1))}, falling to ×1 over ${formatTime(def.burstSeconds ?? 0)}.`,
    );
  }
  if (def.runoff !== undefined) {
    lines.push(`Takes in ${formatPercent(def.runoff)} of the rain on closed ground beside it.`);
  }
  if (def.boltDraw !== undefined) lines.push(`Lightning strikes it ×${formatNumber(def.boltDraw)} as often as another tile.`);
  if (def.strikeReach !== undefined) lines.push(strikeReachLine(def.strikeReach));
  if (def.strikeFill) {
    lines.push(
      `A bolt fills it. Full, its rain in the Storm is worth ×${formatNumber(tileStormMult(def, 1))}, ebbing to ` +
        `×${formatNumber(tileStormMult(def, def.strikeFloor ?? 0))} over ${formatTime(def.ebbSeconds ?? 0)}.`,
    );
  }
  if (def.thawBonus !== undefined) {
    lines.push(
      `Snow settles on it in ${formatTime(def.packSeconds ?? 0)} while it snows on ${stepName(HEAT.packAt)} ground. ` +
        `On ${stepName(HEAT.thawAt)} ground it melts over ${formatTime(def.meltSeconds ?? 0)}, and under a full snowpack its rain is worth ` +
        `×${formatNumber(tileThawMult(def, 1))}.`,
    );
  }
  if (def.warmth !== undefined) {
    lines.push(`Makes heat: the ground stands ${def.warmth} ${def.warmth === 1 ? 'step' : 'steps'} warmer.`);
  }
  if (def.capacity !== undefined) lines.push(`The jar holds +${formatPercent(tileCapacity(def, level))} more water.`);
  if (def.flowBonus !== undefined) lines.push(`${flowBonusNames(def)} +${formatPercent(tileFlowBonus(def, level))}.`);
  return lines;
}

/** What a bolt on a tile with this reach does for the tiles around it. */
function strikeReachLine(reach: number): string {
  return `A bolt that strikes it fills the Tidepools ${reach > 1 ? `up to ${reach} tiles away` : 'beside it'}.`;
}

/** "Evaporate" or "Evaporate and Condense": the flows a tile speeds up. */
function flowBonusNames(def: TileDef): string {
  return (def.flowBonus?.flows ?? []).map((flow) => FLOW_NAMES[flow]).join(' and ');
}

/** One line per perk the tile has yet to reach from this level: "At level 5, Stilts: Takes up to 18%..." */
function perksAhead(def: TileDef, level: number): string[] {
  return (def.perks ?? [])
    .map((perk, i) => ({ perk, at: PERK_LEVELS[i] ?? 0 }))
    .filter(({ at }) => at > level)
    .map(({ perk, at }) => `At level ${at}, ${perk.name}: ${perk.blurb}`);
}

/** "a Bronze lid (+5% Bloom)" for a jar worth this many Corks. */
function lidText(corks: number): string {
  const grade = BALANCE.shelf.grades[lidGrade(corks)];
  return grade ? `a ${grade.name} lid (+${formatPercent(grade.bonus)} Bloom)` : 'no lid';
}

/** What ground that cannot be opened in this kind of jar is called. */
function closedGroundName(state: GameState): string {
  return BIOMES[state.biome].closedGround?.name ?? 'Closed';
}

/** Whether the player has a choice of jar yet. Until then nothing needs to say which kind a jar is. */
function biomesShown(state: GameState): boolean {
  return state.biome !== FIRST_BIOME || openBiomes(state).length > 1 || state.shelf.some((jar) => jar.biome !== FIRST_BIOME);
}

/** Until a first jar has earned this much, the info box starts by saying it explains whatever is pointed at. */
const NEW_PLAYER_BLOOM = 1_000;

/** How many gadgets one click on the Gadgets tab buys. */
const BUY_AMOUNTS = [
  { label: '×1', amount: 1 },
  { label: '×10', amount: 10 },
  { label: 'Max', amount: Infinity },
] as const;

type TabId = 'gadgets' | 'land' | 'upgrades' | 'shelf';
const TAB_LABELS: Record<TabId, string> = { gadgets: 'Gadgets', land: 'Land', upgrades: 'Upgrades', shelf: 'Shelf' };

export function createPanels(mounts: Mounts, game: Game, actions: PanelActions): Panels {
  // A mouse click leaves focus on the button, and Space would then press it again instead of
  // blowing a Gust. Keyboard presses (detail 0) keep their focus.
  mounts.frame.addEventListener('click', (event) => {
    if (event.detail > 0 && event.target instanceof HTMLElement) event.target.closest('button')?.blur();
  });

  // ---------- Top bar: the headline ----------
  const bloomText = h('div', 'bloom');
  const rateText = h('div', 'bloom-rate');
  const stormBanner = h('div', 'storm-banner');
  // Desk events that are running sit across from the Storm banner, one to a line.
  const effectsLine = h('div', 'line effects-banner');
  mounts.top.append(bloomText, rateText, stormBanner, effectsLine);

  // ---------- Bottom bar: Gust and hints ----------
  const gustRow = h('div', 'gust-row');
  const gustLabel = h('span', 'gust-label', 'Gust');
  const gustMeter = meter('gust');
  const gustFloorMark = h('div', 'meter-mark');
  gustMeter.el.append(gustFloorMark);
  const gustValue = h('span', 'gust-value');
  // Holding this does what holding Space does, for anyone who would rather not sweep.
  const gustButton = h('button', 'btn small', 'Blow (Space)');
  gustButton.type = 'button';
  const hold = (held: boolean) => (): void => {
    game.gustHeld = held;
  };
  gustButton.addEventListener('pointerdown', hold(true));
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur'] as const) {
    gustButton.addEventListener(type, hold(false));
  }
  gustRow.append(gustLabel, gustMeter.el, gustValue, gustButton);
  const hint = h('div', 'hint');
  mounts.bottom.append(gustRow, hint);

  let toastText = '';
  let toastUntil = 0;
  game.toast = (text) => {
    toastText = text;
    toastUntil = performance.now() + 4000;
  };

  // ---------- Left panel ----------
  const lapTitle = h('div', 'section-title');
  const lapBar = h('div', 'lapbar');
  const lapSegments = new Map<FlowId, HTMLElement>();
  for (const row of CYCLE_ROWS) {
    const segment = h('div', `lapseg flow-${row.flow}`);
    lapSegments.set(row.flow, segment);
    lapBar.append(segment);
  }

  const cycleBox = h('div', 'cycle');
  cycleBox.dataset.tour = 'cycle';
  const cycleParts = new Map<FlowId, { el: HTMLButtonElement; meter: Meter; wait: HTMLElement; tag: HTMLElement }>();
  /** The stage the pointer or keyboard focus is on. Its rate breakdown shows in the info box. */
  let hoveredFlow: FlowId | null = null;
  for (const row of CYCLE_ROWS) {
    const el = h('button', `cycle-row flow-${row.flow}`);
    el.type = 'button';
    const point = (flow: FlowId | null) => (): void => {
      if (flow !== null || hoveredFlow === row.flow) hoveredFlow = flow;
    };
    el.addEventListener('pointerenter', point(row.flow));
    el.addEventListener('focus', point(row.flow));
    el.addEventListener('pointerleave', point(null));
    el.addEventListener('blur', point(null));
    const head = h('span', 'cycle-head');
    const label = h('span', 'cycle-label', row.label);
    const tag = h('span', 'cycle-tag', 'SLOWEST');
    const wait = h('span', 'cycle-wait');
    head.append(label, tag, wait);
    const bar = meter();
    el.append(head, bar.el);
    el.addEventListener('click', () => {
      if (!row.gadget) return;
      selectTab('gadgets');
      gadgetRows.flash(row.gadget);
    });
    cycleParts.set(row.flow, { el, meter: bar, wait, tag });
    cycleBox.append(el);
  }
  const waterLine = h('div', 'line');
  waterLine.dataset.tour = 'water';

  // The two held clouds share one compact layout: name and status, two meters side by side, a slider.
  const boxHead = (title: string, status: HTMLElement): HTMLElement => {
    const head = h('div', 'box-head');
    head.append(h('span', 'section-title', title), status);
    return head;
  };
  const pair = (a: Meter, aTip: string, b: Meter, bTip: string): HTMLElement => {
    const row = h('div', 'meter-pair');
    a.el.title = aTip;
    b.el.title = bTip;
    row.append(a.el, b.el);
    return row;
  };
  const sliderRow = (label: HTMLElement, slider: HTMLElement): HTMLElement => {
    const row = h('div', 'slider-row');
    row.append(label, slider);
    return row;
  };

  const stormBox = h('div', 'box');
  stormBox.dataset.tour = 'storm';
  const stormWater = meter('thunder');
  const stormCharge = meter('charge');
  const stormStatus = h('span', 'box-status');
  const shareLabel = h('label', 'line');
  shareLabel.title = 'Share of new cloud that goes to the thunderhead instead of raining.';
  const shareSlider = h('input', 'slider');
  shareSlider.type = 'range';
  shareSlider.min = '0';
  shareSlider.max = '100';
  shareSlider.step = '5';
  shareSlider.addEventListener('input', () => setStormShare(game.state, Number(shareSlider.value) / 100));
  const releaseButton = h('button', 'btn', 'Release Storm (S)');
  releaseButton.type = 'button';
  releaseButton.addEventListener('click', () => {
    if (!releaseStorm(game.state)) return;
    game.toast(`${game.state.storm?.sunshower ? 'Sunshower' : 'Storm'}! Catch the lightning.`);
  });
  stormBox.append(
    boxHead('Thunderhead', stormStatus),
    pair(stormWater, 'Water held, out of what a Storm needs', stormCharge, 'Charge'),
    sliderRow(shareLabel, shareSlider),
    releaseButton,
  );

  const fogBox = h('div', 'box');
  fogBox.dataset.tour = 'fog';
  fogBox.title =
    'Water kept as fog does not rain. Fern Groves and Villages earn more under it, the more the longer the air has been calm. A Storm tears it down.';
  const fogWater = meter('fog');
  const fogMark = h('div', 'meter-mark');
  fogWater.el.append(fogMark);
  const fogCalm = meter('charge');
  const fogStatus = h('span', 'box-status');
  const fogOutlook = h('div', 'line');
  const fogLabel = h('label', 'line');
  const fogSlider = h('input', 'slider');
  fogSlider.type = 'range';
  fogSlider.min = '0';
  fogSlider.max = String(Math.round(BALANCE.fog.maxShare * 100));
  fogSlider.step = '5';
  fogSlider.addEventListener('input', () => setFogShare(game.state, Number(fogSlider.value) / 100));
  fogBox.append(
    boxHead('Fog', fogStatus),
    pair(fogWater, 'Water lying as fog, out of the most the jar may keep there', fogCalm, 'How settled the air is'),
    sliderRow(fogLabel, fogSlider),
    fogOutlook,
  );

  const heatBox = h('div', 'box');
  heatBox.dataset.tour = 'heat';
  heatBox.title =
    'Heat is moved, never made. A Heat Pump carries one step of it between two bands that touch, and can be sent back at any time.';
  const heatStatus = h('span', 'box-status');
  const heatBody = h('div', 'heat');
  const heatRows = new Map<BandId, { step: HTMLElement; effect: HTMLElement }>();
  const heatButtons: { pair: number; down: boolean; button: HTMLButtonElement }[] = [];
  for (const band of BANDS_TOP_DOWN) {
    const row = h('div', 'heat-row');
    row.title = BANDS[band].wants;
    const step = h('span', 'heat-step');
    const effect = h('span', 'heat-effect');
    row.append(h('span', 'heat-name', BANDS[band].name), step, effect);
    heatBody.append(row);
    heatRows.set(band, { step, effect });
    // The pump that works between this band and the one under it.
    const pair = PUMP_PAIRS.findIndex(([, upper]) => upper === band);
    if (pair < 0) continue;
    const moves = h('div', 'heat-moves');
    for (const down of [false, true]) {
      const button = h('button', 'btn small');
      button.type = 'button';
      button.addEventListener('click', () => {
        if (pumpHeat(game.state, pair, down)) game.sound('sfx.buy');
      });
      moves.append(button);
      heatButtons.push({ pair, down, button });
    }
    heatBody.append(moves);
  }
  const heatOutlook = h('div', 'line');
  heatBox.append(boxHead('Climate', heatStatus), heatBody, heatOutlook);
  /** What each move would do to the settled income. Worked out a few times a second, not every frame. */
  let heatGains: string[] = [];
  let heatKey = '';
  let heatAge = 0;

  const jarBox = h('div', 'box');
  const jarLine = h('div', 'line');
  const corkMeter = meter('cork');
  const corkLine = h('div', 'line');
  jarBox.append(jarLine, corkMeter.el, corkLine);

  const footer = h('div', 'footer');
  const footerButton = (label: string, onClick: () => void): HTMLButtonElement => {
    const button = h('button', 'btn small', label);
    button.type = 'button';
    button.addEventListener('click', onClick);
    footer.append(button);
    return button;
  };
  const helpButton = footerButton('Help', () => showHelp());
  helpButton.classList.add('primary');
  const screenButton = footerButton('Full screen', () => actions.toggleFullscreen());
  const showScreenState = (): void => setText(screenButton, document.fullscreenElement ? 'Exit full screen' : 'Full screen');
  document.addEventListener('fullscreenchange', showScreenState);
  footerButton('Save', () => {
    actions.save();
    game.toast('Saved.');
  });
  footerButton('Export', () => showExport());
  footerButton('Import', () => showImport());
  footerButton('Settings', () => showSettings());
  footerButton('Stickers', () => showStickers());
  footerButton('Numbers', () => showNumbers('statistics'));
  footerButton('Reset', () =>
    showModal('Start over?', ['This erases the whole save: every jar, Cork and Workbench node.'], [
      { label: 'Erase everything', onClick: () => actions.reset() },
      { label: 'Keep playing', primary: true, onClick: () => undefined },
    ]),
  );

  mounts.left.append(lapTitle, lapBar, cycleBox, waterLine, stormBox, fogBox, heatBox, jarBox, footer);

  // ---------- Right panel ----------
  const tabBar = h('div', 'tabs');
  const tabButtons = new Map<TabId, HTMLButtonElement>();
  const tabBodies = new Map<TabId, HTMLElement>();
  let activeTab: TabId = 'gadgets';

  function selectTab(tab: TabId): void {
    activeTab = tab;
    for (const [id, button] of tabButtons) button.classList.toggle('is-active', id === tab);
    for (const [id, body] of tabBodies) setShown(body, id === tab);
  }

  for (const tab of Object.keys(TAB_LABELS) as TabId[]) {
    const button = h('button', 'tab', TAB_LABELS[tab]);
    button.type = 'button';
    button.dataset.tour = `tab-${tab}`;
    button.addEventListener('click', () => selectTab(tab));
    tabButtons.set(tab, button);
    tabBar.append(button);
    tabBodies.set(tab, h('div', 'tab-body'));
  }

  const denied = (): void => game.sound('sfx.denied');
  const gadgetRows = rowList(denied);
  // Both controls come from the Workbench and stay hidden until their node is owned.
  let buyAmount: number = 1;
  const amountPicker = h('div', 'slot-picker');
  const amountButtons: HTMLButtonElement[] = [];
  for (const option of BUY_AMOUNTS) {
    const button = h('button', 'slot-btn', option.label);
    button.type = 'button';
    button.title = option.amount === 1 ? 'Buy one at a time' : option.amount === 10 ? 'Buy ten at a time' : 'Buy as many as you can afford';
    button.addEventListener('click', () => {
      buyAmount = option.amount;
    });
    amountButtons.push(button);
    amountPicker.append(button);
  }
  const autoButton = h('button', 'btn small');
  autoButton.type = 'button';
  autoButton.title = 'Standing Order buys stage gadgets that cost a small share of your Bloom.';
  autoButton.addEventListener('click', () => {
    setAutoBuy(game.state, !game.state.autoBuy);
    game.sound('sfx.buy');
  });
  const landPicker = h('div', 'slot-picker');
  const slotButtons: HTMLButtonElement[] = [];
  for (let i = 0; i < BALANCE.slots.count; i++) {
    const button = h('button', 'slot-btn');
    button.type = 'button';
    button.addEventListener('click', () => {
      game.selectedSlot = i;
    });
    slotButtons.push(button);
    landPicker.append(button);
  }
  const landDetail = h('div', 'detail');
  const landRows = rowList(denied);
  const windTitle = h('div', 'section-title', 'Wind pattern');
  const windPicker = h('div', 'slot-picker');
  const windButtons: HTMLButtonElement[] = [];
  for (let i = 0; i < BALANCE.slots.count; i++) {
    const button = h('button', 'slot-btn');
    button.type = 'button';
    button.addEventListener('click', () => {
      const { minNotch, maxNotch } = BALANCE.wind;
      const current = game.state.pattern[i] ?? minNotch;
      const next = current >= maxNotch ? minNotch : current + 1;
      setPatternNotch(game.state, i, next);
    });
    windButtons.push(button);
    windPicker.append(button);
  }
  const windHelp = h('div', 'line dim', 'Click a slot to change how much rain it gets when you are not aiming.');
  const upgradeRows = rowList(denied);
  const upgradeCount = h('div', 'line dim');
  const shelfHead = h('div', 'line');
  const benchButton = h('button', 'btn', 'See the Shelf and the whole Workbench');
  benchButton.type = 'button';
  benchButton.addEventListener('click', () => showWorkbench());
  const shelfRows = rowList(denied);
  const benchList = h('div', 'line dim');
  const shelfList = h('div', 'line dim');

  tabBodies.get('gadgets')?.append(amountPicker, autoButton, gadgetRows.el);
  const landHelp = h('div', 'line dim', 'Pick a slot to open, plant or level it. × is locked ground.');
  tabBodies.get('land')?.append(landPicker, landHelp, landDetail, landRows.el, windTitle, windPicker, windHelp);
  tabBodies.get('upgrades')?.append(upgradeRows.el, upgradeCount);
  tabBodies.get('shelf')?.append(shelfHead, benchButton, shelfRows.el, benchList, shelfList);

  const info = h('div', 'info');
  info.dataset.tour = 'info';
  mounts.right.append(tabBar, ...tabBodies.values(), info);
  selectTab('gadgets');

  // ---------- Modal ----------
  const overlay = h('div', 'overlay');
  const dialog = h('div', 'dialog');
  overlay.append(dialog);
  mounts.frame.append(overlay);
  setShown(overlay, false);

  interface ModalButton {
    label: string;
    primary?: boolean;
    /** Return false to keep the dialog open. */
    onClick(): boolean | void;
  }

  /** `wide` for pages of figures, `sheet` for the sticker sheet, `tree` for the Workbench, `help` for Help. */
  type DialogSize = 'normal' | 'wide' | 'sheet' | 'tree' | 'help';

  function showModal(
    title: string,
    lines: string[],
    buttons: ModalButton[],
    extra?: HTMLElement,
    size: DialogSize = 'normal',
  ): void {
    for (const each of ['wide', 'sheet', 'tree', 'help'] as const) dialog.classList.toggle(`is-${each}`, size === each);
    const row = h('div', 'dialog-buttons');
    for (const spec of buttons) {
      const button = h('button', spec.primary ? 'btn primary' : 'btn', spec.label);
      button.type = 'button';
      button.addEventListener('click', () => {
        if (spec.onClick() !== false) closeModal();
      });
      row.append(button);
    }
    dialog.replaceChildren(h('div', 'dialog-title', title), ...lines.map((line) => h('p', 'dialog-line', line)));
    if (extra) dialog.append(extra);
    dialog.append(row);
    setShown(overlay, true);
    game.dialogOpen = true;
  }

  function closeModal(): void {
    setShown(overlay, false);
    game.dialogOpen = false;
  }

  function showExport(): void {
    const area = h('textarea', 'save-text');
    area.readOnly = true;
    area.value = actions.exportText();
    showModal('Export save', ['Copy this text somewhere safe.'], [
      {
        label: 'Copy',
        onClick: () => {
          area.select();
          void navigator.clipboard?.writeText(area.value);
          game.toast('Save copied.');
        },
      },
      { label: 'Close', primary: true, onClick: () => undefined },
    ], area);
  }

  function showImport(): void {
    const area = h('textarea', 'save-text');
    area.placeholder = 'Paste a save here';
    showModal('Import save', ['This replaces the current game.'], [
      {
        label: 'Load it',
        onClick: () => {
          if (actions.importText(area.value)) {
            game.toast('Save loaded.');
            return true;
          }
          game.toast('That text is not a save.');
          return false;
        },
      },
      { label: 'Cancel', primary: true, onClick: () => undefined },
    ], area);
  }

  /** The statistics page and the production breakdown, one dialog with a tab for each. Built afresh each time one is picked. */
  function showNumbers(first: 'statistics' | 'breakdown'): void {
    const pages = {
      statistics: { label: 'Statistics', build: () => statisticsPage(game) },
      breakdown: { label: 'Where Bloom comes from', build: () => breakdownPage(game) },
    } as const;
    const box = h('div', 'numbers');
    const tabs = h('div', 'tabs');
    const holder = h('div', 'page-holder');
    const buttons = new Map<keyof typeof pages, HTMLButtonElement>();
    const pick = (which: keyof typeof pages): void => {
      for (const [key, button] of buttons) button.classList.toggle('is-active', key === which);
      holder.replaceChildren(pages[which].build());
    };
    for (const key of ['statistics', 'breakdown'] as const) {
      const button = h('button', 'tab', pages[key].label);
      button.type = 'button';
      button.addEventListener('click', () => pick(key));
      buttons.set(key, button);
      tabs.append(button);
    }
    box.append(tabs, holder);
    pick(first);
    showModal('Numbers', [], [{ label: 'Close', primary: true, onClick: () => undefined }], box, 'wide');
  }

  /**
   * The sticker sheet: every sticker in its place, built from the table. One that is stuck shows
   * its picture, one still to earn shows its outline, and a hidden one shows nothing until it is
   * stuck. The line under each is its set's colour. Click one to read it.
   */
  function showStickers(): void {
    const { state, report } = game;
    const reading = { income: report.income.total, lapTime: report.lap.lapTime };
    const box = h('div', 'sticker-sheet');
    const grid = h('div', 'sticker-grid');
    const detail = h('div', 'sticker-detail');
    const detailArt = h('div', 'sticker-big');
    const detailText = h('div', 'line', 'Click a sticker to see what it wants.');
    detail.append(detailArt, detailText);
    const cells = new Map<StickerId, HTMLButtonElement>();
    const show = (id: StickerId): void => {
      const def = STICKERS[id];
      const stuck = hasSticker(state, id);
      for (const [other, cell] of cells) cell.classList.toggle('is-picked', other === id);
      detailArt.replaceChildren();
      if (!stuck && def.hidden) {
        setText(detailText, `???\nA hidden sticker. It turns up when the jar is played an odd way.`);
        return;
      }
      detailArt.append(picture(stickerArt(id), stuck ? 'sticker-art' : 'sticker-art is-outline'));
      const [now, needed] = stickerProgress(state, def.test, reading);
      const progress = stuck ? 'Stuck. +1% Bloom.' : stickerProgressText(def.test, now, needed);
      setText(detailText, `${def.name} (${STICKER_SETS[def.set].name})\n${def.how}\n${progress}`);
    };
    for (const id of STICKER_IDS) {
      const def = STICKERS[id];
      const stuck = hasSticker(state, id);
      const secret = !stuck && def.hidden === true;
      const cell = h('button', stuck ? 'sticker is-stuck' : 'sticker', stuck ? def.name.charAt(0) : secret ? '?' : '');
      cell.type = 'button';
      cell.title = secret ? 'A hidden sticker' : def.name;
      cell.style.setProperty('--set', STICKER_SETS[def.set].color);
      if (!secret) {
        cell.append(picture(stickerArt(id), stuck ? 'sticker-art' : 'sticker-art is-outline', () => cell.classList.add('has-art')));
      }
      cell.addEventListener('click', () => show(id));
      cells.set(id, cell);
      grid.append(cell);
    }
    box.append(grid, detail);
    const count = state.stickers.length;
    showModal(
      'Stickers',
      [`${count} of ${STICKER_IDS.length} stuck. Each adds 1% Bloom, for good: ×${(1 + STICKER_BLOOM * count).toFixed(2)} now.`],
      [{ label: 'Close', primary: true, onClick: () => undefined }],
      box,
      'sheet',
    );
  }

  /**
   * The Shelf's jars under their lids, and the whole Workbench laid out branch by branch. Built from
   * the tables: a node is a picture in its branch's row, in the order the branch is bought. Click
   * one to read it, and to build it if it can be built.
   */
  function showWorkbench(first?: WorkbenchId): void {
    const box = h('div', 'bench');
    const jars = h('div', 'shelf-strip');
    const shelfLine = h('div', 'line dim');
    const tree = h('div', 'bench-tree');
    const detail = h('div', 'bench-detail');
    const detailText = h('div', 'line');
    const build = h('button', 'btn primary');
    build.type = 'button';
    detail.append(detailText, build);
    let picked: WorkbenchId | undefined = first;

    const draw = (): void => {
      const { state } = game;
      jars.replaceChildren(
        ...state.shelf.map((jar) => {
          const grade = lidGrade(jar.corks);
          const cell = h('div', 'shelf-jar');
          cell.title =
            (biomesShown(state) ? `${BIOMES[jar.biome].name}, ` : '') +
            `${BALANCE.shelf.grades[grade]?.name ?? 'No'} lid: ${jar.corks} Corks, ${formatNumber(jar.bloom)} Bloom`;
          cell.append(picture(lidArt(grade), 'shelf-jar-art'));
          return cell;
        }),
      );
      setText(
        shelfLine,
        `Corks: ${state.corks} · Shelf: ${state.shelf.length} of ${BALANCE.shelf.size} jars, +${formatPercent(shelfBonus(state))} Bloom`,
      );
      tree.replaceChildren();
      for (const branch of WORKBENCH_BRANCHES) {
        const nodes = branchNodes(branch);
        // Bench nodes can be built in any order. The other branches are chains.
        const row = h('div', branch === 'bench' ? 'bench-row' : 'bench-row is-chain');
        const owned = nodes.filter((id) => hasWorkbench(state, id)).length;
        row.append(h('div', 'bench-name', `${BRANCH_NAMES[branch]}\n${owned}/${nodes.length}`));
        for (const id of nodes) {
          const blocked = workbenchBlocked(state, id);
          const stage = blocked === 'owned' ? 'is-owned' : blocked === null ? 'is-open' : blocked === 'cost' ? 'is-next' : 'is-locked';
          const node = h('button', `bench-node ${stage}${id === picked ? ' is-picked' : ''}`, WORKBENCH[id].name.charAt(0));
          node.type = 'button';
          node.title = WORKBENCH[id].name;
          node.append(picture(workbenchArt(id), 'bench-art', () => node.classList.add('has-art')));
          node.addEventListener('click', () => {
            picked = id;
            draw();
          });
          row.append(node);
        }
        tree.append(row);
      }
      if (picked === undefined) {
        setText(detailText, 'Click a node to see what it does.\nA lit node is built. A bright frame means it can be built now.');
        setShown(build, false);
        return;
      }
      const id = picked;
      const def = WORKBENCH[id];
      const blocked = workbenchBlocked(state, id);
      const cost = `${def.cost} ${def.cost === 1 ? 'Cork' : 'Corks'}`;
      const standing =
        blocked === 'owned'
          ? 'Built. Kept through every jar.'
          : blocked === 'locked'
            ? `${cost}. Build the nodes before it in ${BRANCH_NAMES[def.branch]} first.`
            : blocked === 'cost'
              ? `${cost}. You have ${state.corks}.`
              : `${cost}. Kept through every jar.`;
      const change =
        blocked === 'owned'
          ? []
          : previewLines((copy) => {
              // Even a node that cannot be built yet shows what it would do, start of the jar included.
              if (!copy.workbench.includes(id)) copy.workbench.push(id);
              applyWorkbenchStart(copy);
            });
      setText(detailText, [`${def.name} (${BRANCH_NAMES[def.branch]})`, def.blurb, standing, ...change].join('\n'));
      setShown(build, blocked === null);
      setText(build, `Build for ${cost}`);
    };
    build.addEventListener('click', () => {
      if (picked !== undefined && buyWorkbench(game.state, picked)) {
        bought(`${WORKBENCH[picked].name} built.`);
        draw();
      }
    });
    box.append(jars, shelfLine, tree, detail);
    draw();
    showModal('The Shelf and the Workbench', [], [{ label: 'Close', primary: true, onClick: () => undefined }], box, 'tree');
  }

  function showHelp(): void {
    const box = h('div', 'help');
    const words = h('div', 'glossary');
    for (const { term, meaning } of GLOSSARY) {
      const entry = h('div', 'glossary-entry');
      entry.append(h('span', 'section-title', term), h('span', 'line', ` ${meaning}`));
      words.append(entry);
    }
    box.append(
      h('div', 'line', 'Point at anything, a row, a stage or a part of the jar, and the box at the bottom right says what it is.'),
      words,
      h('div', 'section-title', 'Keys'),
      h('div', 'line', KEYS.join(' · ')),
    );
    showModal(
      'Help',
      [],
      [
        { label: 'Replay the tour', onClick: () => actions.restartTour() },
        { label: 'Close', primary: true, onClick: () => undefined },
      ],
      box,
      'help',
    );
  }

  function showSettings(): void {
    const { settings } = game;
    const box = h('div', 'settings');
    const volumeLabel = h('div', 'line');
    const volume = h('input', 'slider');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '100';
    volume.step = '5';
    volume.value = String(Math.round(settings.volume * 100));
    const motion = h('button', 'btn');
    motion.type = 'button';
    const music = h('button', 'btn');
    music.type = 'button';
    const numbers = h('button', 'btn');
    numbers.type = 'button';
    const refresh = (): void => {
      setText(volumeLabel, `Volume: ${formatPercent(settings.volume)}`);
      setText(music, `Music: ${settings.music ? 'on' : 'off'}`);
      setText(motion, `Shake and flashes: ${settings.reducedMotion ? 'off' : 'on'}`);
      setText(numbers, `Big numbers: ${formatNumber(1_500_000)} (${settings.numberFormat})`);
    };
    volume.addEventListener('input', () => {
      settings.volume = Number(volume.value) / 100;
      refresh();
    });
    // A sample at the new level once the slider is let go.
    volume.addEventListener('change', () => game.sound('sfx.buy'));
    motion.addEventListener('click', () => {
      settings.reducedMotion = !settings.reducedMotion;
      settings.motionChosen = true;
      refresh();
    });
    music.addEventListener('click', () => {
      settings.music = !settings.music;
      refresh();
    });
    numbers.addEventListener('click', () => {
      const next = (NUMBER_FORMATS.indexOf(settings.numberFormat) + 1) % NUMBER_FORMATS.length;
      settings.numberFormat = NUMBER_FORMATS[next] ?? 'short';
      setNumberFormat(settings.numberFormat);
      refresh();
    });
    refresh();
    box.append(volumeLabel, volume, music, motion, numbers);
    showModal('Settings', [], [{ label: 'Done', primary: true, onClick: () => actions.save() }], box);
  }

  /** What sealing now would do for the Shelf, in a sentence. */
  function shelfOutcome(state: GameState, corks: number): string {
    const kept = wouldShelve(state, { bloom: state.bloomThisJar, corks, seconds: state.jarTime, biome: state.biome });
    if (!kept) return 'The Shelf is full of better jars, so this one would not be kept.';
    const full = state.shelf.length >= BALANCE.shelf.size;
    return `This jar goes on the Shelf with ${lidText(corks)}${full ? ', in place of the worst one there' : ''}.`;
  }

  /** The next better lid and what it takes, or nothing at the best one. */
  function nextLid(corks: number): string[] {
    const next = BALANCE.shelf.grades[lidGrade(corks) + 1];
    return next ? [`A ${next.name} lid (+${formatPercent(next.bonus)}) takes a jar worth ${next.minCorks} Corks.`] : [];
  }

  function confirmSeal(): void {
    const corks = corksOnSeal(game.state);
    if (corks < 1) return;
    const sealed = h('div', 'seal-box');
    const jar = h('div', 'seal-jar');
    jar.append(picture(lidArt(lidGrade(corks)), 'seal-jar-art'));
    sealed.append(jar);
    // The next jar: one button per kind that is open, counting the jar being sealed.
    const open = openBiomes(game.state, true);
    let chosen: BiomeId = open.includes(game.state.biome) ? game.state.biome : FIRST_BIOME;
    const closed = nextBiome(game.state, true);
    if (open.length > 1) {
      const row = h('div', 'biome-row');
      const blurb = h('div', 'line biome-blurb');
      const buttons = open.map((id) => {
        const button = h('button', 'btn', BIOMES[id].name);
        button.type = 'button';
        button.addEventListener('click', () => {
          chosen = id;
          draw();
        });
        row.append(button);
        return { id, button };
      });
      const draw = (): void => {
        for (const { id, button } of buttons) button.classList.toggle('is-picked', id === chosen);
        setText(blurb, `Next jar, ${BIOMES[chosen].name}: ${BIOMES[chosen].blurb}`);
      };
      draw();
      sealed.append(h('div', 'section-title', 'The next jar'), row, blurb);
    }
    if (closed !== null) {
      const more = BIOMES[closed].jarsSealed - (game.state.stats.jarsSealed + 1);
      sealed.append(
        h('div', 'line dim', `A new kind of jar after ${more} more ${more === 1 ? 'seal' : 'seals'}.`),
      );
    }
    showModal(
      'Seal the Jar?',
      [
        `You earn ${corks} ${corks === 1 ? 'Cork' : 'Corks'}. ${shelfOutcome(game.state, corks)}`,
        ...nextLid(corks),
        'You start a new jar. Bloom, gadgets, tiles and upgrades start over. Corks, the Workbench and the Shelf stay.',
      ],
      [
        {
          label: `Seal it (+${corks})`,
          onClick: () => {
            const before = game.state.biome;
            const earned = actions.seal(chosen);
            if (earned > 0) {
              game.sound('sfx.seal');
              const now = game.state.biome;
              game.toast(
                `Jar sealed. +${earned} ${earned === 1 ? 'Cork' : 'Corks'}. ` +
                  (now !== before ? `A ${BIOMES[now].name} is on the desk.` : 'Spend them on the Shelf tab.'),
              );
              selectTab('shelf');
            }
          },
        },
        { label: 'Not yet', primary: true, onClick: () => undefined },
      ],
      sealed,
    );
  }

  // ---------- Per-tab row builders ----------

  /** "Lap 2m → 1m 40s" and "Bloom/s 10 → 12 (+20%)", leaving out whatever would not change. */
  function previewLines(apply: (copy: GameState) => void): string[] {
    const preview: Preview = previewChange(game.state, apply);
    const lines: string[] = [];
    // A change too small to show in the figures is left out, not printed as "0.7s → 0.7s".
    if (formatTime(preview.lapBefore) !== formatTime(preview.lapAfter)) {
      lines.push(`Lap ${formatTime(preview.lapBefore)} → ${formatTime(preview.lapAfter)}`);
    }
    if (Math.abs(preview.incomeAfter - preview.incomeBefore) > 1e-9 * Math.max(1, preview.incomeBefore)) {
      lines.push(
        `Bloom/s ${formatNumber(preview.incomeBefore)} → ${formatNumber(preview.incomeAfter)} (${formatGain(preview.incomeBefore, preview.incomeAfter)})`,
      );
    }
    return lines;
  }

  function bought(text: string, gadget?: GadgetId): void {
    game.toast(text);
    game.sound('sfx.buy');
    if (gadget) game.pulse(gadget);
  }

  function gadgetSpecs(): RowSpec[] {
    const { state } = game;
    const specs: RowSpec[] = [];
    for (const id of GADGET_IDS) {
      if (!gadgetVisible(state, id)) continue;
      const def = GADGETS[id];
      const blocked = gadgetBlocked(state, id);
      const cost = gadgetCost(state, id);
      // With Bulk Order a click buys several. When not even one is affordable the row shows the price of one.
      const amount = canBuyMany(state) ? buyAmount : 1;
      const bulk = amount > 1 && blocked === null ? gadgetBulk(state, id, amount) : { count: 1, cost };
      specs.push({
        key: id,
        title: def.name,
        right: `×${state.gadgets[id]}`,
        sub:
          blocked === 'max'
            ? 'Maxed'
            : blocked === 'full'
              ? 'Jar is full'
              : bulk.count > 1
                ? `${bulk.count} for ${formatNumber(bulk.cost)} Bloom`
                : `${formatNumber(cost)} Bloom · ${def.does}`,
        disabled: blocked !== null,
        onClick: () => {
          const count = buyGadgets(game.state, id, amount);
          if (count > 0) bought(count > 1 ? `${count} × ${def.name} added.` : `${def.name} added.`, id);
        },
        info: () => {
          const lines = [def.blurb];
          if (blocked === 'max') return lines;
          if (def.effect.kind === 'fan') {
            lines.push(`Gust never drops below ${formatPercent(Math.min(1, gustFloor(game.state) + BALANCE.gust.fanFloorPerLevel))}.`);
          }
          if (def.effect.kind === 'heatPump') {
            lines.push(
              `At work: ${pumpsInUse(game.state)} of ${game.state.gadgets.heatPump}. Buying one moves nothing by itself: set it to work in the Climate box.`,
            );
            return lines;
          }
          if (def.effect.kind === 'rod') {
            lines.push(`Now catches at ${formatPercent(rodEfficiency(game.state))} of a bolt's value.`);
            return lines;
          }
          if (def.effect.kind === 'water') {
            if (blocked === 'full') {
              lines.push('The jar is full. A bigger jar comes from the Workbench after sealing.');
              return lines;
            }
            lines.push(`+${formatNumber(dropperSize(game.state))} ml of water${bulk.count > 1 ? ' for the first' : ''}.`);
            const growth = jarGrowth(game.state, id);
            if (growth > 0) lines.push(`The jar holds ${formatNumber(growth)} ml more for each one.`);
          }
          lines.push(
            ...previewLines((copy) => {
              for (let n = 0; n < bulk.count; n++) applyGadget(copy, id);
            }),
          );
          return lines;
        },
      });
    }
    return specs;
  }

  function landSpecs(): RowSpec[] {
    const { state } = game;
    const index = game.selectedSlot;
    const slot = state.slots[index];
    if (!slot) return [];
    const specs: RowSpec[] = [];
    if (!slot.unlocked) {
      const cost = slotOpensIn(index, state.biome) ? slotUnlockCost(state) : null;
      if (cost !== null) {
        specs.push({
          key: 'unlock',
          title: 'Clear this slot',
          sub: `${formatNumber(cost)} Bloom`,
          disabled: state.bloom < cost,
          onClick: () => {
            if (unlockSlot(game.state, index)) bought('New slot cleared. Plant something on it.');
          },
          info: () => [
            'Opens this slot so you can plant a tile here. Rain that lands on a locked slot earns nothing.',
            ...previewLines((copy) => unlockSlot(copy, index)),
          ],
        });
      }
      return specs;
    }
    const cost = levelCost(state, index);
    const def = TILES[slot.tile];
    if (cost !== null && slot.tile !== 'dirt') {
      const arriving = tilePerkAt(def, slot.level + 1);
      specs.push({
        key: `level-${slot.tile}`,
        title: `Grow to level ${slot.level + 1}`,
        ...(arriving ? { right: arriving.name } : {}),
        sub: `${formatNumber(cost)} Bloom`,
        disabled: state.bloom < cost,
        onClick: () => {
          if (levelTile(game.state, index)) bought(`${def.name} grew to level ${game.state.slots[index]?.level ?? 1}.`);
        },
        info: () => {
          const lines: string[] = [];
          const next = slot.level + 1;
          const rules = tileRules(def, slot.level);
          const rulesNext = tileRules(def, next);
          if (arriving) lines.push(`New at level ${next}, ${arriving.name}: ${arriving.blurb}`);
          if (def.valuePerLevel > 0) {
            lines.push(`Bloom per ml ${formatNumber(tileValue(def, slot.level))} → ${formatNumber(tileValue(def, next))}`);
          }
          if (def.neighborBonus !== undefined) {
            lines.push(
              `Neighbours +${formatPercent(tileNeighborBonus(def, slot.level))} → +${formatPercent(tileNeighborBonus(def, next))}`,
            );
          }
          if (def.capacity !== undefined) {
            lines.push(`Jar holds +${formatPercent(tileCapacity(def, slot.level))} → +${formatPercent(tileCapacity(def, next))}`);
          }
          if (rulesNext.flowBonus !== undefined) {
            lines.push(
              `${flowBonusNames(rulesNext)} +${formatPercent(tileFlowBonus(rules, slot.level))} → +${formatPercent(tileFlowBonus(rulesNext, next))}`,
            );
          }
          lines.push(...previewLines((copy) => levelTile(copy, index)));
          // The perk after this one is the reason to keep going.
          lines.push(...perksAhead(def, next).slice(0, 1));
          return lines;
        },
      });
    }
    for (const id of TILE_IDS) {
      if (id === slot.tile || id === 'dirt' || !tileVisible(state, id)) continue;
      const tile = TILES[id];
      const price = tileCost(state, id);
      specs.push({
        key: `plant-${id}`,
        title: `Plant ${tile.name}`,
        sub: `${formatNumber(price)} Bloom`,
        disabled: state.bloom < price,
        onClick: () => {
          if (placeTile(game.state, index, id)) bought(`${tile.name} planted.`);
        },
        info: () => {
          const lines = [
            tile.blurb,
            `${formatNumber(tile.bloomPerMl)} Bloom per ml of rain` +
              (tile.comfortShare !== undefined ? `, on up to ${formatPercent(comfortShare(game.state, id))} of the rain.` : '.'),
          ];
          if (tile.neighborNeedsShare !== undefined) {
            lines.push(`Neighbours earn +${formatPercent(tileNeighborBonus(tile, 1))} while it gets ${formatPercent(tile.neighborNeedsShare)} of the rain.`);
          }
          lines.push(...tileTraits(tile, 1, fogEnabled(game.state)));
          const kept = hasWorkbenchEffect(game.state, 'keepLevels') ? Math.min(slot.level, tile.maxLevel) : 1;
          for (const { perk } of tilePerks(tile, kept)) lines.push(`${perk.name}: ${perk.blurb}`);
          lines.push(...perksAhead(tile, kept));
          if (def.capacity !== undefined) {
            const copy = structuredClone(game.state);
            copy.bloom = Infinity;
            const before = totalWater(copy.water);
            placeTile(copy, index, id);
            const spilled = before - totalWater(copy.water);
            if (spilled > 0.5) lines.push(`The jar gets smaller: ${formatNumber(spilled)} ml of water would spill.`);
          }
          if (slot.tile !== 'dirt') {
            lines.push(
              hasWorkbenchEffect(game.state, 'keepLevels')
                ? `Replaces the ${def.name} here. Cuttings keep its level.`
                : `Replaces the ${def.name} here and its levels.`,
            );
          }
          lines.push(...previewLines((copy) => placeTile(copy, index, id)));
          return lines;
        },
      });
    }
    return specs;
  }

  function upgradeSpecs(): RowSpec[] {
    const { state } = game;
    return UPGRADE_IDS.filter((id) => upgradeVisible(state, id))
      .sort((a, b) => UPGRADES[a].cost - UPGRADES[b].cost)
      .map((id) => {
        const def = UPGRADES[id];
        return {
          key: id,
          title: def.name,
          sub: `${formatNumber(def.cost)} Bloom`,
          disabled: state.bloom < def.cost,
          onClick: () => {
            if (buyUpgrade(game.state, id)) bought(`${def.name} bought.`);
          },
          info: () => {
            const lines = previewLines((copy) => buyUpgrade(copy, id));
            const dropNow = dropperSize(game.state);
            const dropThen = dropperSize({ ...game.state, upgrades: [...game.state.upgrades, id] });
            if (Math.abs(dropThen - dropNow) > 1e-9) {
              lines.push(`Each Dropper ${formatNumber(dropNow)} ml → ${formatNumber(dropThen)} ml`);
            }
            const holdsNow = jarCapacity(game.state);
            const holdsThen = jarCapacity({ ...game.state, upgrades: [...game.state.upgrades, id] });
            if (Math.abs(holdsThen - holdsNow) > 1e-9) {
              lines.push(`The jar holds ${formatNumber(holdsNow)} ml → ${formatNumber(holdsThen)} ml`);
            }
            // A relationship upgrade can be worth nothing yet. Say so, so the blurb reads as a reason, not a bug.
            if (lines.length === 0 && def.effect.kind !== 'flag') lines.push('Would change nothing in the settled jar as it is now.');
            return [def.blurb, ...lines];
          },
        };
      });
  }

  /** Why a stage runs at the speed it does, for the info box. */
  function flowLines(flow: FlowId): string[] {
    const { state, report } = game;
    const factors = flowFactors(state, flow);
    return [
      `${FLOW_NAMES[flow]}: water waits ${formatTime(waitFor(report.rates[flow]))} here.`,
      factors.length > 0
        ? `With nothing built it would wait ${formatTime(waitFor(BALANCE.baseRates[flow]))}. Sped up by:`
        : 'Nothing is speeding it up yet.',
      ...factors.map(factorLine),
    ];
  }

  function shelfSpecs(): RowSpec[] {
    const { state } = game;
    const corks = corksOnSeal(state);
    const specs: RowSpec[] = [
      {
        key: 'seal',
        title: 'Seal the Jar',
        sub: corks >= 1 ? `+${corks} ${corks === 1 ? 'Cork' : 'Corks'}` : `Needs ${formatNumber(BALANCE.seal.bloomPerCork)} Bloom this jar`,
        disabled: corks < 1,
        onClick: confirmSeal,
        info: () => [
          'Bank this jar for Corks and start a new one.',
          `Next Cork at ${formatNumber(bloomForNextCork(game.state))} Bloom earned in this jar.`,
          `Each Cork needs ${formatNumber(BALANCE.seal.growth)} times the Bloom of the one before, so waiting pays less and less.`,
          ...(corks >= 1 ? [shelfOutcome(game.state, corks), ...nextLid(corks)] : []),
        ],
      },
    ];
    if (!workbenchVisible(state)) return specs;
    // The tree is long, so only what can be built next is listed: every Bench node not yet owned,
    // and the next node of each branch. What is already built is summed up under the rows.
    for (const branch of WORKBENCH_BRANCHES) {
      const nodes = branchNodes(branch);
      const open = nodes.filter((id) => !hasWorkbench(state, id));
      const shown = branch === 'bench' ? open : open.slice(0, 1);
      for (const id of shown) {
        const def = WORKBENCH[id];
        const after: WorkbenchId | undefined = branch === 'bench' ? undefined : open[1];
        specs.push({
          key: `wb-${id}`,
          title: def.name,
          right: `${nodes.length - open.length}/${nodes.length}`,
          sub: `${def.cost} ${def.cost === 1 ? 'Cork' : 'Corks'} · ${BRANCH_NAMES[branch]}`,
          disabled: workbenchBlocked(state, id) !== null,
          onClick: () => {
            if (buyWorkbench(game.state, id)) bought(`${def.name} built.`);
          },
          info: () => [
            def.blurb,
            `Workbench, ${BRANCH_NAMES[branch]}: kept through every jar.`,
            ...previewLines((copy) => {
              copy.corks = Infinity;
              buyWorkbench(copy, id);
            }),
            ...(after ? [`After this: ${WORKBENCH[after].name}, ${WORKBENCH[after].cost} Corks.`] : []),
          ],
        });
      }
    }
    return specs;
  }

  /** What is built on the Workbench, one line per branch. */
  function builtLines(state: GameState): string[] {
    const lines: string[] = [];
    for (const branch of WORKBENCH_BRANCHES) {
      const owned = branchNodes(branch).filter((id) => hasWorkbench(state, id));
      if (owned.length > 0) lines.push(`${BRANCH_NAMES[branch]}: ${owned.map((id) => WORKBENCH[id].name).join(', ')}`);
    }
    return lines;
  }

  /** What the part of the jar under the pointer is, for the info box. */
  function pointingLines(part: ScenePart, snap: ReturnType<typeof steadySnapshot>): string[] {
    const { state } = game;
    const ml = (reservoir: ReservoirId): string => `${formatNumber(state.water[reservoir])} ml`;
    switch (part.kind) {
      case 'sky':
        return [
          'The sky. Vapor rising from the pool gathers into cloud (Condense), and cloud rains on the land (Rain).',
          `Vapor ${ml('vapor')} · cloud ${ml('cloud')}`,
          'Sweep the cursor through it to stir up a Gust.',
        ];
      case 'soil':
        return [`The soil. Rain soaks in and drains back into the pool (Collect).`, `Soil ${ml('soil')}`];
      case 'pool':
        return [`The pool. Light warms its water into vapor (Evaporate).`, `Pool ${ml('pool')}`];
      case 'thunderhead':
        return [
          'The thunderhead. It keeps a share of the new cloud and charges up.',
          isRipe(state) ? 'It is ripe: click it, or press S, to release a Storm.' : 'Once it is ripe, click it or press S for a Storm.',
        ];
      case 'deskEvent': {
        const pending = state.deskEvent;
        if (!pending) return [];
        const def = DESK_EVENTS[pending.id];
        return [`${def.name}: ${def.blurb}`, 'Click it before it goes, or press E.'];
      }
      case 'slot': {
        const slot = state.slots[part.slot];
        if (!slot) return [];
        if (!slot.unlocked) {
          return slotOpensIn(part.slot, state.biome)
            ? ['Locked ground. Rain falls here too, but earns nothing until you open it on the Land tab.']
            : [`${closedGroundName(state)}: it cannot be opened in this kind of jar. Rain here earns nothing.`];
        }
        const def = tileRules(TILES[slot.tile], slot.level);
        const income = snap.income.slots[part.slot];
        return [
          `${def.name}${slot.tile === 'dirt' ? '' : `, level ${slot.level}`}: ${def.blurb}`,
          `${formatNumber(tileValue(def, slot.level))} Bloom per ml of rain. Gets ${formatPercent(income?.weight ?? 0)} of the rain.`,
          'Click to keep the rain here, again to let it go. Plant and level land on the Land tab.',
        ];
      }
    }
  }

  // ---------- Hints ----------

  function currentHint(bottleneck: FlowId): string {
    const { state } = game;
    if (performance.now() < toastUntil) return toastText;
    if (state.storm) {
      // Ground that has dried out pays most with the rain on it, and L catches bolts without moving the cursor.
      const dry = state.slots.findIndex((slot) => slot.unlocked && TILES[slot.tile].dryShare !== undefined && slot.dry > 0.25);
      const tile = state.slots[dry];
      if (tile && state.focusSlot !== dry) {
        return `Aim the rain at the dry ${TILES[tile.tile].name}: it is in bloom. Press L to catch bolts without moving.`;
      }
      return 'Catch the lightning! Click the bolts, or press L.';
    }
    if (state.deskEvent) return `${DESK_EVENTS[state.deskEvent.id].sight} Click it, or press E.`;
    if (isRipe(state)) return 'The thunderhead is ripe. Click it, or press S.';
    if (state.bloomAllTime < 3) return 'Sweep the cursor through the sky to stir up a Gust. Rain follows the cursor.';
    if (state.bloomAllTime < 40 && state.gadgets.sunLens === 0) {
      return `Hover over a Meadow: ${formatPercent(focusShare(state))} of the rain lands where you aim.`;
    }
    const row = CYCLE_ROWS.find((r) => r.flow === bottleneck);
    if (row?.gadget) return `Water is waiting longest at ${FLOW_NAMES[bottleneck]}. A ${GADGETS[row.gadget].name} helps most.`;
    return `Water is waiting longest at ${FLOW_NAMES[bottleneck]}.`;
  }

  // ---------- Update ----------

  let smoothedIncome = 0;
  /** The save whose stickers have been announced, and how many of them. A load or import starts again quietly. */
  let stickersOf = game.state;
  let stickersSeen = game.state.stickers.length;

  function update(): void {
    const { state, report } = game;
    const total = totalWater(state.water);
    const snap = steadySnapshot(state);

    // Headline.
    smoothedIncome += (report.income.total - smoothedIncome) * 0.15;
    setText(bloomText, `${formatNumber(Math.floor(state.bloom))} Bloom`);
    setText(rateText, `${formatNumber(smoothedIncome)} per second`);
    if (state.storm) {
      setText(
        stormBanner,
        `${state.storm.sunshower ? 'SUNSHOWER' : 'STORM'} ×${state.storm.mult} · ${formatTime(Math.max(0, state.storm.remaining))}`,
      );
    }
    setShown(stormBanner, state.storm !== null);

    // Gust.
    setWidth(gustMeter.fill, state.gust);
    const floor = gustFloor(state);
    setShown(gustFloorMark, floor > 0);
    gustFloorMark.style.left = `${floor * 100}%`;
    setText(gustValue, formatPercent(state.gust));
    setText(hint, currentHint(report.lap.bottleneck));
    hint.classList.toggle('is-toast', performance.now() < toastUntil);

    // Lap and cycle.
    const lap = report.lap;
    setText(lapTitle, `Water cycle · one Lap ${formatTime(lap.lapTime)}`);
    for (const row of CYCLE_ROWS) {
      const parts = cycleParts.get(row.flow);
      const segment = lapSegments.get(row.flow);
      if (!parts || !segment) continue;
      const wait = lap.wait[row.flow];
      const shown = row.flow !== 'transpire' || report.fernShare > 0;
      setShown(parts.el, shown);
      setShown(segment, shown && wait > 0);
      segment.style.flexGrow = String(Math.max(0.0001, wait / lap.lapTime));
      setWidth(parts.meter.fill, total > 0 ? state.water[row.reservoir] / total : 0);
      setText(parts.wait, formatTime(wait));
      const slowest = row.flow === lap.bottleneck;
      parts.el.classList.toggle('is-slowest', slowest);
      setShown(parts.tag, slowest);
    }
    // Steam on loan is shown apart: it is not the jar's water and takes up none of its room.
    const steam = state.steam > 0 ? ` +${formatNumber(state.steam)} steam` : '';
    setText(waterLine, `Water ${formatNumber(total - state.steam)} / ${formatNumber(jarCapacity(state) - state.steam)} ml${steam}`);

    // Thunderhead.
    const thunder = thunderEnabled(state);
    setShown(stormBox, thunder);
    if (thunder) {
      const need = ripeAmount(state);
      setWidth(stormWater.fill, need > 0 ? state.water.thunder / need : 0);
      setWidth(stormCharge.fill, state.thunderCharge);
      const ripe = isRipe(state);
      const stormLine = state.storm
        ? `Storm! Combo ×${state.storm.combo}`
        : ripe
          ? // Worth knowing before the click: the Storm takes the fog with it.
            state.water.fog > 0
            ? 'Ripe · clears the fog'
            : 'Ripe. Release it!'
          : state.stormShare <= 0 && state.water.thunder <= 0
            ? 'Off'
            : // Whichever it is still waiting for: enough water, or its charge.
              need > 0 && state.water.thunder < need * 0.999
              ? `Filling ${formatPercent(Math.min(1, state.water.thunder / need))}`
              : `Charging ${formatPercent(state.thunderCharge)}`;
      setText(stormStatus, stormLine);
      setText(shareLabel, `Takes ${formatPercent(state.stormShare)}`);
      const sliderValue = String(Math.round(state.stormShare * 100));
      if (shareSlider.value !== sliderValue && document.activeElement !== shareSlider) shareSlider.value = sliderValue;
      releaseButton.classList.toggle('is-disabled', !ripe);
      releaseButton.classList.toggle('primary', ripe);
    }

    // Fog.
    const foggy = fogEnabled(state);
    setShown(fogBox, foggy);
    if (foggy) {
      const most = BALANCE.fog.maxShare;
      const own = total - state.steam;
      const held = own > 0 ? Math.min(1, state.water.fog / own) : 0;
      const wanted = fogTargetShare(state);
      setWidth(fogWater.fill, held / most);
      fogMark.style.left = `${(wanted / most) * 100}%`;
      setWidth(fogCalm.fill, state.fogSettle);
      // The best any tile in the jar makes of the fog as it lies, so the line says what the fog is doing.
      let best = 1;
      for (const slot of state.slots) {
        if (slot.unlocked) best = Math.max(best, tileFogMult(tileRules(TILES[slot.tile], slot.level), fogLevel(state)));
      }
      const likesFog = state.slots.some((slot) => slot.unlocked && tileRules(TILES[slot.tile], slot.level).fogBonus !== undefined);
      setText(
        fogStatus,
        state.storm
          ? 'Torn down by the Storm'
          : wanted <= 0 && held < 0.001
            ? 'Off'
            : `${state.fogSettle >= 1 ? 'Settled' : `Settling ${formatPercent(state.fogSettle)}`}` +
              (likesFog ? ` · tiles ×${formatNumber(best)}` : ' · no tile likes it'),
      );
      // What the slider is worth: the settled income with this much fog against none at all.
      const clear = previewChange(state, (copy) => setFogShare(copy, 0)).incomeAfter;
      setText(
        fogOutlook,
        wanted > 0
          ? `Settled ${formatNumber(snap.income.total)}/s · without ${formatNumber(clear)}/s`
          : 'Raise it to let fog form.',
      );
      setText(fogLabel, `Keeps ${formatPercent(state.fogShare)}`);
      const fogValue = String(Math.round(state.fogShare * 100));
      if (fogSlider.value !== fogValue && document.activeElement !== fogSlider) fogSlider.value = fogValue;
    }

    // Climate.
    const heated = heatOn(state);
    setShown(heatBox, heated);
    if (heated) {
      const used = pumpsInUse(state);
      const owned = state.gadgets.heatPump;
      setText(heatStatus, owned > 0 ? `Pumps at work ${used}/${owned}` : 'No Heat Pump yet');
      for (const band of BANDS_TOP_DOWN) {
        const row = heatRows.get(band);
        if (!row) continue;
        const step = bandStep(state, band);
        setText(row.step, stepName(step));
        row.step.dataset.step = String(step);
        setText(row.effect, `${FLOW_NAMES[BANDS[band].flow]} ×${formatNumber(bandMult(band, step))}`);
      }
      const raw = rawHeat(state);
      const key = `${state.pumped.join(',')}|${owned}|${state.slots.map((slot) => `${slot.unlocked ? slot.tile : '-'}${slot.level}`).join(',')}`;
      heatAge += 1;
      if (key !== heatKey || heatAge >= 30) {
        heatKey = key;
        heatAge = 0;
        heatGains = heatButtons.map(({ pair, down }) => {
          if (!canPump(state, pair, down)) return '';
          const preview = previewChange(state, (copy) => pumpHeat(copy, pair, down));
          return formatGain(preview.incomeBefore, preview.incomeAfter);
        });
      }
      heatButtons.forEach(({ pair, down, button }, i) => {
        const [lower, upper] = PUMP_PAIRS[pair] ?? ['ground', 'lowSky'];
        const from = down ? upper : lower;
        const to = down ? lower : upper;
        const can = canPump(state, pair, down);
        const gain = heatGains[i] ?? '';
        setText(button, `${down ? '▼ Heat' : '▲ Heat'}${can && gain ? ` ${gain}` : ''}`);
        button.classList.toggle('is-disabled', !can);
        const move = `One step of heat from the ${BANDS[from].name} to the ${BANDS[to].name}.`;
        button.title = can
          ? `${move}${gain ? ` Settled Bloom per second ${gain}.` : ''}`
          : owned <= 0
            ? `${move} Needs a Heat Pump.`
            : raw !== null && raw[from] - 1 < HEAT_MIN
              ? `The ${BANDS[from].name} is ${stepName(HEAT_MIN)}: it has no heat left to give.`
              : raw !== null && raw[to] + 1 > HEAT_MAX
                ? `The ${BANDS[to].name} is as hot as it gets.`
                : 'Every Heat Pump is at work. Send a step back to free one.';
      });
      const ground = bandStep(state, 'ground');
      setText(
        heatOutlook,
        thawing(state)
          ? state.slots.some((slot) => slot.unlocked && slot.dry > 0 && slotRules(slot).thawBonus !== undefined)
            ? 'Thaw: snow on the Peaks is melting, and pays as it goes.'
            : `No snow settles on ${stepName(ground)} ground. Send its heat up to let it build.`
          : snowing(state)
            ? ground <= HEAT.packAt
              ? 'Snowing, and it settles on the Peaks.'
              : `Snowing, but it settles only on ${stepName(HEAT.packAt)} ground.`
            : `No snow: that takes a ${stepName(HEAT.snowAt)} high sky.`,
      );
    }

    // New stickers.
    if (state !== stickersOf) {
      stickersOf = state;
      stickersSeen = state.stickers.length;
    }
    if (state.stickers.length > stickersSeen) {
      const fresh = state.stickers.slice(stickersSeen);
      const first = fresh[0];
      stickersSeen = state.stickers.length;
      game.toast(
        fresh.length === 1 && first
          ? `Sticker: ${STICKERS[first].name}. +1% Bloom.`
          : `${fresh.length} new stickers. +${fresh.length}% Bloom.`,
      );
      game.sound('sfx.rainbow');
    }

    // Active desk effects.
    setText(
      effectsLine,
      state.effects.map((effect) => `${DESK_EVENTS[effect.id].name} ${formatTime(effect.remaining)}`).join('\n'),
    );
    setShown(effectsLine, state.effects.length > 0);

    // Jar progress.
    const corks = corksOnSeal(state);
    const nextAt = bloomForNextCork(state);
    const prevAt = bloomForCorks(corks);
    setText(jarLine, `${biomesShown(state) ? BIOMES[state.biome].name : 'This jar'}: ${formatNumber(state.bloomThisJar)} Bloom`);
    setWidth(corkMeter.fill, (state.bloomThisJar - prevAt) / (nextAt - prevAt));
    setText(
      corkLine,
      `${corks >= 1 ? `Seal for ${corks} ${corks === 1 ? 'Cork' : 'Corks'}. ` : ''}Next Cork at ${formatNumber(nextAt)}${state.corks > 0 ? ` · ${state.corks} held` : ''}`,
    );
    setShown(jarBox, state.bloomThisJar >= BALANCE.seal.bloomPerCork * BALANCE.reveal.jarProgress || state.corksAllTime > 0);

    // Tabs.
    const upgradesOpen = state.upgrades.length > 0 || UPGRADE_IDS.some((id) => upgradeVisible(state, id));
    const shelfOpen = state.bloomThisJar >= BALANCE.seal.bloomPerCork * BALANCE.reveal.shelfTab || state.corksAllTime > 0;
    const tabOpen: Record<TabId, boolean> = { gadgets: true, land: true, upgrades: upgradesOpen, shelf: shelfOpen };
    for (const [id, button] of tabButtons) setShown(button, tabOpen[id]);
    if (!tabOpen[activeTab]) selectTab('gadgets');

    const upgradeSpecList = upgradeSpecs();
    tabButtons.get('upgrades')?.classList.toggle('has-news', upgradeSpecList.some((spec) => !spec.disabled));
    tabButtons.get('shelf')?.classList.toggle('has-news', corks >= 1);

    let infoLines: string[] | null = null;
    if (activeTab === 'gadgets') {
      const many = canBuyMany(state);
      setShown(amountPicker, many);
      if (many) {
        BUY_AMOUNTS.forEach((option, i) => amountButtons[i]?.classList.toggle('is-active', option.amount === buyAmount));
      }
      const standing = hasWorkbenchEffect(state, 'autoBuy');
      setShown(autoButton, standing);
      if (standing) setText(autoButton, `Standing Order: ${state.autoBuy ? 'on' : 'off'}`);
      gadgetRows.render(gadgetSpecs());
      infoLines = gadgetRows.hoveredInfo();
    } else if (activeTab === 'land') {
      const selected = state.slots[game.selectedSlot];
      state.slots.forEach((slot, i) => {
        const button = slotButtons[i];
        if (!button) return;
        const opens = slotOpensIn(i, state.biome);
        setText(button, slot.unlocked ? tileShort(slot.tile) : opens ? '×' : '~');
        button.classList.toggle('is-active', i === game.selectedSlot);
        button.classList.toggle('is-locked', !slot.unlocked);
        button.title = slot.unlocked ? TILES[slot.tile].name : opens ? 'Locked' : closedGroundName(state);
      });
      if (selected) {
        const slotInfo = snap.income.slots[game.selectedSlot];
        const def = tileRules(TILES[selected.tile], selected.level);
        const lines = selected.unlocked
          ? [
              `Slot ${game.selectedSlot + 1}: ${def.name}${selected.tile === 'dirt' ? '' : ` L${selected.level}`}`,
              `${formatNumber(tileValue(def, selected.level))} Bloom per ml` +
                (def.comfortShare !== undefined
                  ? `, on up to ${formatPercent(slotComfortShare(state, game.selectedSlot))} of the rain`
                  : ''),
              `Gets ${formatPercent(slotInfo?.weight ?? 0)} of rain: ${formatNumber(slotInfo?.rain ?? 0)} ml/s`,
              ...(def.dryShare !== undefined
                ? [
                    `${formatPercent(selected.dry)} dry, ${(slotInfo?.weight ?? 0) <= def.dryShare ? 'drying' : `soaking (over ${formatPercent(def.dryShare)} of the rain)`}. ` +
                      `In a Storm its rain is worth ×${formatNumber(tileStormMult(def, selected.dry))}.`,
                  ]
                : []),
              ...(def.storeShare !== undefined
                ? [
                    `Store ${formatPercent(selected.dry)} full, ${
                      state.storm
                        ? 'being spent'
                        : (slotInfo?.weight ?? 0) >= def.storeShare
                          ? selected.dry < 1
                            ? 'filling'
                            : 'ready'
                          : `not filling (it needs ${formatPercent(def.storeShare)} of the rain)`
                    }. ` + `In a Storm its rain is worth ×${formatNumber(tileStormMult(def, selected.dry))} now.`,
                  ]
                : []),
              ...(def.thawBonus !== undefined
                ? [
                    `Snowpack ${formatPercent(selected.dry)}, ${
                      packTrend(state, def) > 0
                        ? selected.dry < 1
                          ? 'building'
                          : 'full'
                        : packTrend(state, def) < 0
                          ? selected.dry > 0
                            ? 'melting'
                            : 'melted'
                          : 'lying as it is'
                    }. ` +
                      (thawing(state)
                        ? `Its rain is worth ×${formatNumber(tileThawMult(def, selected.dry))} now.`
                        : `In a Thaw its rain would be worth ×${formatNumber(tileThawMult(def, selected.dry))}.`),
                  ]
                : []),
              ...(def.warmth !== undefined
                ? [`Warms the ground by ${def.warmth} ${def.warmth === 1 ? 'step' : 'steps'}: it is ${stepName(bandStep(state, 'ground'))} now.`]
                : []),
              ...(def.strikeFill
                ? [
                    state.storm
                      ? `Tide ${formatPercent(selected.dry)} in and ebbing. Its rain is worth ×${formatNumber(tileStormMult(def, selected.dry))} now.`
                      : `The tide is out. In a Storm a bolt fills it, and its rain is then worth ×${formatNumber(tileStormMult(def, 1))}.`,
                  ]
                : []),
              ...(def.boltDraw !== undefined || def.strikeFill
                ? [`${formatPercent(boltChances(state)[game.selectedSlot] ?? 0)} of the bolts strike here.`]
                : []),
              ...(def.strikeReach !== undefined ? [strikeReachLine(def.strikeReach)] : []),
              ...(def.dryPool !== undefined
                ? [
                    `The pool settles at ${formatPercent(snap.steady.water.pool / Math.max(1e-9, ownWater(state)))} of the water, ` +
                      `so it earns ×${formatNumber(slotInfo?.pool ?? 1)} (×${formatNumber(1 + def.dryPool.bonus)} with a dry pool, ` +
                      `×1 from ${formatPercent(def.dryPool.share)}).`,
                  ]
                : []),
              ...(def.fullPool !== undefined
                ? [
                    `The pool settles at ${formatPercent(snap.steady.water.pool / Math.max(1e-9, ownWater(state)))} of the water, ` +
                      `so it earns ×${formatNumber(slotInfo?.pool ?? 1)} (×1 with a dry pool, ` +
                      `×${formatNumber(1 + def.fullPool.bonus)} from ${formatPercent(def.fullPool.share)}).`,
                  ]
                : []),
              ...(def.runoff !== undefined
                ? [
                    (slotInfo?.runoff ?? 0) > 0
                      ? `Takes in ${formatNumber(slotInfo?.runoff ?? 0)} ml/s more from the closed ground beside it.`
                      : `Would take in ${formatPercent(def.runoff)} of the rain on closed ground beside it. There is none here.`,
                  ]
                : []),
              ...(def.capacity !== undefined ? [`Jar holds +${formatPercent(tileCapacity(def, selected.level))} more water.`] : []),
              ...(def.flowBonus !== undefined ? [`${flowBonusNames(def)} +${formatPercent(tileFlowBonus(def, selected.level))}.`] : []),
              ...(def.surplus !== undefined
                ? [
                    (slotInfo?.surplus ?? 0) > 0
                      ? `${formatNumber(slotInfo?.surplus ?? 0)} ml/s of it is beyond ${formatPercent(def.surplus.share)} of the rain and earns ×${formatNumber(def.surplus.mult)}.`
                      : `Rain beyond ${formatPercent(def.surplus.share)} of the jar's rain would earn ×${formatNumber(def.surplus.mult)}.`,
                  ]
                : []),
              ...(foggy && def.fogBonus !== undefined
                ? [
                    `${fogTrait(def)} Now ×${formatNumber(report.income.slots[game.selectedSlot]?.fog ?? 1)}` +
                      `, ×${formatNumber(slotInfo?.fog ?? 1)} once settled.`,
                  ]
                : []),
              ...tilePerks(TILES[selected.tile], selected.level).map(({ perk, level }) => `L${level} ${perk.name}: ${perk.blurb}`),
              ...perksAhead(TILES[selected.tile], selected.level).slice(0, 1),
              `Earns ${formatNumber((slotInfo?.base ?? 0) * snap.income.mult)}/s when settled` +
                ((slotInfo?.neighborBonus ?? 0) > 0 ? ` (+${formatPercent(slotInfo?.neighborBonus ?? 0)} from neighbours)` : ''),
              ...(slotInfo?.flooded ? ['Flooded: rain above its share earns nothing. Lower its wind notch or aim elsewhere.'] : []),
              ...(def.neighborNeedsShare !== undefined && tileWatered(def, slotInfo?.weight ?? 0) < 0.999
                ? [
                    `Thirsty: needs ${formatPercent(def.neighborNeedsShare)} of the rain to shelter its neighbours fully. ` +
                      `They get ${formatPercent(tileWatered(def, slotInfo?.weight ?? 0))} of its bonus.`,
                  ]
                : []),
            ]
          : [
              `Slot ${game.selectedSlot + 1}: ${slotOpensIn(game.selectedSlot, state.biome) ? 'locked' : `${closedGroundName(state)}. Nothing can be planted here`}`,
              `Gets ${formatPercent(slotInfo?.weight ?? 0)} of rain: ${formatNumber(slotInfo?.rain ?? 0)} ml/s` +
                ((slotInfo?.runoff ?? 0) >= (slotInfo?.rain ?? 0) * 0.999 && (slotInfo?.rain ?? 0) > 0
                  ? '. The tile beside it takes all of it in.'
                  : (slotInfo?.runoff ?? 0) > 0
                    ? `. The tile beside it takes in ${formatNumber(slotInfo?.runoff ?? 0)} ml/s of it and the rest earns nothing.`
                    : ', all of it wasted.'),
            ];
        setText(landDetail, lines.join('\n'));
      }
      landRows.render(landSpecs());
      infoLines = landRows.hoveredInfo();
      const pattern = patternUnlocked(state);
      setShown(windTitle, pattern);
      setShown(windPicker, pattern);
      setShown(windHelp, pattern);
      if (pattern) {
        state.slots.forEach((slot, i) => {
          const button = windButtons[i];
          if (!button) return;
          setText(button, slot.unlocked ? String(state.pattern[i] ?? 1) : '×');
          button.classList.toggle('is-locked', !slot.unlocked);
        });
      }
    } else if (activeTab === 'upgrades') {
      upgradeRows.render(upgradeSpecList);
      setText(
        upgradeCount,
        upgradeSpecList.length === 0
          ? `Nothing new right now. Owned ${state.upgrades.length} of ${UPGRADE_IDS.length}.`
          : `Owned ${state.upgrades.length} of ${UPGRADE_IDS.length}.`,
      );
      infoLines = upgradeRows.hoveredInfo();
    } else {
      setText(
        shelfHead,
        `Corks: ${state.corks} · Shelf: ${state.shelf.length} of ${BALANCE.shelf.size} jars, +${formatPercent(shelfBonus(state))} Bloom`,
      );
      setShown(benchButton, workbenchVisible(state));
      shelfRows.render(shelfSpecs());
      setText(benchList, builtLines(state).join('\n'));
      setText(
        shelfList,
        state.shelf
          .map((jar) => {
            const grade = BALANCE.shelf.grades[lidGrade(jar.corks)];
            const kind = biomesShown(state) ? `${BIOMES[jar.biome].name}, ` : '';
            return `${kind}${grade?.name ?? 'No'} lid +${formatPercent(jarBonus(jar))}: ${jar.corks} Corks, ${formatNumber(jar.bloom)} Bloom, ${formatTime(jar.seconds)}`;
          })
          .join('\n'),
      );
      infoLines = shelfRows.hoveredInfo();
    }

    const bloomParts = bloomFactors(state);
    setText(
      info,
      (
        infoLines ??
        (hoveredFlow
          ? flowLines(hoveredFlow)
          : game.pointing
            ? pointingLines(game.pointing, snap)
            : [
                ...(state.corksAllTime === 0 && state.bloomThisJar < NEW_PLAYER_BLOOM
                  ? ['Point at anything to see what it is.']
                  : []),
                `Rain ${formatNumber(report.flows.rain + report.flows.stormRain)} ml/s. Settled income ${formatNumber(snap.income.total)}/s with nobody touching the jar.`,
                bloomParts.length > 0 ? `All Bloom ×${formatNumber(snap.income.mult)}:` : 'No Bloom multipliers yet.',
                ...bloomParts.map(factorLine),
              ])
      ).join('\n'),
    );
  }

  return {
    update,
    showOffline(report) {
      if (report.bloom <= 0) return;
      const summary = `The jar ran for ${formatTime(report.seconds)} and made ${formatNumber(report.bloom)} Bloom.`;
      // Never replace a dialog the player is in the middle of, such as an import with pasted text.
      if (game.dialogOpen) {
        game.toast(summary);
        return;
      }
      showModal(
        'While you were away',
        [
          summary,
          ...(report.storms > 0
            ? [`The Storm Bell set off ${report.storms} ${report.storms === 1 ? 'Storm' : 'Storms'}.`]
            : []),
          ...(report.autoBought > 0
            ? [`Standing Order bought ${report.autoBought} ${report.autoBought === 1 ? 'gadget' : 'gadgets'} with it.`]
            : []),
          ...(report.capped ? [`You were gone ${formatTime(report.away)}. The jar only keeps earning for ${formatTime(report.seconds)}.`] : []),
        ],
        [{ label: 'Nice', primary: true, onClick: () => undefined }],
      );
    },
  };
}
