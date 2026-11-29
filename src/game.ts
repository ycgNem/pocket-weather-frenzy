import type { OneShot } from './audio/audio';
import type { GadgetId } from './data/ids';
import type { StepReport } from './sim/tick';
import type { GameState } from './sim/types';
import type { NumberFormat } from './util/format';

export interface Settings {
  /** No screen shake or flashes. */
  reducedMotion: boolean;
  /** True once the player has set `reducedMotion` by hand. Until then the system preference decides. */
  motionChosen: boolean;
  /** Master volume, 0 to 1. */
  volume: number;
  music: boolean;
  numberFormat: NumberFormat;
  /** The tour step the player is on. `TOUR.length` once it is finished or skipped. */
  tourStep: number;
  /** Tips already shown, by id (`TIPS` in src/data/tutorial.ts). */
  tipsSeen: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  reducedMotion: false,
  motionChosen: false,
  volume: 0.6,
  music: true,
  numberFormat: 'short',
  tourStep: 0,
  tipsSeen: [],
};

/** A part of the jar under the pointer, for the info box. */
export type ScenePart =
  | { kind: 'sky' }
  | { kind: 'slot'; slot: number }
  | { kind: 'soil' }
  | { kind: 'pool' }
  | { kind: 'thunderhead' }
  | { kind: 'deskEvent' };

/** The one shared handle the scene, panels and input all read from. */
export interface Game {
  /** Replaced wholesale on load and import, so always read it through this object. */
  state: GameState;
  /** Result of the most recent sim step. */
  report: StepReport;
  /** Slot shown in the Land tab. */
  selectedSlot: number;
  settings: Settings;
  /** The on-screen Gust button is being held down. */
  gustHeld: boolean;
  /** A dialog is covering the game. Keyboard shortcuts wait until it closes. */
  dialogOpen: boolean;
  /** The part of the jar under the pointer, or null. The info box explains it. */
  pointing: ScenePart | null;
  /** Short message shown under the jar for a few seconds. */
  toast(text: string): void;
  /** Floating text in the scene, in scene pixels. */
  pop(text: string, x: number, y: number, color?: string): void;
  sound(key: OneShot): void;
  /** Makes a gadget hop in the scene, to show where a purchase went. */
  pulse(gadget: GadgetId): void;
}
