/**
 * Advertisement preset configuration.
 * src/core/ads.js reads this file and already wires frequency capping,
 * rewarded flow and SDK analytics, so plugging a real network in later is a
 * matter of filling `account` and replacing the three TODO hooks.
 */
export const ADS_CONFIG = {
  enabled: true,               // master switch
  debug: false,                // log ad decisions to the console
  account: {
    network: 'placeholder',    // 'admob' | 'gamedistribution' | 'applovin' | 'placeholder'
    gameId: 'YOUR_GAME_ID',
    userId: 'YOUR_USER_ID',
    RewardedAdUnit: 'YOUR_REWARDED_UNIT',
    InterstitialAdUnit: 'YOUR_INTERSTITIAL_UNIT',
    BannerAdUnit: 'YOUR_BANNER_UNIT',
  },
  channels: {
    interstitial: true,
    rewarded: true,
    banner: false,             // portrait layout keeps the banner off by default
  },
  slots: {
    splash:      { id: 'ad_sm_splash',      type: 'interstitial', enabled: true },
    chapterDone: { id: 'ad_sm_chapter_done', type: 'interstitial', enabled: true },
    gameOver:    { id: 'ad_sm_game_over',   type: 'interstitial', enabled: false },
    revive:      { id: 'ad_sm_revive',      type: 'rewarded',     enabled: true },
    skipGrow:    { id: 'ad_sm_skip_grow',   type: 'rewarded',     enabled: true },
    bannerPause: { id: 'ad_sm_banner_pause', type: 'banner',      enabled: true },
  },
  frequency: {
    interstitialEveryNChapters: 2,   // one break every N chapter clears
    minInterval: 75,                 // seconds between interstitials
    rewardedCooldown: 45,
    maxPerSession: 8,
  },
};

export default ADS_CONFIG;
