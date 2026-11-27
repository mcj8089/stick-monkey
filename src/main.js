/**
 * Stick Monkey — entry point.
 *
 * Boot order: domain lock -> i18n metadata -> SDK session -> DOM interface ->
 * branded splash (site url, health advice, painted progress bar) -> audio
 * decode -> attract scene behind the menu. Then one rAF loop drives the
 * crossing simulation, the painted world and the HUD, with pointer + keyboard
 * input kept identical on desktop and mobile.
 */
import { GAME_CONFIG } from '../config/game.config.js';
import DOMAINS_CONFIG from '../config/domains.config.js';
import ADS_CONFIG from '../config/ads.config.js';
import { enforceDomainLock, inspect as domainState } from './core/domain-lock.js';
import { I18N } from './core/i18n.js';
import { SDK } from './sdk/sdk.js';
import { Audio } from './core/audio.js';
import { Assets, AUDIO, assetUrl } from './core/assets.js';
import { Save } from './core/save.js';
import { Ads } from './core/ads.js';
import { Share } from './core/share.js';
import { Engine } from './game/engine.js';
import { ui } from './ui/ui.js';

/* 1) domain lock: an unauthorised host never boots the game */
enforceDomainLock();

/* 2) language + page metadata, then the analytics session */
I18N.applyToDom();
Save.load();
SDK.init({ appId: 'stick-monkey', version: '1.0.0' });

const canvas = document.getElementById('game');
const engine = new Engine(canvas);
ui.attach(engine);
ui.build();

/* ------------------------------------------------------------------- layout */
function fitCanvas() {
  engine.resize();
  if (typeof ui.onResize === 'function') ui.onResize();
}
window.addEventListener('resize', fitCanvas);
window.addEventListener('orientationchange', () => setTimeout(fitCanvas, 120));
document.addEventListener('contextmenu', (e) => e.preventDefault());

/* -------------------------------------------------------------------- input */
let pointerHeld = false;

function press() {
  if (!ui.canInput() || pointerHeld) return;
  pointerHeld = true;
  Audio.unlock();
  engine.press();
}

function release() {
  if (!pointerHeld) return;
  pointerHeld = false;
  engine.release();
}

const stage = document.getElementById('stage');
stage.addEventListener('pointerdown', (e) => {
  if (e.button && e.button !== 0) return;
  press();
});
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);

const HELD_KEYS = new Set(['Space', 'ArrowUp', 'KeyW', 'Enter']);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { ui.togglePause(); return; }
  if (e.code === 'KeyM') { Audio.setMusicOn(!Audio.musicOn); return; }
  if (!HELD_KEYS.has(e.code)) return;
  e.preventDefault();
  if (e.repeat) return;
  press();
});
window.addEventListener('keyup', (e) => {
  if (HELD_KEYS.has(e.code)) release();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && ui.phase === 'playing') ui.togglePause();
});

/* ---------------------------------------------------------------- main loop */
const samples = [];
let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  engine.step(dt);
  engine.draw();
  ui.syncHud();
  watchPerformance(dt);
  requestAnimationFrame(frame);
}

/** Mobile degradation: a sustained frame-budget miss drops detail + DPR. */
function watchPerformance(dt) {
  if (engine.quality === 'low') return;
  samples.push(dt);
  if (samples.length < 90) return;
  const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
  samples.length = 0;
  if (avg > 1 / GAME_CONFIG.render.fpsFloor) {
    engine.setQuality('low');
    SDK.setQuality('low');
  }
}

/* --------------------------------------------------------------------- boot */
async function boot() {
  const audioTotal = Object.keys(AUDIO).length;
  const total = Assets.total + audioTotal;
  let artDone = 0;
  let audioDone = 0;
  const report = (stage) => ui.splashProgress(artDone + audioDone, total, stage);

  report('loading_art');
  await Assets.load((done) => { artDone = done; report('loading_art'); });
  report('loading_audio');
  await Audio.init(mapAudioUrls(), (done) => { audioDone = done; report('loading_audio'); });

  Audio.setMusicOn(Save.data.musicOn);
  Audio.setSfxOn(Save.data.sfxOn);

  ui.applyBackgrounds();
  // stage 3: the bar is full, the branded splash now waits for the first tap
  await ui.splashReady();

  ui.toMenu();
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  SDK.track('boot_done', { assets: Assets.done, audio: Audio.buffers.size });
}

function mapAudioUrls() {
  const out = {};
  for (const [id, path] of Object.entries(AUDIO)) out[id] = assetUrl(path);
  return out;
}

boot().catch((err) => {
  console.error('[boot]', err);
  const el = document.getElementById('ui');
  if (el && !el.querySelector('.boot-error')) {
    const box = document.createElement('div');
    box.className = 'boot-error';
    box.textContent = `Failed to start: ${err && err.message}`;
    el.appendChild(box);
  }
});

/* QA hooks: automated playtests and the screenshot / GIF capture tooling */
window.__SM = {
  engine, ui, Audio, Assets, Save, SDK, GAME_CONFIG,
  config: { game: GAME_CONFIG, domains: DOMAINS_CONFIG, ads: ADS_CONFIG },
  domains: domainState(),
  services: { I18N, Ads, Share },
};
