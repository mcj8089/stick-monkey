/**
 * Hero rig — the painted monkey poses plus motion (bob, squash, tilt, scarf
 * follow-through). All body art comes from the sprite masters; this module
 * only animates them, it never draws a stand-in shape.
 */
import { img, drawAt, clamp, lerp } from './sprites.js';
import { GAME_CONFIG } from '../../config/game.config.js';

const POSE = {
  idle: 'heroIdle',
  grip: 'heroGrip',
  push: 'heroPush',
  walkA: 'heroWalkA',
  walkB: 'heroWalkB',
  fall: 'heroFall',
  cheer: 'heroCheer',
  peek: 'heroPeek',
};

const MASTER_H = 340;                       // height of the painted pose masters
const HERO_H = MASTER_H * GAME_CONFIG.world.heroScale;

export function heroHeight() { return HERO_H; }

/**
 * @param g        context in world space
 * @param h        { x, footY, facing, pose, phase, squash, tilt, alpha, glow }
 */
export function drawHero(g, h) {
  const key = h.pose === 'walk'
    ? (Math.floor(h.phase * 2) % 2 ? POSE.walkB : POSE.walkA)
    : POSE[h.pose] || POSE.idle;
  const sprite = img(key);
  if (!sprite) return;

  const bob = h.pose === 'walk' ? Math.abs(Math.sin(h.phase * Math.PI * 2)) * GAME_CONFIG.physics.walkBob
    : h.pose === 'idle' ? Math.sin(h.phase * Math.PI * 2 * 0.6) * 4
    : 0;
  const sq = h.squash || 0;
  const w = (sprite.naturalWidth / sprite.naturalHeight) * HERO_H * (1 + sq * 0.22);
  const hh = HERO_H * (1 - sq * 0.26);
  const footY = h.footY - bob;

  drawAt(g, sprite, h.x, footY - hh / 2, w, hh, {
    rot: h.tilt || 0,
    alpha: h.alpha === undefined ? 1 : h.alpha,
    flip: h.facing < 0,
  });

  if (h.glow) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const grd = g.createRadialGradient(h.x, footY - hh * 0.5, 0, h.x, footY - hh * 0.5, hh * 0.85);
    grd.addColorStop(0, `rgba(255,220,120,${0.32 * h.glow})`);
    grd.addColorStop(1, 'rgba(255,180,60,0)');
    g.fillStyle = grd;
    g.fillRect(h.x - hh, footY - hh * 1.5, hh * 2, hh * 2);
    g.restore();
  }
}

/** Trailing scarf / speed ribbons painted behind the walking hero. */
export function drawMotionTrails(g, h, dt, trails) {
  if (h.pose !== 'walk' && h.pose !== 'cheer') return trails;
  trails.push({ x: h.x - h.facing * 18, y: h.footY - HERO_H * 0.55, life: 0.34, max: 0.34, r: 12 });
  return trails;
}

/** Landing dust: painted puffs kicked out from the feet. */
export function dustPuffs(list, x, y, count = 10, power = 1) {
  for (let i = 0; i < count; i++) {
    const a = Math.PI + Math.random() * Math.PI;
    list.push({
      kind: 'dust',
      x: x + (Math.random() - 0.5) * 26,
      y: y - Math.random() * 8,
      vx: Math.cos(a) * (60 + Math.random() * 150) * power * (Math.random() < 0.5 ? -1 : 1),
      vy: -Math.random() * 90 * power,
      r: 8 + Math.random() * 16,
      life: 0.45 + Math.random() * 0.4,
      max: 0.85,
      rot: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 3,
    });
  }
  return list;
}

export function faceToward(from, to) { return to >= from ? 1 : -1; }
export function squashFrom(v) { return clamp(v, -0.4, 0.4); }
export function blendSquash(cur, target, dt) { return lerp(cur, target, clamp(dt * 12, 0, 1)); }

export default { drawHero, heroHeight, dustPuffs, drawMotionTrails };
