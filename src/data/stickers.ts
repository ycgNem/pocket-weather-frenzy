import type { StickerId } from './ids';

/** Which page of the sticker sheet a sticker belongs to. Sets its colour until the art arrives. */
export type StickerSet = 'bloom' | 'works' | 'land' | 'storm' | 'fog' | 'desk' | 'shelf' | 'time';

/** Stats a sticker can read straight off the account. */
export type StickerStat =
  | 'playTime'
  | 'timeAway'
  | 'jarsSealed'
  | 'stormsReleased'
  | 'stormsThisJar'
  | 'sunshowers'
  | 'fogStorms'
  | 'chargedStorms'
  | 'boltsCaught'
  | 'bestCombo'
  | 'deskEventsCaught'
  | 'deskEventsMissed'
  | 'autoBought'
  | 'tilesPlanted';

/** What has to be true for a sticker to be earned. The sim reads the kind, never the sticker's name. */
export type StickerTest =
  | { kind: 'stat'; stat: StickerStat; atLeast: number }
  | { kind: 'bloomAllTime'; atLeast: number }
  | { kind: 'bloomThisJar'; atLeast: number }
  /** Bloom per second right now, Storms and desk events included. */
  | { kind: 'income'; atLeast: number }
  | { kind: 'corksAllTime'; atLeast: number }
  /** This many of any one gadget. */
  | { kind: 'gadgetCount'; atLeast: number }
  /** This many gadgets of all kinds together. */
  | { kind: 'gadgetTotal'; atLeast: number }
  | { kind: 'lapUnder'; seconds: number }
  /** The jar's own water, ml. Steam on loan does not count. */
  | { kind: 'water'; atLeast: number }
  /** Slots with something planted. */
  | { kind: 'planted'; atLeast: number }
  /** This many planted tiles at this level or higher. */
  | { kind: 'tileLevel'; level: number; slots: number }
  /** Different kinds of tile planted at once. */
  | { kind: 'tileKinds'; atLeast: number }
  /** The same tile in this many slots. */
  | { kind: 'sameTile'; atLeast: number }
  /** The fog level: its share of the jar's water times how settled it is. */
  | { kind: 'fogLevel'; atLeast: number }
  /** Desk events running at the same time. */
  | { kind: 'effects'; atLeast: number }
  /** Different kinds of desk event caught, ever. */
  | { kind: 'eventKinds'; atLeast: number }
  | { kind: 'shelfJars'; atLeast: number }
  /** Jars on the Shelf with this lid or a better one. `grade` is an index into BALANCE.shelf.grades. */
  | { kind: 'lids'; grade: number; atLeast: number }
  | { kind: 'workbench'; atLeast: number }
  /** A jar sealed within this many seconds of being opened. */
  | { kind: 'fastSeal'; seconds: number };

export interface StickerDef {
  name: string;
  /** How it is earned, as the sticker sheet prints it. */
  how: string;
  set: StickerSet;
  test: StickerTest;
  /** Hidden stickers show as a blank until they are earned. */
  hidden?: boolean;
}

/** Bloom each sticker adds, as a fraction. They add up: 30 stickers are +30%. */
export const STICKER_BLOOM = 0.01;

export const STICKER_SETS: Record<StickerSet, { name: string; color: string }> = {
  bloom: { name: 'Bloom', color: '#f4c13a' },
  works: { name: 'Works', color: '#c98a4b' },
  land: { name: 'Land', color: '#6fbf5a' },
  storm: { name: 'Storms', color: '#8f8fd0' },
  fog: { name: 'Fog', color: '#cfe8e6' },
  desk: { name: 'The desk', color: '#e09a5b' },
  shelf: { name: 'The Shelf', color: '#d98a8a' },
  time: { name: 'Time', color: '#8fc4d9' },
};

const SILVER = 1;
const GOLD = 2;

