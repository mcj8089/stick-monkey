/**
 * Save module — namespaced localStorage profile with safe defaults.
 * Tracks the best score, the furthest chapter reached, lifetime stars, the
 * optional share nickname and the tutorial flag.
 */
import { chapterForCrossing } from '../../config/levels.js';

const NS = 'stick-monkey.';
export const SAVE_KEY = NS + 'save.v1';

const DEFAULTS = {
  best: 0,
  bestCrossed: 0,
  chapter: 1,          // highest chapter the player may start from
  stars: 0,            // lifetime star pickups
  runs: 0,
  guideDone: false,
  musicOn: true,
  sfxOn: true,
  nickname: '',
};

export const Save = {
  data: null,

  load() {
    if (this.data) return this.data;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      this.data = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
    } catch (e) {
      this.data = { ...DEFAULTS };
    }
    for (const k of Object.keys(DEFAULTS)) {
      if (typeof this.data[k] !== typeof DEFAULTS[k]) this.data[k] = DEFAULTS[k];
    }
    return this.data;
  },

  persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* private mode */ }
  },

  /** Commit a finished run; returns true when a new record was set. */
  submitRun({ score, crossed, stars }) {
    const d = this.load();
    const isBest = score > d.best;
    d.best = Math.max(d.best, score);
    d.bestCrossed = Math.max(d.bestCrossed, crossed);
    d.chapter = Math.max(d.chapter, this.chapterOf(crossed));
    d.stars += stars;
    d.runs += 1;
    this.persist();
    return isBest;
  },

  /** Chapter unlocked after crossing N gaps (1-based, clamped). */
  chapterOf(crossed) {
    return chapterForCrossing(crossed) + 1;
  },

  reset() {
    this.data = { ...DEFAULTS };
    this.persist();
  },
};

export default Save;
