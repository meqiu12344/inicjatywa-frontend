const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(__dirname, '../src/app/moje-wydarzenia/statystyki/achievements.ts');
const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {} };
vm.runInNewContext(code, context);
const { achievements } = context.exports;
const account = { events: [], profiles: [], saved_events: 0, followers: 0 };
const event = (id, score, overrides) => ({
  id, title: 'Spotkanie ' + id, visible: true, status: 'public', quality: { score, checks: [] }, ...overrides,
});
const profile = (id, score, slug = 'profil-' + id) => ({
  id, name: 'Organizacja ' + id, slug, followers: 0, quality: { score, checks: [] },
});
const badge = (result, id) => result.groups.flatMap(group => group.badges).find(item => item.id === id);

test('Nine milestones unlock one at a time and change level only at 3, 6 and 9', () => {
  const data = { ...account, events: [], profiles: [profile(1, 99)] };
  const steps = [
    () => data.events.push(event(1, 89)),
    () => data.events.push(event(2, 90)),
    () => { data.saved_events = 1; },
    () => data.events.push(event(3, 90), event(4, 90)),
    () => data.events.push(event(5, 80)),
    () => { data.profiles[0].quality.score = 100; },
    () => { data.followers = 5; },
    () => { data.saved_events = 10; },
    () => data.events.push(...Array.from({ length: 5 }, (_, i) => event(i + 6, 90))),
  ];
  for (let earned = 0; earned <= 9; earned++) {
    if (earned) steps[earned - 1]();
    const result = achievements(data);
    assert.equal(result.earned, earned);
    assert.equal(result.total, 9);
    assert.equal(result.level, Math.floor(earned / 3) + 1);
    assert.equal(result.nextLevel?.minimum, earned === 9 ? undefined : result.level * 3);
    assert.equal(result.next?.earned, earned === 9 ? undefined : false);
  }
  assert.equal(achievements({ ...data, saved_events: 9, followers: 4 }).earned, 7);
  assert.equal(achievements(account).earned, 0);
});

test('Publication comes first and only visible public events advance publication and quality', () => {
  assert.equal(achievements(account).next.action.href, '/wydarzenia/dodaj');
  const events = [event(1, 100, { visible: false }), event(2, 100, { status: 'closed' }),
    event(3, 100, { status: 'draft' }), event(4, 100, { status: 'pending' })];
  const result = achievements({ ...account, events, profiles: [profile(1, 99)] });
  assert.equal(result.earned, 0);
  assert.equal(result.next.id, 'debut');
  assert.equal(result.next.action.href, '/moje-wydarzenia');
  const published = achievements({ ...account, events: [...events, event(5, 89)] });
  assert.equal(badge(published, 'five').value, 1);
  assert.equal(badge(published, 'quality').value, 89);
  assert.equal(badge(published, 'consistency').value, 0);
});

test('The closest goal and its editor stay stable across periods, ties and traffic order', () => {
  const events = [event(1, 85), event(2, 85)];
  events[1].quality.checks = [{ key: 'title', points: 10, met: false },
    { key: 'description', points: 25, met: true }, { key: 'graphic', points: 15, met: false }];
  const data = { ...account, events, profiles: [profile(1, 80), profile(2, 80, 'św Jan')],
    saved_events: 9, timeframe_days: 7, current: { saves: 1, follows: 0 } };
  const before = structuredClone(data);
  const week = achievements(data);
  assert.deepEqual(data, before);
  assert.equal(week.next.id, 'quality');
  assert.equal(week.next.action.href, '/moje-wydarzenia/2/edytuj?uzupelnij=graphic');
  assert.equal(badge(week, 'profile').action.href, '/organizatorzy/%C5%9Bw%20Jan/edytuj');
  assert.equal(badge(week, 'followers').action.href, '/organizatorzy/%C5%9Bw%20Jan');
  assert.deepEqual(week, achievements({ ...data, events: [...events].reverse(), profiles: [...data.profiles].reverse(),
    timeframe_days: 90, current: { saves: 9, follows: 3 } }));
});

test('Profile and promotion actions respect available destinations', () => {
  const data = { ...account, events: [event(1, 90)], saved_events: 9 };
  const active = achievements({ ...data, recommendations: { active_count: 1 } });
  assert.equal(active.next.action.href, '/moje-wydarzenia/promocja');
  assert.equal(badge(active, 'profile').action, undefined);
  const past = achievements({ ...data, recommendations: { active_count: 0 }, profiles: [profile(1, 70, null)] });
  assert.equal(badge(past, 'saves').action.href, '/wydarzenia/dodaj');
  assert.equal(badge(past, 'profile').action.href, '/profil');
});
