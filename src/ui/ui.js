/**
 * DOM interface layer.
 *
 * Screens: branded splash -> menu -> HUD -> pause -> chapter clear ->
 * game over / victory, plus settings (with the tutorial replay) and the share
 * panel. Structure and copy live in HTML, every surface is a painted texture
 * from src/ui/textures.js, and the whole layer is driven by engine events.
 */
import { GAME_CONFIG } from '../../config/game.config.js';
import { LEVELS, TOTAL_CROSSINGS, chapterForCrossing } from '../../config/levels.js';
import { Save } from '../core/save.js';
import { Audio } from '../core/audio.js';
import { Ads } from '../core/ads.js';
import { Assets } from '../core/assets.js';
import { Share, PLATFORMS, SITE_URL, GAME_URL_PATH } from '../core/share.js';
import { SDK } from '../sdk/sdk.js';
import { t } from '../core/i18n.js';
import {
  panelSkin, btnSkin, plateSkin, iconSkin, platformSkin, logoDataURL,
  trackSkin, fillSkin, skin, repaintAll, refresh, texture, resetTextures,
} from './textures.js';

const D = GAME_CONFIG.design;

function mk(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/** <img> carrying a painted texture; the key keeps the cache collision-free. */
function texImg(key, draw, size) {
  const i = document.createElement('img');
  i.className = 'tex';
  i.style.width = size + 'px';
  i.style.height = size + 'px';
  i.draggable = false;
  i.alt = '';
  i.dataset.tex = key;
  i.__draw = draw;
  i.src = texture(`tex:${key}`, size, size, draw);
  return i;
}

/** The crossing count a chapter starts from. */
function chapterStart(chapterIndex) {
  let n = 0;
  for (let i = 0; i < chapterIndex; i++) n += LEVELS[i].crossings;
  return n;
}

function seedNow() { return (Date.now() ^ (Math.random() * 1e9)) | 0; }

export class UI {
  constructor() {
    this.e = null;
    this.phase = 'boot';
    this.root = null;
    this._hudCache = {};
    this._reviveUsed = false;
    this._nick = Save.load().nickname || '';
  }

  attach(engine) {
    this.e = engine;
    engine.emit = (name, payload) => this.onEvent(name, payload);
  }

  /* ==================================================================== build */
  build() {
    this.root = document.getElementById('ui');
    this.root.innerHTML = '';

    this.buildSplash();
    this.buildMenu();
    this.buildHud();
    this.buildPause();
    this.buildChapter();
    this.buildResults();
    this.buildSettings();
    this.buildShare();
    this.buildRibbon();

    this.guideSkip = this.button(t('guide_skip'), {
      style: 'stone', cls: 'guide-skip', icon: 'next', cb: () => this.e.guide.skip(),
    });
    this.guideStep = mk('span', 'guide-step');
    this.guideSkip.appendChild(this.guideStep);
    this.root.appendChild(this.guideSkip);

    this.toastEl = mk('div', 'toast');
    this.root.appendChild(this.toastEl);

    // textures are measured from the laid-out element, so skin on the next frame
    requestAnimationFrame(() => this.refreshSkins());
  }

  refreshSkins() { repaintAll(); }

  /** Painted backgrounds need the decoded masters, so they come after loading. */
  applyBackgrounds() {
    resetTextures();
    this.refreshImagery();
    const aspect = D.width / D.height;
    if (this.splash) this.splash.style.backgroundImage = bgStyle('keyart', aspect);
    if (this.menu) this.menu.style.backgroundImage = bgStyle('bg-jungle', aspect);
    this.updateMenuBest();
    this.refreshSkins();
  }

  /** Re-render every icon <img> (some borrow the game's own sprites). */
  refreshImagery() {
    for (const img of this.root.querySelectorAll('img.tex')) {
      const size = parseInt(img.style.width, 10) || 64;
      img.src = texture(`tex:${img.dataset.tex}`, size, size, img.__draw);
    }
  }

  /** Button factory: painted plate, optional carved icon, one click sound. */
  button(label, opts = {}) {
    const b = mk('button', `btn ${opts.cls || ''}`);
    if (opts.icon) b.appendChild(texImg(`ico-${opts.icon}`, iconSkin(opts.icon, opts.flat ? { flat: true, ink: '#fff4d2' } : {}), 44));
    if (label) b.appendChild(mk('span', 'btn-label', label));
    // the label stays real DOM text; the skin paints only the carved plate
    skin(b, `btn:${opts.style || 'gold'}`, btnSkin(null, opts.style || 'gold'));
    if (opts.cb) b.addEventListener('click', (ev) => { ev.stopPropagation(); this.tap(opts.cb); });
    return b;
  }

  panel(cls, tone = 0) {
    const p = mk('div', `panel ${cls}`);
    skin(p, `panel:${tone}`, panelSkin(tone));
    return p;
  }

  tap(fn) {
    Audio.unlock();
    Audio.play('click');
    fn();
  }

  /* =================================================================== splash */
  buildSplash() {
    const s = mk('div', 'screen splash visible');
    s.innerHTML = `
      <div class="splash-inner">
        <div class="site-badge"><em>pipygames.com</em></div>
        <div class="health-plaque"><p>${t('health_advice')}</p></div>
        <div class="loader">
          <div class="loader-title">${t('game_title')}</div>
          <div class="load-track"><div class="load-fill"></div><div class="load-shine"></div></div>
          <div class="load-meta"><span class="load-stage">${t('loading_art')}</span><b class="load-pct">0%</b></div>
        </div>
        <div class="tap-ribbon"></div>
      </div>`;
    this.root.appendChild(s);
    this.splash = s;
    s.querySelector('.site-badge').prepend(texImg('ico-trophy', iconSkin('trophy'), 40));
    skin(s.querySelector('.health-plaque'), 'panel:splash', panelSkin(1));
    skin(s.querySelector('.site-badge'), 'plate:site', plateSkin(0, 22));
    skin(s.querySelector('.load-track'), 'track:load', trackSkin());
    skin(s.querySelector('.load-fill'), 'fill:load', fillSkin());
    this.splashFill = s.querySelector('.load-fill');
    this.splashPct = s.querySelector('.load-pct');
    this.splashStage = s.querySelector('.load-stage');
    this.splashTap = s.querySelector('.tap-ribbon');
    skin(this.splashTap, 'btn:tap', btnSkin(t('tap_to_start'), 'gold', 'hot'));
  }

  /** Driven by the real asset + audio counters. */
  splashProgress(done, total, stageKey) {
    if (!this.splash) return;
    const p = Math.max(0, Math.min(100, Math.round((done / total) * 100)));
    this.splashFill.style.width = p + '%';
    this.splashPct.textContent = p + '%';
    if (stageKey) this.splashStage.textContent = t(stageKey);
  }

  /** Stage 3 of the splash: wait for the first tap (also unlocks WebAudio). */
  splashReady() {
    return new Promise((resolve) => {
      if (!this.splash) { resolve(); return; }
      this.splash.classList.add('ready');
      const go = () => {
        this.splash.removeEventListener('pointerdown', go);
        window.removeEventListener('keydown', onKey);
        Audio.unlock();
        this.splash.classList.add('fade-out');
        setTimeout(() => { this.splash.remove(); this.splash = null; resolve(); }, 620);
      };
      // desktop players get a keyboard path into the game as well as the tap
      const onKey = (ev) => {
        if (ev.code === 'Space' || ev.code === 'Enter' || ev.code === 'ArrowUp' || ev.code === 'KeyW') {
          ev.preventDefault();
          go();
        }
      };
      this.splash.addEventListener('pointerdown', go);
      window.addEventListener('keydown', onKey);
    });
  }

  /* ===================================================================== menu */
  buildMenu() {
    const m = mk('div', 'screen menu');
    this.menuLogo = mk('img', 'menu-logo');
    this.menuLogo.alt = t('game_title');
    this.menuLogo.draggable = false;
    m.appendChild(this.menuLogo);

    const p = this.panel('menu-panel', 0);
    const save = Save.load();
    const stats = mk('div', 'menu-stats');
    this.menuBest = mk('div', 'stat');
    this.menuChapter = mk('div', 'stat');
    stats.append(this.menuBest, this.menuChapter);
    skin(this.menuBest, 'plate:best', plateSkin(1, 16));
    skin(this.menuChapter, 'plate:chapter', plateSkin(1, 16));
    p.appendChild(stats);

    p.appendChild(this.button(t('play'), { style: 'gold', cls: 'btn-big', icon: 'play', cb: () => this.startRun(0) }));
    const unlocked = Math.min(LEVELS.length, save.chapter);
    if (unlocked > 1) {
      p.appendChild(this.button(t('continue_game'), { style: 'jade', icon: 'next', cb: () => this.startRun(unlocked - 1) }));
    }
    p.appendChild(this.button(t('share_title'), { style: 'plum', icon: 'share', cb: () => this.openShare() }));
    p.appendChild(this.button(t('settings'), { style: 'stone', icon: 'gear', cb: () => this.openSettings() }));
    p.appendChild(mk('div', 'menu-credits', t('credits')));
    m.appendChild(p);
    this.root.appendChild(m);
    this.menu = m;
  }

  /** Wordmark + the two menu stats; safe to call again after a resize. */
  updateMenuBest() {
    if (!this.menuBest) return;
    const save = Save.load();
    const unlocked = Math.min(LEVELS.length, save.chapter);
    this.menuBest.innerHTML = `<em>${t('best_score')}</em><b>${save.best}</b>`;
    this.menuChapter.innerHTML = `<em>${t('chapter_label')}</em><b>${unlocked} · ${t(`chapter_${unlocked}`)}</b>`;
    const w = Math.round(this.menuLogo.clientWidth || 520);
    const h = Math.round(w * 0.52);
    this.menuLogo.src = logoDataURL(w, h, t('game_title'), t('tagline'));
    this.menuLogo.style.height = h + 'px';
  }

  startRun(chapterIndex) {
    SDK.track('game_start', { chapter: chapterIndex + 1 });
    this._reviveUsed = false;
    this.hideAll();
    this.setPhase('playing');
    Audio.unlock();
    this.e.guide.disarm();
    this.e.start(seedNow(), chapterStart(chapterIndex));
    if (chapterIndex >= 3) Audio.playBgm('bgmGame');
    this.syncHud();
  }

  /** Idle scene behind the menus: the world keeps breathing, input stays off. */
  startAttract() {
    this.e.start(seedNow(), 0);
    this.e.guide.active = false;
    this.e.guide.fade = 0;
    Audio.playBgm('bgmMenu');
  }

  /* ====================================================================== HUD */
  buildHud() {
    const hud = mk('div', 'hud');
    const row = mk('div', 'hud-row');
    const items = [
      ['chapter', 'flag', t('hud_chapter')],
      ['cross', 'bridge', t('crossing_label')],
      ['score', 'star', t('score')],
      ['stars', 'star', t('stars_label')],
      ['best', 'trophy', t('hud_best')],
      ['combo', 'flame', t('combo')],
    ];
    this.hudItems = {};
    for (const [id, icon, label] of items) {
      const chip = mk('div', `hud-item${id === 'combo' ? ' hud-combo' : ''}`);
      const txt = mk('div', 'hud-txt');
      txt.innerHTML = `<em>${label}</em><b>0</b>`;
      chip.append(texImg(`ico-${icon}`, iconSkin(icon), 34), txt);
      skin(chip, `plate:chip:${id}`, plateSkin(id === 'score' ? 3 : 0, 16));
      row.appendChild(chip);
      this.hudItems[id] = chip;
    }
    const btns = mk('div', 'hud-btns');
    const pause = mk('button', 'hud-icon');
    pause.setAttribute('aria-label', t('pause'));
    pause.appendChild(texImg('ico-pause-f', iconSkin('pause', { flat: true, ink: '#fff3d0' }), 34));
    skin(pause, 'plate:hudicon', plateSkin(2, 18));
    pause.addEventListener('click', (ev) => { ev.stopPropagation(); this.tap(() => this.togglePause()); });
    btns.appendChild(pause);
    row.appendChild(btns);
    hud.appendChild(row);

    const meter = mk('div', 'hud-meter');
    this.meterFill = mk('div', 'meter-fill');
    meter.appendChild(this.meterFill);
    skin(meter, 'track:meter', trackSkin());
    skin(this.meterFill, 'fill:meter', fillSkin(false));
    hud.appendChild(meter);

    this.root.appendChild(hud);
    this.hud = hud;
  }

  /** Called every frame from the main loop; writes only what changed. */
  syncHud() {
    if (!this.hud || !this.e) return;
    const h = this.e.hud();
    const c = this._hudCache;
    const put = (key, value, node) => {
      if (c[key] === value) return;
      c[key] = value;
      node.querySelector('b').textContent = value;
    };
    put('chapter', h.chapter, this.hudItems.chapter);
    put('cross', `${h.crossed}/${h.total}`, this.hudItems.cross);
    put('score', h.score, this.hudItems.score);
    put('stars', h.stars, this.hudItems.stars);
    put('best', h.best, this.hudItems.best);
    put('combo', `x${h.combo}`, this.hudItems.combo);
    const litCombo = h.combo > 1;
    this.hudItems.combo.classList.toggle('lit', litCombo);
    if (litCombo) refresh(this.hudItems.combo);   // display:none at build time: paint on first use
    this.hudItems.score.classList.toggle('lit', h.best > 0 && h.score >= h.best);
    const pct = Math.min(100, Math.round((h.crossed / TOTAL_CROSSINGS) * 100));
    if (c.pct !== pct) {
      c.pct = pct;
      this.meterFill.style.width = pct + '%';
    }
  }

  /* ==================================================================== pause */
  buildPause() {
    const p = this.panel('panel-modal pause-panel', 0);
    p.appendChild(mk('h2', '', t('pause')));
    p.appendChild(this.button(t('resume'), { style: 'gold', icon: 'play', cb: () => this.resume() }));
    p.appendChild(this.button(t('restart'), { style: 'jade', icon: 'replay', cb: () => this.retryChapter() }));
    p.appendChild(this.button(t('share_title'), { style: 'plum', icon: 'share', cb: () => this.openShare() }));
    p.appendChild(this.button(t('main_menu'), { style: 'stone', icon: 'home', cb: () => this.toMenu() }));
    p.appendChild(mk('div', 'ad-slot'));
    this.root.appendChild(p);
    this.pausePanel = p;
  }

  togglePause() {
    if (this.phase !== 'playing') return;
    this.setPhase('paused');
    this.e.setPaused(true);
    this.show(this.pausePanel);
    Ads.showBanner('bannerPause', this.pausePanel.querySelector('.ad-slot'));
    SDK.track('game_pause', { crossed: this.e.world.crossed });
  }

  resume() {
    this.hide(this.pausePanel);
    this.hide(this.settings);
    this.hide(this.share);
    if (this.phase === 'paused') {
      this.setPhase('playing');
      this.e.setPaused(false);
    }
  }

  retryChapter() {
    const chapter = chapterForCrossing(this.e.world.crossed);
    this.startRun(chapter);
  }

  /* ================================================================ chapter */
  buildChapter() {
    const p = this.panel('panel-modal chapter-panel', 1);
    p.appendChild(mk('div', 'chapter-tag', t('chapter_clear')));
    this.chapterName = mk('h2', 'chapter-name', '');
    this.chapterStats = mk('div', 'chapter-stats');
    p.append(this.chapterName, this.chapterStats);
    p.appendChild(this.button(t('next_chapter'), { style: 'gold', icon: 'next', cb: () => this.nextChapter() }));
    p.appendChild(this.button(t('share_title'), { style: 'plum', icon: 'share', cb: () => this.openShare() }));
    p.appendChild(this.button(t('main_menu'), { style: 'stone', icon: 'home', cb: () => this.toMenu() }));
    this.root.appendChild(p);
    this.chapterPanel = p;
  }

  showChapter(payload) {
    const next = payload.next || LEVELS[LEVELS.length - 1];
    this.chapterName.textContent = `${next.id} · ${t(`chapter_${next.id}`)}`;
    this.chapterStats.innerHTML = `
      <div><em>${t('final_score')}</em><b>${payload.score}</b></div>
      <div><em>${t('stars_label')}</em><b>${payload.stars}</b></div>
      <div><em>${t('crossing_label')}</em><b>${payload.crossed + 1}/${TOTAL_CROSSINGS}</b></div>`;
    this.setPhase('chapter');
    this.show(this.chapterPanel);
    Audio.play('page');
  }

  nextChapter() {
    Ads.onChapterComplete();
    this.hideAll();
    this.setPhase('playing');
    this.e.resumeAfterChapter();
  }

  /* ================================================================ results */
  buildResults() {
    const p = this.panel('panel-modal results-panel', 3);
    this.resultTitle = mk('h2', '', t('game_over'));
    this.resultRows = mk('div', 'result-rows');
    this.newBest = mk('div', 'new-best', t('new_best'));
    this.reviveRow = mk('div', 'revive-row');
    this.reviveRow.appendChild(mk('div', 'revive-q', t('ad_reward_title')));
    const actions = mk('div', 'revive-actions');
    actions.append(
      this.button(t('ad_reward_yes'), { style: 'gold', icon: 'replay', cb: () => this.revive() }),
    );
    this.reviveRow.appendChild(actions);
    this.resultsActions = mk('div', 'results-actions');
    p.append(this.resultTitle, this.resultRows, this.newBest, this.reviveRow, this.resultsActions);
    this.root.appendChild(p);
    this.results = p;
  }

  showResults(payload, kind) {
    this.setPhase(kind);
    this.resultTitle.textContent = kind === 'victory' ? t('victory') : t('game_over');
    const sub = kind === 'victory'
      ? t('tagline')
      : `${t('you_fell')} · ${t('reached_chapter')} ${t(`chapter_${payload.chapter}`)}`;
    this.resultRows.innerHTML = `
      <div class="result-sub">${sub}</div>
      <div class="result-row"><em>${t('final_score')}</em><b>${payload.score}</b></div>
      <div class="result-row"><em>${t('best_score')}</em><b>${Math.max(Save.load().best, payload.score)}</b></div>
      <div class="result-row"><em>${t('crossing_label')}</em><b>${payload.crossed}/${TOTAL_CROSSINGS}</b></div>
      <div class="result-row"><em>${t('stars_label')}</em><b>${payload.stars}</b></div>`;
    this.newBest.style.display = payload.best ? 'block' : 'none';
    this.resultsActions.innerHTML = '';
    this.resultsActions.append(
      this.button(t('play_again'), { style: 'gold', icon: 'replay', cb: () => this.startRun(0) }),
      this.button(t('share_title'), { style: 'plum', icon: 'share', cb: () => this.openShare() }),
      this.button(t('main_menu'), { style: 'stone', icon: 'home', cb: () => this.toMenu() }),
    );
    this.reviveRow.style.display = kind === 'gameover' && !this._reviveUsed ? 'flex' : 'none';
    if (kind === 'victory') this._reviveUsed = true;
    this.show(this.results);
    requestAnimationFrame(() => this.refreshSkins());
    if (kind === 'gameover') Ads.showInterstitial('gameOver');
  }

  async revive() {
    const ok = await Ads.showRewarded('revive');
    if (!ok) { this.toast(t('ad_reward_no')); return; }
    this._reviveUsed = true;
    this.reviveRow.style.display = 'none';
    this.hideAll();
    this.setPhase('playing');
    this.e.continueRun();
    SDK.track('revive', { crossed: this.e.world.crossed });
  }

  /* ================================================================ settings */
  buildSettings() {
    const p = this.panel('panel-modal settings-panel', 2);
    p.appendChild(mk('h2', '', t('settings_title')));
    const save = Save.load();
    p.appendChild(this.toggleRow(t('music'), save.musicOn, 'music', (on) => {
      Audio.setMusicOn(on);
      const d = Save.load(); d.musicOn = on; Save.persist();
      if (on) Audio.playBgm(this.phase === 'playing' ? 'bgmGame' : 'bgmMenu');
    }));
    p.appendChild(this.toggleRow(t('sound'), save.sfxOn, 'sound', (on) => {
      Audio.setSfxOn(on);
      const d = Save.load(); d.sfxOn = on; Save.persist();
    }));
    p.appendChild(this.button(t('tutorial_title'), { style: 'gold', icon: 'hand', cb: () => this.replayTutorial() }));
    p.appendChild(this.button(t('fullscreen'), { style: 'stone', icon: 'expand', cb: () => this.toggleFullscreen() }));
    p.appendChild(this.button(t('back'), { style: 'jade', icon: 'close', cb: () => this.closeModal() }));
    this.root.appendChild(p);
    this.settings = p;
  }

  openSettings() {
    this.dimBaseModal();
    this.show(this.settings);
    SDK.track('settings_open');
  }

  /** The plaque the current phase owns, if any. */
  phasePanel() {
    if (this.phase === 'paused') return this.pausePanel;
    if (this.phase === 'chapter') return this.chapterPanel;
    if (this.phase === 'gameover' || this.phase === 'victory') return this.results;
    return null;
  }

  /** Settings and share are overlays: park the plaque underneath so two
      carved panels never stack half-over each other on screen. */
  dimBaseModal() {
    const base = this.phasePanel();
    if (base) this.hide(base);
  }

  /** Leave settings / share and hand control back to whatever was open. */
  closeModal() {
    this.hide(this.settings);
    this.hide(this.share);
    const base = this.phasePanel();
    if (base) this.show(base);
  }

  toggleRow(label, initial, icon, set) {
    const row = mk('div', 'toggle-row');
    skin(row, `plate:toggle:${icon}`, plateSkin(0, 16));
    const name = mk('div', 'toggle-name');
    name.append(texImg(`ico-${icon}`, iconSkin(icon), 34), mk('span', '', label));
    const tg = mk('button', 'toggle' + (initial ? ' on' : ''));
    tg.append(mk('i', ''), mk('em', '', initial ? t('on') : t('off')));
    skin(tg, 'plate:knob', plateSkin(1, 24));
    tg.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const on = !tg.classList.contains('on');
      tg.classList.toggle('on', on);
      tg.querySelector('em').textContent = on ? t('on') : t('off');
      this.tap(() => set(on));
    });
    row.append(name, tg);
    return row;
  }

  replayTutorial() {
    this.hideAll();
    this.hide(this.settings);
    this.setPhase('playing');
    this.e.start(seedNow(), 0);
    this.e.guide.arm();
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  /* ==================================================================== share */
  buildShare() {
    const p = this.panel('panel-modal share-panel', 0);
    p.appendChild(mk('h2', '', t('share_title')));
    const nick = mk('input', 'nick-input');
    nick.type = 'text';
    nick.maxLength = 16;
    nick.placeholder = t('share_nickname');
    nick.value = this._nick;
    nick.addEventListener('input', () => {
      this._nick = nick.value;
      const d = Save.load();
      d.nickname = nick.value.trim();
      Save.persist();
    });
    nick.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    p.appendChild(nick);

    const grid = mk('div', 'share-grid');
    for (const plat of PLATFORMS) {
      const b = mk('button', 'plat-btn');
      b.title = plat.name;
      b.setAttribute('aria-label', plat.name);
      b.append(texImg(`plat-${plat.id}`, platformSkin(plat.id), 72), mk('span', 'plat-name', plat.name));
      skin(b, `plate:plat:${plat.id}`, plateSkin(0, 20));
      b.addEventListener('click', (ev) => { ev.stopPropagation(); this.tap(() => this.doShare(plat.id)); });
      grid.appendChild(b);
    }
    p.appendChild(grid);
    p.appendChild(this.button(t('share_copy'), {
      style: 'jade', icon: 'link', cb: async () => { await Share.copyLink(); this.toast(t('share_copied')); },
    }));
    p.appendChild(this.button(t('back'), { style: 'stone', icon: 'close', cb: () => this.closeModal() }));
    p.appendChild(mk('div', 'share-url', SITE_URL + GAME_URL_PATH));
    this.root.appendChild(p);
    this.share = p;
  }

  openShare() {
    if (this.phase === 'playing') this.togglePause();
    this.dimBaseModal();
    this.show(this.share);
    SDK.track('share_panel');
  }

  async doShare(platform) {
    const h = this.e ? this.e.hud() : { score: 0, crossed: Save.load().bestCrossed };
    const score = Math.max(h.score, Save.load().best);
    const snapshot = this.e ? this.e.getSnapshot(900, 1600) : null;
    const r = await Share.share({ platform, snapshot, score, crossed: h.crossed, nickname: this._nick });
    if (r.ok && r.mode === 'card') this.toast(t('share_card_hint', { platform: platform.toUpperCase() }));
    else if (r.ok && r.mode === 'native') this.hideAll();
    else if (r.ok) this.toast(t('share_copied'));
    SDK.track('share_result', { platform, mode: r.mode });
  }

  /* ================================================================== ribbon */
  buildRibbon() {
    const r = mk('div', 'ribbon');
    r.append(texImg('ico-flame', iconSkin('flame'), 44), mk('span', 'ribbon-txt', ''));
    this.root.appendChild(r);
    this.ribbon = r;
    skin(r, 'plate:ribbon', plateSkin(3, 26));
  }

  showRibbon(text, ms = 2200) {
    this.ribbon.querySelector('.ribbon-txt').textContent = text;
    this.ribbon.classList.add('show');
    clearTimeout(this._ribbonT);
    this._ribbonT = setTimeout(() => this.ribbon.classList.remove('show'), ms);
  }

  /* =================================================================== misc */
  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => this.toastEl.classList.remove('show'), 2400);
  }

  setPhase(p) {
    this.phase = p;
    this.root.dataset.phase = p;
    const live = p === 'playing' || p === 'paused';
    this.hud?.classList.toggle('live', live);
    if (!live) this.guideSkip?.classList.remove('visible');
  }

  /** Only the play field accepts one-touch input. */
  canInput() { return this.phase === 'playing'; }

  /**
   * A panel's height is driven by its text, which is only known once the
   * locale strings are in place, so the skins are re-measured on the way in.
   */
  show(el) {
    if (!el) return;
    el.scrollTop = 0;
    el.classList.add('visible');
    refresh(el);
  }
  hide(el) { el?.classList.remove('visible'); }

  hideAll() {
    for (const el of [this.menu, this.pausePanel, this.chapterPanel, this.results, this.settings, this.share]) this.hide(el);
    this.guideSkip.classList.remove('visible');
  }

  toMenu() {
    this.hideAll();
    this.setPhase('menu');
    this.show(this.menu);
    this.startAttract();
    this.updateMenuBest();
    SDK.track('menu_open');
  }

  /* ================================================================= events */
  onEvent(name, payload) {
    switch (name) {
      case 'guide':
        this.guideSkip.classList.toggle('visible', !!payload.active && this.phase === 'playing');
        this.guideStep.textContent = payload.active ? `${payload.index + 1}/${payload.total}` : '';
        break;
      case 'score':
        this.syncHud();
        break;
      case 'bossWarn':
        this.showRibbon(`${t('boss_warn')} · ${payload.kind === 'fireball' ? t('boss_oni') : t('boss_gorilla')}`);
        break;
      case 'bossDown':
        this.showRibbon(t('boss_down'), 1800);
        break;
      case 'chapterClear':
        this.showChapter(payload);
        break;
      case 'gameover':
        this.showResults(payload, 'gameover');
        break;
      case 'victory':
        this.showResults(payload, 'victory');
        break;
    }
  }

  /* ================================================================== layout */
  onResize() {
    this.updateMenuBest();
    if (this.splash) this.splash.style.backgroundImage = bgStyle('keyart', D.width / D.height);
    if (this.menu) this.menu.style.backgroundImage = bgStyle('bg-jungle', D.width / D.height);
    this.refreshSkins();
  }
}

/* ------------------------------------------------------------------- helpers */

/** Cover-fit painted backdrop for a full screen (only once the master is in). */
function bgStyle(key, aspect) {
  const image = Assets.get(key);
  if (!image) return 'none';
  const w = 1080;
  const h = Math.round(w / (aspect > 1 ? aspect : 0.6));
  const url = texture(`bg:${key}:${h}`, w, h, (g) => {
    const s = Math.max(w / image.naturalWidth, h / image.naturalHeight);
    const dw = image.naturalWidth * s, dh = image.naturalHeight * s;
    g.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const veil = g.createLinearGradient(0, 0, 0, h);
    veil.addColorStop(0, 'rgba(10,18,12,0.30)');
    veil.addColorStop(0.5, 'rgba(8,14,10,0.10)');
    veil.addColorStop(1, 'rgba(6,12,8,0.66)');
    g.fillStyle = veil;
    g.fillRect(0, 0, w, h);
  });
  return `url(${url})`;
}

export default UI;

/** Singleton used by src/main.js and the QA hooks. */
export const ui = new UI();
