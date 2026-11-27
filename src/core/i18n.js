/**
 * i18n — resolves strings from config/locales.js for the configured language.
 * Also writes the document title + Open Graph / Twitter Card meta so the
 * shared link preview matches the shipped language.
 */
import { LOCALES, getLocale } from '../../config/locales.js';

let current = getLocale();

export const I18N = {
  get lang() { return current; },
  set(lang) { if (LOCALES[lang]) current = lang; },

  t(key, params) {
    let s = (LOCALES[current] && LOCALES[current][key]) ?? (LOCALES.en[key] ?? key);
    if (params) for (const k of Object.keys(params)) s = s.split(`{${k}}`).join(params[k]);
    return s;
  },

  /** Keep the page metadata in the same language as the UI (never mixed). */
  applyToDom() {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = current === 'zh' ? 'zh-CN' : 'en';
    const title = `${this.t('game_title')} — ${this.t('tagline')}`;
    document.title = title;
    const set = (sel, attr, val) => {
      const el = document.head.querySelector(sel);
      if (el) el.setAttribute(attr, val);
    };
    set('meta[property="og:title"]', 'content', this.t('game_title'));
    set('meta[property="og:description"]', 'content', this.t('description'));
    set('meta[name="twitter:title"]', 'content', this.t('game_title'));
    set('meta[name="twitter:description"]', 'content', this.t('description'));
    set('meta[name="description"]', 'content', this.t('description'));
    set('meta[name="keywords"]', 'content', this.t('keywords'));
  },
};

export const t = (key, params) => I18N.t(key, params);
export default I18N;
