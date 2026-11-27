/**
 * Effects — every burst has a spawn / sustain / dissolve pass and is painted
 * with layered gradients (no flat shape blinks or scaled primitives).
 */
import { img, drawAt, clamp } from './sprites.js';
import { t } from '../core/i18n.js';

export class Fx {
  constructor() {
    this.parts = [];
    this.popups = [];
    this.rings = [];
    this.flashes = [];
    this.shake = 0;
    this.time = 0;
  }

  clear() { this.parts.length = 0; this.popups.length = 0; this.rings.length = 0; this.flashes.length = 0; }

  /* ------------------------------------------------------------- spawners */
  dust(x, y, count = 12, power = 1) {
    for (let i = 0; i < count; i++) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      this.parts.push({
        kind: 'dust', x: x + (Math.random() - 0.5) * 30, y: y - Math.random() * 10,
        vx: dir * (50 + Math.random() * 170) * power, vy: -(30 + Math.random() * 120) * power,
        r: 9 + Math.random() * 18, life: 0.5 + Math.random() * 0.45, max: 0.95,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 4,
      });
    }
  }

  spark(x, y, count = 16, color = [255, 220, 120]) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 90 + Math.random() * 320;
      this.parts.push({
        kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        r: 3 + Math.random() * 5, life: 0.35 + Math.random() * 0.5, max: 0.85, color,
      });
    }
  }

  starBurst(x, y) {
    this.spark(x, y, 22, [255, 232, 140]);
    this.ring(x, y, 40, 190, 'rgba(255,225,120,ALPHA)', 0.55);
    this.parts.push({ kind: 'halo', x, y, r: 20, life: 0.7, max: 0.7 });
  }

  ring(x, y, r0, r1, color, dur = 0.5) {
    this.rings.push({ x, y, r0, r1, r: r0, color, life: dur, max: dur });
  }

  flash(alpha = 0.5, color = '255,240,210') { this.flashes.push({ life: 0.34, max: 0.34, alpha, color }); }

  addShake(amount) { this.shake = Math.max(this.shake, amount); }

  popup(x, y, label, style = 'gold', value = '') {
    this.popups.push({
      x, y, label, value, style, life: 1.15, max: 1.15, vy: -110, drift: (Math.random() - 0.5) * 30,
    });
  }

  scorePop(x, y, kind) {
    if (kind === 'perfect') this.popup(x, y, t('perfect'), 'gold', '+2');
    else if (kind === 'wonderful') this.popup(x, y, t('wonderful'), 'jade', '');
    else if (kind === 'star') this.popup(x, y, t('star_get'), 'star', '+1');
    else if (kind === 'short') this.popup(x, y, t('too_short'), 'red', '');
    else if (kind === 'long') this.popup(x, y, t('too_long'), 'red', '');
    else this.popup(x, y, t('crossing_label'), 'plain', '+1');
  }

  /* --------------------------------------------------------------- update */
  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 42);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'dust') { p.vy += 240 * dt; p.vx *= 1 - 2.4 * dt; p.r += 26 * dt; p.rot += p.vr * dt; }
      else if (p.kind === 'spark') { p.vy += 520 * dt; p.vx *= 1 - 1.6 * dt; }
      else if (p.kind === 'halo') { p.r += 220 * dt; }
      else if (p.kind === 'fire') { p.vy -= 60 * dt; p.r *= 1 - 0.6 * dt; }
      if (p.life <= 0) this.parts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const k = 1 - r.life / r.max;
      r.r = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2));
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.life -= dt;
      p.y += p.vy * dt;
      p.x += p.drift * dt;
      p.vy *= 1 - 1.4 * dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].life -= dt;
      if (this.flashes[i].life <= 0) this.flashes.splice(i, 1);
    }
  }

  /* ----------------------------------------------------------------- draw */
  draw(g) {
    for (const p of this.parts) {
      const k = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'dust') {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        const grd = g.createRadialGradient(0, 0, 0, 0, 0, p.r);
        grd.addColorStop(0, `rgba(236,226,200,${0.55 * k})`);
        grd.addColorStop(0.55, `rgba(196,180,148,${0.3 * k})`);
        grd.addColorStop(1, 'rgba(160,146,120,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.ellipse(0, 0, p.r, p.r * 0.72, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else if (p.kind === 'spark') {
        g.save();
        g.globalCompositeOperation = 'lighter';
        const [r0, g0, b0] = p.color;
        const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
        grd.addColorStop(0, `rgba(255,255,240,${0.9 * k})`);
        grd.addColorStop(0.4, `rgba(${r0},${g0},${b0},${0.7 * k})`);
        grd.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
        g.fillStyle = grd;
        g.beginPath();
        g.arc(p.x, p.y, p.r * 4, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else if (p.kind === 'halo') {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = `rgba(255,240,180,${0.5 * clamp(p.life / p.max, 0, 1)})`;
        g.lineWidth = 6;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    }

    for (const r of this.rings) {
      const k = clamp(r.life / r.max, 0, 1);
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = r.color.replace('ALPHA', (0.75 * k).toFixed(3));
      g.lineWidth = 3 + 12 * k;
      g.beginPath();
      g.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    for (const p of this.popups) this.drawPopup(g, p);

    for (const f of this.flashes) {
      const k = clamp(f.life / f.max, 0, 1);
      g.fillStyle = `rgba(${f.color},${(f.alpha * k * k).toFixed(3)})`;
      g.fillRect(-4000, -4000, 8000, 8000);
    }
  }

  /** Painted ribbon plaque + outlined display type. */
  drawPopup(g, p) {
    const k = clamp(p.life / p.max, 0, 1);
    const grow = clamp((p.max - p.life) * 7, 0, 1);
    const scale = 0.7 + 0.3 * (1 - Math.pow(1 - grow, 3));
    const pal = p.style === 'gold' ? ['#ffe9a8', '#c8811f', '#5a2f07']
      : p.style === 'jade' ? ['#d8ffd0', '#3f9e4d', '#123a1a']
      : p.style === 'red' ? ['#ffd2c8', '#c0392b', '#4a1109']
      : p.style === 'star' ? ['#fff4c2', '#f1c40f', '#5a3d05']
      : ['#fff6e2', '#8a7a63', '#2b241a'];

    g.save();
    g.globalAlpha = Math.min(1, k * 1.6);
    g.translate(p.x, p.y);
    g.scale(scale, scale);
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    const label = p.label;
    g.font = '900 46px Verdana, "Microsoft YaHei", sans-serif';
    const wpx = Math.max(150, g.measureText(label).width + (p.value ? 92 : 34));
    // ribbon body
    const h = 62;
    const grd = g.createLinearGradient(0, -h / 2, 0, h / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.22)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.06)');
    grd.addColorStop(1, 'rgba(0,0,0,0.3)');
    ribbon(g, -wpx / 2, -h / 2, wpx, h, 16, pal[2]);
    g.fillStyle = grd;
    ribbon(g, -wpx / 2, -h / 2, wpx, h, 16, null);
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = pal[1];
    ribbon(g, -wpx / 2, -h / 2, wpx, h, 16, null);
    g.stroke();

    g.lineWidth = 7;
    g.strokeStyle = pal[2];
    g.lineJoin = 'round';
    g.strokeText(label, p.value ? -wpx * 0.12 : 0, 2);
    const tg = g.createLinearGradient(0, -26, 0, 26);
    tg.addColorStop(0, '#fffdf2');
    tg.addColorStop(0.5, pal[0]);
    tg.addColorStop(1, pal[1]);
    g.fillStyle = tg;
    g.fillText(label, p.value ? -wpx * 0.12 : 0, 2);

    if (p.value) {
      g.font = '900 40px Verdana, sans-serif';
      g.lineWidth = 6;
      g.strokeStyle = pal[2];
      g.strokeText(p.value, wpx * 0.32, 2);
      g.fillStyle = pal[0];
      g.fillText(p.value, wpx * 0.32, 2);
    }
    g.restore();
  }
}

function ribbon(g, x, y, w, h, r, fill) {
  const mid = h * 0.28;
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h / 2 + mid * 0.2);
  g.lineTo(x + w + 16, y + h / 2);
  g.lineTo(x + w, y + h / 2 - mid * 0.2);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + h / 2 - mid * 0.2);
  g.lineTo(x - 16, y + h / 2);
  g.lineTo(x, y + h / 2 + mid * 0.2);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
}

export default Fx;
