/**
 * Social share.
 *
 *  mobile  → native Web Share API first (one sheet covers every installed app,
 *            with the generated PNG card attached when the UA supports files)
 *  desktop → official web intents for Facebook / X / Reddit / WhatsApp /
 *            Telegram / LinkedIn, opened in a new tab
 *  TikTok / Instagram / YouTube have no web intent: a share card is composed
 *            from the live canvas snapshot + nickname + QR + site url, saved
 *            as a PNG, and the link is copied for pasting
 *
 * Every step is tracked through the SDK for viral-loop analytics.
 */
import { SDK } from '../sdk/sdk.js';
import { t } from './i18n.js';
import { drawQR } from './qr.js';
import { Assets } from './assets.js';

export const SITE_URL = 'https://pipygames.com';
export const GAME_URL_PATH = '/stick-monkey/';

export const PLATFORMS = [
  { id: 'facebook',  name: 'Facebook',  color: '#1877f2' },
  { id: 'x',         name: 'X',         color: '#14171a' },
  { id: 'reddit',    name: 'Reddit',    color: '#ff4500' },
  { id: 'whatsapp',  name: 'WhatsApp',  color: '#25d366' },
  { id: 'telegram',  name: 'Telegram',  color: '#229ed9' },
  { id: 'linkedin',  name: 'LinkedIn',  color: '#0a66c2' },
  { id: 'tiktok',    name: 'TikTok',    color: '#010101' },
  { id: 'youtube',   name: 'YouTube',   color: '#ff0000' },
  { id: 'instagram', name: 'Instagram', color: '#e1306c' },
];

const CARD_ONLY = new Set(['tiktok', 'youtube', 'instagram']);

function shareUrlFor(id, url, text) {
  const u = encodeURIComponent(url);
  const x = encodeURIComponent(text);
  switch (id) {
    case 'facebook':  return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case 'x':         return `https://twitter.com/intent/tweet?url=${u}&text=${x}`;
    case 'reddit':    return `https://www.reddit.com/submit?url=${u}&title=${x}`;
    case 'whatsapp':  return `https://api.whatsapp.com/send?text=${x}%20${u}`;
    case 'telegram':  return `https://t.me/share/url?url=${u}&text=${x}`;
    case 'linkedin':  return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    default: return null;
  }
}

function copyText(nickname, score, crossed) {
  const game = t('game_title');
  const body = t('share_text', { score, count: crossed, game });
  return nickname ? `${body} — @${nickname} ${t('share_invite')}` : body;
}

