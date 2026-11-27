/**
 * Ads bridge — reads config/ads.config.js and exposes showInterstitial /
 * showRewarded / showBanner with channel switches and frequency caps already
 * wired. With the placeholder network every call no-ops but still fires SDK
 * analytics, so a real SDK drops in without touching game code.
 */
import ADS_CONFIG from '../../config/ads.config.js';
import { SDK } from '../sdk/sdk.js';

const state = { lastInterstitial: 0, lastRewarded: 0, chapters: 0, session: 0 };

function log(...args) { if (ADS_CONFIG.debug) console.log('[ads]', ...args); }

function channelOpen(type) {
  const ch = ADS_CONFIG.channels || {};
  if (type === 'interstitial') return ch.interstitial !== false;
  if (type === 'rewarded') return ch.rewarded !== false;
  return ch.banner === true;
}

export const Ads = {
  config: ADS_CONFIG,
  enabled() { return ADS_CONFIG.enabled; },

  /** Called after a chapter is cleared — decides whether to break the flow. */
  onChapterComplete() {
    state.chapters++;
    const f = ADS_CONFIG.frequency;
    if (state.chapters % f.interstitialEveryNChapters === 0) this.showInterstitial('chapterDone');
  },

  showInterstitial(slotId) {
    const slot = ADS_CONFIG.slots[slotId];
    if (!slot || !slot.enabled || !channelOpen('interstitial')) return false;
    const now = Date.now();
    const f = ADS_CONFIG.frequency;
    if (state.session >= f.maxPerSession) { log('session cap reached'); return false; }
    if (now - state.lastInterstitial < f.minInterval * 1000) { log('skipped (frequency cap)', slotId); return false; }
    state.lastInterstitial = now;
    state.session++;
    SDK.track('ad_request', { slot: slotId, type: 'interstitial' });
    // TODO(ad-network): window.gdsdk && window.gdsdk.showAd(ADS_CONFIG.account.InterstitialAdUnit)
    log('interstitial (placeholder)', slotId);
    SDK.track('ad_complete', { slot: slotId, type: 'interstitial', result: 'done' });
    return true;
  },

  /** Rewarded slot — resolves true when the player earned the reward. */
  showRewarded(slotId) {
    return new Promise((resolve) => {
      const slot = ADS_CONFIG.slots[slotId];
      if (!slot || !slot.enabled || !channelOpen('rewarded')) { resolve(false); return; }
      const now = Date.now();
      if (now - state.lastRewarded < ADS_CONFIG.frequency.rewardedCooldown * 1000) { resolve(false); return; }
      state.lastRewarded = now;
      SDK.track('ad_request', { slot: slotId, type: 'rewarded' });
      // TODO(ad-network): show the rewarded video, resolve(true) on completion.
      log('rewarded (placeholder)', slotId);
      SDK.track('ad_complete', { slot: slotId, type: 'rewarded', result: 'done' });
      resolve(true);
    });
  },

  showBanner(slotId, container) {
    const slot = ADS_CONFIG.slots[slotId];
    if (!slot || !slot.enabled || !channelOpen('banner') || !container) return;
    // TODO(ad-network): mount the real banner element here.
    log('banner mounted (placeholder)', slotId);
  },
};

export default Ads;
