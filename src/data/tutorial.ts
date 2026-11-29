/**
 * The first-play tour, the tips that explain each system the first time it turns up, and the Help page.
 * All of it is read by src/ui/tour.ts and src/ui/panels.ts. The texts use the names from GDD section 13 and
 * avoid prices, so a balance change cannot make them wrong.
 */

/** An area of the jar the tour can point at, in scene pixels (`sceneArea` in src/ui/tour.ts). */
export type SceneArea = 'jar' | 'sky' | 'tiles' | 'thunderhead' | 'deskEvent';

/**
 * Where a card points. `ui` names a `data-tour` anchor in the panels: `row-<id>` for a shop row,
 * `tab-<tab>` for a tab, and the names set in src/ui/panels.ts for the rest.
 */
export type TourTarget = { kind: 'ui'; anchor: string } | { kind: 'scene'; area: SceneArea } | { kind: 'none' };

/** What moves a tour step on. */
export type TourGoal =
  /** The Next button. */
  | { kind: 'next' }
  /** The Gust meter reaches this share. */
  | { kind: 'gust'; at: number }
  /** Rain is aimed at land that earns for this many seconds in all. */
  | { kind: 'aim'; seconds: number }
  /** Any gadget is bought. */
  | { kind: 'buyGadget' }
  /** This tab of the right panel is opened. */
  | { kind: 'openTab'; tab: string };

export interface TourStep {
  id: string;
  title: string;
  text: string;
  target: TourTarget;
  goal: TourGoal;
  /** What to do, shown under the text until the goal is met. Steps that wait on Next have none. */
  task?: string;
}

export const TOUR: TourStep[] = [
  {
    id: 'jar',
    title: 'Your jar',
    text:
      'A sealed jar with a tiny water cycle inside. Rain that lands on the green tiles earns Bloom, the gold ' +
      'number at the top. Spend Bloom to make the rain come faster and land on better ground.',
    target: { kind: 'scene', area: 'jar' },
    goal: { kind: 'next' },
  },
  {
    id: 'cycle',
    title: 'The water cycle',
    text:
      'Water goes round four stages: the pool evaporates into vapor, vapor condenses into cloud, cloud rains ' +
      'on the land, and the soil drains back into the pool. One trip round is a Lap.',
    target: { kind: 'ui', anchor: 'cycle' },
    goal: { kind: 'next' },
  },
  {
    id: 'slowest',
    title: 'The slowest stage',
    text:
      'Each row says how long water waits at that stage, and its bar how much of the water is there now. The ' +
      'row marked SLOWEST holds everything up: speeding that one up shortens the Lap most.',
    target: { kind: 'ui', anchor: 'cycle' },
    goal: { kind: 'next' },
  },
  {
    id: 'gust',
    title: 'You are the wind',
    text:
      'Sweep the cursor back and forth through the sky to fill the Gust meter under the jar. A Gust makes ' +
      'cloud form and rain fall faster. No mouse? Hold Space.',
    target: { kind: 'scene', area: 'sky' },
    goal: { kind: 'gust', at: 0.6 },
    task: 'Try it: fill the Gust to 60%.',
  },
  {
    id: 'aim',
    title: 'Aim the rain',
    text:
      'Rain follows the cursor. Hold it over a Meadow and the numbers that pop up are Bloom. Bare dirt earns ' +
      'little, and the grey locked slots earn nothing.',
    target: { kind: 'scene', area: 'tiles' },
    goal: { kind: 'aim', seconds: 2 },
    task: 'Try it: hold the cursor over a Meadow.',
  },
  {
    id: 'buy',
    title: 'Buy a gadget',
    text:
      'Gadgets speed up a stage. A Sun Lens speeds up Evaporate. Point at a row first: the box at the bottom ' +
      'says what it does and what buying it would change.',
    target: { kind: 'ui', anchor: 'row-sunLens' },
    goal: { kind: 'buyGadget' },
    task: 'Buy a Sun Lens once you can afford it. The price is under its name.',
  },
  {
    id: 'water',
    title: 'More water',
    text:
      'A Dropper adds water. More water means more rain every Lap, up to what the jar holds: that is the ' +
      'Water line on the left.',
    target: { kind: 'ui', anchor: 'row-dropper' },
    goal: { kind: 'next' },
  },
  {
    id: 'land',
    title: 'Land',
    text:
      'Rain lands on all five slots, and the locked ones waste it. The Land tab opens slots and plants tiles ' +
      'that earn more from the same rain.',
    target: { kind: 'ui', anchor: 'tab-land' },
    goal: { kind: 'openTab', tab: 'land' },
    task: 'Open the Land tab.',
  },
  {
    id: 'end',
    title: "That's the loop",
    text:
      'Find the slowest stage, speed it up, add water, plant land. Storms, desk events and sealing the jar come ' +
      'later, and each gets a note like this when it turns up. Help, bottom left, has the words and keys.',
    target: { kind: 'none' },
    goal: { kind: 'next' },
  },
];

/** When a tip is due (`tipDue` in src/ui/tour.ts). */
export type TipWhen =
  | 'upgrades'
  | 'deskFan'
  | 'jarFull'
  | 'thunderhead'
  | 'ripe'
  | 'storm'
  | 'deskEvent'
  | 'cork'
  | 'corks'
  | 'biomes'
  | 'fog'
  | 'heat';

export interface Tip {
  id: string;
  title: string;
  text: string;
  target: TourTarget;
  when: TipWhen;
  /** Closes by itself, and counts as seen, once `when` stops holding: it is about something that passes. */
  passing?: boolean;
}

