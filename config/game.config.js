/**
 * Game configuration — design space, physics, camera, world themes, rules.
 * Everything tunable about feel lives here; level layout lives in levels.js.
 */
export const GAME_CONFIG = {
  /* ---------- virtual design space (portrait, like the reference game) ---- */
  design: { width: 1080, height: 1920 },

  /* ---------- world / physics ---------- */
  world: {
    groundY: 1180,            // y of a pillar's walkable top surface
    pillarBottom: 2200,       // pillars are drawn down past the screen edge
    heroAnchorX: 300,         // camera keeps the monkey around here while idle
    heroScale: 0.72,          // hero sprite (340px master) -> in-world height
    pillarWidth: 200,         // nominal walkable pillar width in world units
    pillarCapHeight: 0.16,    // fraction of the pillar image used as the top cap
    abyssY: 2100,             // below this the monkey is gone for good
  },

  physics: {
    /* staff growth */
    staffBaseLength: 96,      // length already lying on the pillar
    staffSegment: 26,         // one carved ring segment = one growth tick
    growSpeed: 430,           // world units / second while held
    growMax: 1120,            // hard cap so a stuck finger cannot win
    /* staff toppling */
    fallDuration: 0.42,       // seconds from vertical to flat
    fallBounce: 0.16,         // overshoot easing on landing
    /* monkey */
    walkSpeed: 330,           // world units / second
    walkBob: 9,
    turnEase: 0.12,
    /* falling monkey */
    fallGravity: 2400,
    fallLaunchVy: -260,
    fallLaunchVx: 90,
    fallSpin: 3.6,            // rad / s while tumbling
    /* camera */
    cameraEase: 5.2,          // lerp rate toward target
    slideEase: 3.4,           // slower slide while the world scrolls
    shakeDecay: 6.5,
  },

  /* ---------- scoring rules ---------- */
  rules: {
    crossScore: 1,
    perfectScore: 2,
    starScore: 1,
    perfectWindow: 0.22,      // |tip - centre| / width under this = PERFECT
    comboStep: 1,             // every PERFECT raises the multiplier
    comboMax: 5,
    bossDamagePerCross: 1,
    bossGuardFraction: 0.22,   // share of the pillar width the boss defends
    bossPatrolFraction: 0.1,   // how far off centre he paces (leaves a safe strip)
    failDelay: 1.15,          // seconds of fall animation before game over
    guideAfterIdle: 2.6,      // show the hint if the player does nothing
  },

  /* ---------- themes (art + weather + audio colour) ---------- */
  themes: {
    jungle:  { bg: 'bg-jungle',  pillar: 'pillar-jungle',  weather: 'leaf',  tint: '#1d5a2a', accent: '#7bd94f', fog: 'rgba(180,255,190,0.10)' },
    ice:     { bg: 'bg-ice',     pillar: 'pillar-ice',     weather: 'snow',  tint: '#1b4a72', accent: '#8fe4ff', fog: 'rgba(190,230,255,0.12)' },
    canyon:  { bg: 'bg-canyon',  pillar: 'pillar-canyon',  weather: 'dust',  tint: '#7a3a17', accent: '#ffb85c', fog: 'rgba(255,210,160,0.10)' },
    volcano: { bg: 'bg-volcano', pillar: 'pillar-volcano', weather: 'ember', tint: '#3a1112', accent: '#ff7a3c', fog: 'rgba(255,120,60,0.10)' },
    dune:    { bg: 'bg-dune',    pillar: 'pillar-temple',  weather: 'sand',  tint: '#8a5a12', accent: '#ffd97a', fog: 'rgba(255,220,150,0.10)' },
    autumn:  { bg: 'bg-autumn',  pillar: 'pillar-autumn',  weather: 'leaf',  tint: '#6b2410', accent: '#ff9d4d', fog: 'rgba(255,170,120,0.10)' },
  },

  /* ---------- rendering / performance ---------- */
  render: {
    maxDpr: 2,
    lowDpr: 1.25,             // dropped to when the frame budget is blown
    fpsFloor: 52,
    weatherMax: { high: 90, low: 34 },
    bgParallax: 0.12,
    cloudParallax: 0.28,
  },

  /* ---------- audio buses ---------- */
  audio: { musicVolume: 0.55, sfxVolume: 0.9 },
};

export default GAME_CONFIG;
