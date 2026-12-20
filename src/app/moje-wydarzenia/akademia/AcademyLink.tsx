import Link from 'next/link';
import type { ComponentProps } from 'react';
import { academy } from './guide';

// Moving between lessons changes only the query. Keep this page mounted,
// including an in-memory learning session when storage is disabled.
export function AcademyLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  const local = href === academy || href.startsWith(academy + '?');
  return <Link {...props} href={href} prefetch={false} onNavigate={local ? event => {
    event.preventDefault();
    if (window.location.pathname + window.location.search !== href) {
      window.history.pushState(null, '', href);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  } : undefined} />;
}
