/**
 * Painted UI kit — plaques, ribbons, bubbles, key caps, gauges.
 *
 * Every panel the game shows is drawn here as a carved-lacquer object with a
 * gold rim, bevel, grain and rivets rather than a flat rounded rectangle, so
 * the interface reads as part of the same art book as the characters.
 */
import { clamp, lerp } from './sprites.js';

const DISPLAY = '900 {size}px "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif';

export function font(size, weight = 900) {
  return `${weight} ${size}px "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif`;
}

/** Rounded rect path helper (corner radius per corner). */
export function rrect(g, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

/** Carved bamboo frame: outer gold rim, inner lacquer, grain and rivets. */
export function panel(g, x, y, w, h, opts = {}) {
  const {
    radius = 26, tint = ['#4a2b14', '#2a1608'], rim = '#e0a94a',
    alpha = 1, glow = 0, grain = true,
  } = opts;
  g.save();
  g.globalAlpha = alpha;
  if (glow > 0) {
    g.shadowColor = `rgba(255,196,92,${0.5 * glow})`;
    g.shadowBlur = 34 * glow;
  }
  // rim
  const rimGrad = g.createLinearGradient(x, y, x, y + h);
  rimGrad.addColorStop(0, '#ffd98a');
  rimGrad.addColorStop(0.45, rim);
  rimGrad.addColorStop(1, '#8a5a15');
  g.fillStyle = rimGrad;
  rrect(g, x, y, w, h, radius);
  g.fill();
  g.shadowBlur = 0;
  // lacquer field
  const body = g.createLinearGradient(x, y, x, y + h);
  body.addColorStop(0, tint[0]);
  body.addColorStop(0.55, tint[1]);
  body.addColorStop(1, '#150a04');
  g.fillStyle = body;
  rrect(g, x + 5, y + 5, w - 10, h - 10, radius - 6);
  g.fill();
  if (grain) {
    // vertical bamboo grain
    g.save();
    rrect(g, x + 5, y + 5, w - 10, h - 10, radius - 6);
    g.clip();
    g.globalAlpha = 0.13;
    for (let i = 0; i < Math.floor(w / 34); i++) {
      const gx = x + 12 + i * 34;
      const grd = g.createLinearGradient(gx, y, gx + 16, y);
      grd.addColorStop(0, 'rgba(255,220,160,0)');
      grd.addColorStop(0.5, 'rgba(255,226,170,0.9)');
      grd.addColorStop(1, 'rgba(255,220,160,0)');
      g.fillStyle = grd;
      g.fillRect(gx, y, 16, h);
    }
    g.restore();
  }
  // top bevel
  const bev = g.createLinearGradient(x, y, x, y + h * 0.42);
  bev.addColorStop(0, 'rgba(255,246,210,0.22)');
  bev.addColorStop(1, 'rgba(255,246,210,0)');
  g.fillStyle = bev;
  rrect(g, x + 7, y + 7, w - 14, h * 0.42, radius - 8);
  g.fill();
  // rivets
  for (const [rx, ry] of [[x + 22, y + 22], [x + w - 22, y + 22], [x + 22, y + h - 22], [x + w - 22, y + h - 22]]) {
    const rg = g.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, 7);
    rg.addColorStop(0, '#fff2c8');
    rg.addColorStop(0.6, '#c8912f');
    rg.addColorStop(1, '#4d3008');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(rx, ry, 6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** Two-tone pill button; `state` = normal | hot | press | off. */
export function button(g, x, y, w, h, label, state = 'normal', opts = {}) {
  const pal = state === 'hot'
    ? { top: '#ffe388', mid: '#e29a2a', bot: '#7a4409', text: '#3a1a04' }
    : state === 'press'
      ? { top: '#d8ab52', mid: '#9c6418', bot: '#5a3407', text: '#ffe9b8' }
      : state === 'off'
        ? { top: '#8d8f8a', mid: '#5a5c58', bot: '#2f312e', text: '#dcdcd2' }
        : { top: '#ffd06a', mid: '#c98a24', bot: '#6d3d08', text: '#3a1a04' };
  const r = opts.radius || h / 2;
  g.save();
  if (state !== 'press') {
    g.fillStyle = 'rgba(12,8,4,0.5)';
    rrect(g, x, y + 8, w, h, r);
    g.fill();
  }
  const grd = g.createLinearGradient(0, y, 0, y + h);
  grd.addColorStop(0, pal.top);
  grd.addColorStop(0.5, pal.mid);
  grd.addColorStop(1, pal.bot);
  g.fillStyle = grd;
  rrect(g, x, y, w, h - (state === 'press' ? 0 : 6), r);
  g.fill();
  g.strokeStyle = pal.bot;
  g.lineWidth = 3;
  rrect(g, x, y, w, h - (state === 'press' ? 0 : 6), r);
  g.stroke();
  const shine = g.createLinearGradient(0, y, 0, y + h * 0.5);
  shine.addColorStop(0, 'rgba(255,255,255,0.42)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  rrect(g, x + 6, y + 5, w - 12, h * 0.42, r * 0.7);
  g.fill();
  const size = opts.size || Math.min(40, h * 0.56);
  g.font = font(size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(255,250,230,0.55)';
  if (state !== 'off') g.strokeText(label, x + w / 2, y + (h - 6) / 2 + 1);
  g.fillStyle = pal.text;
  g.fillText(label, x + w / 2, y + (h - 6) / 2 + 1);
  g.restore();
}

/**
 * Painted speech bubble with a tail. `wrap` breaks the copy to `maxW`.
 */
export function bubble(g, x, y, text, opts = {}) {
  const {
    maxW = 620, size = 30, tail = 'down', align = 'center',
    tone = ['#3a230f', '#1d1006'], ink = '#ffe8b8', pad = 26,
  } = opts;
  g.save();
  g.font = font(size, 700);
  const lines = wrap(g, text, maxW - pad * 2);
  const tw = Math.max(...lines.map((l) => g.measureText(l).width));
  const lh = size * 1.32;
  const w = Math.max(160, tw + pad * 2);
  const h = lines.length * lh + pad * 1.6;
  const bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const by = tail === 'up' ? y : y - h;
  const tipY = tail === 'up' ? by : by + h;
  // tail triangle merged into the plaque
  g.fillStyle = 'rgba(10,6,3,0.55)';
  rrect(g, bx + 3, by + 5, w, h, 22);
  g.fill();
  const grd = g.createLinearGradient(0, by, 0, by + h);
  grd.addColorStop(0, tone[0]);
  grd.addColorStop(1, tone[1]);
  g.fillStyle = grd;
  rrect(g, bx, by, w, h, 22);
  g.fill();
  g.beginPath();
  const tx = clamp(x, bx + 40, bx + w - 40);
  if (tail === 'up') {
    g.moveTo(tx - 20, by);
    g.lineTo(tx, by - 26);
    g.lineTo(tx + 20, by);
  } else {
    g.moveTo(tx - 20, by + h);
    g.lineTo(tx, by + h + 26);
    g.lineTo(tx + 20, by + h);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = '#e0a94a';
  g.lineWidth = 4;
  rrect(g, bx, by, w, h, 22);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,0.75)';
  g.shadowBlur = 6;
  g.fillStyle = ink;
  lines.forEach((l, i) => g.fillText(l, bx + w / 2, by + pad * 0.8 + lh * (i + 0.5)));
  g.restore();
  return { w, h, by, tipY };
}

export function wrap(g, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** A pressable key glyph (desktop) — carved bone-white cap with a legend. */
export function keyCap(g, x, y, label, opts = {}) {
  const { size = 44, press = 0, hint = '' } = opts;
  const w = Math.max(size * 1.5, size + g.measureText(label).width || size * 1.5);
  g.save();
  g.font = font(size * 0.52);
  const tw = Math.max(size * 1.7, g.measureText(label).width + size * 0.9);
  const th = size;
  const drop = lerp(10, 2, press);
  g.fillStyle = 'rgba(8,6,4,0.6)';
  rrect(g, x - tw / 2, y - th / 2 + drop, tw, th, 14);
  g.fill();
  const grd = g.createLinearGradient(0, y - th / 2, 0, y + th / 2);
  grd.addColorStop(0, press > 0.4 ? '#ffd689' : '#fffaf0');
  grd.addColorStop(1, press > 0.4 ? '#b8760f' : '#c9bda6');
  g.fillStyle = grd;
  rrect(g, x - tw / 2, y - th / 2, tw, th - drop * 0.5, 14);
  g.fill();
  g.strokeStyle = '#6b5a3a';
  g.lineWidth = 4;
  rrect(g, x - tw / 2, y - th / 2, tw, th - drop * 0.5, 14);
  g.stroke();
  g.font = font(size * 0.5);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#3b2a12';
  g.fillText(label, x, y - drop * 0.25);
  if (hint) {
    g.font = font(size * 0.36, 700);
    g.fillStyle = 'rgba(255,236,190,0.9)';
    g.fillText(hint, x, y + th * 0.78);
  }
  g.restore();
  void w;
}

/** Breathing target ring used to highlight a landing spot or a pickup. */
export function breathRing(g, x, y, r, colour = '255,226,140', t = 0, style = 'solid') {
  const pulse = 0.5 + Math.sin(t * 3.2) * 0.5;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const grd = g.createRadialGradient(x, y, r * 0.55, x, y, r * (1.25 + pulse * 0.25));
  grd.addColorStop(0, `rgba(${colour},0)`);
  grd.addColorStop(0.7, `rgba(${colour},${0.1 + pulse * 0.14})`);
  grd.addColorStop(1, `rgba(${colour},0)`);
  g.fillStyle = grd;
  g.beginPath();
  g.arc(x, y, r * 1.6, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = `rgba(${colour},${0.5 + pulse * 0.5})`;
  g.lineWidth = 5 + pulse * 4;
  if (style === 'dashed') g.setLineDash([16, 12]);
  g.beginPath();
  g.arc(x, y, r * (0.92 + pulse * 0.12), 0, Math.PI * 2);
  g.stroke();
  if (style === 'double') {
    g.lineWidth = 3;
    g.beginPath();
    g.arc(x, y, r * (0.66 + pulse * 0.1), 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

/** Painted arrow that points from a bubble at a target without being a line. */
export function paintArrow(g, x, y, angle, t = 0, colour = '#ffd98a') {
  const bob = Math.sin(t * 4) * 6;
  g.save();
  g.translate(x + Math.cos(angle) * bob, y + Math.sin(angle) * bob);
  g.rotate(angle);
  const grd = g.createLinearGradient(-46, 0, 26, 0);
  grd.addColorStop(0, 'rgba(255,214,120,0.05)');
  grd.addColorStop(1, colour);
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(26, 0);
  g.lineTo(-6, -22);
  g.quadraticCurveTo(-30, -10, -46, 0);
  g.quadraticCurveTo(-30, 10, -6, 22);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(92,52,10,0.85)';
  g.lineWidth = 3;
  g.stroke();
  g.restore();
}

/** Radial gauge used by the loading screen and the star counter. */
export function arcGauge(g, x, y, r, from, to, colour, width = 16) {
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(8,6,4,0.7)';
  g.lineWidth = width + 8;
  g.beginPath();
  g.arc(x, y, r, from, to);
  g.stroke();
  const grd = g.createLinearGradient(x - r, y - r, x + r, y + r);
  grd.addColorStop(0, '#ffe9a8');
  grd.addColorStop(0.5, colour);
  grd.addColorStop(1, '#c97a12');
  g.strokeStyle = grd;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, from, to);
  g.stroke();
  g.restore();
}

/** Score text with a carved outline, safe over any backdrop. */
export function displayText(g, text, x, y, size, opts = {}) {
  const { align = 'center', ink = ['#fff8e2', '#ffd27a', '#c9821f'], outline = 'rgba(48,24,4,0.92)', weight = 900 } = opts;
  g.save();
  g.font = font(size, weight);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(4, size * 0.14);
  g.strokeStyle = outline;
  g.strokeText(text, x, y);
  if (Array.isArray(ink)) {
    const grd = g.createLinearGradient(0, y - size * 0.6, 0, y + size * 0.6);
    grd.addColorStop(0, ink[0]);
    grd.addColorStop(0.55, ink[1]);
    grd.addColorStop(1, ink[ink.length - 1]);
    g.fillStyle = grd;
  } else g.fillStyle = ink;
  g.fillText(text, x, y);
  g.restore();
}

export default { panel, button, bubble, keyCap, breathRing, paintArrow, arcGauge, displayText, font, rrect };
