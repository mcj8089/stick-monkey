/**
 * Scene layer — painted backdrop, drifting cloud banks, per-theme weather
 * (leaves / snow / embers / dust) and the hazard band that fills the abyss
 * between pillars (mist, spikes, water, lava, sand).
 */
import { img, drawAt, clamp, lerp, shadeA, rgbOf } from './sprites.js';
import { GAME_CONFIG } from '../../config/game.config.js';

const R = GAME_CONFIG.render;

/** A theme colour opened toward white, for multiply-tinting without crushing it. */
function lift(hex, k) {
  const [r, g, b] = rgbOf(hex);
  const t = clamp(k, 0, 1);
  return `rgb(${Math.round(r + (255 - r) * t)},${Math.round(g + (255 - g) * t)},${Math.round(b + (255 - b) * t)})`;
}

/** A colour pulled toward a second one, with alpha: keys a hazard's light to
 *  its own chapter instead of shipping a stock cyan river in a sunset canyon. */
function mixA(from, to, k, a) {
  const [r1, g1, b1] = rgbOf(from);
  const [r2, g2, b2] = rgbOf(to);
  const t = clamp(k, 0, 1);
  return `rgba(${Math.round(r1 + (r2 - r1) * t)},${Math.round(g1 + (g2 - g1) * t)},${Math.round(b1 + (b2 - b1) * t)},${clamp(a, 0, 1)})`;
}

/** The same colour opened toward white, with an alpha, for rim lights. */
function liftA(hex, k, a) {
  const [r, g, b] = rgbOf(hex);
  const t = clamp(k, 0, 1);
  return `rgba(${Math.round(r + (255 - r) * t)},${Math.round(g + (255 - g) * t)},${Math.round(b + (255 - b) * t)},${clamp(a, 0, 1)})`;
}

/**
 * Stable noise keyed on world position. The hazard band is redrawn every frame
 * while the camera pans, so anything random must be derived from x, never from
 * Math.random, or the bed appears to crawl along the chasm.
 */
