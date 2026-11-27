/**
 * Painted DOM skins.
 *
 * The interface is built in HTML for accessibility and text input, but not one
 * pixel of it is a flat CSS rectangle: every panel, button, HUD plate, icon and
 * platform badge is rendered on an offscreen canvas with the same carved
 * lacquer + gold language used in the play area, then handed to the element as
 * a background texture at its exact measured size, so nothing is ever scaled
 * out of shape.
 */
import { panel, rrect, font, displayText } from '../art/ui-art.js';
import { Assets } from '../core/assets.js';
import { clamp } from '../art/sprites.js';

/* --------------------------------------------------------------- plumbing */

const cache = new Map();

function pixelRatio() { return Math.min(window.devicePixelRatio || 1, 2); }

function render(w, h, draw) {
  const d = pixelRatio();
  const c = document.createElement('canvas');
  c.width = Math.max(4, Math.round(w * d));
  c.height = Math.max(4, Math.round(h * d));
  const g = c.getContext('2d');
  g.scale(d, d);
  draw(g, w, h);
  return c.toDataURL('image/png');
}

export function texture(key, w, h, draw) {
  const k = `${key}|${Math.round(w)}x${Math.round(h)}`;
  let url = cache.get(k);
  if (!url) {
    url = render(w, h, draw);
    cache.set(k, url);
    if (cache.size > 220) cache.clear();
  }
  return url;
}

/**
 * Drop every cached texture. Called once the image masters have decoded so
 * skins that borrow game sprites (the star icon, the wordmark medallion) are
 * redrawn with real artwork instead of the pre-load fallback.
 */
export function resetTextures() { cache.clear(); }

const registry = new Set();

/** Measure the element and assign its painted skin. */
export function paint(el, key, draw) {
  if (!el) return;
  // offsetWidth/Height are the layout box: unlike getBoundingClientRect they
  // ignore the scale() the panel transitions through on the way in.
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) {
    // Panels are built detached from the layout, so their first paint has no
    // box to measure. Wait for the frame they are appended in instead of
    // stretching a placeholder - a scaled skin shows as smeared grain and
    // giant transparent corners.
    if (!el.__pending) {
      el.__pending = true;
      requestAnimationFrame(() => { el.__pending = false; paint(el, el.dataset.skin || key, el.__draw || draw); });
    }
    return;
  }
  el.__painted = `${w}x${h}`;
  el.style.backgroundImage = `url(${texture(key, w, h, draw)})`;
}

/** Re-render every registered skin at its current size (window resize). */
export function repaintAll() {
  for (const el of Array.from(registry)) {
    if (!el.isConnected) { registry.delete(el); continue; }
    paint(el, el.dataset.skin, el.__draw);
  }
}

/** Repaint `el` and its skinned descendants whose layout box has changed. */
export function refresh(el) {
  if (!el) return;
  for (const n of [el, ...el.querySelectorAll('[data-skin]')]) {
    if (typeof n.__draw !== 'function') continue;
    if (!n.offsetWidth || !n.offsetHeight) continue;
    if (n.__painted === `${n.offsetWidth}x${n.offsetHeight}`) continue;
    paint(n, n.dataset.skin, n.__draw);
  }
}

/** Sugar: paint and remember the skin so a resize can restore it. */
export function skin(el, key, draw) {
  el.dataset.skin = key;
  el.__draw = draw;
  registry.add(el);
  paint(el, key, draw);
  return el;
}

/* ------------------------------------------------------------------ fills */

function goldGrad(g, y0, y1, hot = false) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  if (hot) {
    gr.addColorStop(0, '#fffbe8'); gr.addColorStop(0.5, '#ffe388'); gr.addColorStop(1, '#e0912a');
  } else {
    gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.5, '#ffd45e'); gr.addColorStop(1, '#c9821f');
  }
  return gr;
}

function ink(g, width = 4, alpha = 0.9) {
  g.strokeStyle = `rgba(44,22,4,${alpha})`;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
}

