import { COLOR, JAR, SCENE, TILE_SIZE } from '../config';
import { BALANCE } from '../data/balance';
import { BIOMES, slotOpensIn } from '../data/biomes';
import { DESK_EVENTS } from '../data/deskEvents';
import { GADGETS } from '../data/gadgets';
import { STICKERS, STICKER_SETS } from '../data/stickers';
import { GADGET_IDS, type GadgetId, type TileId } from '../data/ids';
import { TILES, tileHasMeter, tilePerkCount, tileRules, tileWatered } from '../data/tiles';
import type { Game } from '../game';
import { totalWater } from '../sim/cycle';
import { hasEffect, hasFlag, lidGrade, snowing } from '../sim/derive';
import { isRipe, thunderCap, thunderEnabled } from '../sim/storm';
import { formatNumber } from '../util/format';
import { animFrame, isSpriteKey, sprite, SPRITE_ANIMS, VFX, type SpriteKey, type VfxStrip } from './sprites';

/**
 * Draws the jar. Reads the game, never changes it. Everything decorative here
 * (rain streaks, wisps, cloud drift) is driven by the sim's numbers, so the picture
 * always shows where the water really is.
 */

// ---- Geometry shared with input ----

export const SKY = { x: JAR.x, y: JAR.y, w: JAR.width, h: JAR.bands.sky } as const;
export const TILES_Y = JAR.y + JAR.bands.sky;
export const SOIL_Y = TILES_Y + JAR.bands.tiles;
export const POOL_Y = SOIL_Y + JAR.bands.soil;
export const JAR_BOTTOM = JAR.y + JAR.height;
export const THUNDER_RECT = { x: JAR.x + 140, y: JAR.y + 2, w: 96, h: 52 } as const;
export const DESK_EVENT_RECT = { x: 280, y: 14, w: 32, h: 32 } as const;
/** Where a click catches the desk event: a little more than the picture, so it is easy to hit. */
export const DESK_EVENT_REACH = { x: DESK_EVENT_RECT.x - 6, y: DESK_EVENT_RECT.y - 6, w: 44, h: 52 } as const;
/** Corner radii of the jar's inside: shoulders at the top, base at the bottom. */
const JAR_RADII = [18, 18, 8, 8];
const NECK = { x: JAR.x + 40, y: JAR.y - 12, w: JAR.width - 80, h: 12 } as const;

export function slotCenterX(slot: number): number {
  return JAR.x + slot * TILE_SIZE + TILE_SIZE / 2;
}

/** Slot under a scene x coordinate, or null outside the jar. */
export function slotAtX(x: number): number | null {
  if (x < JAR.x || x >= JAR.x + JAR.width) return null;
  return Math.min(BALANCE.slots.count - 1, Math.floor((x - JAR.x) / TILE_SIZE));
}

