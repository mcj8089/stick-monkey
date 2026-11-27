/**
 * Audio engine — decodes the AI-synthesised WAVs from tools/gen_audio.py and
 * plays them through two buses (music / sfx). The staff-growth creak is a
 * looping source whose playback rate rides with the stick length, exactly the
 * way the reference game pitches its "stretch" sound.
 */
import { AUDIO, assetUrl } from './assets.js';
import { GAME_CONFIG } from '../../config/game.config.js';

const LOOPED = new Set(['bgmMenu', 'bgmGame', 'bgmBoss', 'grow']);

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.musicOn = true;
    this.sfxOn = true;
    this.currentBgm = null;
    this._failed = false;
  }

  async init(urlMap, onItem) {
    if (this.ctx || this._failed) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this._failed = true; return; }
    try { this.ctx = new AC(); } catch (e) { this._failed = true; return; }

    this._master = this.ctx.createGain();
    this._master.gain.value = 1;
    this._master.connect(this.ctx.destination);
    this._music = this.ctx.createGain();
    this._sfx = this.ctx.createGain();
    this._music.gain.value = GAME_CONFIG.audio.musicVolume;
    this._sfx.gain.value = GAME_CONFIG.audio.sfxVolume;
    this._music.connect(this._master);
    this._sfx.connect(this._master);

    const entries = Object.entries(urlMap || AUDIO);
    let done = 0;
    await Promise.all(entries.map(async ([id, src]) => {
      try {
        const resp = await fetch(assetUrl(src));
        if (!resp.ok) throw new Error('http ' + resp.status);
        const buf = await this.ctx.decodeAudioData(await resp.arrayBuffer());
        this.buffers.set(id, buf);
      } catch (e) {
        console.warn('[audio] missing:', id, e.message);
      } finally {
        done++;
        if (onItem) onItem(done, entries.length);
      }
    }));
  }

  unlock() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMusicOn(on) {
    this.musicOn = on;
    if (this._music) this._music.gain.value = on ? GAME_CONFIG.audio.musicVolume : 0;
    if (!on) this.stopBgm();
    else if (this.currentBgm) { const id = this.currentBgm; this.currentBgm = null; this.playBgm(id); }
  }

  setSfxOn(on) {
    this.sfxOn = on;
    if (this._sfx) this._sfx.gain.value = on ? GAME_CONFIG.audio.sfxVolume : 0;
    if (!on) this.stopLoop('grow');
  }

  playBgm(id) {
    if (!this.ctx || !this.musicOn) { this.currentBgm = id; return; }
    if (this.currentBgm === id) return;
    this.stopBgm();
    this.currentBgm = id;
    const buf = this.buffers.get(id);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(g).connect(this._music);
    src.start();
    g.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 1.1);
    this._bgm = { src, g, id };
  }

  stopBgm() {
    if (!this._bgm) return;
    const { src, g } = this._bgm;
    this._bgm = null;
    try {
      const now = this.ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0, now + 0.35);
      src.stop(now + 0.4);
    } catch (e) { /* already gone */ }
  }

  play(id, { rate = 1, volume = 1, loop = false } = {}) {
    if (!this.ctx || !this.sfxOn) return null;
    const buf = this.buffers.get(id);
    if (!buf) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.loop = loop || LOOPED.has(id);
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g).connect(this._sfx);
    src.start();
    return { src, g };
  }

  startLoop(id, opts = {}) {
    this.stopLoop(id);
    this._loops = this._loops || {};
    this._loops[id] = this.play(id, { ...opts, loop: true });
  }

  setLoopRate(id, rate) {
    const l = this._loops && this._loops[id];
    if (l && l.src) l.src.playbackRate.value = rate;
  }

  stopLoop(id) {
    const l = this._loops && this._loops[id];
    if (l) {
      try { l.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); l.src.stop(this.ctx.currentTime + 0.2); } catch (e) { /* noop */ }
      delete this._loops[id];
    }
  }

  /** Short pitch-shifted repeat, used for combo / star pickups. */
  chirp(id, step = 0, volume = 1) {
    this.play(id, { rate: 1 + step * 0.06, volume });
  }
}

export const Audio = new AudioEngine();
export default Audio;