/** Drop shadow used by every raised object. */
function cast(g, w, h, r, blur = 12, lift = 6) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = blur;
  g.shadowOffsetY = lift;
  g.fillStyle = 'rgba(0,0,0,0.4)';
  rrect(g, 6, 6 + lift, w - 12, h - 14, r);
  g.fill();
  g.restore();
}

/* ----------------------------------------------------------------- panels */

const TONE = [
  { tint: ['#4d2c13', '#2a1506'], rim: '#e6ae4e' },   // lacquer gold
  { tint: ['#2b4c2c', '#12281a'], rim: '#a9d46a' },   // jade
  { tint: ['#452650', '#1d1030'], rim: '#cf9ff2' },   // plum
  { tint: ['#5b3320', '#2b1407'], rim: '#ffb85c' },   // ember
];

/**
 * Carved lacquer plaque. `tone` picks the colour, the heading is DOM text.
 */
export function panelSkin(tone = 0) {
  const pal = TONE[clamp(tone, 0, TONE.length - 1)];
  return (g, w, h) => {
    cast(g, w, h, 30, 18, 10);
    panel(g, 4, 4, w - 8, h - 12, {
      radius: 30, tint: pal.tint, rim: pal.rim, glow: 0.28,
    });
    g.save();
    rrect(g, 12, 12, w - 24, h - 28, 24);
    g.clip();
    // soft top light so the plaque reads as convex lacquer
    const light = g.createRadialGradient(w * 0.5, -h * 0.25, h * 0.1, w * 0.5, h * 0.2, h * 0.95);
    light.addColorStop(0, 'rgba(255,236,190,0.16)');
    light.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = light;
    g.fillRect(0, 0, w, h);
    // carved cloud scrolls in the corners
    g.strokeStyle = `rgba(255,214,140,0.3)`;
    g.lineWidth = 3;
    for (const [sx, sy, flip] of [[26, h - 30, 1], [w - 26, h - 30, -1]]) {
      g.save();
      g.translate(sx, sy);
      g.scale(flip, 1);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(18, -4, 22, -20, 8, -22);
      g.bezierCurveTo(-2, -23, 0, -10, 10, -12);
      g.stroke();
      g.restore();
    }
    g.restore();
    // no fixed title band: the heading is a DOM node whose height depends on
    // the locale, so any painted rule here would cut through the glyphs
  };
}

/* ---------------------------------------------------------------- buttons */

const BTN = {
  gold: { top: '#ffe89a', mid: '#e29a2a', bot: '#7c4409', text: '#3a1a04' },
  jade: { top: '#bff0a8', mid: '#4e9c46', bot: '#1d4a1f', text: '#0f2a10' },
  plum: { top: '#e0bcff', mid: '#8c5cc4', bot: '#3c1f58', text: '#f6e9ff' },
  stone: { top: '#efe2c6', mid: '#a89678', bot: '#4a4232', text: '#2a2418' },
};

/**
 * Raised lacquer button. `style` = gold | jade | plum | stone, `state` =
 * normal | hot | press | off.
 */
