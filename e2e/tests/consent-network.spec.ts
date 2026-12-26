import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { E2E } from '../support/env';
import { test, expect } from '@playwright/test';

test.skip(!E2E.isLocal, 'Tylko izolowana próba skryptów bez dostępu do sieci.');

// Kompilujemy faktyczne moduły w wariancie produkcyjnym. Cały dokument, oba skrypty
// i wszystkie przejścia obsługuje Playwright z pamięci. Nic nie wychodzi do dostawców.
function moduleCode(source: string) {
  return ts.transpileModule(fs.readFileSync(path.join(process.cwd(), 'src/lib', source), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

const script = `
  const consent = {}, tags = {};
  ((exports) => { ${moduleCode('consent.ts')} })(consent);
  ((exports, process, require) => { ${moduleCode('analytics.ts')} })(tags, {
    env: { NEXT_PUBLIC_APP_ENV: 'production', NEXT_PUBLIC_GA_MEASUREMENT_ID: 'G-TEST',
           NEXT_PUBLIC_GOOGLE_ADS_ID: 'AW-TEST', NEXT_PUBLIC_META_PIXEL_ID: 'TEST' },
  }, () => consent);
  tags.syncMarketingTags();
  consent.subscribeConsent(tags.syncMarketingTags);
  document.getElementById('refuse').onclick = () => consent.saveConsent({analytics:false, marketing:false});
  document.getElementById('accept').onclick = () => consent.saveConsent({analytics:true, marketing:true});
  document.getElementById('ga').onclick = () => consent.saveConsent({analytics:true, marketing:false});
  document.getElementById('ads').onclick = () => consent.saveConsent({analytics:false, marketing:true});
`;

for (const mode of ['ga', 'ads', 'accept']) {
  test('izolowana sieć tagów, zmiana strony i wycofanie · ' + mode, async ({ page, context }) => {
    const seen: string[] = [];
    await context.setOffline(true);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'inicjatywakatolicka.pl' && route.request().resourceType() === 'document') {
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html><main>
          <button id="refuse">Odrzuć</button><button id="accept">Wszystkie</button>
          <button id="ga">GA</button><button id="ads">Ads</button><a href="/pomoc">Pomoc</a>
          <script>${script}</script></main>` });
      }
      if (url.hostname === 'www.googletagmanager.com' || url.hostname === 'connect.facebook.net') {
        seen.push(url.searchParams.get('id') ?? 'Meta');
        return route.fulfill({ contentType: 'application/javascript', body: '/* atrapa */' });
      }
      return route.abort();
    });
    await page.goto('https://inicjatywakatolicka.pl/szukaj', { waitUntil: 'domcontentloaded' });
    await page.locator('#refuse').click();
    await page.reload();
    expect(seen).toEqual([]);
    const expected = mode === 'ga' ? ['G-TEST'] : mode === 'ads' ? ['AW-TEST', 'Meta'] : ['G-TEST', 'Meta'];
    await page.locator('#' + mode).click();
    await expect.poll(() => [...seen].sort()).toEqual(expected);
    await page.getByText('Pomoc').click();
    await page.waitForLoadState('load');
    expect([...seen].sort()).toEqual([...expected, ...expected].sort());
    await page.evaluate(() => {
      sessionStorage.setItem('ik-event-session', 'synthetic');
      document.cookie = '_ga=demo; Path=/';
      document.cookie = '_fbp=demo; Path=/';
      document.cookie = 'functional=keep; Path=/';
    });
    seen.length = 0;
    await Promise.all([page.waitForEvent('load'), page.locator('#refuse').click()]);
    await page.reload();
    expect(seen).toEqual([]);
    expect(await page.evaluate(() => sessionStorage.getItem('ik-event-session'))).toBeNull();
    expect(await page.evaluate(() => document.cookie)).toBe('functional=keep');
  });
}
