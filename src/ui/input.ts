import { COLOR, JAR, SCENE } from '../config';
import { DESK_EVENTS } from '../data/deskEvents';
import type { Game, ScenePart } from '../game';
import {
  DESK_EVENT_REACH,
  DESK_EVENT_RECT,
  JAR_BOTTOM,
  POOL_Y,
  SKY,
  SOIL_Y,
  THUNDER_RECT,
  TILES_Y,
  inRect,
  slotAtX,
  slotCenterX,
  type Scene,
} from '../render/scene';
import { catchDeskEvent } from '../sim/deskEvents';
import { catchBolt, isRipe, releaseStorm, thunderEnabled } from '../sim/storm';
import { holdGust, setFocus, sweep } from '../sim/tick';
import { formatNumber } from '../util/format';

/**
 * Pointer and keyboard input for the scene.
 *
 * Pointer: sweep through the sky for Gust, hover a column to aim the rain, click
 * bolts, the ripe thunderhead and desk events.
 * Keyboard (no dragging needed): 1-5 aim, Space gust, L catch a bolt, S release the
 * Storm, E catch the desk event.
 */
export interface Input {
  /** Call once per frame with real seconds elapsed. */
  update(dt: number): void;
}

export function bindInput(canvas: HTMLCanvasElement, game: Game, scene: Scene): Input {
  let last: { x: number; y: number } | null = null;
  /** Slot aimed at by a click or a number key. Stays when the cursor leaves. */
  let pinned: number | null = null;
  let hover: number | null = null;
  let holdingGust = false;

  function toScene(event: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * SCENE.width,
      y: ((event.clientY - rect.top) / rect.height) * SCENE.height,
    };
  }

  function applyFocus(): void {
    setFocus(game.state, hover ?? pinned);
  }

  /** Which part of the jar is at this point, for the info box. */
  function partAt(x: number, y: number): ScenePart | null {
    const { state } = game;
    if (state.deskEvent && inRect(x, y, DESK_EVENT_REACH)) return { kind: 'deskEvent' };
    if (thunderEnabled(state) && inRect(x, y, THUNDER_RECT)) return { kind: 'thunderhead' };
    if (x < JAR.x || x >= JAR.x + JAR.width) return null;
    if (inRect(x, y, SKY)) return { kind: 'sky' };
    if (y >= TILES_Y && y < SOIL_Y) {
      const slot = slotAtX(x);
      return slot === null ? null : { kind: 'slot', slot };
    }
    if (y >= SOIL_Y && y < POOL_Y) return { kind: 'soil' };
    if (y >= POOL_Y && y < JAR_BOTTOM) return { kind: 'pool' };
    return null;
  }

  canvas.addEventListener('pointermove', (event) => {
    const p = toScene(event);
    scene.cursor = p;
    game.pointing = partAt(p.x, p.y);
    if (last && inRect(p.x, p.y, SKY)) sweep(game.state, Math.hypot(p.x - last.x, p.y - last.y));
    last = p;
    hover = p.y >= JAR.y && p.y < SOIL_Y ? slotAtX(p.x) : null;
    if (hover !== null && !game.state.slots[hover]?.unlocked) hover = null;
    applyFocus();
  });

  canvas.addEventListener('pointerleave', () => {
    scene.cursor = null;
    game.pointing = null;
    last = null;
    hover = null;
    applyFocus();
  });

  function tryCatchBolt(x: number, y: number): boolean {
    const storm = game.state.storm;
    if (!storm || y < JAR.y || y >= SOIL_Y) return false;
    let best: { id: number; slot: number } | null = null;
    let bestDist = 26;
    for (const bolt of storm.bolts) {
      const dist = Math.abs(x - slotCenterX(bolt.slot));
      if (dist < bestDist) {
        bestDist = dist;
        best = bolt;
      }
    }
    if (!best) return false;
    return catchAndShow(best);
  }

  function catchAndShow(bolt: { id: number; slot: number }): boolean {
    const paid = catchBolt(game.state, bolt.id);
    if (paid <= 0) return false;
    game.pop(`+${formatNumber(paid)}`, slotCenterX(bolt.slot), TILES_Y);
    game.sound('sfx.boltCatch');
    return true;
  }

  /** Keyboard alternative: catches whichever bolt is closest to vanishing. */
  function catchOldest(): boolean {
    const bolts = game.state.storm?.bolts ?? [];
    let oldest = bolts[0];
    for (const bolt of bolts) if (oldest && bolt.ttl < oldest.ttl) oldest = bolt;
    return oldest ? catchAndShow(oldest) : false;
  }

  function doReleaseStorm(): boolean {
    if (!isRipe(game.state)) return false;
    if (releaseStorm(game.state)) {
      const storm = game.state.storm;
      const name = storm?.sunshower ? 'Sunshower' : 'Storm';
      game.pop(`${name.toUpperCase()} ×${storm?.mult ?? 1}!`, JAR.x + JAR.width / 2, JAR.y + 60, COLOR.paper);
      game.toast(`${name}! Catch the lightning.`);
      return true;
    }
    return false;
  }

  function doCatchDeskEvent(): boolean {
    const pending = game.state.deskEvent;
    const before = game.state.bloom;
    if (!pending || !catchDeskEvent(game.state)) return false;
    const def = DESK_EVENTS[pending.id];
    const paid = game.state.bloom - before;
    game.pop(`${def.name.toUpperCase()}!`, DESK_EVENT_RECT.x + 4, DESK_EVENT_RECT.y, COLOR.paper);
    game.toast(paid > 0 ? `${def.name}: +${formatNumber(paid)} Bloom.` : `${def.name}: ${def.blurb}`);
    game.sound('sfx.deskEvent');
    return true;
  }

  canvas.addEventListener('pointerdown', (event) => {
    const p = toScene(event);
    if (tryCatchBolt(p.x, p.y)) return;
    if (game.state.deskEvent && inRect(p.x, p.y, DESK_EVENT_REACH)) {
      doCatchDeskEvent();
      return;
    }
    if (inRect(p.x, p.y, THUNDER_RECT) && doReleaseStorm()) return;
    if (p.y >= TILES_Y && p.y < SOIL_Y) {
      const slot = slotAtX(p.x);
      if (slot !== null) {
        game.selectedSlot = slot;
        if (game.state.slots[slot]?.unlocked) pinned = pinned === slot ? null : slot;
        applyFocus();
      }
    }
  });

  /** True while the key press belongs to a text box, so shortcuts stay out of the way. */
  function typing(event: KeyboardEvent): boolean {
    const target = event.target;
    if (target instanceof HTMLTextAreaElement) return true;
    // Sliders and checkboxes are inputs too, but nobody types letters into them.
    return target instanceof HTMLInputElement && !['range', 'checkbox', 'button'].includes(target.type);
  }

  window.addEventListener('keydown', (event) => {
    if (game.dialogOpen || typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Space') {
      // On a focused button Space is a click. Leave it alone rather than also blowing a Gust.
      if (event.target instanceof HTMLButtonElement) return;
      holdingGust = true;
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    if (event.code === 'KeyL') {
      catchOldest();
    } else if (event.code === 'KeyS') {
      doReleaseStorm();
    } else if (event.code === 'KeyE') {
      doCatchDeskEvent();
    } else if (/^Digit[1-5]$/.test(event.code)) {
      const slot = Number(event.code.slice(5)) - 1;
      game.selectedSlot = slot;
      if (game.state.slots[slot]?.unlocked) pinned = pinned === slot ? null : slot;
      applyFocus();
    }
  });

  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') holdingGust = false;
  });
  window.addEventListener('blur', () => {
    holdingGust = false;
  });

  return {
    update(dt) {
      if (game.dialogOpen) holdingGust = false;
      if (holdingGust || game.gustHeld) holdGust(game.state, dt);
      // A load or a seal can leave the pinned slot locked; drop it if so.
      if (pinned !== null && !game.state.slots[pinned]?.unlocked) pinned = null;
      if (game.state.focusSlot !== (hover ?? pinned)) applyFocus();
    },
  };
}
