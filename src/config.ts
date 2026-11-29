/**
 * Fixed layout and timing decisions from docs/GDD.md and docs/ART.md.
 * Balance numbers do not live here. They belong in src/data once M1 starts.
 */

/**
 * The smallest logical layout. It is scaled to fill the window, and whatever the window has beyond this
 * shape goes to the panels and the room around the scene (`fit` in main.ts).
 */
export const VIEW = { width: 640, height: 360 } as const;

/** Width of each side panel, in logical pixels, before the window gives it more. */
export const PANEL_WIDTH = 160;

/** The most a side panel widens on a wide window. Anything beyond goes around the scene. */
export const PANEL_GROW = 80;

/** Heights of the bars above and below the scene. */
export const BAR = { top: 32, bottom: 40 } as const;

/** The desk scene canvas. */
export const SCENE = { width: 320, height: 288 } as const;

/** The inside of the jar, positioned within the scene. */
export const JAR = {
  x: 40,
  y: 68,
  width: 240,
  height: 200,
  /** Heights of the stacked bands, top to bottom. They add up to `height`. */
  bands: { sky: 104, tiles: 48, soil: 8, pool: 40 },
} as const;

export const TILE_SIZE = 48;

/** Simulation steps per second (fixed timestep). */
export const TICK_HZ = 10;

/** Colours from art/palette.json that code-drawn elements use. */
export const COLOR = {
  ink: '#1f1a2b',
  inkSoft: '#3a3350',
  waterDeep: '#2f5d8a',
  water: '#4f9bc4',
  sky: '#9fd8e6',
  glass: '#e3f6f5',
  green: '#3f8f4f',
  soil: '#4a2f27',
  wood: '#7a4a32',
  woodLight: '#b0764a',
  paper: '#fff3d1',
  bloom: '#f4c13a',
} as const;
