import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.skip(!E2E.isLocal, 'Tylko dane fikcyjne w lokalnej bazie E2E.');
test.use({ storageState: storageStateFor('organizer'), timezoneId: 'America/New_York' });

test('Wygasła promocja ma raport, a starszy zakup prowadzi do własnych wyników', async ({ api, seed, page }) => {
  const event = await api.createPublicEvent(seed.users.organizer, seed.users.admin);
  const old = execFileSync(process.env.E2E_PYTHON || 'python', ['-c', `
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
for days, views in [(28, 35), (14, 240)]:
    start = timezone.now() - timedelta(days=days)
    p = EventPromotion.objects.create(event_id=int(sys.argv[1]), price='29.00', level='bronze',
        start_date=start, end_date=start+timedelta(days=7), payment_date=start, payment_status='paid')
    PromotionStats.objects.create(promotion=p, date=start.date(), impressions=views, clicks=3)
    if days == 28: print(p.pk)
`, String(event.id)], {
    cwd: process.env.E2E_BACKEND_DIR || path.resolve(E2E.e2eDir, '../..'),
    env: { ...process.env, DJANGO_SETTINGS_MODULE: 'catholic_events.settings_e2e', E2E_RUN_DIR: E2E.runDir,
      E2E_STRIPE_SECRET_KEY: '' },
    encoding: 'utf8',
  }).trim().split(/\s+/).pop();
  expect(old).toMatch(/^\d+$/);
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
  await page.goto(url);
  const reject = page.getByRole('button', { name: 'Odrzuć opcjonalne' });
  if (await reject.isVisible()) await reject.click();
  const report = page.getByRole('region', { name: 'Wyniki zakończonej promocji' });
  await expect(page.getByText('Nie udało się pobrać statystyk tej promocji.')).toBeVisible();
  await page.getByRole('button', { name: 'Spróbuj ponownie', exact: true }).click();
  await expect(report.getByText('240', { exact: true })).toBeVisible();
  await expect(report).toContainText('1,25%');
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Zakupy promocji' }).click();
  await page.locator('a[href="' + url + '?raport=' + old + '"]').click();
  await expect(report.getByText('35', { exact: true })).toBeVisible();
  await expect(report.getByText('240', { exact: true })).toHaveCount(0);
});
