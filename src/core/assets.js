/**
 * Asset manifest + loader.
 *
 * Every image / sound is referenced through this module, so the single-file
 * build can swap a path for an inlined data URI (window.__ASSETS__).
 * Images are decoded into HTMLImageElements while the loading bar animates.
 */
export const IMAGES = {
  /* hero rig (Sun Wukong cub, 8 poses) */
  heroIdle:   'assets/images/hero-idle.png',
  heroGrip:   'assets/images/hero-grip.png',
  heroPush:   'assets/images/hero-push.png',
  heroWalkA:  'assets/images/hero-walk-a.png',
  heroWalkB:  'assets/images/hero-walk-b.png',
  heroFall:   'assets/images/hero-fall.png',
  heroCheer:  'assets/images/hero-cheer.png',
  heroPeek:   'assets/images/hero-peek.png',
  /* props */
  staffCap:   'assets/images/staff-cap.png',
  staffSeg:   'assets/images/staff-seg.png',
  staffFoot:  'assets/images/staff-foot.png',
  star:       'assets/images/star.png',
  /* bosses */
  bossGorilla:'assets/images/boss-gorilla.png',
  bossOni:    'assets/images/boss-oni.png',
  /* tutorial hands */
  handUp:     'assets/images/hand-up.png',
  handDown:   'assets/images/hand-down.png',
  /* scenery */
  cloudBank:  'assets/images/cloud-bank.png',
  cloudNear:  'assets/images/cloud-near.png',
  bgJungle:   'assets/images/bg-jungle.jpg',
  bgIce:      'assets/images/bg-ice.jpg',
  bgCanyon:   'assets/images/bg-canyon.jpg',
  bgVolcano:  'assets/images/bg-volcano.jpg',
  bgDune:     'assets/images/bg-dune.jpg',
  bgAutumn:   'assets/images/bg-autumn.jpg',
  pillarJungle:  'assets/images/pillar-jungle.png',
  pillarIce:     'assets/images/pillar-ice.png',
  pillarCanyon:  'assets/images/pillar-canyon.png',
  pillarVolcano: 'assets/images/pillar-volcano.png',
  pillarTemple:  'assets/images/pillar-temple.png',
  pillarAutumn:  'assets/images/pillar-autumn.png',
  /* plates / marketing */
  keyart:     'assets/images/keyart.jpg',
  cover:      'assets/images/cover.jpg',
};

export const AUDIO = {
  bgmMenu:   'assets/audio/bgm_menu.wav',
  bgmGame:   'assets/audio/bgm_game.wav',
  bgmBoss:   'assets/audio/bgm_boss.wav',
  grow:      'assets/audio/sfx_grow.wav',
  segment:   'assets/audio/sfx_segment.wav',
  topple:    'assets/audio/sfx_topple.wav',
  land:      'assets/audio/sfx_land.wav',
  walk:      'assets/audio/sfx_walk.wav',
  cross:     'assets/audio/sfx_cross.wav',
  star:      'assets/audio/sfx_star.wav',
  perfect:   'assets/audio/sfx_perfect.wav',
  combo:     'assets/audio/sfx_combo.wav',
  fall:      'assets/audio/sfx_fall.wav',
  splash:    'assets/audio/sfx_splash.wav',
  bossRoar:  'assets/audio/sfx_boss_roar.wav',
  bossSlam:  'assets/audio/sfx_boss_slam.wav',
  fireball:  'assets/audio/sfx_fireball.wav',
  bossDie:   'assets/audio/sfx_boss_die.wav',
  chapter:   'assets/audio/sfx_chapter.wav',
  win:       'assets/audio/sfx_win.wav',
  lose:      'assets/audio/sfx_lose.wav',
  click:     'assets/audio/sfx_click.wav',
  page:      'assets/audio/sfx_page.wav',
};

/** Resolve a logical path, honouring the single-file inline table. */
export function assetUrl(path) {
  const inline = typeof window !== 'undefined' && window.__ASSETS__;
  if (inline && inline[path]) return inline[path];
  return path;
}

/**
 * Rows of painted fluff above the walkable surface. Every pillar master has
 * moss, icicles or crust overhanging its top edge, so the column has to be
 * nudged up by that band before the monkey's feet meet solid rock.
 */
function crownRows(image) {
  const w = image.naturalWidth, h = image.naturalHeight;
  if (!w || !h) return 0;
  try {
    const x0 = Math.round(w * 0.25);
    const span = Math.max(8, Math.round(w * 0.5));
    const c = document.createElement('canvas');
    c.width = span; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, -x0, 0);
    const data = g.getImageData(0, 0, span, h).data;
    const need = span * 0.96;
    for (let y = 0; y < h; y++) {
      let solid = 0;
      const base = y * span * 4;
      for (let x = 0; x < span; x++) if (data[base + x * 4 + 3] > 200) solid++;
      if (solid >= need) return y;
    }
  } catch { /* a tainted canvas only costs the alignment nudge */ }
  return 0;
}

export class AssetBank {
  constructor() {
    this.images = new Map();
    this.done = 0;
    this.total = Object.keys(IMAGES).length;
    // level themes name their art with file-style keys ('bg-jungle'), the
    // manifest registers camelCase ones — accept either spelling
    this.alias = new Map(Object.keys(IMAGES).map((k) => [k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), k]));
  }

  get(key) {
    const named = IMAGES[key] ? key : this.alias.get(key);
    const path = IMAGES[named] || key;
    return this.images.get(path) || null;
  }

  /** Decode every image; a missing file never blocks the boot. */
  async load(onProgress = () => {}) {
    const entries = Object.entries(IMAGES);
    let i = 0;
    const settle = () => {
      i++;
      this.done = i;
      onProgress(i, entries.length);
    };
    await Promise.all(entries.map(([key, path]) => new Promise((resolve) => {
      const img = new Image();
      const url = assetUrl(path);
      img.onload = () => {
        if (key.startsWith('pillar')) img.__crownRows = crownRows(img);
        this.images.set(path, img); settle(); resolve();
      };
      img.onerror = () => { console.warn('[assets] missing', path); settle(); resolve(); };
      img.decoding = 'async';
      img.src = url;
    })));
  }

  /** Every audio URL the WebAudio loader should fetch. */
  audioUrls() {
    const out = {};
    for (const [k, p] of Object.entries(AUDIO)) out[k] = assetUrl(p);
    return out;
  }
}

export const Assets = new AssetBank();
export default Assets;