export const Share = {
  async share({ platform = 'native', snapshot = null, score = 0, crossed = 0, nickname = '' } = {}) {
    const nick = (nickname || '').trim();
    const text = copyText(nick, score, crossed);
    SDK.track('share', { platform, score, crossed, result: 'start' });

    // ---- 1) mobile: hand the whole thing to the OS sheet
    if (navigator.share) {
      try {
        const payload = { title: t('game_title'), text, url: SITE_URL + GAME_URL_PATH };
        const file = await this.cardFile(snapshot, score, nick, platform, crossed);
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          payload.files = [file];
        }
        await navigator.share(payload);
        SDK.track('share', { platform: 'native', score, result: 'ok' });
        return { ok: true, mode: 'native' };
      } catch (e) {
        if (e && e.name === 'AbortError') {
          SDK.track('share', { platform: 'native', result: 'cancel' });
          return { ok: false, mode: 'native', cancel: true };
        }
        SDK.track('share_native_fail', { message: String(e && e.message || e) });
        // fall through to the per-platform flow below
      }
    }

    // ---- 2) card-only networks: save the PNG card + copy the link
    if (CARD_ONLY.has(platform)) {
      const card = this.makeCard(snapshot, score, nick, platform, crossed);
      if (card) {
        await this.saveCard(card, platform);
        await this.copyLink();
      }
      SDK.track('share', { platform, score, result: 'card' });
      return { ok: true, mode: 'card', platform };
    }

    // ---- 3) desktop web intents
    const url = shareUrlFor(platform, SITE_URL + GAME_URL_PATH, text);
    if (url) {
      window.open(url, '_blank', 'noopener,width=700,height=580');
      SDK.track('share', { platform, score, result: 'intent' });
      return { ok: true, mode: 'intent', platform };
    }

    await this.copyLink();
    SDK.track('share', { platform, score, result: 'link' });
    return { ok: true, mode: 'link', platform };
  },

  /** Compose (but do not save) the 720x1280 portrait share card. */
  makeCard(snapshot, score, nickname, platform = '', crossed = 0) {
    const W = 720, H = 1280;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');

    // backdrop: the painted key-art plate, darkened towards the copy block
    const base = Assets.get('cover') || Assets.get('keyart');
    if (base) {
      const s = Math.max(W / base.width, H / base.height);
      const dw = base.width * s, dh = base.height * s;
      g.drawImage(base, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#123a1c'); grad.addColorStop(1, '#08150c');
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
    }
    const veil = g.createLinearGradient(0, 0, 0, H);
    veil.addColorStop(0, 'rgba(8,20,12,0.72)');
    veil.addColorStop(0.42, 'rgba(8,20,12,0.28)');
    veil.addColorStop(1, 'rgba(6,14,9,0.92)');
    g.fillStyle = veil; g.fillRect(0, 0, W, H);

    /* ---- framed gameplay window: 9:16 so a play-field grab needs no crop */
    const sw = 424, sh = 754, sx = (W - sw) / 2, sy = 212;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 26; g.shadowOffsetY = 12;
    g.fillStyle = 'rgba(10,20,12,0.85)';
    roundRect(g, sx - 14, sy - 14, sw + 28, sh + 28, 26); g.fill();
    g.restore();
    g.save();
    roundRect(g, sx, sy, sw, sh, 18); g.clip();
    // with no live frame (share straight from the menu) fall back to the key art
    const shot = snapshot || base;
    if (shot) {
      const s = Math.max(sw / shot.width, sh / shot.height);
      const dw = shot.width * s, dh = shot.height * s;
      g.drawImage(shot, sx + (sw - dw) / 2, sy + (sh - dh) / 2, dw, dh);
    }
    g.restore();
    // bamboo frame
    g.lineWidth = 9;
    g.strokeStyle = '#c98f36';
    roundRect(g, sx - 14, sy - 14, sw + 28, sh + 28, 26); g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,226,150,0.85)';
    roundRect(g, sx - 22, sy - 22, sw + 44, sh + 44, 30); g.stroke();

    // ---- title plate
    g.textAlign = 'center';
    paintedText(g, t('game_title'), W / 2, 132, 76, '#ffe08a', '#4a2607');
    // shrink the tagline until it fits on one line, ellipsis as the last resort
    let tagSize = 28;
    const tag = t('tagline');
    g.font = `700 ${tagSize}px Verdana, "Microsoft YaHei", sans-serif`;
    while (tagSize > 19 && g.measureText(tag).width > W - 56) {
      tagSize -= 1;
      g.font = `700 ${tagSize}px Verdana, "Microsoft YaHei", sans-serif`;
    }
    g.fillStyle = 'rgba(255,240,205,0.92)';
    g.fillText(clip(g, tag, W - 56), W / 2, 184);

    /* ---- footer: QR plate on the left, the copy reads beside it */
    const qrCell = 4;
    const measure = document.createElement('canvas').getContext('2d');
    const qw = drawQR(measure, SITE_URL, 0, 0, qrCell, { quiet: 0 });
    const plate = 168, px = 56, py = 980;
    g.fillStyle = 'rgba(255,250,235,0.96)';
    roundRect(g, px, py, plate, plate, 18); g.fill();
    drawQR(g, SITE_URL, px + (plate - qw) / 2, py + (plate - qw) / 2, qrCell,
      { fg: '#173d1d', bg: 'rgba(0,0,0,0)', quiet: 0 });

    const tx = px + plate + 34;
    g.textAlign = 'left';
    paintedText(g, String(score), tx, 1048, 74, '#ffd45e', '#4a2607');
    g.font = '900 27px Verdana, "Microsoft YaHei", sans-serif';
    g.fillStyle = '#ffe9b8';
    g.fillText(clip(g, `${t('final_score')} ${score} · ${t('crossing_label')} ${crossed}`, W - tx - 40), tx, 1100);
    g.fillStyle = 'rgba(255,236,190,0.82)';
    g.fillText(SITE_URL.replace(/^https?:\/\//, ''), tx, 1140);

    /* ---- invite line spans the card, it is the hook */
    const invite = (nickname ? '@' + nickname + ' ' : '') + t('share_invite');
    g.textAlign = 'center';
    g.font = '700 28px Verdana, "Microsoft YaHei", sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText(clip(g, invite, W - 70), W / 2, 1208);
    if (platform) {
      g.font = '500 23px Verdana, "Microsoft YaHei", sans-serif';
      g.fillStyle = 'rgba(255,236,190,0.9)';
      g.fillText(clip(g, t('share_card_hint', { platform: platform.toUpperCase() }), W - 70), W / 2, H - 34);
    }
    return c;
  },

  async cardFile(snapshot, score, nickname, platform, crossed = 0) {
    try {
      const card = this.makeCard(snapshot, score, nickname, platform, crossed);
      if (!card) return null;
      const blob = await new Promise((res) => card.toBlob((b) => res(b), 'image/png'));
      if (!blob) return null;
      return new File([blob], 'stick-monkey.png', { type: 'image/png' });
    } catch (e) {
      return null;
    }
  },

  async saveCard(canvas, platform) {
    const name = `stick-monkey-${platform || 'share'}.png`;
    try {
      const blob = await new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
      if (blob && navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: 'image/png' })] })) {
        await navigator.share({ files: [new File([blob], name, { type: 'image/png' })], title: t('game_title') });
        return true;
      }
    } catch (e) { /* fall back to a download */ }
    const a = document.createElement('a');
    a.download = name;
    a.href = canvas.toDataURL('image/png');
    a.click();
    SDK.track('share_card_download', { platform });
    return true;
  },

  async copyLink() {
    const url = SITE_URL + GAME_URL_PATH;
    try {
      await navigator.clipboard.writeText(url);
      SDK.track('share_copy_link');
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (err) { /* noop */ }
      ta.remove();
      SDK.track('share_copy_link_fallback');
      return true;
    }
  },
};

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Trim a line to the card width instead of letting it run off the plate. */
function clip(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

function paintedText(g, text, x, y, size, fill, outline) {
  g.font = `900 ${size}px Verdana, "Microsoft YaHei", sans-serif`;
  g.lineJoin = 'round';
  g.miterLimit = 2;
  g.lineWidth = Math.max(6, size * 0.14);
  g.strokeStyle = outline;
  g.strokeText(text, x, y);
  const grad = g.createLinearGradient(0, y - size, 0, y + size * 0.3);
  grad.addColorStop(0, '#fff6d2');
  grad.addColorStop(0.55, fill);
  grad.addColorStop(1, '#c8811f');
  g.fillStyle = grad;
  g.fillText(text, x, y);
}

export default Share;
