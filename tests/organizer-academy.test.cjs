const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(moduleName) {
  const file = path.join(__dirname, '../src/app/moje-wydarzenia', moduleName + '.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports });
  return exports;
}

const { course } = load('akademia/lessons');
const { badgeLesson, lessonHref, recommended, exercise } = load('akademia/guide');
const { achievements } = load('statystyki/achievements');
const empty = { events: [], profiles: [], event_count: 0, public_count: 0, upcoming_count: 0, saved_events: 0, followers: 0 };
const event = { id: 8, visible: true, status: 'public', title: 'Rekolekcje',
  quality: { checks: ['price', 'dates', 'location', 'description'].map(key => ({ key })) } };
const cue = (id, field, kind = 'event') => ({ id, kind, field, reason: 'missing' });
const active = { ...empty, events: [event], event_count: 1, public_count: 1, upcoming_count: 1 };

test('All eight lessons have unique paths, practical content and a scorable question', () => {
  const ids = new Set(course.map(lesson => lesson.id));
  assert.equal(course.length, 8);
  assert.equal(ids.size, course.length);
  for (const { id, title, summary, minutes, steps, before, after, task, quiz } of course) {
    assert.match(id, /^[a-z]+$/);
    assert.equal(lessonHref(id), '/moje-wydarzenia/akademia?lekcja=' + id);
    assert.ok(minutes > 0 && steps.length >= 3);
    assert.notEqual(before.trim(), after.trim());
    const texts = [title, summary, task, before, after, ...steps.flatMap(s => [s.title, s.text]),
      quiz.question, quiz.explanation, ...quiz.answers];
    assert.ok(texts.every(text => text.trim().length > 0), id);
    assert.equal(quiz.answers.length, 3);
    assert.equal(new Set(quiz.answers).size, 3);
    assert.ok(Number.isInteger(quiz.correct) && quiz.correct >= 0 && quiz.correct < quiz.answers.length, id);
  }
  for (const badge of achievements(empty).groups.flatMap(group => group.badges)) {
    assert.ok(ids.has(badgeLesson[badge.id]), badge.id);
  }
});

test('Recommendations skip completed lessons, preserve priority and leave the report intact', () => {
  const data = { ...active, profiles: [{ id: 3, name: 'Koło', slug: 'św Jan', quality: { score: 80 } }],
    recommendations: { active_count: 1, items: [cue(8, 'location'), cue(3, 'logo', 'profile')] } };
  const before = structuredClone(data);
  assert.equal(recommended(data, []), 'termin');
  assert.equal(recommended(data, ['termin']), 'profil');
  assert.equal(recommended(data, ['termin', 'profil']), 'promocja');
  assert.equal(recommended(data, course.map(lesson => lesson.id)), undefined);
  assert.equal(exercise('termin', data).href, '/moje-wydarzenia/8/edytuj?uzupelnij=location');
  assert.equal(exercise('profil', data).href, '/organizatorzy/%C5%9Bw%20Jan/edytuj?uzupelnij=logo');
  assert.equal(exercise('spolecznosc', data).href, '/organizatorzy/%C5%9Bw%20Jan');
  assert.deepEqual(data, before);
});

test('Only eligible rows in the owner report can open editors, and only at available fields', () => {
  const data = { ...active, events: [{ ...event, visible: false }, { ...event, id: 9, status: 'draft' }],
    profiles: [{ id: 5, slug: null }], event_count: 2, public_count: 0, upcoming_count: 0,
    recommendations: { active_count: 0, items: [cue(7, 'dates'), cue(8, 'dates'), cue(9, 'dates'), cue(5, 'logo', 'profile')] } };
  assert.equal(recommended(data, []), undefined);
  assert.equal(exercise('termin', data).href, '/moje-wydarzenia');
  assert.equal(exercise('profil', data).href, '/profil');
  const report = { ...active, recommendations: { active_count: 1, items: [cue(8, 'tickets')] } };
  assert.equal(exercise('zapisy', report).href, '/moje-wydarzenia/8/edytuj?uzupelnij=price');
  assert.equal(exercise('plakat', report).href, '/moje-wydarzenia/promocja');
});

test('First event, promotion and dashboard links work without recommendation data', () => {
  assert.equal(recommended(empty, []), 'zaproszenie');
  assert.equal(exercise('zaproszenie', empty).href, '/wydarzenia/dodaj');
  assert.equal(exercise('promocja', empty).href, '/wydarzenia/dodaj');
  assert.equal(exercise('promocja', active).href, '/moje-wydarzenia/promocja');
  assert.equal(exercise('statystyki', active).href, '/moje-wydarzenia/statystyki');
  const past = { ...active, recommendations: { active_count: 0, items: [] } };
  assert.equal(exercise('promocja', past).href, '/moje-wydarzenia');
  assert.equal(exercise('zaproszenie', past).href, '/moje-wydarzenia');
});

test('Promotion follows material availability, including full venues and exhausted series', () => {
  const full = { ...active, promotable_count: 1, recommendations: { active_count: 0, items: [] } };
  const ended = { ...active, promotable_count: 0, recommendations: { active_count: 1, items: [] } };
  assert.equal(recommended(full, []), 'promocja');
  assert.equal(recommended(ended, []), undefined);
  for (const id of ['promocja', 'plakat']) {
    assert.equal(exercise(id, full).href, '/moje-wydarzenia/promocja');
    assert.equal(exercise(id, ended).href, '/moje-wydarzenia');
  }
});
