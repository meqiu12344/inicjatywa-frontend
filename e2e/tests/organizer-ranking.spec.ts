import type { Page } from '@playwright/test';
import { E2E } from '../support/env';
import { expect, expectHealthyPage, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Ranking organizatorów sprawdzamy tylko w lokalnym środowisku E2E.');

const endpoint = '/api/organizers/';
const profiles = Array.from({ length: 20 }, (_, i) => {
  const rank = i + 1;
  return {
    id: 9000 + rank, slug: 'wspolnota-' + rank, name: 'Wspólnota nr ' + rank,
    description: rank === 20 ? 'Rekolekcje adwentowe i warsztaty benedyktyńskie.' : 'Spotkania adwentowe.',
    logo: null, city: 'Kraków', verified: rank % 2 === 0, followers_count: 5,
    events_count: rank === 14 ? 100 : 21 - rank,
    average_rating: rank === 7 ? 5 : rank === 20 ? 4.5 : null,
    ratings_count: rank === 7 ? 3 : rank === 20 ? 2 : 0,
    ranking_position: rank, created_at: `2026-10-${String(rank).padStart(2, '0')}T12:00:00+02:00`,
  };
});

const cards = (page: Page) => page.locator('[data-organizer-id]');
const twentieth = (page: Page) => page.locator('[data-organizer-id="9020"]');
const search = (page: Page) => page.getByLabel('Szukaj po nazwie lub opisie');
const sort = (page: Page) => page.getByLabel('Sortuj organizatorów');

async function mockSearch(page: Page) {
  // Bez filtra strona nadal używa rzeczywistych danych startowych z Next.js.
  await page.route(url => url.pathname === endpoint && url.searchParams.has('search'), async route => {
    const url = new URL(route.request().url());
    const params = url.searchParams;
    const phrase = params.get('search');
    const order = params.get('ordering');
    const current = Number(params.get('page'));
    const size = Number(params.get('page_size'));
    if (!phrase || size !== 12 || ![1, 2].includes(current)) {
      return route.fulfill({ status: 400, json: {} });
    }
    const matches = profiles.filter(item => item.description.includes(phrase));
    if (order === '-events_count') matches.sort((a, b) => b.events_count - a.events_count);
    else if (order === '-average_rating') matches.sort((a, b) => (b.average_rating ?? 0) - (a.average_rating ?? 0));
    else if (order === '-created_at') matches.sort((a, b) => b.created_at.localeCompare(a.created_at));
    else if (order !== 'ranking') return route.fulfill({ status: 400, json: {} });
    const link = (n: number) => {
      const target = new URL(url);
      target.searchParams.set('page', String(n));
      return target.href;
    };
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin, 'Access-Control-Allow-Credentials': 'true' },
      json: {
        count: matches.length,
        previous: current > 1 ? link(current - 1) : null,
        next: current * size < matches.length ? link(current + 1) : null,
        results: matches.slice((current - 1) * size, current * size),
      },
    });
  });
}

