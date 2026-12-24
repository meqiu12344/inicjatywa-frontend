const local = 'https://portal.invalid';
const resultPath = /^\/bilety\/zakup\/(sukces|anulowano|symulacja)\/?$/;

// Keep only the order reference. Stripe parameters, fragments and nested redirects
// must never be forwarded to the authentication form.
function paymentReturn(url: URL): string {
  const numbers = url.searchParams.getAll('order_number');
  if (numbers.length !== 1 || !/^TKT-[a-zA-Z0-9-]{1,60}$/.test(numbers[0])) return '/moje-bilety';
  return url.pathname.replace(/\/$/, '') + '?order_number=' + numbers[0];
}

function localPath(value: string): string {
  if (!value.startsWith('/') || value.length > 2048 || /[\\\x00-\x1f\x7f]/.test(value)) return '/';
  try {
    // Validate before URL normalization so /..// and encoded separators cannot
    // turn into a network-path reference when passed to the router again.
    const path = value.split(/[?#]/, 1)[0];
    if (path.includes('//') || /%(?:25|2f|5c|3f|23)/i.test(path)) return '/';
    const decoded = decodeURIComponent(path);
    if (/[\x00-\x1f\x7f]|(?:^|\/)\.{1,2}(?:\/|$)/.test(decoded)
      || /^\/(?:logowanie|rejestracja|resetuj-haslo|api|_next)(?:\/|$)/i.test(decoded)) return '/';
    const url = new URL(value, local);
    if (url.origin !== local || url.pathname.startsWith('//')) return '/';
    if (resultPath.test(decoded)) {
      url.pathname = decoded;
      return paymentReturn(url);
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return '/';
  }
}

export function authReturnPath(search: Pick<URLSearchParams, 'get'>) {
  return localPath(search.get('redirect') || search.get('next') || '/');
}

export function isPaymentReturn(path: string) {
  return /^\/bilety\/zakup\/(sukces|anulowano)\?/.test(path);
}

export function authHref(page: '/logowanie' | '/rejestracja' | '/reset-hasla', destination: string, registered = false) {
  const params = new URLSearchParams();
  if (registered) params.set('registered', 'true');
  const path = localPath(destination);
  if (path !== '/') params.set('redirect', path);
  const query = params.toString();
  return query ? page + '?' + query : page;
}

export function expiredLoginHref({ pathname, search }: Pick<Location, 'pathname' | 'search'>) {
  if (/\/(?:logowanie|rejestracja)(?:\/|$)/.test(pathname)) return null;
  const params = new URLSearchParams({ reason: 'session-expired' });
  if (resultPath.test(pathname)) {
    params.set('redirect', localPath(pathname + search));
  } else if (pathname === '/moje-bilety' || pathname.startsWith('/bilety/')) {
    // Do not copy ticket codes or gate credentials into login URLs.
    const resume = /^\/bilety\/(?:zakup\/\d+(?:\/finalizuj)?|(?:zwrot|zamowienie)\/TKT-[A-Za-z0-9-]+|organizator\/(?:wyplaty|zarzadzaj\/\d+(?:\/(?:zamowienia|bramki))?))\/?$/;
    params.set('redirect', resume.test(pathname) ? pathname : '/moje-bilety');
  }
  return '/logowanie?' + params;
}

// Recovery links from e-mail have no return path. Persist only narrowly allowed
// destinations, never reset tokens, gate credentials or payment session IDs.
const activationKey = 'ik:organizer-intent';
const recoveryKey = 'ik:password-intent';

export function organizerIntent(path: string) {
  return path === '/wydarzenia/dodaj' || path === '/wydarzenia/dodaj?przewodnik=formularz'
    || path === '/zostan-organizatorem';
}

export function recoveryDestination(value: string) {
  const path = localPath(value);
  if (organizerIntent(path) || isPaymentReturn(path) || path === '/moje-bilety') return path;
  const pathname = path.split(/[?#]/, 1)[0];
  if (/^\/bilety\/(?:zakup\/[1-9]\d*(?:\/finalizuj)?|zamowienie\/TKT-[A-Za-z0-9-]{1,60})$/.test(pathname)) return pathname;
  if (pathname.startsWith('/bilety/')) return '/moje-bilety';
  if (/^\/(?:profil|moje-wydarzenia|moje-wydarzenia\/statystyki|kalendarz)$/.test(pathname)) return pathname;
  return '/';
}

export function orderReturn(path: string) {
  return isPaymentReturn(path) || path.startsWith('/bilety/zamowienie/');
}

export function rememberActivation(path: string) {
  try {
    if (organizerIntent(path)) {
      localStorage.setItem(activationKey, JSON.stringify({ path, expires: Date.now() + 24 * 3600_000 }));
    } else localStorage.removeItem(activationKey);
  } catch { /* The original login tab still has its own redirect. */ }
}

export function activationDestination() {
  try {
    const saved = JSON.parse(localStorage.getItem(activationKey) || 'null');
    if (saved?.expires > Date.now() && organizerIntent(saved.path)) return saved.path as string;
    localStorage.removeItem(activationKey);
  } catch { /* Storage is optional. */ }
  return '/';
}

export function rememberRecovery(value: string) {
  const path = recoveryDestination(value);
  const expires = Date.now() + 30 * 60_000;
  // A new tab may offer the wallet, but must never read another tab's order.
  const fallback = path.startsWith('/bilety/') ? '/moje-bilety'
    : organizerIntent(path) || path === '/moje-bilety' ? path : '/';
  try {
    if (fallback === '/') localStorage.removeItem(recoveryKey);
    else localStorage.setItem(recoveryKey, JSON.stringify({ path: fallback, expires }));
  } catch { /* No cross-tab fallback. */ }
  try {
    if (path === '/') sessionStorage.removeItem(recoveryKey);
    else sessionStorage.setItem(recoveryKey, JSON.stringify({ path, expires }));
  } catch { /* The original request page still links back to login. */ }
}

export function rememberedRecovery() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(recoveryKey) || 'null');
    if (saved?.expires > Date.now() && typeof saved.path === 'string') return recoveryDestination(saved.path);
    sessionStorage.removeItem(recoveryKey);
  } catch { /* Try the non-private fallback below. */ }
  try {
    const saved = JSON.parse(localStorage.getItem(recoveryKey) || 'null');
    if (saved?.expires > Date.now() && (saved.path === '/moje-bilety' || organizerIntent(saved.path))) return saved.path as string;
    localStorage.removeItem(recoveryKey);
  } catch { /* An ordinary login remains available. */ }
  return '/';
}
