/**
 * Domain lock — the build only runs on whitelisted hosts.
 * Any other host sees the themed notice for DOMAINS_CONFIG.redirectDelay
 * seconds and is then bounced to the official site.
 *
 * An empty hostname (opening dist/index.html straight from disk) counts as a
 * local run and is allowed when `allowLocalFile` is set.
 */
import DOMAINS_CONFIG from '../../config/domains.config.js';

export function currentHost() {
  return (location.hostname || '').toLowerCase().replace(/^www\./, '');
}

export function inspect() {
  if (!DOMAINS_CONFIG.enabled) return { allowed: true, host: currentHost() };
  const host = currentHost();
  if (!host && DOMAINS_CONFIG.allowLocalFile) return { allowed: true, host: 'file' };
  const ok = DOMAINS_CONFIG.allowedHosts.some((h) => {
    const c = h.toLowerCase().replace(/^www\./, '');
    return c === host || host.endsWith('.' + c);
  });
  return { allowed: ok, host };
}

/** Paint the notice and schedule the redirect. Returns a cancel handle. */
export function enforce({ onTick } = {}) {
  const cfg = DOMAINS_CONFIG;
  const notice = document.createElement('div');
  notice.id = 'domain-notice';
  notice.innerHTML = `
    <div class="dn-card">
      <div class="dn-mark"></div>
      <div class="dn-title">${cfg.noticeTitle || 'Unauthorised host'}</div>
      <div class="dn-msg">${cfg.message}</div>
      <div class="dn-site">pipygames.com</div>
      <div class="dn-count">${cfg.redirectDelay}</div>
    </div>`;
  document.body.appendChild(notice);

  const countEl = notice.querySelector('.dn-count');
  let left = cfg.redirectDelay;
  const timer = setInterval(() => {
    left -= 1;
    if (countEl) countEl.textContent = Math.max(0, left);
    if (onTick) onTick(left);
    if (left <= 0) {
      clearInterval(timer);
      location.replace(cfg.redirectUrl);
    }
  }, 1000);
  return () => { clearInterval(timer); notice.remove(); };
}

export function enforceDomainLock() {
  const state = inspect();
  if (state.allowed) return state;
  enforce();
  // hard stop: the game must not boot on an unauthorised host
  throw new Error('[DomainLock] unauthorised host: ' + state.host);
}

export default { inspect, enforce, enforceDomainLock, currentHost };