/** Each shows once, the first time its moment comes, after the tour. Earlier rows go first. */
export const TIPS: Tip[] = [
  {
    id: 'ripe',
    title: 'The thunderhead is ripe',
    text: 'Click it in the jar, or press S, to release a Storm.',
    target: { kind: 'scene', area: 'thunderhead' },
    when: 'ripe',
    passing: true,
  },
  {
    id: 'storm',
    title: 'Storm!',
    text:
      'All Bloom is worth more until it ends. Click the lightning bolts as they strike, or press L: each ' +
      'catch pays, and catches in a row pay more.',
    target: { kind: 'scene', area: 'tiles' },
    when: 'storm',
    passing: true,
  },
  {
    id: 'deskEvent',
    title: 'Something on the desk',
    text: 'Click it before it goes, or press E. Each one helps in its own way: point at it to see how.',
    target: { kind: 'scene', area: 'deskEvent' },
    when: 'deskEvent',
    passing: true,
  },
  {
    id: 'upgrades',
    title: 'Upgrades',
    text:
      'One-time buys that turn up as you collect gadgets and Bloom. Many tie two parts of the jar together, ' +
      'so point at one to read what it links before you buy.',
    target: { kind: 'ui', anchor: 'tab-upgrades' },
    when: 'upgrades',
  },
  {
    id: 'deskFan',
    title: 'Desk Fan',
    text:
      'It keeps a breeze going, even while you are away. It also opens the wind pattern on the Land tab: how ' +
      'the rain splits between your tiles when you are not aiming it.',
    target: { kind: 'ui', anchor: 'tab-land' },
    when: 'deskFan',
  },
  {
    id: 'jarFull',
    title: 'The jar is full',
    text: 'Droppers cannot add any more water. A bigger jar comes from the Workbench, after you seal this one.',
    target: { kind: 'ui', anchor: 'water' },
    when: 'jarFull',
  },
  {
    id: 'thunderhead',
    title: 'Thunderhead',
    text:
      'It keeps a share of the new cloud instead of raining it: the slider sets how much. Once it holds ' +
      'enough and has charged, it is ripe. Less rain falls while it fills: that is the price of a Storm.',
    target: { kind: 'ui', anchor: 'storm' },
    when: 'thunderhead',
  },
  {
    id: 'cork',
    title: 'This jar is worth a Cork',
    text:
      'Sealing puts this jar on the Shelf and starts a fresh one. Corks buy Workbench nodes, which last through ' +
      'every jar. Each Cork takes more Bloom than the last, so you can also keep going for more.',
    target: { kind: 'ui', anchor: 'tab-shelf' },
    when: 'cork',
  },
  {
    id: 'corks',
    title: 'Spend your Corks',
    text:
      'The Shelf tab lists the Workbench nodes you can build. They stay through every jar, so each jar after ' +
      'this one goes faster. The sealed jars on the Shelf add Bloom too.',
    target: { kind: 'ui', anchor: 'tab-shelf' },
    when: 'corks',
  },
  {
    id: 'biomes',
    title: 'A new kind of jar',
    text: 'When you seal this jar you can choose what kind comes next. Each kind has its own land and its own rules.',
    target: { kind: 'ui', anchor: 'tab-shelf' },
    when: 'biomes',
  },
  {
    id: 'fog',
    title: 'Fog',
    text:
      'The slider keeps a share of the water as fog, out of the rain. Fern Groves and Villages earn more under ' +
      'it, the more the longer the air stays calm. A Storm tears it down.',
    target: { kind: 'ui', anchor: 'fog' },
    when: 'fog',
  },
  {
    id: 'heat',
    title: 'Temperature',
    text:
      'This jar has three bands of air, and each one speeds or slows a stage. Heat Pumps move a step of heat ' +
      'between two bands that touch. Hot Springs are the only heat there is.',
    target: { kind: 'ui', anchor: 'heat' },
    when: 'heat',
  },
];

/** The Help page: what the words mean. */
export const GLOSSARY: { term: string; meaning: string }[] = [
  { term: 'Bloom', meaning: 'What you earn and spend. Rain on planted land makes it.' },
  { term: 'Lap', meaning: 'One trip of the water round the jar: pool, vapor, cloud, land and back.' },
  { term: 'Evaporate', meaning: 'Pool water rising as vapor. Sun Lenses speed it up.' },
  { term: 'Condense', meaning: 'Vapor gathering into cloud. Dew Coils speed it up.' },
  { term: 'Rain', meaning: 'Cloud falling on the land, where it earns. Rain Chimes speed it up.' },
  { term: 'Collect', meaning: 'Soil draining back into the pool. Drip Channels speed it up.' },
  { term: 'Gust', meaning: 'Your wind. Sweep through the sky (or hold Space) to speed up cloud and rain.' },
  { term: 'Gadgets', meaning: 'Bought many times over. Each one speeds a stage or adds water.' },
  { term: 'Land', meaning: 'The five slots on the jar floor. Rain on open, planted slots earns.' },
  { term: 'Storm', meaning: 'A ripe thunderhead released: Bloom is worth more and lightning strikes.' },
  { term: 'Desk event', meaning: 'Something that turns up outside the jar for a moment. Click it.' },
  { term: 'Seal', meaning: 'Bank a jar for Corks and start a fresh one.' },
  { term: 'Corks', meaning: 'Earned by sealing. Spent on the Workbench.' },
  { term: 'Workbench', meaning: 'Upgrades bought with Corks that last through every jar.' },
  { term: 'Shelf', meaning: 'Your best sealed jars. Each adds Bloom by its lid.' },
];

/** The Help page: what the keys do. */
export const KEYS: string[] = [
  'Space: Gust',
  '1 to 5: aim the rain at a slot (again to let go)',
  'S: release a ripe Storm',
  'L: catch a bolt',
  'E: catch a desk event',
  'F: full screen',
];
