import './style.css';
import { createAudio } from './audio/audio';
import { BALANCE } from './data/balance';
import { BAR, PANEL_GROW, PANEL_WIDTH, SCENE, VIEW } from './config';
import { TOUR } from './data/tutorial';
import { DEFAULT_SETTINGS, type Game, type Settings } from './game';
import { createScene } from './render/scene';
import { loadSprites } from './render/sprites';
import { clearStorage, exportSave, importSave, loadFromStorage, saveToStorage } from './save/save';
import { SIM_DT } from './sim/cycle';
import { applyOffline, type OfflineReport } from './sim/offline';
import { corksOnSeal, sealJar } from './sim/prestige';
import { createGame } from './sim/state';
import { isRipe } from './sim/storm';
import { step } from './sim/tick';
import type { GameState } from './sim/types';
import { h } from './ui/dom';
import { bindInput } from './ui/input';
import { createPanels } from './ui/panels';
import { createTour } from './ui/tour';
import { NUMBER_FORMATS, setNumberFormat, type NumberFormat } from './util/format';

const SETTINGS_KEY = 'pocket-weather-frenzy:settings';
const AUTOSAVE_SECONDS = 30;
/** A frame gap longer than this is treated as time away rather than simulated step by step. */
const AWAY_SECONDS = BALANCE.offline.minSeconds;

function loadSettings(): Settings {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    tipsSeen: [],
    reducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
    if (typeof saved === 'object' && saved !== null) {
      const stored = saved as Record<string, unknown>;
      // The system preference decides until the player picks for themselves.
      if (stored.motionChosen === true && typeof stored.reducedMotion === 'boolean') {
        settings.reducedMotion = stored.reducedMotion;
        settings.motionChosen = true;
      }
      if (typeof stored.volume === 'number' && Number.isFinite(stored.volume)) {
        settings.volume = Math.max(0, Math.min(1, stored.volume));
      }
      if (typeof stored.music === 'boolean') settings.music = stored.music;
      const format = NUMBER_FORMATS.find((candidate: NumberFormat) => candidate === stored.numberFormat);
      if (format) settings.numberFormat = format;
      if (typeof stored.tourStep === 'number' && Number.isInteger(stored.tourStep)) {
        settings.tourStep = Math.max(0, Math.min(TOUR.length, stored.tourStep));
      }
      if (Array.isArray(stored.tipsSeen)) {
        settings.tipsSeen = stored.tipsSeen.filter((id): id is string => typeof id === 'string');
      }
    }
  } catch {
    // Fall back to defaults.
  }
  return settings;
}

