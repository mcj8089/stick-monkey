/**
 * Engine — the one-touch crossing loop.
 *
 *   idle -> growing -> toppling -> walking -> settled -> (next crossing)
 *                                  \-> falling -> over
 *
 * Hold: the golden staff telescopes upward. Release: it topples and becomes a
 * bridge; the monkey walks out along it. If the tip lands on the next pillar
 * he crosses, otherwise he walks off the end and falls. Dead centre is a
 * PERFECT and builds the combo. Later chapters add sliding pillars, stars,
 * themed chasms and a boss that patrols the pillar top and swats anyone who
 * lands inside his guard strip.
 */
import { GAME_CONFIG } from '../../config/game.config.js';
import { chapterForCrossing, TOTAL_CROSSINGS, LEVELS } from '../../config/levels.js';
import { World } from './world.js';
import { Scene } from '../art/scene.js';
import { Fx } from '../art/fx.js';
import { img, drawPillar, drawStaff, drawAt, clamp, lerp, easeInOutQuad } from '../art/sprites.js';
import { drawHero, heroHeight } from '../art/hero.js';
import { createBoss, updateBoss, drawBoss, drawBossHud, drawTelegraph, drawGuardZone, drawProjectile, damageBoss } from '../art/boss.js';
import { Audio } from '../core/audio.js';
import { Save } from '../core/save.js';
import { t } from '../core/i18n.js';
import { Guide } from './guide.js';

const G = GAME_CONFIG;
const W = G.world;
const P = G.physics;
const R = G.rules;

