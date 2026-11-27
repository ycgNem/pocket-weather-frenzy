/**
 * Sprite loading. Every sprite is optional: until its file exists the scene draws a
 * placeholder instead, so the game is playable before any art is made.
 * Keys match art/manifest.json. Paths are relative to public/. Only sprites the scene draws are
 * listed: dirt_wet, meadow_dry, village_dry, bog, hot_spring and shelf/jar exist on disk but nothing uses them
 * yet. The Peak's picture is a bonus tile from the M1 batch: its snowpack is drawn over it from the jar's numbers.
 * Pictures the panels show (stickers, Workbench nodes, Shelf jars) are in src/ui/art.ts.
 */
export const SPRITE_FILES = {
  'scene.desk': 'assets/scene/desk.png',
  'jar.back': 'assets/scene/jar_back.png',
  'jar.front': 'assets/scene/jar_front.png',
  'tile.dirt': 'assets/tiles/dirt.png',
  'tile.meadow': 'assets/tiles/meadow.png',
  'tile.fern': 'assets/tiles/fern.png',
  'tile.fern.dry': 'assets/tiles/fern_dry.png',
  'tile.village': 'assets/tiles/village.png',
  'tile.village.flooded': 'assets/tiles/village_flooded.png',
  'tile.locked': 'assets/tiles/locked.png',
  'tile.dune': 'assets/tiles/dune.png',
  'tile.dune.bloom': 'assets/tiles/dune_bloom.png',
  'tile.pond': 'assets/tiles/pond.png',
  'tile.peak': 'assets/tiles/peak.png',
  'gadget.sunLens': 'assets/gadgets/sun_lens.png',
  'gadget.dewCoil': 'assets/gadgets/dew_coil.png',
  'gadget.rainChime': 'assets/gadgets/rain_chime.png',
  'gadget.dripChannel': 'assets/gadgets/drip_channel.png',
  'gadget.dropper': 'assets/gadgets/dropper.png',
  'gadget.deskFan': 'assets/gadgets/desk_fan.png',
  'gadget.lightningRod': 'assets/gadgets/lightning_rod.png',
  'cloud.rain.s': 'assets/clouds/rain_s.png',
  'cloud.rain.m': 'assets/clouds/rain_m.png',
  'cloud.rain.l': 'assets/clouds/rain_l.png',
  'cloud.thunder': 'assets/clouds/thunderhead.png',
  'cloud.thunder.lit': 'assets/clouds/thunderhead_lit.png',
  'icon.sunbeam': 'assets/icons/sunbeam.png',
  'icon.draft': 'assets/icons/draft.png',
  'icon.moth': 'assets/icons/moth.png',
  'icon.kettle': 'assets/icons/kettle.png',
  'icon.lamp': 'assets/icons/lamp.png',
  'icon.cat': 'assets/icons/cat.png',
  'prop.coldSaucer': 'assets/props/cold_saucer.png',
  'anim.deskFan.spin': 'assets/gadgets/desk_fan_spin.png',
  'anim.rainChime.swing': 'assets/gadgets/rain_chime_swing.png',
  'anim.dropper.drip': 'assets/gadgets/dropper_drip.png',
  'anim.sunLens.glint': 'assets/gadgets/sun_lens_glint.png',
  'anim.village.lights': 'assets/tiles/village_lights.png',
  'vfx.bolt': 'assets/vfx/bolt.png',
  'vfx.splash': 'assets/vfx/splash.png',
  'vfx.bloomPop': 'assets/vfx/bloom_pop.png',
  'vfx.gust': 'assets/vfx/gust.png',
} as const;

export type SpriteKey = keyof typeof SPRITE_FILES;

/**
 * A strip of square frames in one row, played over a still sprite.
 * `order` is the playback order. With `every`, the strip plays once and then rests on the last
 * frame of `order` until that many seconds have passed. Without it, it loops.
 */
export interface SpriteAnim {
  sheet: SpriteKey;
  order: readonly number[];
  fps: number;
  every?: number;
}

/** Keyed by the still sprite each one replaces. Purely decorative: nothing here follows the sim. */
export const SPRITE_ANIMS: Partial<Record<SpriteKey, SpriteAnim>> = {
  'gadget.deskFan': { sheet: 'anim.deskFan.spin', order: [0, 1, 2, 3], fps: 12 },
  'gadget.rainChime': { sheet: 'anim.rainChime.swing', order: [0, 1, 2, 3, 2, 1], fps: 5 },
  'gadget.dropper': { sheet: 'anim.dropper.drip', order: [1, 2, 3, 4, 5, 6, 0], fps: 8, every: 4 },
  'gadget.sunLens': { sheet: 'anim.sunLens.glint', order: [1, 2, 3, 4, 0], fps: 8, every: 6 },
  'tile.village': { sheet: 'anim.village.lights', order: [0, 1, 2, 3, 2, 1], fps: 3 },
};

/** The frame of the strip to show `time` seconds in. */
export function animFrame(anim: SpriteAnim, time: number): number {
  const length = anim.order.length;
  const t = Math.max(0, time);
  const step = Math.floor((anim.every === undefined ? t : t % anim.every) * anim.fps);
  return anim.order[anim.every === undefined ? step % length : Math.min(step, length - 1)] ?? 0;
}

const loaded = new Map<SpriteKey, HTMLImageElement>();

/** Starts loading every sprite. Missing files are ignored. */
export function loadSprites(): void {
  for (const key of Object.keys(SPRITE_FILES) as SpriteKey[]) {
    const image = new Image();
    image.onload = () => loaded.set(key, image);
    image.src = `${import.meta.env.BASE_URL}${SPRITE_FILES[key]}`;
  }
}

/**
 * An effect strip: one row of frames. `anchor` is the point inside a frame that sits on the
 * target (where a bolt lands, where a drop hits).
 */
export interface VfxStrip {
  sheet: SpriteKey;
  width: number;
  height: number;
  frames: number;
  fps: number;
  anchor: { x: number; y: number };
}

/** Sizes and anchors as exported by the effects tool. See art/manifest.json, batch m1-07. */
export const VFX = {
  /** Frames 0 to 3 creep down, 4 to 6 are the strike, 7 to 10 fade. */
  bolt: { sheet: 'vfx.bolt', width: 54, height: 92, frames: 11, fps: 20, anchor: { x: 31, y: 87 } },
  splash: { sheet: 'vfx.splash', width: 27, height: 24, frames: 9, fps: 14, anchor: { x: 13, y: 12 } },
  bloomPop: { sheet: 'vfx.bloomPop', width: 28, height: 31, frames: 9, fps: 15, anchor: { x: 13, y: 20 } },
  gust: { sheet: 'vfx.gust', width: 58, height: 32, frames: 12, fps: 12, anchor: { x: 30, y: 15 } },
} as const satisfies Record<string, VfxStrip>;

/** The sprite if its file has loaded, otherwise undefined. */
export function sprite(key: SpriteKey): HTMLImageElement | undefined {
  return loaded.get(key);
}

export function isSpriteKey(key: string): key is SpriteKey {
  return key in SPRITE_FILES;
}
