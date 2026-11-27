/**
 * World — the endless chain of pillars the monkey crosses.
 *
 * Pillars are generated from config/levels.js with a seeded RNG so a run with
 * the same seed plays back identically (used by QA and by the tutorial). Each
 * pillar carries the parameters of the crossing it represents: how wide the
 * gap in front of it is, whether it drifts, whether a star floats over that
 * gap and whether a boss is standing on top.
 */
import { GAME_CONFIG } from '../../config/game.config.js';
import { LEVELS, chapterForCrossing, crossingParams, TOTAL_CROSSINGS } from '../../config/levels.js';

const W = GAME_CONFIG.world;

/** xorshift32 — small, fast, reproducible. */
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export class Pillar {
  constructor({ x, width, drift, driftSpeed, phase, theme, hazard, star, boss, bossSpawn, growSpeed, walkSpeed }) {
    this.baseX = x;
    this.x = x;
    this.width = width;
    this.topY = W.groundY;
    this.drift = drift || 0;
    this.driftSpeed = driftSpeed || 1.1;
    this.phase = phase || 0;
    this.theme = theme;
    this.hazard = hazard || 'mist';
    this.star = star || null;      // { x, y, taken, spin }
    this.boss = boss || null;      // boss def (the actor lives in the engine)
    this.bossSpawn = !!bossSpawn;  // the actor is created on this pillar
    this.growSpeed = growSpeed;
    this.walkSpeed = walkSpeed;
    this.staff = 0;                // length of the bridge lying on this pillar
    this.crossed = false;
  }

  get left() { return this.x - this.width / 2; }
  get right() { return this.x + this.width / 2; }

  update(dt, t) {
    if (this.drift > 0) {
      this.x = this.baseX + Math.sin(t * this.driftSpeed + this.phase) * this.drift;
    }
    if (this.star) this.star.spin += dt * 2.2;
  }

  contains(x) { return x >= this.left && x <= this.right; }
}

export class World {
  constructor() {
    this.pillars = [];
    this.index = 0;
    this.crossed = 0;
    this.t = 0;
  }

  reset(seed = Date.now() % 2147483647) {
    this.rng = makeRng(seed);
    this.seed = seed;
    this.t = 0;
    this.index = 0;
    this.crossed = 0;
    this.pillars = [];
    const first = new Pillar({
      x: 0,
      width: GAME_CONFIG.world.pillarWidth * 1.3,
      drift: 0,
      theme: LEVELS[0].theme,
      hazard: LEVELS[0].hazard,
      growSpeed: LEVELS[0].growSpeed,
      walkSpeed: LEVELS[0].walkSpeed,
    });
    this.pillars.push(first);
    this.spawnNext();
    return this;
  }

  get current() { return this.pillars[this.index]; }
  get next() { return this.pillars[this.index + 1]; }
  get level() { return LEVELS[chapterForCrossing(this.crossed)]; }
  get finished() { return this.crossed >= TOTAL_CROSSINGS; }

  /** Build the pillar the monkey has to reach next. */
  spawnNext() {
    const prev = this.pillars[this.pillars.length - 1];
    const index = this.crossed;                 // 0-based index of the next crossing
    const chapter = chapterForCrossing(index);
    const level = LEVELS[chapter];
    let done = 0;
    for (let i = 0; i < chapter; i++) done += LEVELS[i].crossings;
    const p = crossingParams(level, index - done, this.rng);
    const width = p.width;
    const x = prev.right + p.gap + width / 2;
    // The skin belongs to the crossing that *starts* here, the geometry to the
    // one that leads in. Share both with the previous chapter and the first
    // gap of a new chapter still shows the old world's mist.
    const look = LEVELS[chapterForCrossing(index + 1)];
    const pillar = new Pillar({
      x,
      width,
      drift: p.drift,
      driftSpeed: 0.9 + this.rng() * 0.8,
      phase: this.rng() * 6.28,
      theme: look.theme,
      hazard: look.hazard,
      boss: p.boss,
      bossSpawn: p.bossSpawn,
      growSpeed: p.growSpeed,
      walkSpeed: p.walkSpeed,
    });
    if (p.star) {
      pillar.star = {
        x: (prev.right + pillar.baseX) / 2,
        y: W.groundY - 300 - this.rng() * 190,
        taken: false,
        spin: this.rng() * 6.28,
      };
    }
    this.pillars.push(pillar);
    // keep the array short; pillars two steps behind are never drawn again
    while (this.pillars.length > 8) {
      this.pillars.shift();
      this.index--;
    }
    return pillar;
  }

  /** The monkey stood on `current` and crossed to `next`. */
  advance() {
    this.current.crossed = true;
    this.index++;
    this.crossed++;
    this.spawnNext();
    // drop pillars more than two behind the monkey
    while (this.index > 3) {
      this.pillars.shift();
      this.index--;
    }
    return this.current;
  }

  /** Skip ahead to a crossing index ("continue from the unlocked chapter"). */
  fastForward(crossedTarget) {
    let guard = 0;
    while (this.crossed < crossedTarget && guard++ < 400) this.advance();
    return this;
  }

  update(dt) {
    this.t += dt;
    for (const p of this.pillars) p.update(dt, this.t);
  }

  /** World x the camera should sit at so the crossing reads well. */
  cameraTarget(heroX, walking) {
    const D = GAME_CONFIG.design.width;
    const cur = this.current;
    const nxt = this.next;
    const idle = cur.x - W.heroAnchorX;
    if (!walking) return idle;
    let target = Math.max(idle, heroX - D * 0.5);
    // never scroll so far right that the pillar he is aiming at leaves the frame
    if (nxt) target = Math.min(target, nxt.right - D + 150);
    return Math.max(target, idle);
  }
}

export default World;
