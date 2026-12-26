import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';

test.use({ storageState: storageStateFor('organizer') });
test.skip(!E2E.isLocal, 'Scenariusz tworzy przykładowe wydarzenia w lokalnej bazie.');

for (const bySlug of [false, true]) {
  test('zmiana pinezki i ulicy w Austrii przez ' + (bySlug ? 'slug' : 'ID'), async ({ page, api, seed }) => {
    const location = {
      country: 'AT', address: 'Testgasse 1', city: 'Wien', postal_code: '1010', region: 'Wien',
      latitude: 48.2, longitude: 16.3,
    };
    const create = () => api.createPublicEvent(seed.users.organizer, seed.users.admin, {
      location_type: 'onsite', online_link: '', location,
    });
    const event = await create();
    const other = await create();
    const edit = bySlug ? '/wydarzenia/' + event.slug + '/edytuj' : '/moje-wydarzenia/' + event.id + '/edytuj';
    const next = () => page.getByRole('button', { name: 'Następny krok' }).click();
    await page.route(/nominatim/, route => route.fulfill({ json: [] }));
    const address = page.locator('input[name="location_address"]');
    const lat = page.locator('input[name="location_lat"]');
    const lng = page.locator('input[name="location_lng"]');
    const open = async (street: string, latitude: string, longitude: string) => {
      await page.goto(edit);
      await expect(page.locator('input[name="title"]')).toHaveValue(event.title);
      if (bySlug) for (let i = 0; i < 3; i++) await next();
      await expect(address).toHaveValue(street);
      await expect(page.locator('input[name="location_country"]')).toHaveValue('AT');
      await page.getByRole('button', { name: /Wpisz współrzędne ręcznie/ }).click();
      await expect(lat).toHaveValue(latitude);
      await expect(lng).toHaveValue(longitude);
    };
    const save = async () => {
      if (bySlug) {
        await next();
        await next();
      }
      await page.getByRole('button', { name: 'Zapisz zmiany' }).click();
      await expect(page).toHaveURL('/wydarzenia/' + event.slug);
    };
    await open(location.address, '48.2', '16.3');
    await lat.fill('48.21');
    await lng.fill('16.31');
    await save();
    await open(location.address, '48.21', '16.31');
    await address.fill('Testgasse 2');
    await save();
    await open('Testgasse 2', '48.21', '16.31');
    expect((await api.get('/api/events/' + event.id + '/')).location).toMatchObject({
      ...location, address: 'Testgasse 2', latitude: 48.21, longitude: 16.31,
    });
    expect((await api.get('/api/events/' + other.id + '/')).location).toMatchObject(location);
  });
}
