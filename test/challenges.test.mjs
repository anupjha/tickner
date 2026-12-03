import test from 'node:test';
import assert from 'node:assert/strict';
import { resetState } from './helpers.mjs';
import { state } from '../src/core/store.js';
import * as C from '../src/services/challenges.js';

const W = '2026-11-09';   // a Monday (the week runs Nov 9 - Nov 15)
const day = i => C.weekDays(W)[i];
const mk = (over = {}) => C.addChallenge({ title: 'Drink water', target: 1, goalDays: 3, ...over }, W).challenge;

test('weeks run Monday to Sunday', () => {
  assert.equal(C.weekStartOf('2026-11-15'), W);   // Sunday belongs to the week that started on Monday
  assert.equal(C.weekStartOf('2026-11-09'), W);
  assert.equal(C.weekStartOf('2026-11-16'), '2026-11-16');
  assert.deepEqual([C.weekDays(W)[0], C.weekDays(W)[6]], ['2026-11-09', '2026-11-15']);
  assert.match(C.weekLabel(W), /9 – 15, 2026/);
  assert.match(C.weekLabel('2026-10-26'), /26 – .*1, 2026/);
});

test('creating: validation, clamping and duplicates', () => {
  resetState();
  assert.equal(C.addChallenge({ title: '  ' }, W).error, 'title');
  const c = mk({ target: 500, goalDays: 0, unit: 'x'.repeat(50), title: 'T'.repeat(100) });
  assert.equal(c.target, 99); assert.equal(c.goalDays, 1); assert.equal(c.unit.length, 20); assert.equal(c.title.length, 60);
  assert.equal(C.addChallenge({ title: 'T'.repeat(60) }, W).error, 'duplicate');
  assert.ok(C.addChallenge({ title: 'T'.repeat(60) }, '2026-11-16').challenge, 'same title in another week is fine');
  for (let i = 0; i < C.MAX_PER_WEEK - 1; i++) C.addChallenge({ title: 'c' + i }, W);
  assert.equal(C.addChallenge({ title: 'one too many' }, W).error, 'full');
});

test('logging: only days of its own week, never the future', () => {
  resetState();
  const c = mk();
  const now = day(2);   // Wednesday
  assert.equal(C.setCount(c, day(3), 1, now), null, 'Thursday is in the future');
  assert.equal(C.setCount(c, '2026-11-02', 1, now), null, 'last week belongs to another challenge');
  assert.deepEqual(C.setCount(c, day(1), 1, now), { count: 1, justMet: false });
  assert.deepEqual(c.entries, { [day(1)]: 1 });
  C.setCount(c, day(1), 0, now); assert.deepEqual(c.entries, {});
});

test('tap toggles a simple challenge and cycles a counted one; untap steps back', () => {
  resetState();
  const simple = mk(), counted = mk({ title: 'Water', target: 3 }), now = day(0);
  C.tap(simple, day(0), now); assert.equal(C.count(simple, day(0)), 1);
  C.tap(simple, day(0), now); assert.equal(C.count(simple, day(0)), 0);
  [1, 2, 3, 0].forEach(expected => { C.tap(counted, day(0), now); assert.equal(C.count(counted, day(0)), expected); });
  C.tap(counted, day(0), now); C.tap(counted, day(0), now); C.untap(counted, day(0), now);
  assert.equal(C.count(counted, day(0)), 1);
  C.untap(counted, day(0), now); C.untap(counted, day(0), now); assert.equal(C.count(counted, day(0)), 0);
});

test('progress, day states and the moment the goal is met', () => {
  resetState();
  const c = mk({ target: 2, goalDays: 2 }), now = day(3);   // Thursday
  assert.equal(C.dayState(c, day(0), now), 'missed');
  assert.equal(C.dayState(c, day(3), now), 'open');
  assert.equal(C.dayState(c, day(5), now), 'future');
  C.setCount(c, day(0), 1, now);
  assert.equal(C.dayState(c, day(0), now), 'partial');
  const first = C.setCount(c, day(0), 2, now);
  assert.equal(first.justMet, false);
  const second = C.setCount(c, day(1), 2, now);
  assert.equal(second.justMet, true, 'reaching the second done day meets the goal');
  const p = C.progress(c, now);
  assert.deepEqual([p.hit, p.units, p.unitsGoal, p.met, p.daysLeft, p.canStillMeet], [2, 4, 4, true, 4, true]);
  assert.equal(C.setCount(c, day(2), 2, now).justMet, false, 'more days after the goal is met do not celebrate again');
});

test('a goal can become impossible late in the week', () => {
  resetState();
  const c = mk({ goalDays: 7 });
  assert.equal(C.progress(c, day(0)).canStillMeet, true);    // Monday: all 7 days still ahead
  assert.equal(C.progress(c, day(1)).canStillMeet, false);   // Tuesday with nothing logged: Monday is gone, only 6 days left for 7
  const easy = mk({ title: 'Easy', goalDays: 3 });
  assert.equal(C.progress(easy, day(4)).canStillMeet, true);  // 3 days left, 3 needed
  assert.equal(C.progress(easy, day(5)).canStillMeet, false);
});

test('streaks count consecutive weeks of one challenge series', () => {
  resetState();
  const a = mk({ goalDays: 1 });
  const meet = c => { c.entries[C.weekDays(c.week)[0]] = c.target; };
  meet(a);
  const b = C.carryOver(a), c3 = C.carryOver(b);
  assert.equal(C.streak(a), 1);
  meet(b); assert.equal(C.streak(b), 2);
  assert.equal(C.streak(c3), 2, 'the current week still in progress does not break the chain');
  meet(c3); assert.equal(C.streak(c3), 3);
  b.entries = {}; assert.equal(C.streak(c3), 1, 'a missed week breaks it');
});

test('carry over copies the challenge with an empty log, once', () => {
  resetState();
  const a = mk({ target: 8, unit: 'glasses' }); mk({ title: 'Walk' });
  a.entries[day(0)] = 8;
  const copy = C.carryOver(a);
  assert.equal(copy.week, '2026-11-16'); assert.equal(copy.seriesId, a.seriesId);
  assert.deepEqual([copy.title, copy.target, copy.unit, copy.entries], ['Drink water', 8, 'glasses', {}]);
  assert.equal(C.carryOver(a), null);
  assert.equal(C.carryAll(W, '2026-11-16').length, 1, 'only the one that was not copied yet');
  assert.equal(C.forWeek('2026-11-16').length, 2);
});

test('lowering the target caps what was already logged; editing keeps the rules', () => {
  resetState();
  const c = mk({ target: 8 }); mk({ title: 'Walk' });
  c.entries[day(0)] = 8;
  assert.equal(C.updateChallenge(c, { title: 'walk', target: 8, goalDays: 3 }).error, 'duplicate');
  C.updateChallenge(c, { title: 'Drink water', target: 5, goalDays: 4 });
  assert.equal(c.entries[day(0)], 5);
});

test('tab badge counts what still needs logging today; history lists past weeks that had challenges', () => {
  resetState();
  const now = day(2), a = mk(), b = mk({ title: 'Walk' });
  assert.equal(C.needsLogging(now), 2);
  C.setCount(a, now, 1, now); assert.equal(C.needsLogging(now), 1);
  C.addChallenge({ title: 'Last week' }, '2026-11-02');
  const rows = C.history(W, 6);
  assert.deepEqual(rows.map(r => [r.week, r.total, r.met]), [['2026-11-02', 1, 0]]);
  C.removeChallenge(b.id); assert.equal(state.challenges.length, 2);
});