export function btnSkin(label, style = 'gold', state = 'normal') {
  return (g, w, h) => {
    const pal = BTN[style] || BTN.gold;
    const pressed = state === 'press';
    const r = Math.min(h / 2, 26);
    const bodyH = h - (pressed ? 4 : 10);
    if (!pressed) cast(g, w, h, r, 10, 6);
    const grd = g.createLinearGradient(0, 0, 0, bodyH);
    if (state === 'off') {
      grd.addColorStop(0, '#9a9384'); grd.addColorStop(0.55, '#5f594c'); grd.addColorStop(1, '#332f26');
    } else if (state === 'hot') {
      grd.addColorStop(0, pal.top); grd.addColorStop(0.5, '#f6c34a'); grd.addColorStop(1, pal.bot);
    } else {
      grd.addColorStop(0, pal.top); grd.addColorStop(0.5, pal.mid); grd.addColorStop(1, pal.bot);
    }
    g.fillStyle = grd;
    rrect(g, 4, pressed ? 6 : 4, w - 8, bodyH, r);
    g.fill();
    ink(g, 3, 0.85);
    rrect(g, 4, pressed ? 6 : 4, w - 8, bodyH, r);
    g.stroke();
    // rim light
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(18, (pressed ? 6 : 4) + 6);
    g.lineTo(w - 18, (pressed ? 6 : 4) + 6);
    g.stroke();
    // side rivets
    for (const rx of [16, w - 16]) {
      const ry = (pressed ? 6 : 4) + bodyH / 2;
      const rg = g.createRadialGradient(rx - 1.5, ry - 1.5, 0.5, rx, ry, 5);
      rg.addColorStop(0, '#fff2c8'); rg.addColorStop(0.65, '#c8912f'); rg.addColorStop(1, '#3f2706');
      g.fillStyle = rg;
      g.beginPath(); g.arc(rx, ry, 4.4, 0, Math.PI * 2); g.fill();
    }
    if (label) {
      displayText(g, label, w / 2, (pressed ? 6 : 4) + bodyH / 2 + 1, Math.min(42, h * 0.5), {
        ink: state === 'off' ? ['#e6e2d6', '#bcb6a6', '#8c8779'] : ['#fffaea', pal.text, pal.text],
        outline: state === 'off' ? 'rgba(20,18,14,0.6)' : 'rgba(255,250,225,0.55)',
      });
    }
  };
}

/** Small square plate used for icon buttons and HUD chips. */
export function plateSkin(tone = 0, round = 18) {
  const pal = TONE[clamp(tone, 0, TONE.length - 1)];
  return (g, w, h) => {
    cast(g, w, h, round, 8, 4);
    const grd = g.createLinearGradient(0, 0, 0, h - 6);
    grd.addColorStop(0, pal.tint[0]);
    grd.addColorStop(1, pal.tint[1]);
    g.fillStyle = grd;
    rrect(g, 3, 3, w - 6, h - 8, round);
    g.fill();
    ink(g, 3, 0.8);
    g.strokeStyle = pal.rim;
    g.lineWidth = 3;
    rrect(g, 3, 3, w - 6, h - 8, round);
    g.stroke();
    const shine = g.createLinearGradient(0, 0, 0, h * 0.5);
    shine.addColorStop(0, 'rgba(255,246,214,0.22)');
    shine.addColorStop(1, 'rgba(255,246,214,0)');
    g.fillStyle = shine;
    rrect(g, 7, 6, w - 14, h * 0.45, round - 4);
    g.fill();
  };
}

/* ------------------------------------------------------------------ glyphs */

