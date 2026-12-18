import { mkdirSync } from 'node:fs';
import { E2E, Role, storageStateFor } from '../support/env';
import { loginViaUi, test } from '../support/fixtures';

// Raz na przebieg: logowanie przez formularz dla każdej roli i zapis stanu przeglądarki
// (tokeny JWT są w localStorage). Testy używają go przez test.use({ storageState }).
const roles: Role[] = ['user', 'organizer', 'admin'];

for (const role of roles) {
  test(`zaloguj: ${role}`, async ({ page, seed }) => {
    mkdirSync(E2E.authDir, { recursive: true });
    await loginViaUi(page, seed.users[role]);
    await page.context().storageState({ path: storageStateFor(role) });
  });
}