async function expectGlobalRank(page: Page) {
  const card = twentieth(page);
  await expect(card).toContainText('Wspólnota nr 20');
  await expect(card).toContainText('benedyktyńskie');
  await expect(card.locator('[data-ranking-position="20"]')).toContainText(/#20$/);
  await expect(card.locator('[data-ranking-position="1"]')).toHaveCount(0);
  await expect(card).toContainText('4,5');
  await expect(card).toContainText('2 opinie');
  await expect(card.locator('a[href="/organizatorzy/wspolnota-20"]')).toBeVisible();
}

test('Lista organizatorów renderuje profil z API już w HTML i zachowuje go po hydratacji', async ({ page, seed, api }) => {
  const response = await page.goto('/organizatorzy');
  expect(response?.status()).toBe(200);
  const html = (await response!.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  expect(html).toContain(seed.organizer.name);
  await expectHealthyPage(page);
  const profile = cards(page).filter({ hasText: seed.organizer.name });
  await expect(profile).toBeVisible();
  await expect(profile.locator('a[href="/organizatorzy/' + seed.organizer.slug + '"]')).toBeVisible();
  await expect(sort(page)).toHaveValue('ranking');
  const results = await api.get<{ results: { slug: string; ranking_position: number }[] }>(
    endpoint + '?ordering=ranking&page_size=12&page=1&search=' + encodeURIComponent('pielgrzymki'),
  );
  const actual = results.results.find(item => item.slug === seed.organizer.slug);
  expect(actual?.ranking_position).toBeGreaterThan(0);
  await expect(profile.locator('[data-ranking-position]')).toContainText('#' + actual!.ranking_position);
});

test('Opis, globalne miejsce nr 20 i sortowanie działają w siatce i liście na komputerze i telefonie', async ({ page }) => {
  await mockSearch(page);
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto('/organizatorzy');
  await search(page).fill('  adwentowe  ');
  await expect(cards(page)).toHaveCount(12);
  await expect(cards(page).first()).toHaveAttribute('data-organizer-id', '9001');
  await expect(cards(page).first()).toContainText('Brak opinii');
  await expect(page.getByText('Znaleziono 20 organizatorów')).toBeVisible();
  await page.getByRole('button', { name: 'Następna' }).click();
  await expect(cards(page)).toHaveCount(8);
  await expect(cards(page).first()).toHaveAttribute('data-organizer-id', '9013');
  await expectGlobalRank(page);
  await page.getByTitle('Widok listy').click();
  await expect(page.getByTitle('Widok listy')).toHaveAttribute('aria-pressed', 'true');
  await expectGlobalRank(page);

  // Każda zmiana sortowania zachowuje wyszukiwanie i rozpoczyna od pierwszej strony.
  for (const [option, first] of [['events', '9014'], ['rating', '9007'], ['newest', '9020']]) {
    await sort(page).selectOption(option);
    await expect(cards(page)).toHaveCount(12);
    await expect(cards(page).first()).toHaveAttribute('data-organizer-id', first);
    await expect(page.locator('[data-ranking-position]')).toHaveCount(0);
  }
  await sort(page).selectOption('ranking');
  await expect(cards(page).first()).toHaveAttribute('data-organizer-id', '9001');
  await page.getByRole('button', { name: 'Następna' }).click();
  await expect(cards(page)).toHaveCount(8);

  // W opisie profilu nr 20 występuje słowo, którego nie ma w nazwie.
  await search(page).fill('benedyktyńskie');
  await expect(page.getByText('Znaleziono 1 organizatora')).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await expectGlobalRank(page);
  for (const [width, mode] of [[320, 'Widok listy'], [390, 'Widok siatki']] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.getByTitle(mode).click();
    await expect(page.getByTitle(mode)).toHaveAttribute('aria-pressed', 'true');
    await expectGlobalRank(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await search(page).fill('brak-trafienia');
  await expect(page.getByRole('heading', { name: 'Brak wyników' })).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
});

test('Opóźniona odpowiedź i błąd nie pokazują poprzedniego wyniku ani listy z serwera', async ({ page, seed }) => {
  await mockSearch(page);
  await page.goto('/organizatorzy');
  const initial = cards(page).filter({ hasText: seed.organizer.name });
  await expect(initial).toBeVisible();

  const match = (url: URL) => url.pathname === endpoint && url.searchParams.get('search') === 'adwentowe';
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(match, async route => {
    await gate;
    await route.fulfill({
      status: 503, json: {},
      headers: { 'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin, 'Access-Control-Allow-Credentials': 'true' },
    });
  }, { times: 1 });
  try {
    const pending = page.waitForRequest(request => match(new URL(request.url())));
    await search(page).fill('adwentowe');
    await pending;
    await expect(page.getByText('Wczytuję organizatorów…')).toBeAttached();
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByText(/Znaleziono \d+ organizator/)).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText('Nie udało się pobrać listy organizatorów.')).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(cards(page)).toHaveCount(12);
  await expect(initial).toHaveCount(0);
  // Powrót do pierwszej strony musi pobrać nowy ranking, a nie odtworzyć HTML sprzed wyszukiwania.
  const leader = { ...profiles[0], id: 8999, slug: 'nowy-lider', name: 'Nowy lider rankingu' };
  await page.route(url => url.pathname === endpoint && !url.searchParams.has('search'), route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin, 'Access-Control-Allow-Credentials': 'true' },
    json: { count: 1, results: [leader], next: null, previous: null },
  }));
  await search(page).fill('');
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText(leader.name);
  await expect(initial).toHaveCount(0);
});