const ICONS = {
  play: 'M8 4.6 20 12 8 19.4z',
  next: 'M9 4.4 18.4 12 9 19.6 9 4.4z',
  skip: 'M4 4.8 13.6 12 4 19.2zM17.4 4.4h2.8v15.2h-2.8z',
  pause: 'M6.4 4.6h4.2v14.8H6.4zM13.4 4.6h4.2v14.8h-4.2z',
  home: 'M12 2.8 2.6 11.4h2.9v9.9h5.3v-5.7h2.4v5.7h5.3v-9.9h2.9z',
  replay: 'M12 4.2V1.2L6.6 5.4 12 9.6V6.4a5.6 5.6 0 1 1-5.6 5.6H3.8A8.2 8.2 0 1 0 12 4.2z',
  share: 'M18.6 13.9a3.4 3.4 0 0 0-2.5 1.1l-6.9-3.6a3.5 3.5 0 0 0 0-2.6l6.8-3.5a3.4 3.4 0 1 0-1.2-2.3c0 .5.1.9.3 1.3l-6.7 3.4a3.4 3.4 0 1 0 0 5.2l7 3.6a3.4 3.4 0 1 0 3.2-4.6z',
  close: 'M6.2 4.8 12 10.6 17.8 4.8 19.2 6.2 13.4 12l5.8 5.8-1.4 1.4L12 13.4 6.2 19.2 4.8 17.8 10.6 12 4.8 6.2z',
  flag: 'M5 2.6h2.5v18.8H5zM8.6 3.6h11.2l-3.1 4.4 3.1 4.4H8.6z',
  link: 'M10.6 13.4a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.5 1.5 1.4 1.4 1.5-1.5a2.2 2.2 0 0 1 3.1 3.1l-3 3a2.2 2.2 0 0 1-3.1 0l-1.4 1.5zM13.4 10.6a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.5-1.5-1.4-1.4-1.5 1.5a2.2 2.2 0 0 1-3.1-3.1l3-3a2.2 2.2 0 0 1 3.1 0l1.4-1.5z',
  trophy: 'M7 3.4h10v3.2a5 5 0 0 1-10 0zM7 4.6H3.6v2.2a3.4 3.4 0 0 0 3.4 3.4zM17 4.6h3.4v2.2a3.4 3.4 0 0 1-3.4 3.4zM11 12.4h2v4.6h-2zM7.6 18h8.8v2.6H7.6z',
  gear: 'M11 2.6h2l.5 2.5 2-.8 1.4 1.4-.8 2 2.5.5v2l-2.5.5.8 2-1.4 1.4-2-.8-.5 2.5h-2l-.5-2.5-2 .8-1.4-1.4.8-2-2.5-.5v-2l2.5-.5-.8-2 1.4-1.4 2 .8zM12 7.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z',
  flame: 'M12 1.8c2.6 4.2 6 5.6 6 9.9a6 6 0 1 1-12 0c0-2.6 1.6-3.6 2.4-5.6 1 .8 1.8 2 2.2 3.2.6-2.2.6-4.8 1.4-7.5z',
  bridge: 'M2.4 8.4h19.2v3.2H2.4zM4.8 11.6h2.4v7.8H4.8zM16.8 11.6h2.4v7.8h-2.4zM9 6.6h1.6v2.4H9zM13.4 6.6H15v2.4h-1.6z',
  music: 'M20 3.2v12.2a3.6 3.6 0 1 1-2.2-3.3V7.6l-7 1.7v7.9a3.6 3.6 0 1 1-2.2-3.3V6.2z',
  sound: 'M3.6 9h3.2l5-4.6v15.2l-5-4.6H3.6zM14.6 9.4a4.4 4.4 0 0 1 0 5.2l1.6 1.2a6.4 6.4 0 0 0 0-7.6zM17.4 6.6a8 8 0 0 1 0 10.8l1.6 1.2a9.8 9.8 0 0 0 0-13.2z',
  mute: 'M3.6 9h3.2l5-4.6v15.2l-5-4.6H3.6zM14.4 9.2l5.6 5.6-1.4 1.4-5.6-5.6zM18.6 9.2l1.4 1.4-5.6 5.6-1.4-1.4z',
  expand: 'M4 10V4h6v2H6v4zM14 4h6v6h-2V6h-4zM20 14v6h-6v-2h4v-4zM10 20H4v-6h2v4h4z',
  hand: 'M11 2.6c.9 0 1.6.7 1.6 1.6v6.4l1-.4c1.4-.5 3 .3 3.5 1.8l.9 2.8c.6 2-.3 4.2-2.2 5l-4 1.6c-2 .8-4.4-.2-5.2-2.2L6 15.4c-.4-1 .1-2 1-2.3l1.6-.5V4.2c0-.9.5-1.6 1.4-1.6z',
};

