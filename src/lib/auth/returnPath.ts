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

export function authHref(page: '/logowanie' | '/rejestracja', destination: string, registered = false) {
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