export const STICKERS: Record<StickerId, StickerDef> = {
  // ---- Bloom ----
  firstDrops: { name: 'First Drops', how: 'Earn 100 Bloom.', set: 'bloom', test: { kind: 'bloomAllTime', atLeast: 100 } },
  greenThumb: { name: 'Green Thumb', how: 'Earn 100,000 Bloom.', set: 'bloom', test: { kind: 'bloomAllTime', atLeast: 1e5 } },
  millionPetals: { name: 'A Million Petals', how: 'Earn 10 million Bloom.', set: 'bloom', test: { kind: 'bloomAllTime', atLeast: 1e7 } },
  billionBloom: { name: 'Billion Bloom', how: 'Earn a billion Bloom.', set: 'bloom', test: { kind: 'bloomAllTime', atLeast: 1e9 } },
  overgrown: { name: 'Overgrown', how: 'Earn 100 billion Bloom.', set: 'bloom', test: { kind: 'bloomAllTime', atLeast: 1e11 } },
  jungle: { name: 'Jungle in a Jar', how: 'Earn 10 trillion Bloom.', set: 'bloom', test: { kind: 'bloomAllTime', atLeast: 1e13 } },
  fullJar: { name: 'Full Jar', how: 'Earn 10 million Bloom in one jar.', set: 'bloom', test: { kind: 'bloomThisJar', atLeast: 1e7 } },
  jarOfPlenty: { name: 'Jar of Plenty', how: 'Earn 10 billion Bloom in one jar.', set: 'bloom', test: { kind: 'bloomThisJar', atLeast: 1e10 } },
  trickle: { name: 'Trickle', how: 'Reach 1,000 Bloom a second.', set: 'bloom', test: { kind: 'income', atLeast: 1e3 } },
  downpour: { name: 'Downpour', how: 'Reach a million Bloom a second.', set: 'bloom', test: { kind: 'income', atLeast: 1e6 } },
  monsoon: { name: 'Monsoon', how: 'Reach a billion Bloom a second.', set: 'bloom', test: { kind: 'income', atLeast: 1e9 } },

  // ---- Works ----
  tinkerer: { name: 'Tinkerer', how: 'Own 10 of one gadget.', set: 'works', test: { kind: 'gadgetCount', atLeast: 10 } },
  workshop: { name: 'Workshop', how: 'Own 50 of one gadget.', set: 'works', test: { kind: 'gadgetCount', atLeast: 50 } },
  factoryFloor: { name: 'Factory Floor', how: 'Own 100 of one gadget.', set: 'works', test: { kind: 'gadgetCount', atLeast: 100 } },
  clutteredDesk: { name: 'Cluttered Desk', how: 'Own 100 gadgets.', set: 'works', test: { kind: 'gadgetTotal', atLeast: 100 } },
  noRoom: { name: 'No Room for the Jar', how: 'Own 400 gadgets.', set: 'works', test: { kind: 'gadgetTotal', atLeast: 400 } },
  roundAndRound: { name: 'Round and Round', how: 'Bring the lap under 10 seconds.', set: 'works', test: { kind: 'lapUnder', seconds: 10 } },
  whirl: { name: 'Whirl', how: 'Bring the lap under 2 seconds.', set: 'works', test: { kind: 'lapUnder', seconds: 2 } },
  blur: { name: 'Blur', how: 'Bring the lap under half a second.', set: 'works', test: { kind: 'lapUnder', seconds: 0.5 } },
  toppedUp: { name: 'Topped Up', how: 'Hold 2,000 ml of water.', set: 'works', test: { kind: 'water', atLeast: 2000 } },
  brimming: { name: 'Brimming', how: 'Hold 6,000 ml of water.', set: 'works', test: { kind: 'water', atLeast: 6000 } },
  handsOff: {
    name: 'Hands Off',
    how: 'Let Standing Order buy 100 gadgets.',
    set: 'works',
    test: { kind: 'stat', stat: 'autoBought', atLeast: 100 },
  },

  // ---- Land ----
  fullBed: { name: 'Full Bed', how: 'Plant all five slots.', set: 'land', test: { kind: 'planted', atLeast: 5 } },
  firstPerk: { name: 'First Perk', how: 'Raise a tile to level 5.', set: 'land', test: { kind: 'tileLevel', level: 5, slots: 1 } },
  oldGrowth: { name: 'Old Growth', how: 'Raise a tile to level 10.', set: 'land', test: { kind: 'tileLevel', level: 10, slots: 1 } },
  fiveTens: { name: 'Five Tens', how: 'Have five tiles at level 10 at once.', set: 'land', test: { kind: 'tileLevel', level: 10, slots: 5 } },
  mixedBorder: { name: 'Mixed Border', how: 'Plant four different tiles at once.', set: 'land', test: { kind: 'tileKinds', atLeast: 4 } },
  oneOfEach: { name: 'One of Each', how: 'Plant five different tiles at once.', set: 'land', test: { kind: 'tileKinds', atLeast: 5 } },
  monoculture: {
    name: 'Monoculture',
    how: 'Plant the same tile in all five slots.',
    set: 'land',
    test: { kind: 'sameTile', atLeast: 5 },
    hidden: true,
  },
  restlessGardener: {
    name: 'Restless Gardener',
    how: 'Plant 40 tiles.',
    set: 'land',
    test: { kind: 'stat', stat: 'tilesPlanted', atLeast: 40 },
    hidden: true,
  },

  // ---- Storms ----
  thunderhead: { name: 'Thunderhead', how: 'Release a Storm.', set: 'storm', test: { kind: 'stat', stat: 'stormsReleased', atLeast: 1 } },
  stormChaser: { name: 'Storm Chaser', how: 'Release 25 Storms.', set: 'storm', test: { kind: 'stat', stat: 'stormsReleased', atLeast: 25 } },
  weatherFront: { name: 'Weather Front', how: 'Release 250 Storms.', set: 'storm', test: { kind: 'stat', stat: 'stormsReleased', atLeast: 250 } },
  roughWeather: { name: 'Rough Weather', how: 'Release 10 Storms in one jar.', set: 'storm', test: { kind: 'stat', stat: 'stormsThisJar', atLeast: 10 } },
  caughtOne: { name: 'Caught One', how: 'Catch a bolt.', set: 'storm', test: { kind: 'stat', stat: 'boltsCaught', atLeast: 1 } },
  lightningHands: { name: 'Lightning Hands', how: 'Catch 100 bolts.', set: 'storm', test: { kind: 'stat', stat: 'boltsCaught', atLeast: 100 } },
  conductor: { name: 'Conductor', how: 'Catch 1,000 bolts.', set: 'storm', test: { kind: 'stat', stat: 'boltsCaught', atLeast: 1000 } },
  chainLightning: { name: 'Chain Lightning', how: 'Reach a combo of 8.', set: 'storm', test: { kind: 'stat', stat: 'bestCombo', atLeast: 8 } },
  unbroken: { name: 'Unbroken', how: 'Reach a combo of 20.', set: 'storm', test: { kind: 'stat', stat: 'bestCombo', atLeast: 20 }, hidden: true },
  sunshower: { name: 'Sunshower', how: 'Release a Storm during a Sunbeam.', set: 'storm', test: { kind: 'stat', stat: 'sunshowers', atLeast: 1 } },
  rainbowSeason: { name: 'Rainbow Season', how: 'Make 10 Sunshowers.', set: 'storm', test: { kind: 'stat', stat: 'sunshowers', atLeast: 10 } },
  flicker: {
    name: 'Flicker',
    how: 'Release a Storm charged by a Lamp flicker.',
    set: 'storm',
    test: { kind: 'stat', stat: 'chargedStorms', atLeast: 1 },
  },

  // ---- Fog ----
  morningMist: { name: 'Morning Mist', how: 'Let fog settle to a level of 10%.', set: 'fog', test: { kind: 'fogLevel', atLeast: 0.1 } },
  peaSoup: { name: 'Pea Soup', how: 'Let fog settle to a level of 30%.', set: 'fog', test: { kind: 'fogLevel', atLeast: 0.3 } },
  lostTheFerns: {
    name: 'Lost the Ferns',
    how: 'Fill half the jar with settled fog.',
    set: 'fog',
    test: { kind: 'fogLevel', atLeast: 0.48 },
    hidden: true,
  },
  patience: {
    name: 'Patience',
    how: 'Release a Storm over fully settled fog.',
    set: 'fog',
    test: { kind: 'stat', stat: 'fogStorms', atLeast: 1 },
  },

  // ---- The desk ----
  whatWasThat: { name: 'What Was That?', how: 'Catch a desk event.', set: 'desk', test: { kind: 'stat', stat: 'deskEventsCaught', atLeast: 1 } },
  quickHands: { name: 'Quick Hands', how: 'Catch 25 desk events.', set: 'desk', test: { kind: 'stat', stat: 'deskEventsCaught', atLeast: 25 } },
  nothingGetsPast: { name: 'Nothing Gets Past', how: 'Catch 150 desk events.', set: 'desk', test: { kind: 'stat', stat: 'deskEventsCaught', atLeast: 150 } },
  seenItAll: { name: 'Seen It All', how: 'Catch every kind of desk event.', set: 'desk', test: { kind: 'eventKinds', atLeast: 6 } },
  doubleBooked: { name: 'Double Booked', how: 'Have two desk events running at once.', set: 'desk', test: { kind: 'effects', atLeast: 2 } },
  busyDesk: { name: 'Busy Desk', how: 'Have three desk events running at once.', set: 'desk', test: { kind: 'effects', atLeast: 3 }, hidden: true },
  letItPass: {
    name: 'Let It Pass',
    how: 'Miss 10 desk events.',
    set: 'desk',
    test: { kind: 'stat', stat: 'deskEventsMissed', atLeast: 10 },
    hidden: true,
  },

  // ---- The Shelf ----
  sealed: { name: 'Sealed', how: 'Seal a jar.', set: 'shelf', test: { kind: 'stat', stat: 'jarsSealed', atLeast: 1 } },
  rowOfJars: { name: 'A Row of Jars', how: 'Seal 10 jars.', set: 'shelf', test: { kind: 'stat', stat: 'jarsSealed', atLeast: 10 } },
  collector: { name: 'Collector', how: 'Seal 50 jars.', set: 'shelf', test: { kind: 'stat', stat: 'jarsSealed', atLeast: 50 } },
  quickTurn: {
    name: 'Quick Turn',
    how: 'Seal a jar within five minutes of opening it.',
    set: 'shelf',
    test: { kind: 'fastSeal', seconds: 300 },
    hidden: true,
  },
  corked: { name: 'Corked', how: 'Earn 10 Corks.', set: 'shelf', test: { kind: 'corksAllTime', atLeast: 10 } },
  corkBoard: { name: 'Cork Board', how: 'Earn 100 Corks.', set: 'shelf', test: { kind: 'corksAllTime', atLeast: 100 } },
  corkForest: { name: 'Cork Forest', how: 'Earn 500 Corks.', set: 'shelf', test: { kind: 'corksAllTime', atLeast: 500 } },
  fullShelf: { name: 'Full Shelf', how: 'Fill the Shelf with 12 jars.', set: 'shelf', test: { kind: 'shelfJars', atLeast: 12 } },
  silverLid: { name: 'Silver Lid', how: 'Put a Silver lid on the Shelf.', set: 'shelf', test: { kind: 'lids', grade: SILVER, atLeast: 1 } },
  goldLid: { name: 'Gold Lid', how: 'Put a Gold lid on the Shelf.', set: 'shelf', test: { kind: 'lids', grade: GOLD, atLeast: 1 } },
  polishedShelf: {
    name: 'Polished Shelf',
    how: 'Fill the Shelf with Silver lids or better.',
    set: 'shelf',
    test: { kind: 'lids', grade: SILVER, atLeast: 12 },
  },
  apprentice: { name: 'Apprentice', how: 'Own 5 Workbench nodes.', set: 'shelf', test: { kind: 'workbench', atLeast: 5 } },
  journeyman: { name: 'Journeyman', how: 'Own 15 Workbench nodes.', set: 'shelf', test: { kind: 'workbench', atLeast: 15 } },
  benchMaster: { name: 'Master of the Bench', how: 'Own all 25 Workbench nodes.', set: 'shelf', test: { kind: 'workbench', atLeast: 25 } },

  // ---- Time ----
  anHour: { name: 'An Hour at the Desk', how: 'Play for an hour.', set: 'time', test: { kind: 'stat', stat: 'playTime', atLeast: 3600 } },
  regular: { name: 'Regular', how: 'Play for ten hours.', set: 'time', test: { kind: 'stat', stat: 'playTime', atLeast: 36000 } },
  ranWithoutMe: {
    name: 'It Ran Without Me',
    how: 'Be away for eight hours in all.',
    set: 'time',
    test: { kind: 'stat', stat: 'timeAway', atLeast: 8 * 3600 },
  },
};
