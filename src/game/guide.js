/**
 * Tutorial guide — the five coached steps of the first run.
 *
 * The guide never draws a placeholder: it uses the painted hand masters, a
 * carved key cap for desktop, breathing highlight rings, painted arrows and a
 * ribbon bubble for the copy. Each step advances the moment the player
 * actually performs the action, then fades out (progressive disclosure), and
 * the whole sequence can be re-armed from Settings -> How to play.
 */
import { img, drawAt, clamp, lerp } from '../art/sprites.js';
import { bubble, breathRing, paintArrow, keyCap, displayText } from '../art/ui-art.js';
import { t } from '../core/i18n.js';
import { Save } from '../core/save.js';
import { GAME_CONFIG } from '../../config/game.config.js';

const D = GAME_CONFIG.design;
const W = GAME_CONFIG.world;

const STEPS = ['hold', 'release', 'land', 'star', 'perfect'];

export class Guide {
  constructor(engine) {
    this.e = engine;
    this.index = 0;
    this.active = false;
    this.replay = false;
    this.clock = 0;
    this.fade = 0;
    this.showMarker = false;
    this.landShown = 0;
    this.crossSeen = 0;
    this.doneFaded = false;
  }

  get step() { return STEPS[this.index]; }

  /** Called from Engine.start(): coach only until the player has learned it. */
  start() {
    const save = Save.load();
    this.index = 0;
    this.clock = 0;
    this.crossSeen = 0;
    this.doneFaded = false;
    // coaching belongs to the first chapter only - a resumed deep chapter gets
    // the painted hand through Settings -> How to play instead
    this.active = this.replay || (!save.guideDone && this.e.world.crossed === 0);
    this.fade = this.active ? 1 : 0;
    this.emit();
  }

  /** Settings -> How to play. */
  arm() {
    this.replay = true;
    this.start();
    return this.active;
  }

  disarm() {
    this.replay = false;
  }

  skip() {
    if (!this.active) return;
    this.active = false;
    this.fade = 1;
    const save = Save.load();
    save.guideDone = true;
    Save.persist();
    this.emit();
  }

  note(event) {
    if (!this.active) return;
    const s = this.step;
    if (event === 'press' && s === 'hold') this.advance();
    else if (event === 'release' && s === 'release') this.advance();
    else if (event === 'land') {
      this.crossSeen++;
      if (s === 'land') { this.landShown = 1; this.advance(); }
      else if (s === 'perfect') this.advance();
    } else if (event === 'star' && s === 'star') this.advance();
  }

  advance() {
    this.index = Math.min(STEPS.length, this.index + 1);
    if (this.index >= STEPS.length) {
      const save = Save.load();
      save.guideDone = true;
      Save.persist();
      this.e.fx.popup(this.e.hero.x, W.groundY - 320, t('guide_done'), 'gold', '');
      this.doneFaded = true;
      this.active = false;
    }
    this.clock = 0;
    this.emit();
  }

  emit() {
    this.e.emit('guide', { active: this.active, step: this.step, index: this.index, total: STEPS.length });
  }

  update(dt) {
    this.clock += dt;
    const target = this.active ? 1 : 0;
    this.fade = lerp(this.fade, target, clamp(dt * 4, 0, 1));
    // a star never appears on some crossings: skip that beat after two tries
    if (this.active && this.step === 'star' && this.crossSeen > 2) this.advance();
    if (this.active && this.step === 'perfect' && this.crossSeen > 4) this.advance();
    this.showMarker = this.active && this.step === 'perfect';
  }

  /* ------------------------------------------------------------------ draw */
  /** Design-space (the play area), after the world pass. */
  draw(g) {
    if (this.fade < 0.02) return;
    const e = this.e;
    const s = this.step;
    g.save();
    g.globalAlpha = this.fade;
    if (s === 'hold' && e.state === 'idle') this.drawHold(g);
    else if (s === 'release' && e.state === 'growing') this.drawRelease(g);
    else if (s === 'land' && (e.state === 'growing' || e.state === 'toppling')) this.drawLand(g);
    else if (s === 'star') this.drawStarHint(g);
    else if (s === 'perfect') this.drawPerfect(g);
    g.restore();
  }

  /** Where the player is expected to touch (design space). */
  touchPoint() {
    const e = this.e;
    if (e.state === 'growing' || e.state === 'toppling') {
      return { x: e.staff.x - e.cameraX, y: W.groundY - e.staff.length * 0.55 };
    }
    return { x: D.width * 0.5, y: D.height * 0.74 };
  }

  tapCycle(cycle = 2.4) {
    const k = (this.clock % cycle) / cycle;
    // 0..0.22 press, 0.22..0.62 hold, 0.62..0.8 lift, 0.8..1 rest
    return k;
  }

