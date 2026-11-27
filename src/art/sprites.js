/**
 * Sprite helpers — everything the game draws comes from the painted masters in
 * assets/images (no primitive shape stand-ins). These helpers only handle
 * slicing, anchoring and soft blending of those paintings.
 */
import { Assets } from '../core/assets.js';

export function img(key) {
  return Assets.get(key);
}

/** Draw an image centred on (x, y) with optional size, rotation and alpha. */
export function drawAt(g, image, x, y, w, h, { rot = 0, alpha = 1, flip = false, anchorY = 0.5 } = {}) {
  if (!image || !w || !h) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  if (rot) g.rotate(rot);
  if (flip) g.scale(-1, 1);
  g.drawImage(image, -w / 2, -h * anchorY, w, h);
  g.restore();
}

/** Draw with the bottom edge anchored at y (used for ground-standing art). */
export function drawStanding(g, image, x, footY, w, h, opts = {}) {
  drawAt(g, image, x, footY - h / 2, w, h, { ...opts, anchorY: 0.5 });
}

/**
 * Nine-slice a tall pillar painting: the top cap keeps its own proportions so
 * the carved crown never stretches, the body below it is tiled vertically.
 */
export function drawPillar(g, image, x, topY, width, height, capFraction = 0.16) {
  if (!image) return;
  const sw = image.naturalWidth || image.width;
  const sh = image.naturalHeight || image.height;
  const scale = width / sw;
  // lift the painting so the solid rock (not the overhanging fluff) sits on topY
  const crown = Math.min(sh * 0.3, (image.__crownRows || 0) * scale);
  const y0 = topY - crown;
  const capH = Math.max(24, Math.round(sh * capFraction));
  // the painting's own foot is a carved base or a root flare: tiling it down the
  // column repeats that silhouette, so the body band stops short of the bottom
  const bodyH = Math.max(24, Math.round(sh * 0.86) - capH);
  const capDrawH = capH * scale;
  const tileH = Math.max(24, bodyH * scale);

  g.save();
  g.beginPath();
  g.rect(x - width / 2, y0, width, height + crown);
  g.clip();
  g.drawImage(image, 0, 0, sw, capH, x - width / 2, y0, width, capDrawH);

  // Body: the mid-section of the painting, mirrored on every other pass. Butt
  // two copies of a painting together and their seam is a horizontal line
  // straight across the column; a mirror joins bottom to bottom and the join
  // disappears into the texture.
  let y = y0 + capDrawH;
  let flip = false;
  while (y < topY + height) {
    const sliceH = Math.min(tileH, topY + height - y);
    const srcH = bodyH * (sliceH / tileH);
    if (flip) {
      g.save();
      g.translate(0, y + sliceH);
      g.scale(1, -1);
      g.drawImage(image, 0, capH + (bodyH - srcH), sw, srcH, x - width / 2, 0, width, sliceH);
      g.restore();
    } else {
      g.drawImage(image, 0, capH, sw, srcH, x - width / 2, y, width, sliceH);
    }
    y += sliceH;
    flip = !flip;
  }
  g.restore();
}

/**
 * The golden staff is a segmented prop: an ornate foot, N carved rings and a
 * cap. Growing it adds whole segments, so the artwork is never stretched.
 */
export function drawStaff(g, { x, y, length, angle = 0, alpha = 1, glow = 0, scale = 1 }) {
  const foot = img('staffFoot');
  const seg = img('staffSeg');
  const cap = img('staffCap');
  if (!foot || !seg || !cap) return;
  const w = seg.naturalWidth * 0.16 * scale;
  const footH = foot.naturalHeight * (w / foot.naturalWidth);
  const segH = seg.naturalHeight * (w / seg.naturalWidth);
  const capH = cap.naturalHeight * (w / cap.naturalWidth);

  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.rotate(angle);
  if (glow > 0) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.35 * glow;
    g.fillStyle = 'rgba(255,205,90,1)';
    g.fillRect(-w * 0.9, -length, w * 1.8, length);
    g.restore();
  }
  // the staff grows away from the pivot: cap at the far end, foot at the base
  let used = 0;
  g.drawImage(cap, -w / 2, -length, w, capH);
  used += capH;
  let y0 = -length + capH;
  const room = Math.max(0, length - capH - footH);
  const n = Math.max(1, Math.ceil(room / segH));
  for (let i = 0; i < n; i++) {
    const top = y0 + i * segH;
    if (top - y0 >= room) break;
    const h = Math.min(segH, y0 + room - top);
    if (h <= 0.5) break;
    g.drawImage(seg, -w / 2, top, w, h, 0, 0, seg.naturalWidth, seg.naturalHeight * (h / segH));
  }
  g.drawImage(foot, -w / 2, -footH, w, footH);
  g.restore();
}

/** Soft painted contact shadow under a standing sprite. */
export function drawGroundShadow(g, x, y, w, alpha = 0.4) {
  const grd = g.createRadialGradient(x, y, 0, x, y, w * 0.5);
  grd.addColorStop(0, `rgba(20,32,16,${alpha})`);
  grd.addColorStop(0.6, `rgba(18,28,14,${alpha * 0.5})`);
  grd.addColorStop(1, 'rgba(16,26,12,0)');
  g.save();
  g.translate(x, y);
  g.scale(1, 0.28);
  g.fillStyle = grd;
  g.beginPath();
  g.arc(0, 0, w * 0.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Radial painted glow used for stars, perfect rings and boss telegraphs. */
export function drawGlow(g, x, y, r, color, alpha = 1) {
  const grd = g.createRadialGradient(x, y, 0, x, y, r);
  grd.addColorStop(0, color.replace('ALPHA', (0.85 * alpha).toFixed(3)));
  grd.addColorStop(0.45, color.replace('ALPHA', (0.35 * alpha).toFixed(3)));
  grd.addColorStop(1, color.replace('ALPHA', '0'));
  g.fillStyle = grd;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

export function lerp(a, b, t) { return a + (b - a) * t; }
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
/** '#rrggbb' / '#rgb' + alpha -> an rgba() string. */
export function hexA(hex, a = 1) {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${clamp(+a || 0, 0, 1)})`;
}
/** '#rrggbb' / '#rgb' -> [r, g, b]. */
export function rgbOf(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** A theme colour multiplied toward black (mul 0..1) and given an alpha. */
export function shadeA(hex, mul, a = 1) {
  const [r, g, b] = rgbOf(hex);
  const k = clamp(mul, 0, 1);
  return `rgba(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)},${clamp(+a || 0, 0, 1)})`;
}
export function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
export function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
export function easeOutBack(t, s = 1.7) { return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); }
