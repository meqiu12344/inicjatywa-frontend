import { E2E, storageStateFor } from '../support/env';
import { expect, test } from '../support/fixtures';
import { Mailbox } from '../support/mailbox';

test.skip(!E2E.isLocal, 'Wnioski i wiadomości wyłącznie w lokalnym środowisku testowym.');

test('Redakcja otwiera kolejkę z powiadomienia i zatwierdza wniosek', async ({
  api, page, mailbox, browser,
}) => {
  test.slow();
  const reader = await api.register('press_mail');
  const verification = await mailbox.waitFor(reader.email, { subject: /Potwierdź adres e-mail/ });
  await page.goto(Mailbox.link(verification, /\/verify-email\//));
  const { access } = await api.post('/api/press/access/', {
    full_name: 'Jan Nowak', newsroom: 'Redakcja testowa', portfolio: 'https://example.com/serwis',
    motivation: 'Redaguję serwis informacyjny.',
  }, reader);
  const notices = mailbox.all().filter(m => m.subject.includes('Nowy wniosek o dostęp')
    && m.body.includes('Wniosek nr ' + access.id + ' '));
  expect(notices).toHaveLength(1);
  expect(notices[0].body).not.toContain(reader.email);
  const staff = await browser.newPage({ storageState: storageStateFor('admin'), baseURL: E2E.baseURL });
  try {
    await staff.goto(Mailbox.link(notices[0], /\/admin\/prasa\?pressTab=access/));
    await expect(staff.getByRole('heading', { name: 'Partnerzy', exact: true })).toBeVisible();
    await expect(staff.getByRole('region', { name: 'Wiadomości redakcyjne' })).toContainText('W kolejce');
    const card = staff.getByRole('article').filter({ hasText: reader.email });
    await card.getByRole('button', { name: 'Zatwierdź' }).click();
    await expect(staff.getByText('Decyzja zapisana, e-mail wysłany.')).toBeVisible();
    await expect(card).toHaveCount(0);
    const decision = await mailbox.waitFor(reader.email, { subject: /decyzja w sprawie dostępu/ });
    expect(decision.body).toContain('zatwierdzony');
  } finally {
    await staff.close();
  }
});