  drawHold(g) {
    const p = this.touchPoint();
    const k = this.tapCycle();
    const press = k < 0.22 ? k / 0.22 : k < 0.62 ? 1 : k < 0.8 ? 1 - (k - 0.62) / 0.18 : 0;
    const hand = img('handDown');
    const drop = lerp(-30, 14, easeOut(clamp(press, 0, 1)));
    if (k < 0.66) {
      drawAt(g, hand, p.x, p.y + drop, 150, 150 * (hand ? hand.naturalHeight / hand.naturalWidth : 1.6), { alpha: 0.96 });
      if (k > 0.2 && k < 0.62) breathRing(g, p.x, p.y + 26, 62, '255,226,140', this.clock, 'solid');
    }
    if (k > 0.18 && k < 0.3) {
      const r = (k - 0.18) / 0.12;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(255,232,150,${0.7 * (1 - r)})`;
      g.lineWidth = 8 * (1 - r) + 2;
      g.beginPath();
      g.arc(p.x, p.y + 26, 40 + r * 90, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    if (!isTouch()) keyCap(g, D.width - 150, D.height - 260, 'SPACE', { size: 74, press, hint: t('guide_1_key') });
    bubble(g, D.width * 0.5, D.height * 0.62, t('guide_1'), { tail: 'down', size: 34 });
  }

  drawRelease(g) {
    const e = this.e;
    const p = this.touchPoint();
    const k = this.tapCycle(1.8);
    const lift = easeOut(clamp(k / 0.55, 0, 1));
    const hand = img('handUp');
    const y = p.y - lift * 120;
    drawAt(g, hand, p.x, y, 150, 150 * (hand ? hand.naturalHeight / hand.naturalWidth : 1.6), { alpha: 1 - lift * 0.55 });
    // swipe trail: three fading arcs left behind by the lifting finger
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const t2 = clamp(lift - i * 0.14, 0, 1);
      g.strokeStyle = `rgba(255,226,140,${0.34 - i * 0.09})`;
      g.lineWidth = 16 - i * 4;
      g.beginPath();
      g.arc(p.x, p.y + 40, 30 + t2 * 120, -Math.PI * 0.85, -Math.PI * 0.15);
      g.stroke();
    }
    g.restore();
    // show where the tip will reach so the length reads against the gap
    const nxt = e.world.next;
    if (nxt) {
      const cx = nxt.x - e.cameraX;
      paintArrow(g, cx, W.groundY - 150, Math.PI / 2, this.clock);
      bubble(g, D.width * 0.5, D.height * 0.3, t('guide_2'), { tail: 'up', size: 34 });
    }
    if (!isTouch()) keyCap(g, D.width - 150, D.height - 260, 'SPACE', { size: 74, press: 0, hint: t('guide_2_key') });
  }

  drawLand(g) {
    const e = this.e;
    const nxt = e.world.next;
    if (!nxt) return;
    const cx = nxt.x - e.cameraX;
    breathRing(g, cx, W.groundY - 10, nxt.width * 0.42, '150,255,190', this.clock, 'double');
    paintArrow(g, cx, W.groundY - 190, Math.PI / 2, this.clock, '#a8ffd0');
    bubble(g, D.width * 0.5, D.height * 0.3, t('guide_3'), { tail: 'up', size: 34 });
  }

  drawStarHint(g) {
    const e = this.e;
    const st = e.world.next && e.world.next.star;
    if (!st || st.taken) return;
    const x = st.x - e.cameraX;
    breathRing(g, x, st.y, 78, '255,232,140', this.clock, 'dashed');
    paintArrow(g, x, st.y + 190, -Math.PI / 2, this.clock);
    bubble(g, D.width * 0.5, D.height * 0.3, t('guide_4'), { tail: 'up', size: 34 });
  }

  drawPerfect(g) {
    const e = this.e;
    const nxt = e.world.next;
    if (!nxt) return;
    const cx = nxt.x - e.cameraX;
    breathRing(g, cx, W.groundY - 14, GAME_CONFIG.rules.perfectWindow * nxt.width * 1.5, '255,214,110', this.clock, 'solid');
    paintArrow(g, cx, W.groundY - 210, Math.PI / 2, this.clock);
    displayText(g, t('perfect'), cx, W.groundY - 260, 40, { align: 'center' });
    bubble(g, D.width * 0.5, D.height * 0.28, t('guide_5'), { tail: 'up', size: 34 });
  }

}

function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

let touchCache = null;
function isTouch() {
  if (touchCache === null) {
    touchCache = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(pointer: coarse)').matches;
  }
  return touchCache;
}

export default Guide;
