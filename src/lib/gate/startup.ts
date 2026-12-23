// This must run without the Next.js runtime: the missing file may be that runtime.
// Only static source is embedded. Never insert request values or gate data here.
export const scannerStartup = String.raw`
(function () {
  // Capture before the router and analytics start. The invitation is never part
  // of the request, persistent storage, page markup or the recovery URL.
  var pending = null;
  function capture() {
    var match = /^\/bilety\/skaner\/([1-9]\d*)\/?$/.exec(location.pathname);
    if (!match || location.hash.indexOf('#pair=') !== 0) return;
    var raw = location.hash.slice(6);
    pending = null;
    history.replaceState(history.state, '', location.pathname + location.search);
    var code = '';
    try { if (raw.length <= 1200) code = decodeURIComponent(raw); } catch (_) {}
    pending = {
      id: match[1],
      value: /^[A-Za-z0-9_:.~-]{20,400}$/.test(code) ? code : 'invalid'
    };
    window.dispatchEvent(new window.Event('ik:gate-pairing'));
  }
  window.__ikTakeGatePairing = function (id) {
    if (!pending || pending.id !== String(id)) return null;
    var result = pending.value;
    pending = null;
    return result;
  };
  window.addEventListener('pagehide', function () { pending = null; });
  window.addEventListener('hashchange', capture);
  capture();
})();
(function () {
  var path = location.pathname;
  if (!/^\/bilety\/skaner(?:\/[1-9]\d*)?\/?$/.test(path)) return;

  var marker = '_ik_retry';
  var done = false, recovering = false, timer;
  function retry() {
    if (done || location.pathname !== path) return;
    var url = new URL(location.href);
    if (url.hash.indexOf('#pair=') === 0) url.hash = '';
    url.searchParams.set(marker, String(Date.now()));
    location.replace(url.href);
  }
  function offerRetry() {
    if (done || location.pathname !== path || document.getElementById('ik-scanner-recovery')) return;
    var panel = document.createElement('section');
    panel.id = 'ik-scanner-recovery';
    panel.setAttribute('role', 'alert');
    panel.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;align-content:center;justify-items:center;gap:18px;padding:24px;background:#0f172a;color:#fff;text-align:center;font:16px/1.5 system-ui';
    var heading = document.createElement('strong');
    heading.textContent = 'Nie udało się uruchomić skanera';
    var text = document.createElement('span');
    text.textContent = 'Sprawdź połączenie z internetem. Zapisane skany pozostają na urządzeniu.';
    var button = document.createElement('button');
    button.textContent = 'Spróbuj ponownie';
    button.style.cssText = 'border:0;border-radius:12px;padding:14px 22px;background:#fff;color:#0f172a;font:600 16px system-ui;cursor:pointer';
    button.onclick = retry;
    panel.append(heading, text, button);
    document.body.appendChild(panel);
    button.focus();
  }
  function recover() {
    if (done || recovering || location.pathname !== path) return;
    recovering = true;
    // The URL marker also limits retries when browser storage is disabled.
    if (navigator.onLine && !new URL(location.href).searchParams.has(marker)) {
      retry();
    } else if (document.body) {
      offerRetry();
    } else {
      document.addEventListener('DOMContentLoaded', offerRetry, { once: true });
    }
  }
  function onError(event) {
    var target = event.target;
    if (target && target.tagName === 'SCRIPT' && target.src) {
      var url = new URL(target.src, location.href);
      if (url.origin === location.origin && /^\/_next\/static\/.+\.js$/.test(url.pathname)) recover();
      return;
    }
    var err = event.reason || event.error;
    if (err && (err.name === 'ChunkLoadError' ||
      /(?:Failed to load chunk|Loading chunk .+ failed|Failed to fetch dynamically imported module)/i.test(err.message || ''))) recover();
  }
  function onLoad() {
    // A cached resource can fail before the parser reaches this script.
    timer = setTimeout(recover, 8000);
  }
  function finish(event) {
    done = true;
    clearTimeout(timer);
    window.removeEventListener('error', onError, true);
    window.removeEventListener('unhandledrejection', onError);
    window.removeEventListener('load', onLoad);
    window.removeEventListener('pagehide', finish);
    window.removeEventListener('ik:scanner-ready', finish);
    var panel = document.getElementById('ik-scanner-recovery');
    if (panel) panel.remove();
    if (event.type !== 'ik:scanner-ready' || location.pathname !== path) return;
    var url = new URL(location.href);
    if (url.searchParams.has(marker)) {
      url.searchParams.delete(marker);
      history.replaceState(history.state, '', url.href);
    }
  }
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onError);
  window.addEventListener('load', onLoad);
  window.addEventListener('pagehide', finish);
  window.addEventListener('ik:scanner-ready', finish);
})();
`;
