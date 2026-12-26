import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import EventPageClient from './EventPageClient';
import { getBackendUrl, getSiteUrl } from '@/lib/env';
import { eventJsonLd, eventPath, plainDescription } from '@/lib/eventSeo';
import type { Event } from '@/types';

interface EventPageProps {
  params: Promise<{ slug: string }>;
}

// Wydarzenia, które nie są publicznie wystawione (moderacja, ukryte, szkic), da się otworzyć z linku,
// ale nie powinny trafić do wyszukiwarek.
const INDEXABLE_STATUSES = new Set(['public', 'closed']);

export async function generateMetadata({ params }: EventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEvent(slug).catch(() => null);
  if (!event) {
    return { title: 'Nie znaleziono wydarzenia', robots: { index: false, follow: false } };
  }

  const description = plainDescription(event);
  const url = eventPath(event);
  const image = [event.image, event.image_thumbnail].find((src) => src?.startsWith('http'));
  return {
    title: event.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      title: event.title,
      description,
      url,
      ...(image ? { images: [{ url: image, alt: event.title }] } : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: event.title,
      description,
      ...(image ? { images: [image] } : {}),
    },
    ...(event.visible && INDEXABLE_STATUSES.has(event.status) ? {} : { robots: { index: false, follow: false } }),
  };
}

// cache(): generateMetadata i strona korzystają z jednego zapytania do API w ramach żądania.
const getEvent = cache(async (slug: string): Promise<Event | null> => {
  const url = `${getBackendUrl()}/api/events/${encodeURIComponent(slug)}/`;
  let response: Response | undefined;
  let lastError: unknown;

  // Detail pages use SSR. Avoid Next's ISR data cache here: this Worker does
  // not configure a persistent incremental cache for revalidation.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await fetch(url, { cache: 'no-store' });
      if (response.status < 500 || attempt === 2) break;
    } catch (error) {
      lastError = error;
      if (attempt === 2) break;
    }

    await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
  }

  if (!response) {
    console.error('[event-page] Event API request failed', {
      slug,
      error: lastError instanceof Error ? lastError.message : String(lastError),
    });
    throw new Error(`Event API request failed for ${slug}`);
  }

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    console.error('[event-page] Event API returned an error', {
      slug,
      status: response.status,
    });
    throw new Error(`Event API returned ${response.status} for ${slug}`);
  }

  return response.json() as Promise<Event>;
});

export default async function EventPage({ params }: EventPageProps) {
  const { slug } = await params;
  const event = await getEvent(slug);

  if (!event) {
    notFound();
  }

  const jsonLd = eventJsonLd(event, getSiteUrl());
  return (
    <>
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <EventPageClient params={params} initialEvent={event} />
    </>
  );
}
