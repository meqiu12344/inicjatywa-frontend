import OrganizersListClient, { type OrganizersResponse } from './OrganizersListClient';
import { getBackendUrl } from '@/lib/env';

export const dynamic = 'force-dynamic';

async function getOrganizers(): Promise<OrganizersResponse | undefined> {
  try {
    const response = await fetch(`${getBackendUrl()}/api/organizers/?ordering=ranking&activity=events&page_size=12&page=1`, {
      cache: 'no-store',
    });
    return response.ok ? await response.json() : undefined;
  } catch {
    // Let the browser retry. An unavailable API is not an empty ranking.
    return undefined;
  }
}

export const metadata = {
  title: 'Organizatorzy wydarzeń katolickich',
  description: 'Poznaj organizatorów, porównaj ich aktywność i sprawdź najbliższe spotkania na ich profilach.',
  alternates: { canonical: '/organizatorzy' },
};

export default async function OrganizersListPage() {
  return <OrganizersListClient initialData={await getOrganizers()} />;
}
