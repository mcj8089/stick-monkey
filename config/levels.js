/**
 * Level / chapter layout.
 *
 * The reference game is an endless "grow the stick, cross the gap" run, so a
 * crossing is the atomic unit here: each chapter asks for N successful
 * crossings, then the world theme, the gap maths and the hazards change.
 * Difficulty rises smoothly (wider gaps, narrower pillars, drifting pillars)
 * and the last two chapters end on a boss crossing.
 */
export const LEVELS = [
  {
    id: 1, theme: 'jungle', crossings: 5,
    gap: [150, 250], pillarW: [230, 250],
    growSpeed: 400, walkSpeed: 330,
    starChance: 0.5, drift: 0, hazard: 'mist',
    boss: null, tutorial: true,
  },
  {
    id: 2, theme: 'ice', crossings: 6,
    gap: [190, 300], pillarW: [215, 240],
    growSpeed: 430, walkSpeed: 345,
    starChance: 0.55, drift: 0, hazard: 'spikes',
    boss: null,
  },
  {
    id: 3, theme: 'canyon', crossings: 7,
    gap: [220, 340], pillarW: [200, 230],
    growSpeed: 460, walkSpeed: 360,
    starChance: 0.6, drift: 22, hazard: 'water',
    boss: { sprite: 'boss-gorilla', hp: 3, kind: 'slam' },
  },
  {
    id: 4, theme: 'volcano', crossings: 8,
    gap: [250, 380], pillarW: [190, 215],
    growSpeed: 500, walkSpeed: 380,
    starChance: 0.6, drift: 30, hazard: 'lava',
    boss: null,
  },
  {
    id: 5, theme: 'dune', crossings: 9,
    gap: [280, 420], pillarW: [180, 205],
    growSpeed: 540, walkSpeed: 400,
    starChance: 0.65, drift: 42, hazard: 'sand',
    boss: null,
  },
  {
    id: 6, theme: 'autumn', crossings: 10,
    gap: [300, 460], pillarW: [170, 200],
    growSpeed: 580, walkSpeed: 420,
    starChance: 0.7, drift: 54, hazard: 'mist',
    boss: { sprite: 'boss-oni', hp: 4, kind: 'fireball' },
  },
];

/** Total crossings needed to see the credits / victory screen. */
export const TOTAL_CROSSINGS = LEVELS.reduce((n, l) => n + l.crossings, 0);

/** Chapter index (0-based) for a global crossing counter. */
export function chapterForCrossing(crossed) {
  let n = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    n += LEVELS[i].crossings;
    if (crossed < n) return i;
  }
  return LEVELS.length - 1;
}

/**
 * Deterministic per-crossing parameters so a run can be replayed / QA'd.
 * `rng` is a seeded generator supplied by the world module.
 *
 * A boss guards the last `hp` crossings of his chapter: every clean landing on
 * his pillar wounds him once, he then hops to the next pillar and defends it
 * again. Kill him to clear the chapter, so a boss fight is the difficulty peak
 * rather than an unfair coin flip.
 */
export function crossingParams(level, stepInChapter, rng) {
  const t = level.crossings > 1 ? stepInChapter / (level.crossings - 1) : 0;
  const lerp = (a, b) => a + (b - a) * t;
  const hp = level.boss ? level.boss.hp : 0;
  const isBoss = !!level.boss && stepInChapter >= level.crossings - hp;
  const firstBoss = !!level.boss && stepInChapter === level.crossings - hp;
  const gap = lerp(level.gap[0], level.gap[1]) * (isBoss ? 1.08 : 1);
  const width = lerp(level.pillarW[0], level.pillarW[1]) * (isBoss ? 2.1 : 1);
  return {
    gap: gap * (0.92 + rng() * 0.16),
    width: width * (0.94 + rng() * 0.12),
    // a boss pillar never slides: the moving hazard is the boss himself
    drift: isBoss ? 0 : level.drift * (0.6 + rng() * 0.8),
    star: isBoss ? false : rng() < level.starChance,
    boss: isBoss ? level.boss : null,
    bossSpawn: firstBoss,
    growSpeed: level.growSpeed,
    walkSpeed: level.walkSpeed,
  };
}

export default LEVELS;