function hash(v) {
  const s = Math.sin(v * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

export class Scene {
  constructor(width, height) {
    this.w = width;
    this.h = height;
    this.theme = GAME_CONFIG.themes.jungle;
    this.themeKey = 'jungle';
    this.t = 0;
    this.clouds = [];
    this.particles = [];
    this.weatherBudget = R.weatherMax.high;
    this.seed = 1;
  }

  setQuality(level) {
    this.weatherBudget = R.weatherMax[level] || R.weatherMax.high;
  }

  setTheme(key) {
    const theme = GAME_CONFIG.themes[key] || GAME_CONFIG.themes.jungle;
    if (key === this.themeKey) return;
    this.themeKey = key;
    this.theme = theme;
    this.particles.length = 0;
  }

  /* ---------------------------------------------------------------- update */
  update(dt, cameraX) {
    this.t += dt;
    this.cameraX = cameraX || 0;
    if (!this.clouds.length) {
      for (let i = 0; i < 5; i++) {
        this.clouds.push({
          x: Math.random() * this.w * 1.6,
          y: 120 + Math.random() * 460,
          s: 0.5 + Math.random() * 0.9,
          v: 6 + Math.random() * 16,
          key: Math.random() < 0.5 ? 'cloudBank' : 'cloudNear',
        });
      }
    }
    for (const c of this.clouds) {
      c.x -= c.v * dt;
      if (c.x < -420 * c.s) {
        c.x = this.w + 220 + Math.random() * 300;
        c.y = 110 + Math.random() * 470;
        c.s = 0.5 + Math.random() * 0.9;
      }
    }
    this.updateWeather(dt);
  }

  updateWeather(dt) {
    const kind = this.theme.weather;
    const target = this.weatherBudget;
    while (this.particles.length < target) this.particles.push(this.spawnParticle(kind, true));
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.sway += dt * p.swaySpeed;
      if (p.y > this.h + 40 || p.x < -60 || p.x > this.w + 60 || p.life <= 0) {
        this.particles[i] = this.spawnParticle(kind, false);
      }
    }
  }

  spawnParticle(kind, initial) {
    const w = this.w, h = this.h;
    const base = {
      x: Math.random() * (w + 240) - 120,
      y: initial ? Math.random() * h : -30 - Math.random() * 120,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 2.4,
      sway: Math.random() * 6.28,
      swaySpeed: 0.8 + Math.random() * 1.8,
      life: 6 + Math.random() * 8,
      a: 0.55 + Math.random() * 0.45,
    };
    switch (kind) {
      case 'snow':
        return { ...base, kind, r: 2.5 + Math.random() * 5.5, vx: -14 + Math.random() * 28, vy: 40 + Math.random() * 70 };
      case 'ember':
        return { ...base, kind, r: 2 + Math.random() * 4, vx: -8 + Math.random() * 16, vy: -(60 + Math.random() * 120), life: 3 + Math.random() * 4, y: initial ? Math.random() * h : h + 20 };
      case 'dust':
      case 'sand':
        return { ...base, kind, r: 1.6 + Math.random() * 3.4, vx: -(90 + Math.random() * 150), vy: 20 + Math.random() * 40, y: Math.random() * h };
      default:   // leaf
        return { ...base, kind: 'leaf', r: 7 + Math.random() * 9, vx: -30 + Math.random() * 60, vy: 45 + Math.random() * 60 };
    }
  }

  /* ----------------------------------------------------------------- draw */
  draw(g, cameraX) {
    this.drawBackdrop(g, cameraX);
    this.drawClouds(g);
    this.drawWeather(g, 'back');
  }

  drawBackdrop(g, cameraX) {
    const key = this.theme.bg;
    const bg = img(key);
    const w = this.w, h = this.h;
    if (!bg) {
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, this.theme.tint);
      grad.addColorStop(1, '#0b1410');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      return;
    }
    // gentle breathing + a hair of horizontal parallax (never enough to expose
    // an edge: the plate is drawn oversized and clamped)
    const zoom = 1.06 + Math.sin(this.t * 0.16) * 0.012;
    const dw = w * zoom * 1.35;
    const dh = h * zoom;
    const drift = -((cameraX * R.bgParallax) % (w * 0.35));
    const x = (w - dw) / 2 + drift * 0.25;
    const y = (h - dh) / 2 - Math.sin(this.t * 0.1) * 6;
    g.drawImage(bg, x, y, dw, dh);

    // depth wash so the painted foreground pillars read against the plate.
    // It darkens toward the theme's own colour: a green veil over the canyon
    // or the volcano drains the warmth out of those plates.
    const wash = g.createLinearGradient(0, 0, 0, h);
    wash.addColorStop(0, shadeA(this.theme.tint, 0.62, 0.3));
    wash.addColorStop(0.42, this.theme.fog);
    wash.addColorStop(1, shadeA(this.theme.tint, 0.24, 0.5));
    g.fillStyle = wash;
    g.fillRect(0, 0, w, h);
  }

  drawClouds(g) {
    for (const c of this.clouds) {
      const sprite = img(c.key);
      if (!sprite) continue;
      const w = sprite.naturalWidth * c.s * 0.55;
      const h = sprite.naturalHeight * c.s * 0.55;
      const x = ((c.x - this.cameraX * R.cloudParallax) % (this.w + 900) + this.w + 900) % (this.w + 900) - 300;
      drawAt(g, sprite, x, c.y, w, h, { alpha: 0.72 });
    }
  }

  drawWeather(g, pass = 'back') {
    const accent = this.theme.accent;
    for (const p of this.particles) {
      const front = p.r > 6;
      if ((pass === 'back') === front) continue;
      const x = p.x + Math.sin(p.sway) * (p.kind === 'snow' ? 16 : 9);
      const a = clamp(p.a * (p.life > 1 ? 1 : p.life), 0, 1) * (front ? 0.95 : 0.6);
      if (p.kind === 'leaf') {
        g.save();
        g.translate(x, p.y);
        g.rotate(p.rot);
        g.globalAlpha = a;
        const grd = g.createLinearGradient(-p.r, -p.r, p.r, p.r);
        grd.addColorStop(0, accent);
        grd.addColorStop(1, this.theme.tint);
        g.fillStyle = grd;
        g.beginPath();
        // painted leaf: two mirrored curves plus a midrib
        g.moveTo(-p.r, 0);
        g.quadraticCurveTo(0, -p.r * 0.85, p.r, 0);
        g.quadraticCurveTo(0, p.r * 0.85, -p.r, 0);
        g.fill();
        g.strokeStyle = 'rgba(30,40,20,0.5)';
        g.lineWidth = Math.max(1, p.r * 0.12);
        g.beginPath();
        g.moveTo(-p.r, 0);
        g.lineTo(p.r, 0);
        g.stroke();
        g.restore();
      } else if (p.kind === 'ember') {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = a;
        const grd = g.createRadialGradient(x, p.y, 0, x, p.y, p.r * 3.4);
        grd.addColorStop(0, 'rgba(255,238,180,0.95)');
        grd.addColorStop(0.35, 'rgba(255,140,40,0.75)');
        grd.addColorStop(1, 'rgba(255,80,20,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, p.y, p.r * 3.4, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else {
        g.save();
        g.globalAlpha = a;
        const grd = g.createRadialGradient(x - p.r * 0.3, p.y - p.r * 0.3, 0, x, p.y, p.r);
        grd.addColorStop(0, p.kind === 'snow' ? 'rgba(255,255,255,0.98)' : 'rgba(255,240,210,0.85)');
        grd.addColorStop(1, p.kind === 'snow' ? 'rgba(200,225,255,0.15)' : 'rgba(220,180,120,0.05)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }

  /* ------------------------------------------------------- abyss / hazard */
  /**
   * One depth band across the whole visible world, laid down before the pillars.
   * It is the chasm's darkness: the columns cover every part of it that is not a
   * gap, so the void takes the gap's shape for free and never draws a straight
   * edge of its own against the sky.
   */
  drawDepth(g, x0, x1, topY) {
    const tint = this.theme.tint;
    const bottom = this.h + 220;
    const top = topY - 150;
    const grd = g.createLinearGradient(0, top, 0, bottom);
    grd.addColorStop(0, shadeA(tint, 0.85, 0));
    grd.addColorStop(0.14, shadeA(tint, 0.62, 0.24));
    grd.addColorStop(0.36, shadeA(tint, 0.36, 0.6));
    grd.addColorStop(0.68, shadeA(tint, 0.2, 0.87));
    grd.addColorStop(1, shadeA(tint, 0.12, 0.965));
    g.fillStyle = grd;
    g.fillRect(x0, top, x1 - x0, bottom - top);
  }

  /**
   * Lay the theme's hazard plane at the bottom of the gap between two pillars.
   * The void itself is the depth band, which has no edges of its own to hide.
   */
  drawAbyss(g, x0, x1, topY, hazard) {
    if (x1 <= x0) return;
    // tuck the plane well under the pillar edges: their painted silhouettes
    // wander a dozen pixels inside the bounding box, and any straight edge that
    // survives in that sliver is the one the eye reads as a pasted rectangle
    const bx = x0 - 26, bw = x1 - x0 + 52;
    const bottom = this.h + 220;
    // the plane sits where the monkey actually splashes: deep in the chasm, not
    // a hand's width under the pillar lips
    const y = topY + 340;

    // Mist is pure soft light, so it goes down before the clip: cutting a wisp
    // bank to the gap's width leaves flat sides that read as a panel. The
    // columns are painted after and swallow the ends that overshoot.
    if (hazard !== 'lava' && hazard !== 'water' && hazard !== 'spikes' && hazard !== 'sand') {
      this.drawMist(g, x0 - 70, x1 + 70, y);
      return;
    }

    g.save();
    g.beginPath();
    g.rect(bx, topY - 12, bw, bottom - topY + 12);
    g.clip();

    if (hazard === 'lava') this.drawLava(g, bx, bx + bw, y);
    else if (hazard === 'water') this.drawWater(g, bx, bx + bw, y);
    else if (hazard === 'spikes') this.drawSpikes(g, bx, bx + bw, y + 40);
    else this.drawSand(g, bx, bx + bw, y);

    // a light veil of the chapter's colour ties the plane to its own world: a
    // stock cyan river in a sunset canyon reads as a different game. It ramps in
    // from well above the surface so its top leaves no line across the shaft.
    const tint = this.theme.tint;
    g.globalCompositeOperation = 'multiply';
    const veil = g.createLinearGradient(0, y - 260, 0, y + 130);
    veil.addColorStop(0, liftA(tint, 1, 0));
    veil.addColorStop(1, liftA(tint, 0.62, 0.5));
    g.fillStyle = veil;
    g.fillRect(bx, y - 260, bw, bottom - y + 260);
    g.globalCompositeOperation = 'source-over';
    g.restore();
  }

  /** An irregular broken-edged raft, used for cooled lava crust. */
  blobPath(g, cx, cy, rx, ry, rot, seed) {
    const n = 11;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 0.62 + hash(seed + i * 3.11) * 0.72;
      pts.push([cx + Math.cos(a + rot) * rx * k, cy + Math.sin(a + rot) * ry * k]);
    }
    // a closed curve through the edge midpoints, not straight runs between a
    // handful of vertices: the faceted version gave every plate the same
    // tell-tale polygon silhouette
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    g.beginPath();
    const start = mid(pts[n - 1], pts[0]);
    g.moveTo(start[0], start[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = mid(p, pts[(i + 1) % n]);
      g.quadraticCurveTo(p[0], p[1], q[0], q[1]);
    }
    g.closePath();
  }

  /**
   * A closed band whose top edge is a broken, gently rolling surface line.
   * Filling a rectangle for the plane is what left a hard horizontal chord
   * stretched across the chasm.
   */
  surfacePath(g, x0, x1, y, amp, phase = 0) {
    const pts = this.surfacePts(x0, x1, y, amp, phase);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const [px, py] of pts) g.lineTo(px, py);
    // deep enough to reach the shaft floor: a hazard that fades out above the
    // bottom of the clip leaves a black strip that reads as an empty hole
    g.lineTo(x1, y + 820);
    g.lineTo(x0, y + 820);
    g.closePath();
  }

  /** The rolling surface line itself, as points. */
  surfacePts(x0, x1, y, amp, phase = 0) {
    const step = 26;
    const pts = [];
    for (let x = x0; ; x += step) {
      const xx = Math.min(x1, x);
      const yy = y + Math.sin((xx + phase) * 0.031) * amp + hash(xx * 0.071) * amp * 0.7;
      pts.push([xx, yy]);
      if (xx >= x1) break;
    }
    return pts;
  }

  /**
   * The same surface line closed a hand's width below itself. Anything drawn
   * along a plane's edge has to ride this exact curve: a second, differently
   * waved highlight crossing the body's own outline is what reads as a shape
   * pasted onto the surface.
   */
  surfaceBand(g, x0, x1, y, amp, phase, thick, top, bottom) {
    const pts = this.surfacePts(x0, x1, y, amp, phase);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const [px, py] of pts) g.lineTo(px, py);
    for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][0], pts[i][1] + thick);
    g.closePath();
    const grd = g.createLinearGradient(0, y - amp, 0, y + thick);
    grd.addColorStop(0, top);
    grd.addColorStop(1, bottom);
    g.fillStyle = grd;
    g.fill();
  }

  /**
   * A haze layer with no closed contours: a rolling top edge, a vertical
   * falloff, and a straight bottom that is already transparent by the time it
   * arrives. Radial discs look perfect until they are drawn at the 5-15% alpha
   * fog needs, where 8-bit steps trace a visible ring around every one of them.
   * A linear ramp in one direction bands along open lines the eye cannot find.
   */
  drawBand(g, x0, x1, y, amp, thick, phase, top, bottom) {
    const step = 34;
    g.beginPath();
    for (let x = x0; ; x += step) {
      const xx = Math.min(x1, x);
      const yy = y + Math.sin((xx + phase) * 0.0117) * amp + Math.sin((xx - phase) * 0.0331) * amp * 0.42;
      if (xx === x0) g.moveTo(xx, yy); else g.lineTo(xx, yy);
      if (xx >= x1) break;
    }
    g.lineTo(x1, y + thick);
    g.lineTo(x0, y + thick);
    g.closePath();
    const grd = g.createLinearGradient(0, y - amp, 0, y + thick);
    grd.addColorStop(0, top);
    grd.addColorStop(1, bottom);
    g.fillStyle = grd;
    g.fill();
  }

  drawLava(g, x0, x1, y) {
    const w = x1 - x0;
    const tint = this.theme.tint;
    // molten rock at the foot of a shaft glows orange, not cream: the pale
    // yellow top band was what made this plane read as a flat sticker
    const grd = g.createLinearGradient(0, y - 46, 0, y + 820);
    grd.addColorStop(0, mixA('#ff8a24', tint, 0.3, 0.86));
    grd.addColorStop(0.07, mixA('#ff6a14', tint, 0.24, 0.95));
    grd.addColorStop(0.28, mixA('#d8480f', tint, 0.2, 0.96));
    grd.addColorStop(0.6, mixA('#7a1a0e', tint, 0.18, 0.97));
    grd.addColorStop(1, mixA('#3c0806', tint, 0.16, 0.98));
    this.surfacePath(g, x0, x1, y - 46, 13, this.t * 22);
    g.fillStyle = grd;
    g.fill();

    // the incandescent waterline, drawn as a band so its ends have no outline
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.surfaceBand(g, x0, x1, y - 46, 13, this.t * 22, 66,
      mixA('#ffc46a', tint, 0.24, 0.3), mixA('#ff7a1e', tint, 0.3, 0));
    g.restore();

    // Crust: the pool skins over as it cools, so what the eye sees is a packed
    // field of dark plates with the molten colour showing only in the seams
    // between them. Plates drawn as separate islands with a glow ring around
    // each one look like cells under a microscope.
    for (let row = 0; row < 3; row++) {
      const base = y + 10 + row * 74;
      for (let x = x0 - 30; x < x1 + 30;) {
        const seed = x * 0.017 + row * 7.3;
        const k = hash(seed);
        const rx = 34 + k * 44;
        const ry = rx * (0.26 + hash(seed + 1.7) * 0.2);
        const px = x + rx * 0.5;
        const py = base + hash(seed + 3.1) * 34 - 12;
        this.blobPath(g, px, py, rx, ry, Math.sin(seed * 2.1) * 0.4, seed + 0.5);
        const slab = g.createLinearGradient(px, py - ry, px, py + ry);
        slab.addColorStop(0, `rgba(104,62,48,${0.6 + k * 0.16})`);
        slab.addColorStop(0.45, `rgba(40,19,16,${0.76 + k * 0.14})`);
        slab.addColorStop(1, `rgba(16,7,7,${0.7 + k * 0.18})`);
        g.fillStyle = slab;
        g.fill();
        x += rx * (0.85 + hash(seed + 5.9) * 0.7);
      }
    }

    // incandescent seams: cooled crust only looks cooled because the cracks
    // between the plates are the hottest thing in the frame
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const seed = i * 3.7 + x0 * 0.013;
      const px = x0 + ((i * 83 + hash(seed) * 90) % Math.max(1, w));
      const py = y + 16 + hash(seed + 2.3) * 190;
      this.blobPath(g, px, py, 40 + hash(seed + 4.9) * 110, 5 + hash(seed + 6.1) * 7,
        (hash(seed + 8.3) - 0.5) * 0.5, seed + 13.1);
      g.fillStyle = 'rgba(255,150,40,0.32)';
      g.fill();
    }
    g.restore();

    // hot swells and the glow that lifts off the surface
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const py = y - 6 + i * 46;
      this.drawBand(g, x0, x1, py, 22 + i * 9, 240 + i * 70, this.t * (34 + i * 16) + i * 500,
        `rgba(255,206,104,${0.16 - i * 0.04})`, 'rgba(255,90,20,0)');
    }
    for (let x = x0; x < x1; x += 26 + hash(x * 0.071) * 44) {
      const k = hash(x * 0.19);
      if (k < 0.42) continue;
      const yy = y + 4 + Math.sin((x + this.t * 34) * 0.026) * 6;
      g.fillStyle = `rgba(255,206,110,${0.06 + k * 0.12})`;
      g.beginPath();
      g.ellipse(x + 13, yy, 8 + k * 12, 1.4 + k * 1.6, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  drawWater(g, x0, x1, y) {
    const w = x1 - x0;
    const tint = this.theme.tint;
    const accent = this.theme.accent;

    // River water seen from the lip of a canyon is dark first and blue second:
    // it holds the shaft's shadow for its first hundred pixels and only then
    // finds its own colour. A pale ramp down to the surface is what made this
    // plane read as a slab of concrete laid across the gap.
    // the body keeps its own blue: blending a cool plane toward a warm chapter
    // tint lands on grey, which is how this ended up looking like wet concrete.
    // The chapter's light belongs on the crests, as the accent colour.
    const grd = g.createLinearGradient(0, y - 40, 0, y + 820);
    grd.addColorStop(0, 'rgba(9,34,48,0.92)');
    grd.addColorStop(0.07, 'rgba(14,62,82,0.96)');
    grd.addColorStop(0.2, 'rgba(22,96,120,0.97)');
    grd.addColorStop(0.45, 'rgba(13,60,84,0.98)');
    grd.addColorStop(0.8, 'rgba(6,29,48,0.99)');
    grd.addColorStop(1, 'rgba(4,17,28,0.99)');
    this.surfacePath(g, x0, x1, y - 40, 15, this.t * 30);
    g.fillStyle = grd;
    g.fill();

    // the waterline: the one bright element on this plane, and the marker that
    // tells the player how far down a short staff actually drops
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.surfaceBand(g, x0, x1, y - 40, 15, this.t * 30, 78,
      mixA('#e6fbff', accent, 0.34, 0.16), mixA('#7fd8ee', accent, 0.24, 0));
    g.restore();

    // swells: closed ribbons with a lit crest and a shaded trough, so the
    // surface reads as moving water rather than a stack of hairlines
    for (let k = 0; k < 4; k++) {
      const speed = 44 + k * 26;
      const freq = 0.02 + k * 0.004;
      const yy = y + 36 + k * 46;
      const amp = 9 + k * 3;
      const thick = 13 + k * 5;
      const wave = (x) => yy + Math.sin((x + this.t * speed) * freq) * amp;
      g.beginPath();
      g.moveTo(x0, wave(x0));
      for (let x = x0; x <= x1; x += 16) g.lineTo(x, wave(x));
      for (let x = x1; x >= x0; x -= 16) g.lineTo(x, wave(x) + thick);
      g.closePath();
      const rib = g.createLinearGradient(0, yy - amp, 0, yy + thick + amp);
      rib.addColorStop(0, mixA('#d8f6ff', accent, 0.34, 0.2 - k * 0.035));
      rib.addColorStop(0.42, mixA('#7ec4dc', accent, 0.3, 0.11 - k * 0.02));
      rib.addColorStop(1, mixA('#1a5c78', tint, 0.3, 0));
      g.fillStyle = rib;
      g.fill();
    }

    g.save();
    g.globalCompositeOperation = 'lighter';
    // sparkles where the swells break: short, sparse and jittered. An evenly
    // spaced row of fat ovals is the most machine-made thing a river can have
    for (let x = x0; x < x1; x += 21 + hash(x * 0.083) * 46) {
      const k = hash(x * 0.21);
      if (k < 0.52) continue;
      const sy = y + 6 + k * 150 + Math.sin((x + this.t * 26) * 0.02) * 5;
      g.fillStyle = mixA('#e8ffff', accent, 0.28, 0.09 + k * 0.15);
      g.beginPath();
      g.ellipse(x + 9, sy, 5 + k * 9, 1.1 + k * 1.1, (k - 0.5) * 0.4, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 12; i++) {
      const px = x0 + ((i * 71 + this.t * (30 + i * 5)) % Math.max(1, w));
      const k = hash(i * 2.7 + x0 * 0.01);
      const py = y + 52 + k * 150;
      g.fillStyle = mixA('#f0ffff', accent, 0.34, 0.06 + k * 0.1);
      g.beginPath();
      g.ellipse(px, py, 2.4 + k * 5, 1 + k * 1.2, k * 1.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /**
   * Ice hazard: a snow-crusted ledge with two rows of faceted crystals rooted
   * in it. The back row sits smaller and hazier behind the ledge so the bed has
   * depth instead of reading as a picket fence of triangles.
   */
  drawSpikes(g, x0, x1, y) {
    const w = x1 - x0;
    const bed = y + 96;

    // cold haze sitting in the bottom of the shaft
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.drawBand(g, x0, x1, bed - 150, 30, 300, this.t * 9,
      'rgba(146,214,255,0.09)', 'rgba(80,150,220,0)');
    g.restore();

    this.drawIceLedge(g, x0, x1, bed);

    // a handful of crystals, clustered and overlapping at the root: spread
    // evenly and they are a picket fence of triangles, which is the one shape
    // this chapter must not fall into
    const clusters = [0.16, 0.44, 0.78];
    for (let c = 0; c < clusters.length; c++) {
      const cx = x0 + w * clusters[c] + hash(c * 4.3 + x0 * 0.01) * 40;
      const n = 2 + Math.floor(hash(c * 2.9 + x0 * 0.02) * 3);
      for (let i = 0; i < n; i++) {
        const seed = c * 11 + i * 3.7 + x0 * 0.013;
        const k = hash(seed);
        const off = (i - n / 2) * (16 + k * 26);
        const h = 58 + hash(seed + 1.3) * 168;
        const half = 17 + hash(seed + 2.7) * 25;
        const back = hash(seed + 4.1) > 0.55;
        this.drawShard(g, cx + off, bed + (back ? -14 : 12), back ? h * 0.6 : h,
          back ? half * 0.8 : half, (k - 0.5) * 46,
          back
            ? { alpha: 0.5, deep: '#101d2b', mid: '#25404f', lit: '#4c6f86', top: '#a8c2d6', rim: 'rgba(190,224,246,0.2)' }
            : { shear: hash(seed + 6.7) });
      }
    }

    // frost rolling off the bed: stacked haze bands, never discs
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const py = bed - 52 - i * 34 + Math.sin(this.t * 0.5 + i) * 12;
      this.drawBand(g, x0, x1, py, 18 + i * 6, 200 + i * 50, this.t * (12 + i * 7) + i * 377,
        `rgba(214,240,255,${0.07 - i * 0.01})`, 'rgba(180,220,255,0)');
    }
    g.restore();
  }

  /**
   * The glacier floor the crystals are rooted in: a lit ice sheet cut by
   * crevasses, darkening into the shaft behind it.
   */
  drawIceLedge(g, x0, x1, bed) {
    const w = x1 - x0;
    const edge = (x) => bed + 6 - hash(x * 0.17 + 2.3) * 22;
    g.beginPath();
    g.moveTo(x0, bed + 420);
    for (let x = x0; x <= x1; x += 28) g.lineTo(x, edge(x));
    g.lineTo(x1, edge(x1));
    g.lineTo(x1, bed + 420);
    g.closePath();
    const ice = g.createLinearGradient(0, bed - 26, 0, bed + 230);
    ice.addColorStop(0, 'rgba(150,190,216,0.78)');
    ice.addColorStop(0.06, 'rgba(78,112,142,0.92)');
    ice.addColorStop(0.3, 'rgba(34,58,84,0.94)');
    ice.addColorStop(0.72, 'rgba(18,36,54,0.8)');
    ice.addColorStop(1, 'rgba(8,18,30,0)');
    g.fillStyle = ice;
    g.fill();

    // crevasses: the sheet is under tension, so it splits along open, wandering
    // lines rather than sitting there as one unbroken pale plane
    g.save();
    g.beginPath();
    g.rect(x0, bed - 8, x1 - x0, 210);
    g.clip();
    for (let i = 0; i < 7; i++) {
      const seed = i * 5.1 + x0 * 0.021;
      const cx = x0 + ((i * 71 + hash(seed) * 90) % Math.max(1, w));
      const top = edge(cx) + 4;
      const drop = 40 + hash(seed + 1.9) * 120;
      const lean = (hash(seed + 3.3) - 0.5) * 46;
      g.beginPath();
      g.moveTo(cx - 5 - hash(seed + 7.1) * 6, top);
      g.quadraticCurveTo(cx + lean * 0.4, top + drop * 0.5, cx + lean, top + drop);
      g.lineTo(cx + lean + 3 + hash(seed + 9.4) * 5, top + drop);
      g.quadraticCurveTo(cx + lean * 0.4 + 9, top + drop * 0.55, cx + 6 + hash(seed + 7.1) * 6, top);
      g.closePath();
      const crack = g.createLinearGradient(0, top, 0, top + drop);
      crack.addColorStop(0, 'rgba(10,24,40,0.82)');
      crack.addColorStop(0.55, 'rgba(16,36,58,0.5)');
      crack.addColorStop(1, 'rgba(20,44,68,0)');
      g.fillStyle = crack;
      g.fill();
    }
    g.restore();

    // windward snow crust: broken dabs of lit pack on uneven ground. A dab
    // every 22 pixels is a picket of pills, so the step wanders and many are
    // culled
    for (let x = x0; x < x1; x += 19 + hash(x * 0.113 + 5.1) * 40) {
      const k = hash(x * 0.31 + 7.7);
      if (k < 0.34) continue;
      const yy = edge(x + 11);
      g.fillStyle = `rgba(238,250,255,${0.14 + k * 0.26})`;
      g.beginPath();
      g.ellipse(x + 11, yy, 9 + k * 11, 2 + k * 2, (k - 0.5) * 0.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  /**
   * One faceted ice crystal: body gradient, shadowed windward facet, lit
   * leeward facet, a sun edge along the ridge and a specular streak near the
   * tip. `lean` throws the apex off-centre so a row of them never reads as the
   * same triangle repeated.
   */
  drawShard(g, x, baseY, h, half, lean, o = {}) {
    const alpha = o.alpha === undefined ? 1 : o.alpha;
    const ax = x + lean;
    const ay = baseY - h;
    const blX = x - half, blY = baseY + half * 0.44;
    const brX = x + half, brY = baseY + half * 0.3;
    const mlX = x - half * 0.58 + lean * 0.2, mlY = baseY - h * 0.34;
    const mrX = x + half * 0.64 + lean * 0.24, mrY = baseY - h * 0.48;
    const spX = x + lean * 0.4, spY = baseY + half * 0.22;
    // most crystals are broken off short rather than pointed: a field of
    // identical sharp apexes is what makes generated ice look like clip art
    const brk = o.shear > 0.45 ? (o.shear - 0.45) * 1.9 : 0;
    const taX = ax - half * 0.34 * brk, taY = ay + h * 0.07 * brk;
    const tbX = ax + half * 0.3 * brk, tbY = ay + h * 0.02 * brk;

    g.save();
    g.globalAlpha = alpha;

    // contact shadow on the ledge
    const sh = g.createRadialGradient(x, baseY + 6, 0, x, baseY + 6, half * 2.1);
    sh.addColorStop(0, 'rgba(6,16,28,0.5)');
    sh.addColorStop(1, 'rgba(6,16,28,0)');
    g.fillStyle = sh;
    g.beginPath();
    g.ellipse(x, baseY + 6, half * 2.1, half * 0.55, 0, 0, Math.PI * 2);
    g.fill();

    // silhouette
    g.beginPath();
    g.moveTo(blX, blY);
    g.quadraticCurveTo(x - half * 0.9, baseY - h * 0.14, mlX, mlY);
    g.quadraticCurveTo(x - half * 0.24 + lean * 0.5, baseY - h * 0.78, taX, taY);
    g.lineTo(tbX, tbY);
    g.quadraticCurveTo(mrX + half * 0.06, baseY - h * 0.74, mrX, mrY);
    g.quadraticCurveTo(x + half * 0.88, baseY - h * 0.08, brX, brY);
    g.closePath();
    const body = g.createLinearGradient(blX, baseY, ax, ay);
    body.addColorStop(0, o.deep || '#0d1926');
    body.addColorStop(0.42, o.mid || '#22394a');
    body.addColorStop(0.74, o.lit || '#41627a');
    body.addColorStop(0.93, o.top || '#a4bfd4');
    body.addColorStop(1, o.top || '#cfe0ee');
    g.fillStyle = body;
    g.fill();

    // windward facet falls into shadow
    g.beginPath();
    g.moveTo(blX, blY);
    g.lineTo(mlX, mlY);
    g.lineTo(taX, taY);
    g.lineTo(tbX, tbY);
    g.lineTo(spX, spY);
    g.closePath();
    const dark = g.createLinearGradient(blX, baseY, ax, ay);
    dark.addColorStop(0, 'rgba(4,12,22,0.66)');
    dark.addColorStop(0.6, 'rgba(8,20,34,0.4)');
    dark.addColorStop(1, 'rgba(16,36,56,0.16)');
    g.fillStyle = dark;
    g.fill();

    // a soft leeward wash, no stroke: a lit ridge line down every shard is a
    // hairline, and hairlines are exactly what this art must not be built from
    g.beginPath();
    g.moveTo(tbX, tbY);
    g.lineTo(mrX, mrY);
    g.lineTo(brX, brY);
    g.lineTo(spX, spY);
    g.closePath();
    const lit = g.createLinearGradient(ax, ay, brX, brY);
    lit.addColorStop(0, 'rgba(206,232,248,0.2)');
    lit.addColorStop(1, 'rgba(38,84,116,0)');
    g.fillStyle = lit;
    g.fill();

    // the snow that has stuck to the windward shoulder
    const cap = g.createLinearGradient(x, ay + h * 0.04, x, ay + h * 0.3);
    cap.addColorStop(0, 'rgba(232,244,252,0.5)');
    cap.addColorStop(1, 'rgba(232,244,252,0)');
    g.beginPath();
    g.moveTo(taX, taY);
    g.quadraticCurveTo(x - half * 0.5 + lean * 0.4, ay + h * 0.16, mlX, mlY + h * 0.06);
    g.lineTo(mlX + half * 0.34, mlY + h * 0.2);
    g.quadraticCurveTo(x - half * 0.2 + lean * 0.4, ay + h * 0.22, tbX, tbY);
    g.closePath();
    g.fillStyle = cap;
    g.fill();

    // light along the tip only, laid down as a short band so it has no round edge
    g.globalCompositeOperation = 'lighter';
    const core = g.createLinearGradient(ax, ay, ax, ay + h * 0.42);
    core.addColorStop(0, 'rgba(216,244,255,0.13)');
    core.addColorStop(1, 'rgba(150,210,255,0)');
    g.fillStyle = core;
    g.beginPath();
    g.moveTo(taX, taY);
    g.lineTo(tbX, tbY);
    g.lineTo(mrX * 0.6 + ax * 0.4, ay + h * 0.42);
    g.lineTo(mlX * 0.6 + ax * 0.4, ay + h * 0.42);
    g.closePath();
    g.fill();
    g.restore();
  }

  /** The dune chapter's hazard: a drifting sink of sand, not the jungle mist. */
  drawSand(g, x0, x1, y) {
    const w = x1 - x0;
    const tint = this.theme.tint;
    // sand at the bottom of a shaft is in shadow: only its crest line catches
    // the sun, so the plane opens dark and brightens into a thin lit ridge
    const grd = g.createLinearGradient(0, y - 34, 0, y + 520);
    grd.addColorStop(0, mixA('#5a3c16', tint, 0.4, 0.9));
    grd.addColorStop(0.08, mixA('#a8783a', tint, 0.34, 0.96));
    grd.addColorStop(0.26, mixA('#8a5c26', tint, 0.3, 0.97));
    grd.addColorStop(0.6, mixA('#4c3010', tint, 0.26, 0.98));
    grd.addColorStop(1, mixA('#241404', tint, 0.22, 0.98));
    this.surfacePath(g, x0, x1, y - 34, 12, this.t * 9);
    g.fillStyle = grd;
    g.fill();

    // the sunlit crest: a band a hand wide along the surface line, not a
    // flood of cream that turns the dune into a glowing puddle
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.surfaceBand(g, x0, x1, y - 34, 12, this.t * 9, 58,
      mixA('#ffe9b4', tint, 0.34, 0.28), mixA('#e8b464', tint, 0.5, 0));
    g.restore();

    // dune crests: the lit windward face of each ridge, breaking as it drops
    // into the lee. Evenly spaced and near-opaque, four of them stack into a
    // pile of crescents; the spacing and the strength both have to wander.
    for (let k = 0; k < 5; k++) {
      const yy = y + 22 + k * 54 + hash(k * 2.7 + x0 * 0.01) * 46;
      const amp = 13 + k * 6;
      const freq = 0.011 + k * 0.002;
      const ph = this.t * (10 + k * 7) + k * 2.2;
      const crest = (x) => yy + Math.sin((x + ph) * freq) * amp;
      g.beginPath();
      g.moveTo(x0, crest(x0) + 46);
      for (let x = x0; x <= x1; x += 18) g.lineTo(x, crest(x));
      for (let x = x1; x >= x0; x -= 18) g.lineTo(x, crest(x) + 46);
      g.closePath();
      const skin = g.createLinearGradient(0, yy - amp, 0, yy + 52);
      const a = 0.3 - k * 0.045 + hash(k * 5.1) * 0.1;
      skin.addColorStop(0, mixA('#ffdf9e', tint, 0.28, a));
      skin.addColorStop(0.34, mixA('#c08b3e', tint, 0.32, a * 0.55));
      skin.addColorStop(1, mixA('#4a2c0e', tint, 0.3, 0));
      g.fillStyle = skin;
      g.fill();
    }

    // ripples blown across the near face: thin wind-cut lines, not discs
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const k = hash(i * 3.3 + x0 * 0.01);
      const px = x0 + ((i * 63 + this.t * (18 + i * 6)) % Math.max(1, w));
      const py = y + 40 + k * 170;
      g.fillStyle = mixA('#ffe6ae', tint, 0.34, 0.05 + k * 0.09);
      g.beginPath();
      g.ellipse(px, py, 16 + k * 26, 1.2 + k * 1.4, (k - 0.5) * 0.3, 0, Math.PI * 2);
      g.fill();
    }

    // dust lifting off the surface: haze bands, so no disc finds an edge
    for (let i = 0; i < 4; i++) {
      const py = y + 8 + i * 46;
      this.drawBand(g, x0, x1, py, 20 + i * 7, 210 + i * 60, this.t * (26 + i * 12) + i * 410,
        mixA('#ffdca0', tint, 0.34, 0.075 - i * 0.012), mixA('#c89646', tint, 0.4, 0));
    }
    g.restore();
  }

  /**
   * Fog bank at the foot of the frame, built from stacked haze bands. Every
   * layer fades to transparent before its straight bottom edge, so nothing in
   * the bank has an outline the eye can lock onto as a shape.
   */
  drawMist(g, x0, x1, y) {
    const w = x1 - x0;
    const tint = this.theme.tint;
    const bottom = this.h + 220;
    const bank = g.createLinearGradient(0, y - 150, 0, bottom);
    bank.addColorStop(0, liftA(tint, 0.9, 0));
    bank.addColorStop(0.45, liftA(tint, 0.87, 0.09));
    bank.addColorStop(1, liftA(tint, 0.8, 0.18));
    g.fillStyle = bank;
    g.fillRect(x0, y - 150, w, bottom - y + 150);

    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const py = y - 30 + i * 62 + Math.sin(this.t * 0.21 + i * 1.7) * 16;
      const ph = this.t * (16 + i * 9) + i * 340 + x0 * 0.37;
      const a = 0.075 - i * 0.008;
      this.drawBand(g, x0, x1, py, 16 + i * 5, 190 + i * 40, ph,
        liftA(tint, 0.96, a), liftA(tint, 0.9, 0));
    }
    g.restore();
  }

  /** Foreground vignette + bottom scrim so the HUD always reads. */
  drawVignette(g) {
    const w = this.w, h = this.h;
    const grd = g.createRadialGradient(w / 2, h * 0.45, h * 0.3, w / 2, h * 0.5, h * 0.82);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(4,10,6,0.55)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    const top = g.createLinearGradient(0, 0, 0, 260);
    top.addColorStop(0, 'rgba(6,14,9,0.55)');
    top.addColorStop(1, 'rgba(6,14,9,0)');
    g.fillStyle = top;
    g.fillRect(0, 0, w, 260);
  }
}

export default Scene;
