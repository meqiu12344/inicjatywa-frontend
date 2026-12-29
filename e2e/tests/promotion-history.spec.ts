import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Tylko dane fikcyjne w lokalnej bazie E2E.');
test.use({ storageState: storageStateFor('organizer'), timezoneId: 'America/New_York' });

function addPromotions(eventId: number, status: 'active' | 'expired' | 'pendingAfterExpiry') {
  const output = execFileSync(process.env.E2E_PYTHON || 'python', ['-c', `
import os,sys
from pathlib import Path
from datetime import timedelta
import django
from django.conf import settings
from django.utils import timezone
django.setup()
from EventService.models import EventPromotion, PromotionStats
db = settings.DATABASES['default']
assert db['ENGINE'].endswith('sqlite3') and Path(db['NAME']).resolve() == Path(os.environ['E2E_RUN_DIR']).resolve()/'db.sqlite3'
ids = []
for days, views in [(28, 35), (1 if sys.argv[2] == 'active' else 14, 240)]:
    start = timezone.now() - timedelta(days=days)
    p = EventPromotion.objects.create(event_id=int(sys.argv[1]), price='29.00', level='bronze',
        start_date=start, end_date=start+timedelta(days=7), payment_date=start, payment_status='paid', is_active=days < 7)
    PromotionStats.objects.create(promotion=p, date=start.date(), impressions=views, clicks=3)
    ids.append(p.pk)
if sys.argv[2] == 'pendingAfterExpiry':
    start = timezone.now()
    EventPromotion.objects.create(event_id=int(sys.argv[1]), price='29.00', level='bronze',
        start_date=start, end_date=start+timedelta(days=7), payment_status='pending')
print(*ids)
`, String(eventId), status], {
    cwd: process.env.E2E_BACKEND_DIR || path.resolve(E2E.e2eDir, '../..'),
    env: { ...process.env, DJANGO_SETTINGS_MODULE: 'catholic_events.settings_e2e', E2E_RUN_DIR: E2E.runDir,
      E2E_STRIPE_SECRET_KEY: '' },
    encoding: 'utf8',
  }).trim().split(/\s+/).slice(-2);
  expect(output).toEqual([expect.stringMatching(/^\d+$/), expect.stringMatching(/^\d+$/)]);
  return { old: output[0], latest: output[1] };
}

async function reportLink(page: Page, title: string) {
  await page.goto('/moje-wydarzenia');
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  await page.getByLabel('Szukaj po tytule wydarzenia').fill(title);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  return page.getByRole('link', { name: 'Raport promocji', exact: true });
}

test('Raport w Moich wydarzeniach pojawia się po aktywacji promocji', async ({ api, seed, page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin);
  await expect(await reportLink(page, event.title)).toHaveCount(0);
  const { latest } = addPromotions(event.id, 'active');
  const link = await reportLink(page, event.title);
  await expect(link).toHaveAttribute('href', `/moje-wydarzenia/${event.id}/promuj?raport=${latest}#campaign-results`);
  await link.click();
  await expect(page.locator('#campaign-results')).toHaveText('Statystyki promocji');
  await expect(page.locator('#campaign-results')).toBeInViewport();
  await expect(page.getByRole('region', { name: 'Statystyki promocji' }).getByText('240', { exact: true })).toBeVisible();
});

test('Niedokończony zakup nie zasłania raportu ostatniej opłaconej kampanii', async ({ api, seed, page }) => {
  const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin);
  const { latest } = addPromotions(event.id, 'pendingAfterExpiry');
  const link = await reportLink(page, event.title);
  await expect(link).toHaveAttribute('href', `/moje-wydarzenia/${event.id}/promuj?raport=${latest}#campaign-results`);
  await link.click();
  await expect(page.getByRole('region', { name: 'Wyniki zakończonej promocji' }).getByText('240', { exact: true })).toBeVisible();
});

test('Wygasła promocja ma raport, a starszy zakup prowadzi do własnych wyników', async ({ api, seed, page }) => {
  const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin);
  const { old, latest } = addPromotions(event.id, 'expired');
  await page.setViewportSize({ width: 390, height: 844 });
  const url = '/moje-wydarzenia/' + event.id + '/promuj';
  let fail = true;
  await page.route(url => url.pathname.endsWith('/promotion-stats/'), async route => {
    if (!fail || route.request().method() !== 'GET') return route.continue();
    fail = false;
    await route.fulfill({ status: 503, headers: {
      'Access-Control-Allow-Origin': new URL(E2E.baseURL).origin, 'Access-Control-Allow-Credentials': 'true',
    }, json: {} });
  });
  const link = await reportLink(page, event.title);
  await expect(link).toHaveAttribute('href', `${url}?raport=${latest}#campaign-results`);
  await link.click();
  const report = page.getByRole('region', { name: 'Wyniki zakończonej promocji' });
  await expect(page.getByText('Nie udało się pobrać statystyk tej promocji.')).toBeVisible();
  await page.getByRole('button', { name: 'Spróbuj ponownie', exact: true }).click();
  await expect(report.getByText('240', { exact: true })).toBeVisible();
  await expect(page.locator('#campaign-results')).toBeInViewport();
  await expect(report).toContainText('1,25%');
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Zakupy promocji' }).click();
  await page.locator('a[href="' + url + '?raport=' + old + '"]').click();
  await expect(report.getByText('35', { exact: true })).toBeVisible();
  await expect(report.getByText('240', { exact: true })).toHaveCount(0);
});