function boot(): void {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) throw new Error('#app is missing from index.html');

  // ---- Layout: [left panel][top bar / scene / bottom bar][right panel] ----
  const frame = h('div', 'frame');
  const left = h('aside', 'panel panel-left');
  const right = h('aside', 'panel panel-right');
  const centre = h('main', 'centre');
  const top = h('div', 'topbar');
  top.style.height = `${BAR.top}px`;
  const stage = h('div', 'stage');
  const canvas = h('canvas', 'scene');
  canvas.width = SCENE.width;
  canvas.height = SCENE.height;
  stage.append(canvas);
  const bottom = h('div', 'bottombar');
  bottom.style.height = `${BAR.bottom}px`;
  centre.append(top, stage, bottom);
  frame.append(left, centre, right);
  app.append(frame);

  /**
   * Fills the window. The layout is scaled so that its smallest shape (VIEW) just fits, then stretched to the
   * window's own shape: a wider window widens the panels, up to PANEL_GROW each, and leaves the rest around
   * the scene; a taller one makes the panels taller. The scene grows to fill the room it has.
   */
  const fit = (): void => {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const scale = Math.min(width / VIEW.width, height / VIEW.height);
    const wide = width / scale;
    const tall = height / scale;
    const panel = PANEL_WIDTH + Math.min(PANEL_GROW, (wide - VIEW.width) / 2);
    frame.style.width = `${wide}px`;
    frame.style.height = `${tall}px`;
    left.style.width = right.style.width = `${panel}px`;
    const room = Math.min((wide - 2 * panel) / SCENE.width, (tall - BAR.top - BAR.bottom) / SCENE.height);
    canvas.style.width = `${SCENE.width * room}px`;
    canvas.style.height = `${SCENE.height * room}px`;
    frame.style.transform = `scale(${scale})`;
  };
  window.addEventListener('resize', fit);
  fit();

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  // ---- Game ----
  loadSprites();
  const scene = createScene(canvas);
  const audio = createAudio(import.meta.env.BASE_URL);

  const loaded = loadFromStorage();
  const state = loaded?.state ?? createGame((Date.now() & 0xffffffff) >>> 0);
  let offline: OfflineReport | null = null;
  if (loaded && loaded.savedAt > 0) offline = applyOffline(state, (Date.now() - loaded.savedAt) / 1000);
  if (offline && offline.seconds <= 0) offline = null;

  const game: Game = {
    state,
    report: step(state),
    selectedSlot: 2,
    settings: loadSettings(),
    dialogOpen: false,
    pointing: null,
    gustHeld: false,
    toast: () => undefined,
    pop: (text, x, y, color) => scene.pop(text, x, y, color),
    sound: (key) => audio.play(key),
    pulse: (gadget) => scene.pulse(gadget),
  };
  setNumberFormat(game.settings.numberFormat);

  // ---- Sounds for things the sim does on its own, found by comparing frames ----
  interface Watched {
    state: GameState;
    storm: boolean;
    ripe: boolean;
    deskEvent: boolean;
    corks: number;
  }
  const look = (s: GameState): Watched => ({
    state: s,
    storm: s.storm !== null,
    ripe: isRipe(s),
    deskEvent: s.deskEvent !== null,
    corks: corksOnSeal(s),
  });
  let watched = look(state);
  function watch(): void {
    const now = look(game.state);
    // A loaded, imported or reset game is a new object: nothing "just happened" in it.
    if (now.state === watched.state) {
      if (now.storm && !watched.storm) game.sound(game.state.storm?.sunshower ? 'sfx.rainbow' : 'sfx.thunder');
      if ((now.ripe && !watched.ripe) || (now.deskEvent && !watched.deskEvent)) game.sound('sfx.bloom');
      if (now.corks > watched.corks) {
        game.sound('sfx.bloom');
        if (watched.corks === 0) game.toast('This jar can be sealed for a Cork. See the Shelf tab.');
      }
    }
    watched = now;
  }

  const save = (): void => {
    saveToStorage(game.state, Date.now());
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(game.settings));
    } catch {
      // Settings are not worth interrupting play for.
    }
  };

  const panels = createPanels({ frame, left, right, top, bottom }, game, {
    save,
    exportText: () => exportSave(game.state, Date.now()),
    importText: (text) => {
      const imported = importSave(text);
      if (!imported) return false;
      game.state = imported.state;
      game.report = step(game.state);
      save();
      return true;
    },
    reset: () => {
      clearStorage();
      game.state = createGame((Date.now() & 0xffffffff) >>> 0);
      game.report = step(game.state);
      game.selectedSlot = 2;
      // A fresh start gets the tour and every tip again.
      game.settings.tipsSeen = [];
      tour.restart();
    },
    seal: (biome) => {
      const corks = sealJar(game.state, biome);
      if (corks > 0) {
        game.report = step(game.state);
        game.selectedSlot = 2;
        save();
      }
      return corks;
    },
    restartTour: () => tour.restart(),
    toggleFullscreen,
  });
  const input = bindInput(canvas, game, scene);
  // After the panels, so the card sits above them and finds their anchors.
  const tour = createTour(frame, canvas, game, save);

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyF' || event.repeat || game.dialogOpen || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'text')) return;
    toggleFullscreen();
  });
  if (offline) panels.showOffline(offline);

  // ---- Loop: fixed sim steps, drawn every frame ----
  let lastFrame = performance.now();
  let pending = 0;
  let sinceSave = 0;

  function frameLoop(now: number): void {
    const elapsed = Math.max(0, (now - lastFrame) / 1000);
    lastFrame = now;

    if (elapsed > AWAY_SECONDS) {
      // The tab was hidden or the machine slept. Pay for it the same way as closing the game.
      const report = applyOffline(game.state, elapsed);
      game.report = step(game.state);
      if (report.seconds >= 60) panels.showOffline(report);
    } else {
      input.update(elapsed);
      pending += elapsed;
      while (pending >= SIM_DT) {
        game.report = step(game.state);
        pending -= SIM_DT;
      }
    }

    watch();
    const flows = game.report.flows;
    const raining = flows.rain + flows.stormRain > 0;
    audio.update(
      game.settings.volume,
      raining ? (game.state.storm ? 1 : 0.25 + 0.35 * game.state.gust) : 0,
      game.state.gust,
      game.settings.music,
    );
    scene.draw(game, now / 1000, Math.min(elapsed, 0.1));
    panels.update();
    // Real time, so a slow frame rate does not stretch the tour's "hold it for two seconds".
    tour.update(Math.min(elapsed, 1));

    sinceSave += elapsed;
    if (sinceSave >= AUTOSAVE_SECONDS) {
      sinceSave = 0;
      save();
    }
    requestAnimationFrame(frameLoop);
  }
  requestAnimationFrame(frameLoop);

  document.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState === 'hidden';
    if (hidden) save();
    // Frames stop while the tab is hidden, so the sound has to be silenced from here.
    audio.setPaused(hidden);
  });
  window.addEventListener('pagehide', save);

  if (import.meta.env.DEV) {
    // Handy for poking at the game from the browser console while developing.
    (window as unknown as { pwf: Game }).pwf = game;
  }
}

boot();