export function inRect(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/** Where earned stickers sit on the desk: two rows of small squares along its front edge. */
const STICKER_STRIP = { x: 56, y: 276, perRow: 35 } as const;

// ---- Small helpers ----

/** Stable pseudo-random number in [0, 1) from two integers. For decoration only. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number): string => {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    return Math.round(ca + (cb - ca) * t)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

const TILE_COLORS: Record<TileId, { ground: string; top: string }> = {
  dirt: { ground: '#7a4a32', top: '#b0764a' },
  meadow: { ground: '#3f8f4f', top: '#7fc65a' },
  fern: { ground: '#23533f', top: '#3f8f4f' },
  village: { ground: '#b0764a', top: '#d9456b' },
  dune: { ground: '#d9a877', top: '#f2d59b' },
  pond: { ground: '#7a4a32', top: '#4f9bc4' },
  mesa: { ground: '#b0764a', top: '#f07f3c' },
  cactus: { ground: '#d9a877', top: '#3f8f4f' },
  mangrove: { ground: '#8a6a42', top: '#2f7a4a' },
  reef: { ground: '#d9c08a', top: '#f07f3c' },
  lighthouse: { ground: '#5b5a6e', top: '#fff3d1' },
  tidepool: { ground: '#5b5a6e', top: '#4f9bc4' },
  peak: { ground: '#8c8fa3', top: '#f4f8fb' },
  hotSpring: { ground: '#8c8fa3', top: '#6fd0d8' },
};

const GADGET_ANCHORS: Record<GadgetId, { x: number; y: number }> = {
  sunLens: { x: 4, y: 214 },
  dewCoil: { x: JAR.x + 6, y: JAR.y + 6 },
  rainChime: { x: JAR.x + 104, y: JAR.y - 2 },
  dripChannel: { x: JAR.x + JAR.width - 36, y: SOIL_Y - 14 },
  dropper: { x: JAR.x + 64, y: JAR.y - 46 },
  deskFan: { x: 284, y: 216 },
  lightningRod: { x: 284, y: 160 },
  heatPump: { x: 4, y: 160 },
};

/** Where the Cold Saucer sits once a jar has one: on the cork, to the right of the Dropper. */
const COLD_SAUCER = { x: JAR.x + 150, y: NECK.y - 42 } as const;

interface Pop {
  text: string;
  x: number;
  y: number;
  age: number;
  color: string;
}

/** A sparkle where something was caught. */
interface Burst {
  x: number;
  y: number;
  age: number;
}

/** Lid colour for each Shelf grade in BALANCE.shelf.grades: bronze, silver, gold. From the palette. */
const LID_COLORS = ['#b0764a', '#b4b4cc', '#f4c13a'] as const;

/** How long a bolt takes to creep down, and to fade before it is gone. Seconds. */
const BOLT_LEAD_SECONDS = 0.2;
const BOLT_FADE_SECONDS = 0.2;
/** Gust below this draws no wind streaks. */
const GUST_STREAKS_FROM = 0.15;
/** Where the wind streaks sit in the sky, as offsets from its top left. */
const GUST_STREAK_SPOTS = [
  { x: 150, y: 22 },
  { x: 60, y: 60 },
  { x: 190, y: 84 },
] as const;

/** Seconds between the Bloom pop-ups over each earning tile. */
const RAIN_POP_SECONDS = 1.6;
const RAIN_POP_SECONDS_CALM = 3.2;
const PULSE_SECONDS = 0.3;
/** A tile that needs rain is drawn dry when it gets less than this fraction of what it needs. */
const THIRSTY_BELOW = 0.6;
/** Outside to inside. Palette colours only. */
const RAINBOW = ['#d9456b', '#f07f3c', '#f4c13a', '#7fc65a', '#4f9bc4', '#77779a'];

export interface Scene {
  draw(game: Game, time: number, dt: number): void;
  pop(text: string, x: number, y: number, color?: string): void;
  /** Makes a gadget hop for a moment. */
  pulse(gadget: GadgetId): void;
  /** Cursor position in scene pixels, or null when it is outside the canvas. */
  cursor: { x: number; y: number } | null;
}

export function createScene(canvas: HTMLCanvasElement): Scene {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  const ctx: CanvasRenderingContext2D = context;
  ctx.imageSmoothingEnabled = false;

  const pops: Pop[] = [];
  const bursts: Burst[] = [];
  const pulses = new Map<GadgetId, number>();
  /** Staggered so the five tiles do not all pop on the same frame. */
  const rainPopTimers = Array.from({ length: BALANCE.slots.count }, (_, i) => i * 0.3);
  let popCount = 0;
  let cloudX = JAR.x + JAR.width / 2;
  let lastBoltId = 0;
  let flash = 0;
  let rainbow = 0;

  function drawSprite(key: SpriteKey, x: number, y: number, w?: number, h?: number): boolean {
    const image = sprite(key);
    if (!image) return false;
    if (w !== undefined && h !== undefined) ctx.drawImage(image, Math.round(x), Math.round(y), w, h);
    else ctx.drawImage(image, Math.round(x), Math.round(y));
    return true;
  }

  /**
   * Draws a sprite, using its frame strip when it has one. `offset` shifts the strip in time so
   * two of the same thing do not move together. Calm mode shows the still sprite.
   */
  function drawAnimated(key: SpriteKey, x: number, y: number, time: number, calm: boolean, offset = 0): boolean {
    const anim = SPRITE_ANIMS[key];
    const sheet = anim && !calm ? sprite(anim.sheet) : undefined;
    if (!anim || !sheet) return drawSprite(key, x, y);
    const size = sheet.height;
    const frame = animFrame(anim, time + offset);
    ctx.drawImage(sheet, frame * size, 0, size, size, Math.round(x), Math.round(y), size, size);
    return true;
  }

  /** Draws one frame of an effect with its anchor on (x, y). False when there is nothing to draw. */
  function drawVfx(strip: VfxStrip, frame: number, x: number, y: number, flip = false): boolean {
    const sheet = sprite(strip.sheet);
    if (!sheet || frame < 0 || frame >= strip.frames) return false;
    const { width, height, anchor } = strip;
    if (!flip) {
      ctx.drawImage(sheet, frame * width, 0, width, height, Math.round(x) - anchor.x, Math.round(y) - anchor.y, width, height);
      return true;
    }
    ctx.save();
    ctx.translate(Math.round(x) + 1, Math.round(y) - anchor.y);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, frame * width, 0, width, height, -anchor.x, 0, width, height);
    ctx.restore();
    return true;
  }

  function text(str: string, x: number, y: number, color: string, align: CanvasTextAlign = 'center'): void {
    ctx.font = '8px monospace';
    ctx.textAlign = align;
    ctx.fillStyle = COLOR.ink;
    ctx.fillText(str, Math.round(x) + 1, Math.round(y) + 1);
    ctx.fillStyle = color;
    ctx.fillText(str, Math.round(x), Math.round(y));
  }

  function blob(cx: number, cy: number, w: number, h: number, top: string, belly: string): void {
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(cx, cy + h * 0.15, w * 0.5, h * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = top;
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.2, cy, w * 0.26, h * 0.4, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + w * 0.08, cy - h * 0.14, w * 0.3, h * 0.46, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + w * 0.28, cy + h * 0.04, w * 0.2, h * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBackground(game: Game): void {
    if (!drawSprite('scene.desk', 0, 0)) {
      ctx.fillStyle = COLOR.inkSoft;
      ctx.fillRect(0, 0, SCENE.width, SCENE.height);
      // Window, upper right.
      ctx.fillStyle = '#77779a';
      ctx.fillRect(250, 6, 64, 78);
      ctx.fillStyle = COLOR.sky;
      ctx.fillRect(254, 10, 56, 70);
      // Shelf, upper left.
      ctx.fillStyle = COLOR.wood;
      ctx.fillRect(0, 76, 38, 4);
      // Desk.
      ctx.fillStyle = COLOR.wood;
      ctx.fillRect(0, 248, SCENE.width, 40);
      ctx.fillStyle = COLOR.woodLight;
      ctx.fillRect(0, 248, SCENE.width, 3);
    }
    // Sealed jars on the shelf.
    const jars = Math.min(game.state.shelf.length, 12);
    for (let i = 0; i < jars; i++) {
      const x = 3 + (i % 3) * 12;
      const y = 62 - Math.floor(i / 3) * 16;
      ctx.fillStyle = COLOR.glass;
      ctx.fillRect(x, y + 3, 9, 11);
      ctx.fillStyle = COLOR.green;
      ctx.fillRect(x + 1, y + 9, 7, 4);
      // The lid shows the jar's grade.
      ctx.fillStyle = LID_COLORS[lidGrade(game.state.shelf[i]?.corks ?? 0)] ?? LID_COLORS[0];
      ctx.fillRect(x + 1, y, 7, 3);
    }
    // Stickers along the front edge of the desk, in the order they were earned, each in its set's colour.
    game.state.stickers.forEach((id, i) => {
      const x = STICKER_STRIP.x + (i % STICKER_STRIP.perRow) * 6;
      const y = STICKER_STRIP.y + Math.floor(i / STICKER_STRIP.perRow) * 6;
      ctx.fillStyle = COLOR.ink;
      ctx.fillRect(x, y, 5, 5);
      ctx.fillStyle = STICKER_SETS[STICKERS[id].set].color;
      ctx.fillRect(x, y, 4, 4);
    });
  }

  function drawSky(game: Game, time: number): void {
    const { state } = game;
    const storm = state.storm ? 1 : 0;
    const look = BIOMES[state.biome].look;
    const top = mix(look.skyTop, '#3a3350', storm);
    const low = mix(look.skyLow, '#4a4a68', storm);
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = mix(top, low, i / (bands - 1));
      ctx.fillRect(SKY.x, SKY.y + Math.floor((SKY.h * i) / bands), SKY.w, Math.ceil(SKY.h / bands) + 1);
    }
    // The tile band shares the sky's lowest colour so tiles sit on open air.
    ctx.fillStyle = low;
    ctx.fillRect(JAR.x, TILES_Y, JAR.width, JAR.bands.tiles);

    if (hasEffect(state, 'sunbeam')) {
      ctx.fillStyle = 'rgba(255, 243, 209, 0.28)';
      ctx.beginPath();
      ctx.moveTo(JAR.x + JAR.width, JAR.y);
      ctx.lineTo(JAR.x + JAR.width, JAR.y + 50);
      ctx.lineTo(JAR.x + 70 + Math.sin(time) * 4, SOIL_Y);
      ctx.lineTo(JAR.x + 10 + Math.sin(time) * 4, SOIL_Y);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** A Sunshower puts a rainbow across the sky. It fades in and out rather than snapping. */
  function drawRainbow(game: Game, time: number, dt: number): void {
    const on = game.state.storm?.sunshower ?? false;
    rainbow = Math.max(0, Math.min(1, rainbow + (on ? dt * 2 : -dt * 1.5)));
    if (rainbow <= 0) return;
    const cx = JAR.x + JAR.width / 2;
    const cy = TILES_Y + 26;
    const shimmer = game.settings.reducedMotion ? 0 : 0.08 * Math.sin(time * 6);
    ctx.lineWidth = 3;
    RAINBOW.forEach((color, i) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, rainbow * (0.62 + shimmer)));
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, 112 - i * 3, Math.PI, Math.PI * 2);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
  }

  /** A small "+12" over each tile now and then, so the rain visibly turns into Bloom. */
  function updateRainPops(game: Game, dt: number): void {
    const period = game.settings.reducedMotion ? RAIN_POP_SECONDS_CALM : RAIN_POP_SECONDS;
    const income = game.report.income;
    income.slots.forEach((slot, i) => {
      const timer = (rainPopTimers[i] ?? 0) + dt;
      if (timer < period) {
        rainPopTimers[i] = timer;
        return;
      }
      rainPopTimers[i] = timer - period;
      const earned = slot.base * income.mult * period;
      if (earned < 0.05) return;
      popCount += 1;
      const jitter = (hash(i, popCount) - 0.5) * 16;
      pops.push({ text: `+${formatNumber(earned)}`, x: slotCenterX(i) + jitter, y: TILES_Y + 20, age: 0, color: COLOR.bloom });
    });
  }

  function drawVapor(game: Game, time: number): void {
    const total = totalWater(game.state.water);
    const share = total > 0 ? game.state.water.vapor / total : 0;
    const count = Math.min(70, Math.round(90 * share));
    ctx.fillStyle = 'rgba(227, 246, 245, 0.75)';
    for (let i = 0; i < count; i++) {
      const speed = 6 + 10 * hash(i, 1);
      const travel = (time * speed + hash(i, 2) * SKY.h) % SKY.h;
      const x = SKY.x + 2 + hash(i, 3) * (SKY.w - 5) + Math.sin(time * 1.5 + i) * 2;
      const y = TILES_Y - 2 - travel;
      const size = hash(i, 4) > 0.6 ? 2 : 1;
      ctx.fillRect(Math.round(x), Math.round(y), size, size);
    }
  }

  function drawClouds(game: Game, time: number, dt: number): void {
    const { state, report } = game;
    const total = totalWater(state.water);
    const share = total > 0 ? state.water.cloud / total : 0;

    let target = 0;
    report.weights.forEach((weight, i) => {
      target += weight * slotCenterX(i);
    });
    if (target === 0) target = JAR.x + JAR.width / 2;
    cloudX += (target - cloudX) * Math.min(1, dt * 3);

    const width = Math.min(180, 30 + 190 * Math.sqrt(share));
    const cy = SKY.y + 46 + Math.sin(time * 0.8) * 2;
    const key: SpriteKey = width < 60 ? 'cloud.rain.s' : width < 100 ? 'cloud.rain.m' : 'cloud.rain.l';
    const image = sprite(key);
    const half = image ? image.width / 2 : width / 2;
    const cx = Math.max(JAR.x + half + 1, Math.min(JAR.x + JAR.width - half - 1, cloudX));
    if (image) ctx.drawImage(image, Math.round(cx - image.width / 2), Math.round(cy - image.height / 2));
    else blob(cx, cy, width, width * 0.42, '#ffffff', '#b4b4cc');

    if (thunderEnabled(state)) {
      const cap = thunderCap(state);
      const fill = cap > 0 ? Math.min(1, state.water.thunder / cap) : 0;
      const ripe = isRipe(state);
      const r = THUNDER_RECT;
      const pulse = ripe ? 0.75 + 0.25 * Math.sin(time * 8) : 1;
      ctx.globalAlpha = (0.25 + 0.75 * fill) * pulse;
      const lit = ripe || state.storm !== null;
      if (!drawSprite(lit ? 'cloud.thunder.lit' : 'cloud.thunder', r.x - 2, r.y - 6)) {
        blob(r.x + r.w / 2, r.y + r.h / 2 - 4, r.w * (0.6 + 0.4 * fill), r.h * 0.8, lit ? '#77779a' : '#4a4a68', '#3a3350');
      }
      ctx.globalAlpha = 1;
      if (!state.storm) {
        // Charge bar under the thunderhead.
        ctx.fillStyle = COLOR.ink;
        ctx.fillRect(r.x + 14, r.y + r.h - 4, 64, 4);
        ctx.fillStyle = ripe ? COLOR.bloom : '#b4b4cc';
        ctx.fillRect(r.x + 15, r.y + r.h - 3, Math.round(62 * state.thunderCharge), 2);
        if (ripe) text('CLICK!', r.x + r.w / 2, r.y + r.h + 8, COLOR.bloom);
      }
    }
  }

  /** Wind streaks across the sky. More of them, and brighter, the stronger the Gust. */
  function drawGustStreaks(game: Game, time: number): void {
    const gust = game.state.gust;
    if (gust < GUST_STREAKS_FROM || game.settings.reducedMotion) return;
    const strip = VFX.gust;
    const count = Math.min(GUST_STREAK_SPOTS.length, 1 + Math.floor(gust * GUST_STREAK_SPOTS.length));
    ctx.globalAlpha = Math.min(1, 0.3 + 0.7 * gust);
    for (let i = 0; i < count; i++) {
      const spot = GUST_STREAK_SPOTS[i];
      if (!spot) continue;
      const frame = Math.floor(time * strip.fps * (0.7 + 0.6 * gust) + i * 4) % strip.frames;
      drawVfx(strip, frame, SKY.x + spot.x, SKY.y + spot.y);
    }
    ctx.globalAlpha = 1;
  }

  /** Small splashes where the rain lands. As many as the rain on that slot deserves. */
  function drawSplashes(game: Game, time: number): void {
    if (game.settings.reducedMotion) return;
    const strip = VFX.splash;
    game.report.income.slots.forEach((slot, i) => {
      const streaks = Math.min(14, Math.round(4 * Math.log10(1 + 10 * slot.rain)));
      const count = Math.min(2, Math.ceil(streaks / 6));
      for (let s = 0; s < count; s++) {
        const period = 0.8 + 0.6 * hash(i * 13 + s, 8);
        const clock = time + hash(i * 13 + s, 9) * period;
        const round = Math.floor(clock / period);
        const frame = Math.floor((clock - round * period) * strip.fps);
        const x = JAR.x + i * TILE_SIZE + 8 + hash(i * 13 + s, round) * (TILE_SIZE - 16);
        const y = TILES_Y + 26 + hash(round, i * 13 + s) * 8;
        drawVfx(strip, frame, x, y);
      }
    });
  }

  function drawRain(game: Game, time: number): void {
    const top = SKY.y + 54;
    const height = TILES_Y + 14 - top;
    if (snowing(game.state) && !game.state.storm) {
      // Snow: the same amount as the rain it stands for, falling slowly and drifting.
      ctx.fillStyle = '#f4f8fb';
      game.report.income.slots.forEach((slot, i) => {
        const count = Math.min(14, Math.round(4 * Math.log10(1 + 10 * slot.rain)));
        for (let s = 0; s < count; s++) {
          const speed = 26 * (0.8 + 0.4 * hash(i * 31 + s, 5));
          const y = top + ((time * speed + hash(i * 31 + s, 6) * height) % height);
          const sway = game.settings.reducedMotion ? 0 : Math.sin(time * 1.5 + s * 2.1 + i) * 2;
          const x = JAR.x + i * TILE_SIZE + 3 + hash(i * 31 + s, 7) * (TILE_SIZE - 7) + sway;
          ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
        }
      });
      return;
    }
    ctx.fillStyle = game.state.storm ? COLOR.glass : COLOR.water;
    game.report.income.slots.forEach((slot, i) => {
      const count = Math.min(14, Math.round(4 * Math.log10(1 + 10 * slot.rain)));
      for (let s = 0; s < count; s++) {
        const speed = 110 * (0.8 + 0.4 * hash(i * 31 + s, 5));
        const y = top + ((time * speed + hash(i * 31 + s, 6) * height) % height);
        const x = JAR.x + i * TILE_SIZE + 2 + hash(i * 31 + s, 7) * (TILE_SIZE - 5);
        ctx.fillRect(Math.round(x), Math.round(y), 1, 4);
      }
    });
  }

  function drawTilePlaceholder(tile: TileId, x: number, y: number, slot: number): void {
    const c = TILE_COLORS[tile];
    ctx.fillStyle = c.ground;
    ctx.fillRect(x, y + 30, TILE_SIZE, 18);
    ctx.fillStyle = c.top;
    if (tile === 'meadow') {
      ctx.fillRect(x, y + 26, TILE_SIZE, 6);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? '#f5a3b7' : '#f4c13a';
        ctx.fillRect(x + 4 + i * 7 + Math.round(hash(slot, i) * 3), y + 22 + Math.round(hash(i, slot) * 3), 2, 2);
      }
    } else if (tile === 'fern') {
      for (let i = 0; i < 5; i++) {
        const fx = x + 5 + i * 9;
        ctx.beginPath();
        ctx.moveTo(fx, y + 32);
        ctx.lineTo(fx + 4, y + 8 + (i % 2) * 6);
        ctx.lineTo(fx + 8, y + 32);
        ctx.fill();
      }
    } else if (tile === 'village') {
      for (let i = 0; i < 3; i++) {
        const hx = x + 4 + i * 15;
        ctx.fillStyle = '#fff3d1';
        ctx.fillRect(hx + 3, y + 20, 6, 10);
        ctx.fillStyle = c.top;
        ctx.fillRect(hx, y + 14 + (i % 2) * 2, 12, 7);
        ctx.fillStyle = '#f4c13a';
        ctx.fillRect(hx + 5, y + 23, 2, 3);
      }
    } else if (tile === 'mangrove') {
      // Shallow water, arching roots and round crowns.
      ctx.fillStyle = '#3a7ca8';
      ctx.fillRect(x, y + 30, TILE_SIZE, 4);
      for (let i = 0; i < 2; i++) {
        const mx = x + 8 + i * 20;
        const up = (i + slot) % 2;
        ctx.fillStyle = '#7a4a32';
        ctx.fillRect(mx + 5, y + 16, 2, 14);
        ctx.fillRect(mx, y + 24, 2, 8);
        ctx.fillRect(mx + 10, y + 24, 2, 8);
        ctx.fillRect(mx, y + 23, 12, 1);
        ctx.fillStyle = c.top;
        ctx.fillRect(mx - 2, y + 8 + up * 2, 16, 9);
        ctx.fillRect(mx + 1, y + 5 + up * 2, 10, 4);
      }
    } else if (tile === 'reef') {
      // Clear shallows over coral heads.
      ctx.fillStyle = '#4f9bc4';
      ctx.fillRect(x, y + 25, TILE_SIZE, 7);
      for (let i = 0; i < 5; i++) {
        const rx = x + 3 + i * 9;
        const tall = 4 + Math.round(hash(slot, i) * 5);
        ctx.fillStyle = i % 2 ? '#f5a3b7' : c.top;
        ctx.fillRect(rx, y + 32 - tall, 5, tall);
        ctx.fillRect(rx - 1, y + 34 - tall, 7, 2);
      }
    } else if (tile === 'lighthouse') {
      // A striped tower on a rock, with a lamp at the top.
      ctx.fillStyle = '#4a4a68';
      ctx.fillRect(x + 12, y + 26, 24, 6);
      ctx.fillStyle = c.top;
      ctx.fillRect(x + 19, y + 8, 10, 20);
      ctx.fillStyle = '#d9456b';
      ctx.fillRect(x + 19, y + 13, 10, 3);
      ctx.fillRect(x + 19, y + 21, 10, 3);
      ctx.fillStyle = '#4a4a68';
      ctx.fillRect(x + 18, y + 3, 12, 2);
      ctx.fillStyle = '#f4c13a';
      ctx.fillRect(x + 20, y + 5, 8, 3);
    } else if (tile === 'tidepool') {
      // Dark rock with pools of clear water in it.
      ctx.fillStyle = '#4a4a68';
      ctx.fillRect(x + 2, y + 24, 44, 8);
      ctx.fillRect(x + 8, y + 20, 14, 4);
      ctx.fillRect(x + 30, y + 21, 10, 3);
      ctx.fillStyle = c.top;
      ctx.fillRect(x + 6, y + 26, 12, 4);
      ctx.fillRect(x + 24, y + 27, 16, 3);
      ctx.fillStyle = '#e3f6f5';
      ctx.fillRect(x + 8, y + 26, 4, 1);
      ctx.fillRect(x + 27, y + 27, 5, 1);
    } else if (tile === 'peak') {
      // A grey mountain with a lower shoulder. The snow on it is drawn from the jar's numbers, over this.
      ctx.fillStyle = '#6f7389';
      for (let row = 0; row < 26; row++) {
        const half = 2 + Math.round(row * 0.8);
        ctx.fillRect(x + 24 - half, y + 6 + row, half * 2, 1);
      }
      ctx.fillStyle = '#5b5e74';
      for (let row = 0; row < 14; row++) {
        const half = 1 + Math.round(row * 0.7);
        ctx.fillRect(x + 37 - half, y + 18 + row, Math.min(half * 2, x + TILE_SIZE - (x + 37 - half)), 1);
      }
      ctx.fillStyle = '#5b5e74';
      ctx.fillRect(x + 24, y + 6, 1, 26);
    } else if (tile === 'hotSpring') {
      // A ring of stones round warm water, with steam going up.
      ctx.fillStyle = '#6f7389';
      ctx.fillRect(x + 6, y + 24, 36, 8);
      ctx.fillRect(x + 10, y + 22, 28, 2);
      ctx.fillStyle = c.top;
      ctx.fillRect(x + 10, y + 25, 28, 5);
      ctx.fillStyle = '#e3f6f5';
      ctx.fillRect(x + 13, y + 26, 6, 1);
      ctx.fillRect(x + 27, y + 28, 7, 1);
      for (let i = 0; i < 3; i++) {
        const sx = x + 14 + i * 9;
        const up = Math.round(hash(slot, i) * 4);
        ctx.fillRect(sx, y + 14 - up, 2, 3);
        ctx.fillRect(sx + 2, y + 9 - up, 2, 3);
        ctx.fillRect(sx, y + 4 - up, 2, 3);
      }
    } else if (tile === 'mesa') {
      // A flat-topped rock with a stepped side and a band of paler stone.
      ctx.fillRect(x + 6, y + 12, 30, 18);
      ctx.fillRect(x + 3, y + 20, 40, 10);
      ctx.fillStyle = '#f2d59b';
      ctx.fillRect(x + 6, y + 12, 30, 2);
      ctx.fillStyle = c.ground;
      ctx.fillRect(x + 6, y + 18, 30, 1);
      ctx.fillRect(x + 3, y + 25, 40, 1);
    } else if (tile === 'cactus') {
      for (let i = 0; i < 3; i++) {
        const cx = x + 7 + i * 14;
        const tall = 14 + Math.round(hash(slot, i) * 6);
        ctx.fillStyle = c.top;
        ctx.fillRect(cx, y + 30 - tall, 4, tall);
        ctx.fillRect(cx - 3, y + 30 - tall + 6, 3, 2);
        ctx.fillRect(cx - 3, y + 30 - tall + 3, 2, 4);
        ctx.fillRect(cx + 4, y + 30 - tall + 9, 3, 2);
        ctx.fillRect(cx + 5, y + 30 - tall + 6, 2, 4);
        ctx.fillStyle = '#f5a3b7';
        ctx.fillRect(cx + 1, y + 29 - tall, 2, 1);
      }
    } else {
      ctx.fillRect(x, y + 30, TILE_SIZE, 2);
    }
  }

  function drawTiles(game: Game, time: number): void {
    const { state, report } = game;
    state.slots.forEach((slot, i) => {
      const x = JAR.x + i * TILE_SIZE;
      const y = TILES_Y;
      if (!slot.unlocked) {
        const closed = slotOpensIn(i, state.biome) ? undefined : BIOMES[state.biome].closedGround;
        if (closed) {
          // Ground this kind of jar never opens: open water with a slow swell.
          const swell = game.settings.reducedMotion ? 0 : time;
          ctx.fillStyle = closed.color;
          ctx.fillRect(x, y + 30, TILE_SIZE, 18);
          ctx.fillStyle = 'rgba(227, 246, 245, 0.5)';
          for (let w = 0; w < 4; w++) {
            ctx.fillRect(x + 4 + w * 11 + Math.round(Math.sin(swell * 1.3 + w + i) * 2), y + 33 + (w % 2) * 7, 6, 1);
          }
        } else if (!drawSprite('tile.locked', x, y)) {
          ctx.fillStyle = '#77779a';
          ctx.fillRect(x, y + 30, TILE_SIZE, 18);
          ctx.fillStyle = '#4a4a68';
          ctx.fillRect(x + 19, y + 34, 10, 8);
          ctx.strokeStyle = '#4a4a68';
          ctx.strokeRect(x + 21.5, y + 29.5, 5, 6);
        }
        return;
      }
      const info = report.income.slots[i];
      const flooded = info?.flooded ?? false;
      const def = tileRules(TILES[slot.tile], slot.level);
      // A Fern Grove that is not getting its share of rain droops, and shelters its neighbours less.
      const thirsty = def.neighborNeedsShare !== undefined && tileWatered(def, info?.weight ?? 0) < THIRSTY_BELOW;
      // Dry ground, or a full store, that a Storm is paying extra for is drawn in flower.
      const blooming = state.storm !== null && def.stormBonus !== undefined && slot.dry > 0;
      const key =
        flooded && slot.tile === 'village'
          ? 'tile.village.flooded'
          : thirsty
            ? `${def.sprite}.dry`
            : blooming
              ? `${def.sprite}.bloom`
              : def.sprite;
      const calm = game.settings.reducedMotion;
      if (!isSpriteKey(key) || !drawAnimated(key, x, y, time, calm, i * 0.7)) drawTilePlaceholder(slot.tile, x, y, i);
      if (flooded) {
        ctx.fillStyle = 'rgba(79, 155, 196, 0.45)';
        ctx.fillRect(x, y + 34 + Math.round(Math.sin(time * 3 + i)), TILE_SIZE, 14);
      }
      if (def.thawBonus !== undefined && slot.dry > 0) {
        // The snowpack: the snow line comes down the mountain as it builds. The summit is white in the
        // picture already, so the snow drawn here starts where that ends.
        const deep = Math.round(10 + 13 * slot.dry);
        for (let row = 0; row < deep; row++) {
          const left = 23 - row;
          const lit = Math.ceil((row + 1) * 0.45);
          const right = 25 + Math.ceil((row + 1) * 0.85);
          // A ragged lower edge, so the line reads as snow and not as a ruler.
          const ragged = row >= deep - 2 ? 1 + Math.round(hash(i, row) * 2) : 0;
          ctx.fillStyle = '#f4f8fb';
          ctx.fillRect(x + left + ragged, y + 8 + row, 24 + lit - left - ragged, 1);
          ctx.fillStyle = '#c9dceb';
          ctx.fillRect(x + 24 + lit, y + 8 + row, Math.max(0, right - 24 - lit - ragged), 1);
        }
      }
      if (tileHasMeter(def)) {
        // The tile's meter: how dry the ground is, how full the store, how far in the tide, or how deep the snow.
        ctx.fillStyle = COLOR.ink;
        ctx.fillRect(x + 3, y + 42, 22, 4);
        ctx.fillStyle = blooming ? COLOR.bloom : COLOR.paper;
        ctx.fillRect(x + 4, y + 43, Math.round(20 * slot.dry), 2);
      }
      if (slot.level > 1) text(`L${slot.level}`, x + TILE_SIZE - 2, y + 46, COLOR.paper, 'right');
      // One pip for each perk the tile has reached, above its level.
      for (let pip = 0; pip < tilePerkCount(slot.level); pip++) {
        const px = x + TILE_SIZE - 6 - pip * 5;
        ctx.fillStyle = COLOR.ink;
        ctx.fillRect(px - 1, y + 33, 5, 5);
        ctx.fillStyle = COLOR.bloom;
        ctx.fillRect(px, y + 34, 3, 3);
      }
    });

    const focus = state.focusSlot;
    if (focus !== null) {
      const fx = slotCenterX(focus);
      ctx.fillStyle = COLOR.paper;
      ctx.beginPath();
      ctx.moveTo(fx - 4, TILES_Y - 8);
      ctx.lineTo(fx + 4, TILES_Y - 8);
      ctx.lineTo(fx, TILES_Y - 3);
      ctx.fill();
    }
    ctx.strokeStyle = COLOR.bloom;
    ctx.lineWidth = 1;
    ctx.strokeRect(JAR.x + game.selectedSlot * TILE_SIZE + 0.5, TILES_Y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
  }

  /**
   * Fog lying on the tiles, drawn from the sim's numbers: how high it stands is its share of the
   * jar's water, and how solid it looks is how settled it is. Fresh fog is thin and in tatters.
   */
  function drawFog(game: Game, time: number): void {
    const { state } = game;
    const total = totalWater(state.water);
    const share = total > 0 ? state.water.fog / total : 0;
    if (share < 0.003) return;
    const settle = Math.max(0, Math.min(1, state.fogSettle));
    const height = Math.round(6 + 26 * Math.min(1, share / BALANCE.fog.maxShare));
    const drift = game.settings.reducedMotion ? 0 : time;
    const bottom = TILES_Y + 32;
    const STRIP = 6;
    for (let row = 0; row < height; row += 2) {
      const thin = 1 - row / (height + 4);
      ctx.fillStyle = `rgba(227, 246, 245, ${((0.2 + 0.5 * settle) * thin).toFixed(3)})`;
      const slide = drift * (3 + (row % 4));
      for (let x = -STRIP; x < JAR.width + STRIP; x += STRIP) {
        // The top rolls slowly, so it reads as banks of fog and not as a tinted box.
        if (row > height * (0.72 + 0.28 * Math.sin(x * 0.07 + drift * 0.35))) continue;
        // Unsettled fog has holes in it that close as the air calms.
        if (hash(row * 7 + 3, Math.floor((x + slide) / STRIP)) < (1 - settle) * 0.55) continue;
        const left = Math.max(JAR.x, Math.round(JAR.x + x - (slide % STRIP)));
        const right = Math.min(JAR.x + JAR.width, Math.round(JAR.x + x - (slide % STRIP)) + STRIP);
        if (right > left) ctx.fillRect(left, bottom - row, right - left, 2);
      }
    }
  }

  /**
   * Steam a Kettle has lent the jar: pale wisps climbing the sky. How many there are and how solid
   * they look is the steam's size against the jar's own water, so they thin out to nothing as it leaves.
   */
  function drawSteam(game: Game, time: number): void {
    const { state } = game;
    if (state.steam <= 0) return;
    const own = totalWater(state.water) - state.steam;
    const strength = own > 0 ? Math.min(1, state.steam / (own * 0.5)) : 1;
    const wisps = Math.max(3, Math.round(10 * strength));
    const climb = TILES_Y - SKY.y;
    const drift = game.settings.reducedMotion ? 0 : time;
    for (let i = 0; i < wisps; i++) {
      const phase = (drift * 0.22 + hash(i, 11)) % 1;
      const x = JAR.x + 10 + hash(i, 5) * (JAR.width - 24) + Math.sin(drift * 1.4 + i * 2.1) * 3;
      const y = TILES_Y - phase * climb;
      const alpha = 0.45 * strength * Math.sin(Math.PI * phase);
      ctx.fillStyle = `rgba(244, 252, 250, ${alpha.toFixed(3)})`;
      ctx.fillRect(Math.round(x), Math.round(y), 6, 6);
      ctx.fillRect(Math.round(x) + 2, Math.round(y) - 5, 5, 6);
      ctx.fillRect(Math.round(x) - 1, Math.round(y) - 10, 4, 6);
    }
  }

  function drawGround(game: Game, time: number): void {
    const { water } = game.state;
    const total = totalWater(water);
    const soilShare = total > 0 ? (water.soil + water.canopy) / total : 0;
    const poolShare = total > 0 ? water.pool / total : 0;

    ctx.fillStyle = mix(BIOMES[game.state.biome].look.soil, '#2f2a3a', Math.min(1, soilShare * 2.5));
    ctx.fillRect(JAR.x, SOIL_Y, JAR.width, JAR.bands.soil);

    // Pool: an empty basin with the water level showing the pool's share of all water.
    ctx.fillStyle = '#3a3350';
    ctx.fillRect(JAR.x, POOL_Y, JAR.width, JAR.bands.pool);
    const level = Math.max(2, Math.round(JAR.bands.pool * Math.min(1, poolShare)));
    ctx.fillStyle = COLOR.waterDeep;
    ctx.fillRect(JAR.x, JAR_BOTTOM - level, JAR.width, level);
    ctx.fillStyle = COLOR.water;
    for (let x = 0; x < JAR.width; x += 4) {
      const wave = Math.round(Math.sin(time * 2 + x * 0.3));
      ctx.fillRect(JAR.x + x, JAR_BOTTOM - level + wave, 4, 2);
    }
  }

  function jarPath(): void {
    ctx.beginPath();
    ctx.roundRect(JAR.x, JAR.y, JAR.width, JAR.height, JAR_RADII);
  }

  /** Shadow under the jar and the tinted glass behind its contents. */
  function drawJarBack(): void {
    if (drawSprite('jar.back', JAR.x - 12, JAR.y - 36)) return;
    ctx.fillStyle = 'rgba(31, 26, 43, 0.35)';
    ctx.beginPath();
    ctx.ellipse(JAR.x + JAR.width / 2, JAR_BOTTOM + 2, JAR.width / 2 + 6, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(159, 216, 230, 0.35)';
    ctx.fillRect(NECK.x, NECK.y, NECK.w, NECK.h + 2);
  }

  function drawGlass(): void {
    if (drawSprite('jar.front', JAR.x - 12, JAR.y - 36)) return;
    // Body outline.
    ctx.strokeStyle = COLOR.ink;
    ctx.lineWidth = 4;
    jarPath();
    ctx.stroke();
    ctx.strokeStyle = COLOR.glass;
    ctx.lineWidth = 2;
    jarPath();
    ctx.stroke();
    // Neck.
    ctx.strokeStyle = COLOR.glass;
    ctx.lineWidth = 2;
    ctx.strokeRect(NECK.x, NECK.y, NECK.w, NECK.h);
    // Highlights on the glass.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(JAR.x + 7, JAR.y + 20, 3, JAR.height - 70);
    ctx.fillRect(JAR.x + 13, JAR.y + 20, 1, JAR.height - 110);
    ctx.fillRect(JAR.x + JAR.width - 10, JAR.y + 60, 2, 40);
    // Cork.
    ctx.fillStyle = COLOR.ink;
    ctx.fillRect(NECK.x - 4, NECK.y - 13, NECK.w + 8, 14);
    ctx.fillStyle = '#d9a877';
    ctx.fillRect(NECK.x - 2, NECK.y - 11, NECK.w + 4, 10);
    ctx.fillStyle = '#b0764a';
    ctx.fillRect(NECK.x - 2, NECK.y - 4, NECK.w + 4, 3);
    ctx.fillStyle = '#f2d59b';
    ctx.fillRect(NECK.x + 2, NECK.y - 10, NECK.w - 4, 1);
  }

  function drawGadgets(game: Game, time: number): void {
    for (const id of GADGET_IDS) {
      const count = game.state.gadgets[id];
      if (count <= 0) continue;
      const anchor = GADGET_ANCHORS[id];
      const key = GADGETS[id].sprite;
      const pulse = pulses.get(id);
      const hop = pulse === undefined ? 0 : -Math.round(5 * Math.sin((pulse / PULSE_SECONDS) * Math.PI));
      const bob = (id === 'dropper' ? Math.round(Math.sin(time * 2) * 1) : 0) + hop;
      if (!isSpriteKey(key) || !drawAnimated(key, anchor.x, anchor.y + bob, time, game.settings.reducedMotion)) {
        ctx.fillStyle = '#d9a877';
        ctx.fillRect(anchor.x + 6, anchor.y + 6 + bob, 20, 20);
        ctx.fillStyle = COLOR.ink;
        ctx.font = '8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(GADGETS[id].name.slice(0, 2), anchor.x + 16, anchor.y + 19 + bob);
      }
      if (count > 1) text(`×${count}`, anchor.x + 31, anchor.y + 31, COLOR.paper, 'right');
    }
  }

  /** Things on the desk that are there or not, with no count. Nothing is drawn until the art exists. */
  function drawProps(game: Game): void {
    if (hasFlag(game.state, 'fog')) drawSprite('prop.coldSaucer', COLD_SAUCER.x, COLD_SAUCER.y);
  }

  function drawDeskEvent(game: Game, time: number): void {
    const pending = game.state.deskEvent;
    if (!pending) return;
    const r = DESK_EVENT_RECT;
    const bob = Math.round(Math.sin(time * 5) * 2);
    ctx.fillStyle = 'rgba(244, 193, 58, 0.35)';
    ctx.beginPath();
    ctx.arc(r.x + 16, r.y + 16 + bob, 16 + Math.sin(time * 5) * 2, 0, Math.PI * 2);
    ctx.fill();
    const key = DESK_EVENTS[pending.id].sprite;
    if (!isSpriteKey(key) || !drawSprite(key, r.x, r.y + bob)) {
      ctx.fillStyle = DESK_EVENTS[pending.id].tint;
      ctx.beginPath();
      ctx.arc(r.x + 16, r.y + 16 + bob, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    text('CATCH!', r.x + 16, r.y + 42, COLOR.bloom);
  }

  /**
   * Which frame of the bolt strip to show: it creeps down, holds as a flickering strike for as
   * long as it can be caught, and fades just before it is gone.
   */
  function boltFrame(bolt: { id: number; ttl: number }, time: number, calm: boolean): number {
    const age = BALANCE.storm.boltLifetime - bolt.ttl;
    if (age < BOLT_LEAD_SECONDS) return Math.min(3, Math.floor((age / BOLT_LEAD_SECONDS) * 4));
    if (bolt.ttl < BOLT_FADE_SECONDS) return 10 - Math.min(3, Math.floor((bolt.ttl / BOLT_FADE_SECONDS) * 4));
    return calm ? 4 : 4 + ((Math.floor(time * 12) + bolt.id) % 3);
  }

  function drawBolts(game: Game, time: number): void {
    const storm = game.state.storm;
    // Bolt ids start again after a reset or an import. Follow them down as well as up.
    if (game.state.nextBoltId <= lastBoltId) lastBoltId = 0;
    if (!storm) return;
    for (const bolt of storm.bolts) {
      if (bolt.id > lastBoltId) {
        lastBoltId = bolt.id;
        flash = 1;
      }
      const x = slotCenterX(bolt.slot);
      if (!drawVfx(VFX.bolt, boltFrame(bolt, time, game.settings.reducedMotion), x, TILES_Y + 20, bolt.id % 2 === 1)) {
        ctx.strokeStyle = bolt.ttl > 0.4 || Math.sin(time * 40) > 0 ? COLOR.bloom : '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        let px = x + (hash(bolt.id, 1) - 0.5) * 30;
        let py = SKY.y + 30;
        ctx.moveTo(px, py);
        for (let seg = 1; seg <= 5; seg++) {
          px = x + (seg === 5 ? 0 : (hash(bolt.id, seg + 1) - 0.5) * 22);
          py = SKY.y + 30 + ((TILES_Y + 20 - SKY.y - 30) * seg) / 5;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      // Catch target.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, TILES_Y + 16, 6 + 8 * (bolt.ttl / BALANCE.storm.boltLifetime), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (storm.combo > 1) text(`COMBO ×${storm.combo}`, JAR.x + JAR.width / 2, JAR.y + 12, COLOR.bloom);
  }

  function drawCursor(game: Game, time: number, cursor: { x: number; y: number } | null): void {
    if (!cursor || !inRect(cursor.x, cursor.y, SKY)) return;
    const gust = game.state.gust;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 + 0.6 * gust})`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const a = time * (4 + 6 * gust) + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, 5 + i * 3, a, a + 1.6);
      ctx.stroke();
    }
  }

  function drawBursts(dt: number): void {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const burst = bursts[i];
      if (!burst) continue;
      burst.age += dt;
      if (!drawVfx(VFX.bloomPop, Math.floor(burst.age * VFX.bloomPop.fps), burst.x, burst.y)) bursts.splice(i, 1);
    }
  }

  function drawPops(dt: number): void {
    for (let i = pops.length - 1; i >= 0; i--) {
      const pop = pops[i];
      if (!pop) continue;
      pop.age += dt;
      if (pop.age > 1.3) {
        pops.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.min(1, (1.3 - pop.age) * 2);
      text(pop.text, pop.x, pop.y - pop.age * 18, pop.color);
      ctx.globalAlpha = 1;
    }
  }

  const scene: Scene = {
    cursor: null,
    pop(str, x, y, color = COLOR.bloom) {
      pops.push({ text: str, x, y, age: 0, color });
      bursts.push({ x, y: y + 8, age: 0 });
    },
    pulse(gadget) {
      pulses.set(gadget, 0);
    },
    draw(game, time, dt) {
      const calm = game.settings.reducedMotion;
      const shaking = game.state.storm !== null && !calm;
      ctx.save();
      if (shaking) ctx.translate(Math.round(Math.sin(time * 37)), Math.round(Math.cos(time * 29)));

      drawBackground(game);
      drawJarBack();
      ctx.save();
      jarPath();
      ctx.clip();
      drawSky(game, time);
      drawRainbow(game, time, dt);
      drawVapor(game, time);
      drawClouds(game, time, dt);
      drawGustStreaks(game, time);
      drawRain(game, time);
      drawTiles(game, time);
      drawFog(game, time);
      drawSteam(game, time);
      drawSplashes(game, time);
      drawGround(game, time);
      drawBolts(game, time);
      if (flash > 0 && !calm) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * flash})`;
        ctx.fillRect(JAR.x, JAR.y, JAR.width, JAR.height);
      }
      flash = Math.max(0, flash - dt * 6);
      ctx.restore();

      drawGlass();
      for (const [id, age] of pulses) {
        if (age + dt >= PULSE_SECONDS) pulses.delete(id);
        else pulses.set(id, age + dt);
      }
      drawProps(game);
      drawGadgets(game, time);
      drawDeskEvent(game, time);
      drawCursor(game, time, scene.cursor);
      updateRainPops(game, dt);
      while (pops.length > 40) pops.shift();
      while (bursts.length > 12) bursts.shift();
      drawBursts(dt);
      drawPops(dt);
      ctx.restore();
    },
  };
  return scene;
}