/** crossing states that must not accept a new press */
const BUSY = new Set(['growing', 'toppling', 'walking', 'falling']);

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.world = new World();
    this.scene = new Scene(G.design.width, G.design.height);
    this.fx = new Fx();
    this.guide = new Guide(this);
    this.emit = () => {};
    this.paused = false;
    this.running = false;
    this.quality = 'high';
    this.view = { scale: 1, ox: 0, oy: 0 };
    this.cameraX = 0;
    this.hero = this.freshHero();
    this.staff = { length: 0, angle: 0, x: 0, y: W.groundY, tip: 0 };
    this.bridges = [];
    this.projectiles = [];
    this.boss = null;
    this.bossCorpse = null;
    this.corpseClock = 0;
    this.stepClock = 0;
    this.state = 'idle';
    this.timer = 0;
    this.score = 0;
    this.combo = 0;
    this.starsGot = 0;
    this.lastSegment = 0;
    this.footprint = 0;
    this.resize();
  }

  freshHero() {
    return {
      x: 0, footY: W.groundY, facing: 1, pose: 'idle', phase: 0,
      squash: 0, tilt: 0, alpha: 1, glow: 0, vx: 0, vy: 0, spin: 0,
    };
  }

  /* ------------------------------------------------------------------ view */
  resize() {
    const c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? G.render.lowDpr : G.render.maxDpr);
    const cssW = c.clientWidth || G.design.width;
    const cssH = c.clientHeight || G.design.height;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.dpr = dpr;
    this.view.scale = Math.min(w / G.design.width, h / G.design.height);
    this.view.ox = (w - G.design.width * this.view.scale) / 2;
    this.view.oy = (h - G.design.height * this.view.scale) / 2;
  }

  /** design-space point -> css pixel point (used by DOM overlays). */
  toScreen(x, y) {
    const { scale, ox, oy } = this.view;
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (ox + x * scale) / this.dpr,
      y: rect.top + (oy + y * scale) / this.dpr,
      scale: scale / this.dpr,
    };
  }

  setQuality(level) {
    if (level === this.quality) return;
    this.quality = level;
    this.scene.setQuality(level);
    this.resize();
  }

  /* ------------------------------------------------------------ run control */
  start(seed, fromCrossed = 0) {
    this.world.reset(seed);
    if (fromCrossed > 0) this.world.fastForward(fromCrossed);
    const cur = this.world.current;
    this.hero = this.freshHero();
    this.hero.x = cur.x - 40;
    this.cameraX = cur.x - W.heroAnchorX;
    this.state = 'idle';
    this.timer = 0;
    this.score = 0;
    this.combo = 0;
    this.starsGot = 0;
    this.projectiles.length = 0;
    this.bridges.length = 0;
    this.boss = null;
    this.bossCorpse = null;
    this.running = true;
    this.paused = false;
    this.staff.length = 0;
    this.stepClock = 0;
    this.perfect = false;
    this.doomed = null;
    this.splashed = false;
    this.victory = false;
    this.awaitingChapter = false;
    this.failReason = null;
    this.syncTheme();
    this.fx.clear();
    this.guide.start();
    this.emit('state', { state: this.state, crossed: this.world.crossed });
    Audio.playBgm('bgmGame');
    return this;
  }

  stop() {
    this.running = false;
    Audio.stopLoop('grow');
  }

  /**
   * The backdrop follows the pillar the monkey is aiming at, so a new chapter's
   * scenery never sits in front of the previous chapter's sky.
   */
  syncTheme() {
    this.scene.setTheme((this.world.next || this.world.current).theme);
  }

  setPaused(p) {
    this.paused = p;
    if (p) { Audio.stopLoop('grow'); }
    else if (this.state === 'growing' && this.inputDown) Audio.startLoop('grow');
  }

  /* ------------------------------------------------------------------ input */
  press() {
    this.inputDown = true;
    if (!this.running || this.paused || BUSY.has(this.state)) return false;
    this.beginGrow();
    return true;
  }

  release() {
    this.inputDown = false;
    if (this.state !== 'growing') return false;
    this.beginTopple();
    return true;
  }

  beginGrow() {
    const cur = this.world.current;
    this.state = 'growing';
    this.timer = 0;
    this.lastSegment = 0;
    this.staff = {
      length: P.staffBaseLength,
      angle: 0,
      x: this.hero.x + 26,
      y: W.groundY,
      tip: 0,
    };
    this.hero.pose = 'grip';
    this.hero.squash = -0.12;
    this.guide.note('press');
    Audio.startLoop('grow', { volume: 0.85 });
    Audio.play('click', { rate: 0.8, volume: 0.5 });
    this.fx.dust(this.staff.x, W.groundY, 6, 0.5);
    this.emit('state', { state: this.state, growSpeed: cur.growSpeed });
  }

  beginTopple() {
    Audio.stopLoop('grow');
    this.state = 'toppling';
    this.timer = 0;
    this.hero.pose = 'push';
    Audio.play('topple', { volume: 0.9 });
    this.guide.note('release');
  }

  /* ------------------------------------------------------------------- step */
  step(dt) {
    if (!this.running || this.paused) return;
    dt = Math.min(dt, 1 / 30);
    this.world.update(dt);
    this.syncTheme();
    this.scene.update(dt, this.cameraX);
    this.fx.update(dt);
    this.updateBoss(dt);
    this.updateProjectiles(dt);
    switch (this.state) {
      case 'idle': this.idle(dt); break;
      case 'growing': this.growing(dt); break;
      case 'toppling': this.toppling(dt); break;
      case 'walking': this.walking(dt); break;
      case 'settled': this.settled(dt); break;
      case 'falling': this.falling(dt); break;
      case 'knocked': this.knocked(dt); break;
      case 'over': this.over(dt); break;
    }
    this.hero.phase += dt * (this.hero.pose === 'walk' ? 2.6 : 1);
    this.hero.squash = lerp(this.hero.squash, 0, clamp(dt * 10, 0, 1));
    this.hero.tilt = lerp(this.hero.tilt, 0, clamp(dt * 8, 0, 1));
    this.hero.glow = Math.max(0, this.hero.glow - dt * 2.2);
    this.guide.update(dt);
    this.updateCamera(dt);
  }

  idle(dt) {
    this.timer += dt;
    this.hero.pose = 'idle';
    this.hero.footY = W.groundY;
  }

  growing(dt) {
    const nxt = this.world.next;
    const speed = nxt.growSpeed || P.growSpeed;
    this.staff.length += speed * dt;
    const rate = 0.8 + (this.staff.length / P.growMax) * 0.7;
    Audio.setLoopRate('grow', rate);
    const tick = P.staffSegment * 2.4;
    if (this.staff.length - this.lastSegment > tick) {
      this.lastSegment = this.staff.length;
      Audio.chirp('segment', Math.floor(this.staff.length / tick), 0.5);
      this.fx.ring(this.staff.x, W.groundY - this.staff.length, 10, 46, 'rgba(255,220,120,ALPHA)', 0.34);
    }
    this.hero.pose = 'grip';
    this.hero.squash = -0.05 + Math.sin(this.timer * 9) * 0.02;
    this.staff.angle = 0;
    if (this.staff.length >= P.growMax) {
      this.staff.length = P.growMax;
      this.beginTopple();
    }
  }

  toppling(dt) {
    this.timer += dt;
    const k = clamp(this.timer / P.fallDuration, 0, 1);
    const e = easeInOutQuad(k);
    this.staff.angle = (Math.PI / 2) * e;
    // the staff whips past flat by a hair, then settles
    if (k >= 1) {
      this.staff.angle = Math.PI / 2;
      this.landBridge();
    }
  }

  /** The bridge is flat: decide where the tip ended up and what happens next. */
  landBridge() {
    const nxt = this.world.next;
    const len = this.staff.length;
    const tipX = this.staff.x + len;
    this.staff.tip = tipX;
    this.bridges.push({ x: this.staff.x, length: len });
    if (this.bridges.length > 7) this.bridges.shift();
    Audio.play('land', { volume: 0.85, rate: 0.94 + Math.random() * 0.1 });
    this.fx.dust(tipX, W.groundY, 12, 0.9);
    this.fx.dust(this.staff.x, W.groundY, 8, 0.7);
    this.fx.addShake(14);
    this.hero.pose = 'walk';
    this.state = 'walking';
    this.timer = 0;
    this.stepClock = 0;
    this.doomed = null;

    if (this.guardedByBoss(tipX, nxt)) {
      // he lands inside the boss' guard strip: one swat and he is gone
      this.bossStrike();
      this.doomed = 'boss';
      return;
    }
    this.perfect = Math.abs(tipX - nxt.x) <= R.perfectWindow * nxt.width;
    this.emit('state', { state: 'walking', tipX, perfect: this.perfect });
  }

  guardedByBoss(tipX, pillar) {
    const b = this.boss;
    if (!b || !b.alive || pillar.boss !== b.def) return false;
    return Math.abs(tipX - b.x) < R.bossGuardFraction * pillar.width;
  }

  walking(dt) {
    this.timer += dt;
    const cur = this.world.current;
    const nxt = this.world.next;
    const speed = nxt.walkSpeed || P.walkSpeed;
    this.hero.pose = 'walk';
    this.hero.x += speed * dt;
    this.hero.footY = W.groundY;
    this.stepClock += dt;
    if (this.stepClock > 0.17) {
      this.stepClock = 0;
      Audio.play('walk', { volume: 0.32, rate: 0.9 + Math.random() * 0.25 });
      this.fx.dust(this.hero.x - 14, W.groundY, 2, 0.35);
    }
    this.pickStar();

    if (this.doomed === 'boss') {
      if (this.hero.x >= this.staff.tip - 24) this.knockOff();
      return;
    }
    // he walks out to the end of the bridge; where that end is decides the run
    if (this.hero.x >= this.staff.tip) {
      this.hero.x = this.staff.tip;
      if (nxt.contains(this.hero.x)) this.cross();
      else this.fail(this.hero.x < nxt.left ? 'short' : 'long');
      return;
    }
    // solid pillar under his feet, or the plank he is walking on — and the
    // plank only holds if its far end actually reached the next pillar
    const supported = this.hero.x <= cur.right
      || nxt.contains(this.hero.x)
      || (this.staff.tip >= nxt.left && this.hero.x < nxt.left);
    if (!supported) {
      this.fail(this.hero.x < nxt.left ? 'short' : 'long');
      return;
    }
  }

  /** Brief beat of cheer between crossings. */
  settled(dt) {
    this.timer += dt;
    this.hero.pose = this.timer < 0.32 ? 'cheer' : 'idle';
    this.hero.footY = W.groundY;
    if (this.timer > 0.4 && !this.paused) {
      this.state = 'idle';
      this.timer = 0;
      this.staff.length = 0;
      this.perfect = false;
      this.emit('state', { state: 'idle', crossed: this.world.crossed });
    }
  }

  /** Bridge fell short or long: the monkey tumbles into the chasm. */
  fail(reason) {
    this.state = 'falling';
    this.timer = 0;
    this.failReason = reason;
    this.hero.pose = 'fall';
    this.hero.vx = P.fallLaunchVx + (reason === 'long' ? 40 : 0);
    this.hero.vy = P.fallLaunchVy;
    this.hero.spin = P.fallSpin * (reason === 'long' ? -1 : 1);
    this.hero.tilt = 0;
    Audio.stopLoop('grow');
    Audio.play('fall', { volume: 0.8 });
    this.fx.scorePop(this.hero.x, W.groundY - heroHeight() * 1.2, reason === 'short' ? 'short' : 'long');
    this.emit('state', { state: 'falling', reason });
  }

  /** A boss swat: he is flung backwards into the abyss he came from. */
  knockOff() {
    this.state = 'knocked';
    this.timer = 0;
    this.failReason = 'boss';
    this.hero.pose = 'fall';
    this.hero.vx = -420;
    this.hero.vy = -520;
    this.hero.spin = -5.2;
    Audio.play('fall', { volume: 0.9, rate: 0.8 });
    this.fx.spark(this.hero.x, W.groundY - 120, 18, [255, 150, 90]);
    this.fx.addShake(26);
    this.popupAt(this.boss.x, W.groundY - 240, t('boss_hit'), 'red');
  }

  knocked(dt) {
    this.timer += dt;
    this.hero.vy += P.fallGravity * dt;
    this.hero.x += this.hero.vx * dt;
    this.hero.footY += this.hero.vy * dt;
    this.hero.tilt += this.hero.spin * dt;
    if (this.hero.footY > W.abyssY) this.gameOver();
  }

  falling(dt) {
    this.timer += dt;
    this.hero.vy += P.fallGravity * dt;
    this.hero.x += this.hero.vx * dt;
    this.hero.footY += this.hero.vy * dt;
    this.hero.tilt += this.hero.spin * dt;
    if (this.hero.vy > 0 && this.hero.footY > W.groundY + 340 && !this.splashed) {
      this.splashed = true;
      const hz = this.world.current.hazard;
      Audio.play(hz === 'water' ? 'splash' : 'lose', { volume: 0.7, rate: 1.1 });
      this.fx.dust(this.hero.x, this.hero.footY, 14, 1.2);
    }
    if (this.hero.footY > W.abyssY) this.gameOver();
  }

  over(dt) {
    this.timer += dt;
  }

  /* -------------------------------------------------------------- crossing */
  cross() {
    const nxt = this.world.next;
    const cur = this.world.current;
    this.state = 'settled';
    this.timer = 0;
    this.hero.pose = 'cheer';
    this.hero.squash = 0.22;
    this.hero.glow = 0.8;
    this.world.advance();
    const chapter = chapterForCrossing(this.world.crossed);
    const prevChapter = chapterForCrossing(this.world.crossed - 1);

    let add = R.crossScore;
    let kind = 'plain';
    if (this.perfect) {
      this.combo = Math.min(R.comboMax, this.combo + R.comboStep);
      add = R.perfectScore * (1 + this.combo * 0.5);
      kind = 'perfect';
      Audio.play('perfect', { volume: 0.9 });
      this.fx.ring(nxt.x, W.groundY - 40, 30, 240, 'rgba(255,230,150,ALPHA)', 0.7);
      this.fx.spark(nxt.x, W.groundY - 90, 20, [255, 226, 130]);
      if (this.combo > 1) {
        Audio.chirp('combo', this.combo, 0.8);
        this.popupAt(nxt.x, W.groundY - 300, `${t('combo')} x${this.combo}`, 'gold');
      }
    } else {
      this.combo = 0;
      Audio.play('cross', { volume: 0.75 });
      kind = 'wonderful';
    }
    this.score += Math.round(add);
    this.fx.scorePop(nxt.x, W.groundY - 170, kind);
    this.fx.dust(nxt.x, W.groundY, 10, 0.8);

    if (this.boss && this.boss.alive && this.world.current.boss === this.boss.def) {
      const dead = damageBoss(this.boss, R.bossDamagePerCross);
      this.popupAt(this.boss.x, W.groundY - 320, `${this.boss.hp}/${this.boss.maxHp}`, 'gold');
      Audio.play(dead ? 'bossDie' : 'bossRoar', { volume: 0.9 });
      if (dead) {
        this.fx.spark(this.boss.x, W.groundY - 160, 34, [255, 190, 110]);
        this.fx.ring(this.boss.x, W.groundY - 120, 40, 420, 'rgba(255,180,90,ALPHA)', 0.9);
        this.fx.addShake(30);
        this.popupAt(this.boss.x, W.groundY - 360, t('boss_down'), 'gold');
        this.bossCorpse = this.boss;
        this.corpseClock = 0;
        this.boss = null;
        this.emit('bossDown', { crossed: this.world.crossed });
      }
    }

    this.syncTheme();
    this.guide.note('land', { perfect: this.perfect, crossed: this.world.crossed });
    this.emit('score', { score: this.score, crossed: this.world.crossed, combo: this.combo, stars: this.starsGot });

    if (this.world.crossed >= TOTAL_CROSSINGS) {
      this.state = 'over';
      this.victory = true;
      this.running = false;
      Audio.play('win', { volume: 1 });
      const isBest = Save.submitRun({ score: this.score, crossed: this.world.crossed, stars: this.starsGot });
      this.emit('victory', {
        score: this.score, crossed: this.world.crossed, stars: this.starsGot,
        best: isBest, chapter: LEVELS.length,
      });
      return;
    }
    if (chapter !== prevChapter) {
      const cleared = LEVELS[prevChapter];
      Audio.play('chapter', { volume: 0.95 });
      this.emit('chapterClear', {
        level: cleared, next: LEVELS[chapter], score: this.score,
        crossed: this.world.crossed - 1, stars: this.starsGot,
      });
      this.paused = true;
      this.awaitingChapter = true;
      return;
    }
  }

  resumeAfterChapter() {
    this.awaitingChapter = false;
    this.paused = false;
  }

  /**
   * Rewarded second chance: put the monkey back on the pillar he was standing
   * on with his score intact. The score was already banked by gameOver(), so
   * this only reopens the run.
   */
  continueRun() {
    const cur = this.world.current;
    this.hero = this.freshHero();
    this.hero.x = cur.x - 40;
    this.cameraX = cur.x - W.heroAnchorX;
    this.staff.length = 0;
    this.bridges.length = 0;
    this.projectiles.length = 0;
    this.failReason = null;
    this.splashed = false;
    this.doomed = null;
    this.combo = 0;
    this.state = 'idle';
    this.timer = 0;
    this.running = true;
    this.paused = false;
    this.fx.clear();
    this.syncTheme();
    Audio.playBgm('bgmGame');
    this.emit('state', { state: 'idle', revived: true, crossed: this.world.crossed });
  }

  /** Copy the current frame out of the canvas for the share card. */
  getSnapshot(w = 900, h = 1600) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const { scale, ox, oy } = this.view;
    const s = Math.min(w / G.design.width, h / G.design.height);
    const dw = G.design.width * s, dh = G.design.height * s;
    g.drawImage(
      this.canvas,
      ox, oy, G.design.width * scale, G.design.height * scale,
      (w - dw) / 2, (h - dh) / 2, dw, dh,
    );
    return c;
  }

  popupAt(x, y, label, style) {
    this.fx.popup(x, y, label, style, '');
  }

  pickStar() {
    const nxt = this.world.next;
    const st = nxt && nxt.star;
    if (!st || st.taken) return;
    if (Math.abs(this.hero.x - st.x) > 74) return;
    st.taken = true;
    this.starsGot++;
    this.score += R.starScore;
    Audio.chirp('star', this.starsGot, 0.9);
    this.fx.starBurst(st.x, st.y);
    this.fx.scorePop(st.x, st.y, 'star');
    this.guide.note('star');
  }

  /* ------------------------------------------------------------------ boss */
  updateBoss(dt) {
    if (this.bossCorpse) {
      this.corpseClock += dt;
      updateBoss(this.bossCorpse, dt);
      if (this.corpseClock > 2.4) this.bossCorpse = null;
    }
    const nxt = this.world.next;
    if (!this.boss && nxt && nxt.boss && nxt.bossSpawn) {
      this.boss = createBoss(nxt.boss, nxt.x, W.groundY);
      this.boss.onStrike = (b) => this.bossStrike(b);
      Audio.play('bossRoar', { volume: 1 });
      this.fx.flash(0.35, '255,190,120');
      this.fx.addShake(18);
      this.emit('bossWarn', { kind: this.boss.kind, hp: this.boss.hp });
    }
    if (!this.boss) return;
    const b = this.boss;
    const cur = this.world.current;
    const home = (nxt && nxt.boss === b.def) ? nxt : (cur.boss === b.def ? cur : null);
    if (!home) return;
    if (b.home !== home) {
      // he follows the monkey to the next pillar top: hop in, roar, resume
      b.home = home;
      b.phase = 'intro';
      b.timer = 0;
      if (b.alive) {
        Audio.play('bossRoar', { volume: 0.7, rate: 1.1 });
        this.fx.dust(home.x, home.topY, 14, 1.1);
      }
    }
    if (b.alive) b.pace += dt * 1.15;
    b.footY = home.topY;
    const patrol = R.bossPatrolFraction * home.width;
    b.x = lerp(b.x, home.x + Math.sin(b.pace) * patrol, clamp(dt * 7, 0, 1));
    updateBoss(b, dt);
  }

  bossStrike(b) {
    const boss = b || this.boss;
    if (!boss) return;
    Audio.play(boss.kind === 'fireball' ? 'fireball' : 'bossSlam', { volume: 0.95 });
    this.fx.addShake(boss.kind === 'fireball' ? 16 : 30);
    if (boss.kind === 'fireball') {
      this.projectiles.push({
        x: boss.x - 60, y: boss.footY - 210, vx: -420, vy: -40, r: 26,
        spin: 0, life: 3.2,
      });
    } else {
      this.fx.ring(boss.x, boss.footY, 30, 420, 'rgba(255,150,70,ALPHA)', 0.6);
      this.fx.dust(boss.x, boss.footY, 22, 1.5);
      this.fx.flash(0.22, '255,170,90');
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.spin += dt * 6;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      if (p.y > W.groundY - 24 || p.life <= 0 || p.x < this.cameraX - 260) {
        // a warning shot: it bursts on the bridge, it never chases the monkey
        this.fx.spark(p.x, Math.min(p.y, W.groundY - 12), 14, [255, 170, 80]);
        this.fx.dust(p.x, W.groundY, 6, 0.8);
        Audio.play('bossSlam', { volume: 0.35, rate: 1.4 });
        this.projectiles.splice(i, 1);
      }
    }
  }

  /* ---------------------------------------------------------------- camera */
  updateCamera(dt) {
    const walking = this.state === 'walking' || this.state === 'settled';
    const target = this.world.cameraTarget(this.hero.x, walking);
    const ease = this.state === 'walking' ? P.slideEase : P.cameraEase;
    this.cameraX = lerp(this.cameraX, target, clamp(dt * ease, 0, 1));
  }

  /* -------------------------------------------------------------- results */
  gameOver() {
    if (this.state === 'over') return;
    this.state = 'over';
    this.timer = 0;
    this.running = false;
    Audio.stopLoop('grow');
    Audio.playBgm('bgmMenu');
    Audio.play('lose', { volume: 0.9 });
    const isBest = Save.submitRun({ score: this.score, crossed: this.world.crossed, stars: this.starsGot });
    this.emit('gameover', {
      score: this.score, crossed: this.world.crossed, stars: this.starsGot,
      reason: this.failReason, best: isBest, chapter: chapterForCrossing(this.world.crossed) + 1,
    });
  }

  hud() {
    return {
      score: this.score,
      crossed: this.world.crossed,
      total: TOTAL_CROSSINGS,
      chapter: chapterForCrossing(this.world.crossed) + 1,
      level: this.world.level,
      combo: this.combo,
      stars: this.starsGot,
      best: Save.load().best,
      state: this.state,
      boss: this.boss && this.boss.alive ? this.boss : null,
    };
  }

  /* ------------------------------------------------------------------ draw */
  draw() {
    const g = this.g;
    const { scale, ox, oy } = this.view;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(scale, 0, 0, scale, ox, oy);
    g.save();
    // clip the design rectangle so nothing bleeds into the page backdrop
    g.beginPath();
    g.rect(0, 0, G.design.width, G.design.height);
    g.clip();

    const shake = this.fx.shake;
    const sx = shake ? (Math.random() - 0.5) * shake : 0;
    const sy = shake ? (Math.random() - 0.5) * shake : 0;
    this.scene.draw(g, this.cameraX);

    g.save();
    g.translate(-this.cameraX + sx, sy);
    this.drawWorld(g);
    this.fx.draw(g);
    g.restore();

    this.scene.drawWeather(g, 'front');
    this.scene.drawVignette(g);
    // the nameplate lives at the foot of the frame: the HUD chips own the top
    if (this.boss && this.boss.alive) drawBossHud(g, this.boss, G.design.width * 0.14, G.design.height - 430, G.design.width * 0.72);
    this.guide.draw(g);
    g.restore();
  }

  drawWorld(g) {
    const pillars = this.world.pillars;
    const x0 = this.cameraX - 120;
    const x1 = this.cameraX + G.design.width + 120;

    // the void's darkness spans the whole frame; the columns then cover
    // everything of it that is not a gap
    this.scene.drawDepth(g, x0 - 200, x1 + 200, W.groundY);

    // chasms first so the pillar edges overlap them
    for (let i = 0; i < pillars.length - 1; i++) {
      const a = pillars[i], b = pillars[i + 1];
      if (b.baseX > x1 + 400 || a.x < x0 - 400) continue;
      this.scene.drawAbyss(g, a.right, b.left, a.topY, a.hazard);
    }

    for (const p of pillars) {
      if (p.x < x0 - p.width || p.x > x1 + p.width) continue;
      const sprite = img(GAME_CONFIG.themes[p.theme].pillar);
      drawPillar(g, sprite, p.x, p.topY, p.width, W.pillarBottom - p.topY, W.pillarCapHeight);
      if (p.star && !p.star.taken) this.drawStar(g, p.star);
    }

    // bridges already dropped, left lying across the chasms
    for (const b of this.bridges) {
      if (b.x + b.length < x0) continue;
      drawStaff(g, { x: b.x, y: W.groundY, length: b.length, angle: Math.PI / 2, alpha: 0.96 });
    }

    const b = this.boss;
    if (b) {
      const pillar = b.home || this.world.current;
      const guard = R.bossGuardFraction * pillar.width * 2;
      if (b.alive) drawGuardZone(g, b, guard, '#ff5a3c');
      drawTelegraph(g, b, guard / 2, this.scene.theme.accent);
      drawBoss(g, b, this.scene.theme.accent);
    } else if (this.bossCorpse) {
      drawBoss(g, this.bossCorpse, this.scene.theme.accent);
    }

    // the live staff
    if (this.state === 'growing' || this.state === 'toppling') {
      drawStaff(g, {
        x: this.staff.x, y: this.staff.y, length: this.staff.length,
        angle: this.staff.angle, glow: this.perfect ? 0.6 : 0.25,
      });
      if (this.state === 'toppling') {
        const tipX = this.staff.x + Math.sin(this.staff.angle) * this.staff.length;
        const tipY = this.staff.y - Math.cos(this.staff.angle) * this.staff.length;
        this.fx.ring(tipX, tipY, 4, 22, 'rgba(255,240,190,ALPHA)', 0.2);
      }
    }

    // landing preview: the perfect window reads as a painted band + breathing ring
    if (this.state === 'growing' && this.guide.showMarker) this.drawMarker(g);

    if (this.state !== 'over' || this.timer < 3) {
      drawGroundShadowFor(g, this.hero);
      drawHero(g, this.hero);
    }
    for (const p of this.projectiles) drawProjectile(g, p);
  }

  drawStar(g, st) {
    const sprite = img('star');
    const bob = Math.sin(st.spin) * 12;
    const s = 92;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const grd = g.createRadialGradient(st.x, st.y + bob, 0, st.x, st.y + bob, s * 1.5);
    grd.addColorStop(0, 'rgba(255,232,150,0.5)');
    grd.addColorStop(1, 'rgba(255,200,90,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(st.x, st.y + bob, s * 1.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    drawAt(g, sprite, st.x, st.y + bob, s, s * (sprite ? sprite.naturalHeight / sprite.naturalWidth : 1), { rot: Math.sin(st.spin * 0.6) * 0.22 });
  }

  drawMarker(g) {
    const nxt = this.world.next;
    if (!nxt) return;
    const wHalf = R.perfectWindow * nxt.width;
    const t = this.world.t;
    const pulse = 0.6 + Math.sin(t * 4) * 0.4;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const grd = g.createLinearGradient(nxt.x - wHalf, 0, nxt.x + wHalf, 0);
    grd.addColorStop(0, 'rgba(255,220,120,0)');
    grd.addColorStop(0.5, `rgba(255,232,150,${0.28 + pulse * 0.22})`);
    grd.addColorStop(1, 'rgba(255,220,120,0)');
    g.fillStyle = grd;
    g.fillRect(nxt.x - wHalf, nxt.topY - 6, wHalf * 2, 16);
    g.restore();
    g.save();
    g.strokeStyle = `rgba(255,240,190,${0.5 + pulse * 0.5})`;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(nxt.x, nxt.topY + 6, wHalf * (0.9 + pulse * 0.25), 12 + pulse * 6, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}

/** Shadow that follows the monkey, squashed while he is airborne. */
function drawGroundShadowFor(g, hero) {
  const airborne = hero.footY > W.groundY + 4;
  const k = airborne ? clamp(1 - (hero.footY - W.groundY) / 600, 0.15, 1) : 1;
  const support = 0.5 * k;
  g.save();
  g.globalAlpha = 0.35 * k;
  const grd = g.createRadialGradient(hero.x, W.groundY + 4, 0, hero.x, W.groundY + 4, heroHeight() * 0.55);
  grd.addColorStop(0, 'rgba(14,24,14,0.75)');
  grd.addColorStop(1, 'rgba(14,24,14,0)');
  g.fillStyle = grd;
  g.translate(hero.x, W.groundY + 4);
  g.scale(1, 0.22 * support + 0.06);
  g.beginPath();
  g.arc(0, 0, heroHeight() * 0.55, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export default Engine;
