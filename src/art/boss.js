/**
 * Boss actors — the canyon gorilla and the autumn oni.
 *
 * Both are painted sprite masters animated by a small state machine
 * (intro roar -> telegraph -> strike -> recover). The module emits strike
 * events; the engine decides what the strike does (shockwave / fireball) and
 * owns damage. Nothing here draws a placeholder shape: every visual is the
 * boss painting plus painted light.
 */
import { img, drawAt, clamp, lerp, easeOutBack, drawGlow, hexA } from './sprites.js';
import { t } from '../core/i18n.js';

/** height of a boss in world units, relative to the hero's ~240px */
const BOSS_H = 330;

/**
 * @param def   { sprite, hp, kind, every } from config/levels.js
 * @param x     world x of the boss (its pillar centre)
 * @param footY y of the surface it stands on
 */
export function createBoss(def, x, footY) {
  return {
    def,
    kind: def.kind || 'slam',
    spriteKey: def.sprite,
    x,
    footY,
    hp: def.hp || 3,
    maxHp: def.hp || 3,
    facing: -1,             // looks back along the path the monkey came from
    phase: 'intro',
    timer: 0,
    state: 0,               // 0..1 progress through the current phase
    bob: Math.random() * 6.28,
    pace: Math.random() * 6.28,   // patrol phase (engine advances it)
    home: null,                   // pillar he is currently defending
    shake: 0,
    flash: 0,
    alive: true,
    dying: 0,
    onStrike: null,         // engine hook: (boss) => void
    onRoar: null,
  };
}

const PHASE_LEN = { intro: 1.15, telegraph: 0.72, strike: 0.26, recover: 0.62, hurt: 0.34, dead: 1.5 };

/** Advance the animation. `dt` seconds; returns nothing, read the fields. */
export function updateBoss(b, dt) {
  if (!b.alive) {
    b.dying = Math.min(1, b.dying + dt / PHASE_LEN.dead);
    return;
  }
  b.timer += dt;
  b.bob += dt * 1.6;
  b.flash = Math.max(0, b.flash - dt * 3.2);
  b.shake = Math.max(0, b.shake - dt * 4);
  const len = PHASE_LEN[b.phase] || 0.6;
  b.state = clamp(b.timer / len, 0, 1);
  switch (b.phase) {
    case 'intro':
      if (b.timer >= len) { b.phase = 'idle'; b.timer = 0; }
      break;
    case 'idle':
      if (b.timer >= len) { b.phase = 'telegraph'; b.timer = 0; }
      break;
    case 'telegraph':
      if (b.timer >= len) {
        b.phase = 'strike';
        b.timer = 0;
        b.shake = 1;
        if (b.onStrike) b.onStrike(b);
      }
      break;
    case 'strike':
      if (b.timer >= len) { b.phase = 'recover'; b.timer = 0; }
      break;
    case 'recover':
      if (b.timer >= len) { b.phase = 'idle'; b.timer = 0; }
      break;
    case 'hurt':
      if (b.timer >= len) { b.phase = 'idle'; b.timer = 0; }
      break;
  }
}

/* ---------------------------------------------------------------- combat */
/** Damage the boss; returns true when the last hit landed. */
export function damageBoss(b, amount = 1) {
  if (!b.alive) return false;
  b.hp = Math.max(0, b.hp - amount);
  b.flash = 1;
  b.shake = 1;
  if (b.hp <= 0) {
    b.alive = false;
    b.phase = 'dead';
    b.timer = 0;
    return true;
  }
  b.phase = 'hurt';
  b.timer = 0;
  return false;
}

/* ------------------------------------------------------------------ render */

