import { JAR, SCENE } from '../config';
import { UPGRADE_IDS } from '../data/ids';
import { TILES, tileRules, tileValue } from '../data/tiles';
import { TIPS, TOUR, type SceneArea, type Tip, type TipWhen, type TourGoal, type TourStep, type TourTarget } from '../data/tutorial';
import type { Game } from '../game';
import { DESK_EVENT_REACH, SKY, THUNDER_RECT, TILES_Y } from '../render/scene';
import { fogEnabled, heatOn } from '../sim/derive';
import { gadgetBlocked, upgradeVisible } from '../sim/economy';
import { corksOnSeal, openBiomes } from '../sim/prestige';
import { isRipe, thunderEnabled } from '../sim/storm';
import type { GameState } from '../sim/types';
import { h, setShown, setText } from './dom';

/**
 * The first-play tour and the one-time tips (rows in src/data/tutorial.ts), drawn as a card beside a
 * highlighted part of the screen. It reads the game and never changes it: its progress lives in the settings.
 * Clicks pass through everything but the card, so the player does each step on the real game.
 */
export interface Tour {
  /** Call once per frame with real seconds elapsed. */
  update(dt: number): void;
  /** Starts the tour again from the first step. */
  restart(): void;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Margin kept between the card, what it points at and the edge of the screen. */
const GAP = 6;

function sceneArea(area: SceneArea): Box {
  switch (area) {
    case 'jar':
      return { x: JAR.x, y: JAR.y, w: JAR.width, h: JAR.height };
    case 'sky':
      return SKY;
    case 'tiles':
      return { x: JAR.x, y: TILES_Y, w: JAR.width, h: JAR.bands.tiles };
    case 'thunderhead':
      return THUNDER_RECT;
    case 'deskEvent':
      return DESK_EVENT_REACH;
  }
}

function gadgetCount(state: GameState): number {
  return Object.values(state.gadgets).reduce((sum, count) => sum + count, 0);
}

/** Whether a tip's moment has come. */
function tipDue(state: GameState, when: TipWhen): boolean {
  switch (when) {
    case 'upgrades':
      return state.upgrades.length > 0 || UPGRADE_IDS.some((id) => upgradeVisible(state, id));
    case 'deskFan':
      return state.gadgets.deskFan > 0;
    case 'jarFull':
      return gadgetBlocked(state, 'dropper') === 'full';
    case 'thunderhead':
      return thunderEnabled(state);
    case 'ripe':
      return isRipe(state) && state.storm === null;
    case 'storm':
      return state.storm !== null;
    case 'deskEvent':
      return state.deskEvent !== null;
    case 'cork':
      return corksOnSeal(state) >= 1;
    case 'corks':
      return state.corks > 0;
    case 'biomes':
      return corksOnSeal(state) >= 1 && openBiomes(state, true).length > 1;
    case 'fog':
      return fogEnabled(state);
    case 'heat':
      return heatOn(state);
  }
}

export function createTour(frame: HTMLElement, canvas: HTMLCanvasElement, game: Game, save: () => void): Tour {
  const layer = h('div', 'tour');
  const shade = h('div', 'tour-shade');
  const spot = h('div', 'tour-spot');
  const card = h('div', 'dialog tour-card');
  const head = h('div', 'tour-head');
  const title = h('span', 'tour-title');
  const count = h('span', 'tour-count');
  head.append(title, count);
  const text = h('div', 'tour-text');
  const task = h('div', 'tour-task');
  const buttons = h('div', 'tour-buttons');
  const skipButton = h('button', 'btn small', 'Skip tour');
  const nextButton = h('button', 'btn primary');
  for (const button of [skipButton, nextButton]) button.type = 'button';
  buttons.append(skipButton, nextButton);
  card.append(head, text, task, buttons);
  layer.append(shade, spot, card);
  frame.append(layer);

  const { settings } = game;
  /** The tip on show, if any. */
  let tip: Tip | null = null;
  /** What a step's goal is measured from: the game and its gadgets when the step began. */
  let begun: { step: number; state: GameState; gadgets: number } | null = null;
  let aimed = 0;
  /** What was last drawn, so the card is only laid out again when it changes. */
  let shownKey = '';

  function finishStep(): void {
    settings.tourStep = Math.min(TOUR.length, settings.tourStep + 1);
    begun = null;
    save();
  }

  skipButton.addEventListener('click', () => {
    settings.tourStep = TOUR.length;
    begun = null;
    save();
  });
  nextButton.addEventListener('click', () => {
    if (tip) {
      settings.tipsSeen.push(tip.id);
      tip = null;
      save();
      return;
    }
    finishStep();
  });

  function goalMet(goal: TourGoal, state: GameState, dt: number): boolean {
    switch (goal.kind) {
      case 'next':
        return false;
      case 'gust':
        return state.gust >= goal.at;
      case 'aim': {
        const slot = state.focusSlot === null ? undefined : state.slots[state.focusSlot];
        if (slot?.unlocked && tileValue(tileRules(TILES[slot.tile], slot.level), slot.level) >= 1) aimed += dt;
        return aimed >= goal.seconds;
      }
      case 'buyGadget':
        return begun !== null && gadgetCount(state) > begun.gadgets;
      case 'openTab':
        return frame.querySelector(`[data-tour="tab-${goal.tab}"]`)?.classList.contains('is-active') ?? false;
    }
  }

  /** Where a target sits on the screen, in the frame's own pixels. Null when there is nothing to show. */
  function targetBox(target: TourTarget): Box | null {
    if (target.kind === 'none') return null;
    const frameBox = frame.getBoundingClientRect();
    const scale = frame.offsetWidth > 0 ? frameBox.width / frame.offsetWidth : 1;
    if (target.kind === 'ui') {
      const el = frame.querySelector(`[data-tour="${target.anchor}"]`);
      if (!el) return null;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return null;
      return {
        x: (box.left - frameBox.left) / scale,
        y: (box.top - frameBox.top) / scale,
        w: box.width / scale,
        h: box.height / scale,
      };
    }
    const area = sceneArea(target.area);
    const view = canvas.getBoundingClientRect();
    const sx = view.width / scale / SCENE.width;
    const sy = view.height / scale / SCENE.height;
    return {
      x: (view.left - frameBox.left) / scale + area.x * sx,
      y: (view.top - frameBox.top) / scale + area.y * sy,
      w: area.w * sx,
      h: area.h * sy,
    };
  }

  /** Puts the card beside the box: towards the middle of the screen first, then below, above, the far side. */
  function placeCard(box: Box | null): void {
    const width = frame.offsetWidth;
    const height = frame.offsetHeight;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const clampX = (x: number): number => Math.max(GAP, Math.min(width - cw - GAP, x));
    const clampY = (y: number): number => Math.max(GAP, Math.min(height - ch - GAP, y));
    let x = (width - cw) / 2;
    let y = (height - ch) / 2;
    if (box) {
      const right = { x: box.x + box.w + GAP, y: clampY(box.y), fits: box.x + box.w + GAP + cw <= width - GAP };
      const left = { x: box.x - GAP - cw, y: clampY(box.y), fits: box.x - GAP - cw >= GAP };
      const below = { x: clampX(box.x + box.w / 2 - cw / 2), y: box.y + box.h + GAP, fits: box.y + box.h + GAP + ch <= height - GAP };
      const above = { x: clampX(box.x + box.w / 2 - cw / 2), y: box.y - GAP - ch, fits: box.y - GAP - ch >= GAP };
      const middle = box.x + box.w / 2;
      const order =
        middle < width / 3 ? [right, below, above, left] : middle > (width * 2) / 3 ? [left, below, above, right] : [below, above, right, left];
      const pick = order.find((place) => place.fits);
      if (pick) {
        x = pick.x;
        y = pick.y;
      } else {
        // Nowhere beside it: over the bottom of the box itself.
        x = clampX(box.x + box.w / 2 - cw / 2);
        y = clampY(box.y + box.h - ch - GAP);
      }
    }
    card.style.left = `${Math.round(x)}px`;
    card.style.top = `${Math.round(y)}px`;
  }

  function show(entry: { key: string; title: string; text: string; target: TourTarget }, extra: {
    count: string;
    task: string;
    next: string;
    skip: boolean;
    shade: boolean;
  }): void {
    setShown(layer, true);
    const key = `${entry.key}|${extra.task}`;
    if (key !== shownKey) {
      shownKey = key;
      setText(title, entry.title);
      setText(count, extra.count);
      setText(text, entry.text);
      setText(task, extra.task);
      setShown(task, extra.task !== '');
      setText(nextButton, extra.next);
      setShown(skipButton, extra.skip);
    }
    const box = targetBox(entry.target);
    // The tour dims the rest of the screen; a tip only rings what it is about, so play carries on around it.
    setShown(shade, extra.shade && box === null);
    setShown(spot, box !== null);
    spot.classList.toggle('is-tip', !extra.shade);
    spot.classList.toggle('is-still', settings.reducedMotion);
    if (box) {
      spot.style.left = `${Math.round(box.x - 2)}px`;
      spot.style.top = `${Math.round(box.y - 2)}px`;
      spot.style.width = `${Math.round(box.w + 4)}px`;
      spot.style.height = `${Math.round(box.h + 4)}px`;
    }
    placeCard(box);
  }

  function hide(): void {
    setShown(layer, false);
    shownKey = '';
  }

  function stepUpdate(step: TourStep, dt: number): void {
    const { state } = game;
    const index = settings.tourStep;
    // A load, an import or a seal brings a new game object: measure the goal from there.
    if (!begun || begun.step !== index || begun.state !== state) {
      begun = { step: index, state, gadgets: gadgetCount(state) };
      aimed = 0;
    }
    if (goalMet(step.goal, state, dt)) {
      finishStep();
      return;
    }
    const last = index === TOUR.length - 1;
    show(
      { key: `step-${step.id}`, title: step.title, text: step.text, target: step.target },
      {
        count: `${index + 1} of ${TOUR.length}`,
        task: step.task ?? '',
        next: last ? 'Play' : step.goal.kind === 'next' ? 'Next' : 'Skip step',
        skip: !last,
        shade: true,
      },
    );
    nextButton.classList.toggle('primary', step.goal.kind === 'next');
  }

  function tipUpdate(): void {
    const { state } = game;
    const seen = new Set(settings.tipsSeen);
    const due = TIPS.find((each) => !seen.has(each.id) && tipDue(state, each.when)) ?? null;
    // A tip about something passing counts as read once the moment has gone.
    if (tip && tip !== due && tip.passing && !tipDue(state, tip.when)) {
      settings.tipsSeen.push(tip.id);
      save();
    }
    tip = due;
    if (!tip) {
      hide();
      return;
    }
    show(
      { key: `tip-${tip.id}`, title: tip.title, text: tip.text, target: tip.target },
      { count: 'Tip', task: '', next: 'Got it', skip: false, shade: false },
    );
    nextButton.classList.add('primary');
  }

  return {
    update(dt) {
      if (game.dialogOpen) {
        hide();
        return;
      }
      const step = TOUR[settings.tourStep];
      if (step) stepUpdate(step, dt);
      else tipUpdate();
    },
    restart() {
      settings.tourStep = 0;
      begun = null;
      tip = null;
      save();
    },
  };
}