/** Painted glyph with a gilded fill and carved outline. */
export function iconSkin(name, opts = {}) {
  const d = ICONS[name];
  return (g, w, h) => {
    // the in-game star master doubles as the HUD icon so both read the same
    const sprite = name === 'star' ? Assets.get('star') : null;
    if (sprite) {
      const box = Math.min(w, h) * 0.92;
      const s = box / Math.max(1, sprite.naturalWidth);
      g.save();
      g.globalCompositeOperation = 'lighter';
      const glow = g.createRadialGradient(w / 2, h / 2, box * 0.2, w / 2, h / 2, box * 0.8);
      glow.addColorStop(0, 'rgba(255,226,130,0.45)');
      glow.addColorStop(1, 'rgba(255,190,80,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
      g.restore();
      g.drawImage(sprite, (w - box) / 2, (h - box * (sprite.naturalHeight / sprite.naturalWidth)) / 2,
        box, box * (sprite.naturalHeight / sprite.naturalWidth));
      return;
    }
    if (!d) return;
    const box = Math.min(w, h);
    const s = (box * (opts.scale || 0.82)) / 24;
    g.save();
    g.translate((w - 24 * s) / 2, (h - 24 * s) / 2);
    g.scale(s, s);
    const path = new Path2D(d);
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 2.4;
    g.shadowOffsetY = 1.4;
    g.fillStyle = opts.flat ? (opts.ink || '#fff4d2') : goldGrad(g, 0, 24, !!opts.hot);
    g.fill(path);
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    ink(g, opts.flat ? 0.9 : 1.2, 0.85);
    g.stroke(path);
    g.restore();
  };
}

/* ------------------------------------------------------------- platforms */

const PLATFORM_ART = {
  facebook: { bg: '#1877f2', glyph: 'M13.4 21.9v-8.1h2.7l.4-3.2h-3.1V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.2c-.8-.1-1.7-.2-2.6-.2-2.6 0-4.4 1.6-4.4 4.5v2.3H7v3.2h2.6v8.1z' },
  x: { bg: '#111315', glyph: 'M4.2 3.6h4.3l3.6 5 4.1-5h3.4l-5.9 7.1 6.3 8.7h-4.3l-4.1-5.6-4.6 5.6H3.6l6.2-7.5z' },
  reddit: { bg: '#ff4500', glyph: 'M21 11.5a2.4 2.4 0 0 0-4-1.7 12 12 0 0 0-7.2-.9l1.4-3.5 3 .7a1.8 1.8 0 1 0 .5-1.6l-3.6-.8-1.9 4.5a12 12 0 0 0-6.6 1.5 2.4 2.4 0 0 0 2.7 3.9 4.6 4.6 0 0 0 4.6 5.3c.6 0 1.2-.1 1.7-.3 1.1.7 2.5 1.1 4 1.1a13 13 0 0 0 4.3-.8c.7-.3 1.1-.8 1.1-1.5 0-1.6-2.4-2.9-5.4-2.9s-5.4 1.3-5.4 2.9a1.4 1.4 0 0 0 .4.9 6 6 0 0 1-1.4-.4 2.6 2.6 0 0 1-3.6-2.3 2.6 2.6 0 0 1 2.6-2.6c.6 0 1.1.2 1.6.5a12.4 12.4 0 0 1 6.6.5 2.4 2.4 0 0 1 4.2-1.6zM8.5 14a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8zm7 0a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8z' },
  whatsapp: { bg: '#25d366', glyph: 'M12 2.4a9.4 9.4 0 0 0-8 14.4l-1.4 4.8 5-1.4a9.4 9.4 0 1 0 4.4-17.8zm0 2.2a7.2 7.2 0 0 1 0 14.4 7 7 0 0 1-3.4-.9l-.5-.3-2.7.8.8-2.6-.3-.5A7.2 7.2 0 0 1 12 4.6zm-3 4c-.3 0-.7.1-1 .5-.4.5-1 1.3-.8 2.4.2 1.2 1 2.5 2.4 3.8 2 1.8 3.6 2.2 4.5 2 .7-.2 1.5-.9 1.7-1.6.2-.6-.4-.9-1-1.2-.4-.2-1-.6-1.3-.6-.4 0-.7.6-1 .9-.2.3-.5.4-.9.2-.7-.3-1.7-1-2.4-1.8-.6-.7-.9-1.4-.8-1.7.2-.4.7-.8 1-1.1.2-.3.3-.5.2-.8-.2-.3-.8-1.4-1.2-1.6-.3-.2-.6-.2-.9-.2z' },
  telegram: { bg: '#229ed9', glyph: 'M21.6 4.4 2.8 11.7c-1 .4-1 1.4 0 1.7l4.6 1.4 1.8 5.4c.3.8 1 .9 1.6.3l2.4-2.3 4.6 3.4c.8.5 1.6.2 1.8-.7l3.4-14.6c.2-1-.5-1.4-1.4-1.1zM8.4 14.4l8.6-5.4-6.8 6.4-.3 3z' },
  linkedin: { bg: '#0a66c2', glyph: 'M4.6 3.4h14.8c.7 0 1.2.6 1.2 1.2v14.8c0 .7-.5 1.2-1.2 1.2H4.6a1.2 1.2 0 0 1-1.2-1.2V4.6c0-.6.5-1.2 1.2-1.2zM8 9.6H5.6v8.2H8zM6.8 5.6a1.6 1.6 0 0 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm10 9.6v-4.6c0-2.4-1.4-3.4-2.8-3.4a2.4 2.4 0 0 0-2 1.1h-.1V9.6H8.6v8.2h2.4v-4.4c0-1.1.6-1.7 1.4-1.7s1.3.5 1.3 1.8v4.3z' },
  tiktok: { bg: '#0f0f12', glyph: 'M14.4 2.6c.3 2.2 1.8 3.7 4 3.9v2.6c-1.4.1-2.7-.4-3.8-1.2v5.7a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v2.7a2.9 2.9 0 1 0 2.3 2.8V2.6z', accent: '#25f4ee', accent2: '#fe2c55' },
  youtube: { bg: '#ff0000', glyph: 'M3 6.4A3.4 3.4 0 0 1 6.4 3h11.2A3.4 3.4 0 0 1 21 6.4v11.2A3.4 3.4 0 0 1 17.6 21H6.4A3.4 3.4 0 0 1 3 17.6zM9.8 8v8l6.4-4z' },
  instagram: { bg: '#d1326b', glyph: 'M8.6 3h6.8A5.6 5.6 0 0 1 21 8.6v6.8A5.6 5.6 0 0 1 15.4 21H8.6A5.6 5.6 0 0 1 3 15.4V8.6A5.6 5.6 0 0 1 8.6 3zm0 2.2A3.4 3.4 0 0 0 5.2 8.6v6.8A3.4 3.4 0 0 0 8.6 18.8h6.8a3.4 3.4 0 0 0 3.4-3.4V8.6a3.4 3.4 0 0 0-3.4-3.4zM12 7.4a4.6 4.6 0 1 1 0 9.2 4.6 4.6 0 0 1 0-9.2zm0 2.2a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zm4.9-2.7a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2z' },
};

/** Gilded badge carrying a network mark — never a bare logo on flat colour. */
export function platformSkin(id) {
  const art = PLATFORM_ART[id] || { bg: '#5a4a7a', glyph: ICONS.share };
  return (g, w, h) => {
    const r = Math.min(w, h) * 0.3;
    cast(g, w, h, r, 10, 5);
    const pad = 5;
    const pw = w - pad * 2;
    const ph = h - pad * 2 - 5;
    // metal frame
    const frame = g.createLinearGradient(0, 0, 0, ph);
    frame.addColorStop(0, '#ffe7a8'); frame.addColorStop(0.5, '#c8912f'); frame.addColorStop(1, '#6b4310');
    g.fillStyle = frame;
    rrect(g, pad, pad, pw, ph, r);
    g.fill();
    // coloured field, lit from the top
    const field = g.createLinearGradient(0, pad + 4, 0, pad + ph - 4);
    field.addColorStop(0, shade(art.bg, 40));
    field.addColorStop(0.55, art.bg);
    field.addColorStop(1, shade(art.bg, -46));
    g.fillStyle = field;
    rrect(g, pad + 4, pad + 4, pw - 8, ph - 8, r - 4);
    g.fill();
    // glass sheen
    const sheen = g.createLinearGradient(0, pad, 0, pad + ph * 0.5);
    sheen.addColorStop(0, 'rgba(255,255,255,0.34)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    rrect(g, pad + 6, pad + 6, pw - 12, ph * 0.46, r - 6);
    g.fill();
    // mark
    const s = (Math.min(pw, ph) * 0.66) / 24;
    const mx = pad + (pw - 24 * s) / 2;
    const my = pad + (ph - 24 * s) / 2;
    g.save();
    g.translate(mx, my);
    if (art.accent) {
      // two-colour anaglyph offset, the network's own signature
      g.save();
      g.scale(s, s);
      g.globalAlpha = 0.9;
      g.fillStyle = art.accent;
      g.translate(-1.4, 1);
      g.fill(new Path2D(art.glyph));
      g.fillStyle = art.accent2;
      g.translate(2.6, -2);
      g.fill(new Path2D(art.glyph));
      g.restore();
    }
    g.scale(s, s);
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 1.6;
    g.shadowOffsetY = 1;
    g.fillStyle = '#fff8e8';
    g.fill(new Path2D(art.glyph));
    g.restore();
  };
}

/* ------------------------------------------------------------------ logo */

/** Largest size at which `text` still fits `maxW`. */
function fitSize(g, text, maxW, size, weight = 900) {
  g.font = font(size, weight);
  const m = g.measureText(text).width || 1;
  return Math.max(9, size * Math.min(1, (maxW - 6) / m));
}

/**
 * Painted title plate: sun rays, carved strokes and the hero himself.
 * Text is fitted to the plate so nothing is ever clipped, and the two halves
 * of the lockup (wordmark left, hero right) never overlap.
 */
export function logoDataURL(w, h, title, tagline) {
  return texture(`logo:${title}:${Math.round(w)}`, w, h, (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch);
    const hero = Assets.get('heroIdle');
    const textW = hero ? cw * 0.62 : cw * 0.92;
    const textX = hero ? cw * 0.04 : cw * 0.5;
    const align = hero ? 'left' : 'center';

    // warm halo behind the wordmark — its alpha reaches zero exactly at the
    // ellipse boundary so the plate never shows a rectangular edge
    const haloR = cw * 0.56;
    g.save();
    g.translate(cw * 0.42, ch * 0.46);
    g.scale(1, (ch * 0.66) / haloR);
    const halo = g.createRadialGradient(0, 8, 8, 0, 0, haloR);
    halo.addColorStop(0, 'rgba(255,206,110,0.34)');
    halo.addColorStop(0.6, 'rgba(255,160,70,0.12)');
    halo.addColorStop(1, 'rgba(255,140,60,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(0, 0, haloR, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // painted rays fanned out of the same centre
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(cw * 0.42, ch * 0.46);
    for (let i = 0; i < 14; i++) {
      g.save();
      g.rotate((i / 14) * Math.PI * 2);
      const ray = g.createLinearGradient(0, 0, cw * 0.44, 0);
      ray.addColorStop(0, 'rgba(255,214,130,0.20)');
      ray.addColorStop(1, 'rgba(255,190,90,0)');
      g.fillStyle = ray;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(cw * 0.22, -14, cw * 0.44, -3);
      g.quadraticCurveTo(cw * 0.22, 14, 0, 0);
      g.fill();
      g.restore();
    }
    g.restore();

    // hero medallion anchors the right hand of the lockup
    if (hero) {
      const hh = ch * 0.94;
      const hw = hh * (hero.naturalWidth / hero.naturalHeight);
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.6)';
      g.shadowBlur = 22;
      g.shadowOffsetY = 10;
      g.drawImage(hero, cw - hw * 0.94, ch - hh * 0.96, hw, hh);
      g.restore();
    }

    // title: one line when it fits, otherwise break on the space
    const words = String(title).split(/\s+/);
    let lines = [title];
    let size = fitSize(g, title, textW, ch * 0.34);
    if (words.length > 1 && size < ch * 0.2) {
      lines = [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')];
      size = Math.min(...lines.map((l) => fitSize(g, l, textW, ch * 0.3)));
    }
    const lead = size * 1.06;
    const blockTop = tagline ? ch * 0.16 : ch * 0.5 - (lines.length * lead) / 2;
    lines.forEach((line, i) => {
      displayText(g, line, textX, blockTop + lead * (i + 0.5), size, {
        align,
        ink: ['#fffbe6', '#ffd45e', '#b8681a'],
        outline: 'rgba(46,20,4,0.95)',
      });
    });

    if (tagline) {
      const ty = blockTop + lead * lines.length + size * 0.42;
      // bamboo rule under the wordmark
      const rw = textW * 0.82;
      const rx = align === 'left' ? textX : cw / 2 - rw / 2;
      const rule = g.createLinearGradient(rx, 0, rx + rw, 0);
      rule.addColorStop(0, 'rgba(255,214,130,0)');
      rule.addColorStop(0.18, 'rgba(255,214,130,0.75)');
      rule.addColorStop(0.82, 'rgba(226,166,60,0.75)');
      rule.addColorStop(1, 'rgba(255,214,130,0)');
      g.fillStyle = rule;
      rrect(g, rx, ty - size * 0.16, rw, Math.max(2, size * 0.09), 3);
      g.fill();
      const ts = fitSize(g, tagline, textW, ch * 0.13, 700);
      displayText(g, tagline, align === 'left' ? textX : cw / 2, ty + ts * 0.92, ts, {
        align,
        ink: ['#fff6dc', '#ffe3a8', '#e0b267'],
        outline: 'rgba(38,18,4,0.9)',
        weight: 700,
      });
    }
  });
}

/* --------------------------------------------------------------- progress */

/** Carved trough the loading fill rides inside. */
export function trackSkin() {
  return (g, w, h) => {
    const r = h / 2;
    cast(g, w, h, r, 8, 4);
    const wood = g.createLinearGradient(0, 0, 0, h);
    wood.addColorStop(0, '#3a2010'); wood.addColorStop(1, '#180c04');
    g.fillStyle = wood;
    rrect(g, 3, 3, w - 6, h - 8, r);
    g.fill();
    g.strokeStyle = '#d99f3f';
    g.lineWidth = 3;
    rrect(g, 3, 3, w - 6, h - 8, r);
    g.stroke();
    g.save();
    rrect(g, 8, 8, w - 16, h - 18, r - 6);
    g.clip();
    const inner = g.createLinearGradient(0, 8, 0, h - 10);
    inner.addColorStop(0, 'rgba(0,0,0,0.6)');
    inner.addColorStop(1, 'rgba(255,220,160,0.16)');
    g.fillStyle = inner;
    g.fillRect(0, 0, w, h);
    g.restore();
  };
}

/** Gold fill block for the loading bar / progress meters. */
export function fillSkin(hot = true) {
  return (g, w, h) => {
    const r = h / 2;
    g.fillStyle = goldGrad(g, 0, h, hot);
    rrect(g, 1, 1, Math.max(4, w - 2), h - 2, r);
    g.fill();
    ink(g, 2, 0.5);
    rrect(g, 1, 1, Math.max(4, w - 2), h - 2, r);
    g.stroke();
    // carved ribs so the bar reads as stacked gold rings
    g.strokeStyle = 'rgba(90,52,8,0.35)';
    g.lineWidth = 2;
    for (let x = 14; x < w - 6; x += 22) {
      g.beginPath();
      g.moveTo(x, 4);
      g.lineTo(x, h - 6);
      g.stroke();
    }
    const gloss = g.createLinearGradient(0, 2, 0, h * 0.5);
    gloss.addColorStop(0, 'rgba(255,255,255,0.5)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gloss;
    rrect(g, 5, 4, Math.max(4, w - 10), h * 0.4, r * 0.6);
    g.fill();
  };
}

/* ------------------------------------------------------------------ misc */

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) + amt, 0, 255);
  const gg = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${gg},${b})`;
}

/** Convenience: paint a plain button into a detached canvas for DOM use. */
export function buttonDataURL(label, style) {
  return texture(`btn:${label}:${style}`, 320, 96, btnSkin(label, style));
}

export default { panelSkin, btnSkin, plateSkin, iconSkin, platformSkin, logoDataURL, trackSkin, fillSkin, paint, skin, refresh, repaintAll, texture, resetTextures };