export function drawBoss(g, b, accent = '#ff8a3c') {
  const sprite = img(b.spriteKey);
  if (!sprite) return;
  const ratio = sprite.naturalWidth / sprite.naturalHeight;
  const dying = b.alive ? 0 : b.dying;
  const h = BOSS_H * (1 - dying * 0.22);
  const w = h * ratio;

  // body motion per phase
  let lean = 0, rise = 0, sx = 1, sy = 1;
  switch (b.phase) {
    case 'intro':
      rise = -lerp(70, 0, easeOutBack(b.state));
      sy = lerp(0.86, 1, b.state);
      break;
    case 'telegraph':
      rise = -Math.sin(b.state * Math.PI) * 34;
      lean = -lerp(0, 0.16, b.state);
      sy = 1 + Math.sin(b.state * Math.PI * 2) * 0.03;
      break;
    case 'strike':
      lean = lerp(-0.16, 0.34, b.state);
      rise = lerp(-30, 26, b.state);
      sy = lerp(1.08, 0.84, b.state);
      break;
    case 'recover':
      lean = lerp(0.34, 0, b.state);
      rise = lerp(24, 0, b.state) + Math.sin(b.state * Math.PI) * -8;
      break;
    case 'hurt':
      lean = Math.sin(b.state * Math.PI * 3) * 0.09;
      break;
    default:
      rise = Math.sin(b.bob) * 7;
      sy = 1 + Math.sin(b.bob * 1.3) * 0.012;
  }
  const jitter = b.shake > 0 ? (Math.random() - 0.5) * 10 * b.shake : 0;
  const x = b.x + jitter;
  const footY = b.footY + rise;

  // aura: painted light, tinted by the theme accent
  const charging = b.phase === 'telegraph' || b.phase === 'strike';
  if (charging || !b.alive) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const r = w * (b.phase === 'strike' ? 1.05 : 0.86);
    const grd = g.createRadialGradient(x, footY - h * 0.5, h * 0.08, x, footY - h * 0.5, r);
    const col = b.alive ? accent : '#ffe6a8';
    grd.addColorStop(0, hexA(col, (b.alive ? 0.42 : 0.6) * (b.alive ? b.state : 1 - dying)));
    grd.addColorStop(0.5, hexA(col, 0.16 * (1 - dying)));
    grd.addColorStop(1, hexA(col, 0));
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, footY - h * 0.5, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  g.save();
  if (dying) g.globalAlpha = clamp(1 - dying * 0.85, 0, 1);
  drawAt(g, sprite, x, footY - h / 2, w * sx, h * sy, { rot: lean, flip: b.facing > 0 });
  if (b.flash > 0) {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = b.flash * 0.75;
    drawAt(g, sprite, x, footY - h / 2, w * sx, h * sy, { rot: lean, flip: b.facing > 0 });
  }
  g.restore();

  // ground shadow so the boss is not floating over the pillar
  if (b.alive) {
    g.save();
    g.globalAlpha = 0.45;
    const grd = g.createRadialGradient(b.x, b.footY, 0, b.x, b.footY, w * 0.55);
    grd.addColorStop(0, 'rgba(16,12,6,0.7)');
    grd.addColorStop(1, 'rgba(16,12,6,0)');
    g.fillStyle = grd;
    g.translate(b.x, b.footY);
    g.scale(1, 0.24);
    g.beginPath();
    g.arc(0, 0, w * 0.55, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

/** Telegraph marker on the surface the boss is about to smash. */
export function drawTelegraph(g, b, halfWidth, accent = '#ff8a3c') {
  if (!b.alive || (b.phase !== 'telegraph' && b.phase !== 'strike')) return;
  const k = b.phase === 'strike' ? 1 : easeOutBack(b.state);
  const w = halfWidth * 2 * lerp(0.5, 1.1, k);
  drawGlow(g, b.x, b.footY + 6, w * 0.75, rgba(accent, 'ALPHA'), 0.55 * k);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = rgba('#ffd98a', 0.85);
  g.lineWidth = 5 + 4 * k;
  g.beginPath();
  g.ellipse(b.x, b.footY + 4, w * 0.5, w * 0.13, 0, 0, Math.PI * 2);
  g.stroke();
  // radial slashes flaring out of the impact point
  g.lineWidth = 4;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI;
    const r0 = w * 0.42, r1 = w * (0.5 + 0.12 * k);
    g.beginPath();
    g.moveTo(b.x + Math.cos(a) * r0, b.footY + 4 + Math.sin(a) * r0 * 0.22);
    g.lineTo(b.x + Math.cos(a) * r1, b.footY + 4 + Math.sin(a) * r1 * 0.22);
    g.stroke();
  }
  g.restore();
}

/** Painted danger strip on the pillar top: the ground he refuses to give up. */
export function drawGuardZone(g, b, width, accent = '#ff5a3c') {
  if (!b.alive) return;
  const half = width / 2;
  const y = b.footY;
  g.save();
  const grd = g.createLinearGradient(b.x - half, 0, b.x + half, 0);
  grd.addColorStop(0, rgba(accent, 0));
  grd.addColorStop(0.18, rgba(accent, 0.34));
  grd.addColorStop(0.5, rgba(accent, 0.46));
  grd.addColorStop(0.82, rgba(accent, 0.34));
  grd.addColorStop(1, rgba(accent, 0));
  g.fillStyle = grd;
  g.fillRect(b.x - half, y, width, 14);
  // warning teeth: filled chevrons that fade out toward the safe ground
  const step = 26;
  for (let x = b.x - half + 10; x < b.x + half - 6; x += step) {
    const k = clamp(1 - Math.abs(x - b.x) / half, 0, 1);
    const hgt = 18 * k;
    const tg = g.createLinearGradient(0, y + 4, 0, y - hgt);
    tg.addColorStop(0, rgba(accent, 0.18 + 0.45 * k));
    tg.addColorStop(1, rgba('#ffd98a', 0.25 * k));
    g.fillStyle = tg;
    g.beginPath();
    g.moveTo(x, y + 4);
    g.lineTo(x + step * 0.45, y - hgt);
    g.lineTo(x + step * 0.9, y + 4);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** Carved boss nameplate + segmented health pips, drawn in screen space. */
export function drawBossHud(g, b, x, y, width) {
  if (!b.alive && b.dying >= 1) return;
  const name = b.kind === 'slam' ? t('boss_gorilla') : t('boss_oni');
  const h = 74;
  g.save();
  // plaque
  const grd = g.createLinearGradient(0, y, 0, y + h);
  grd.addColorStop(0, 'rgba(58,34,18,0.95)');
  grd.addColorStop(0.5, 'rgba(36,20,12,0.95)');
  grd.addColorStop(1, 'rgba(22,12,8,0.95)');
  g.fillStyle = grd;
  roundRect(g, x, y, width, h, 18);
  g.fill();
  g.strokeStyle = 'rgba(226,176,86,0.9)';
  g.lineWidth = 4;
  roundRect(g, x + 4, y + 4, width - 8, h - 8, 14);
  g.stroke();
  // rivets
  for (const rx of [x + 20, x + width - 20]) {
    const rg = g.createRadialGradient(rx - 2, y + 14, 1, rx, y + 16, 7);
    rg.addColorStop(0, '#ffe9b0');
    rg.addColorStop(1, '#7a5218');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(rx, y + 16, 6, 0, Math.PI * 2);
    g.fill();
  }
  // name
  g.font = `700 27px "Noto Sans SC", system-ui, sans-serif`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffd88a';
  g.shadowColor = 'rgba(0,0,0,0.7)';
  g.shadowBlur = 6;
  g.fillText(name, x + 34, y + 26);
  g.shadowBlur = 0;
  // pips
  const pipW = (width - 68) / b.maxHp;
  for (let i = 0; i < b.maxHp; i++) {
    const px = x + 34 + i * pipW;
    g.fillStyle = 'rgba(12,8,6,0.8)';
    roundRect(g, px + 2, y + 44, pipW - 6, 16, 8);
    g.fill();
    if (i < b.hp) {
      const pg = g.createLinearGradient(0, y + 44, 0, y + 60);
      pg.addColorStop(0, '#ff9a5a');
      pg.addColorStop(1, '#c8341c');
      g.fillStyle = pg;
      roundRect(g, px + 3, y + 45, pipW - 8, 14, 7);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)';
      roundRect(g, px + 5, y + 47, pipW - 12, 4, 3);
      g.fill();
    }
  }
  g.restore();
}

/** A boss projectile (oni fireball) with a painted comet tail. */
export function drawProjectile(g, p) {
  const r = p.r;
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 4; i >= 0; i--) {
    const t = i / 4;
    const x = p.x - p.vx * 0.012 * i;
    const y = p.y - p.vy * 0.012 * i + Math.sin(p.spin + i) * 4;
    const rr = r * (1 - t * 0.62);
    const grd = g.createRadialGradient(x, y, 0, x, y, rr * 1.7);
    grd.addColorStop(0, `rgba(255,246,200,${0.9 - t * 0.55})`);
    grd.addColorStop(0.4, `rgba(255,150,50,${0.7 - t * 0.45})`);
    grd.addColorStop(1, 'rgba(255,70,20,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, rr * 1.7, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  const core = g.createRadialGradient(p.x - r * 0.25, p.y - r * 0.3, 0, p.x, p.y, r);
  core.addColorStop(0, '#fffbe8');
  core.addColorStop(0.55, '#ff9e3a');
  core.addColorStop(1, '#b52d10');
  g.fillStyle = core;
  g.beginPath();
  g.arc(p.x, p.y, r, 0, Math.PI * 2);
  g.fill();
  // licking flame rim
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(255,190,90,0.75)';
  g.lineWidth = 3;
  g.beginPath();
  for (let a = 0; a <= 6.3; a += 0.35) {
    const rr = r * (1.05 + Math.sin(a * 3 + p.spin * 6) * 0.14);
    const x = p.x + Math.cos(a) * rr;
    const y = p.y + Math.sin(a) * rr;
    if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export default { createBoss, updateBoss, drawBoss, drawBossHud, drawTelegraph, drawGuardZone, drawProjectile, damageBoss };
