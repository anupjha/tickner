import test from 'node:test';
import assert from 'node:assert/strict';
import { resetState } from './helpers.mjs';
import { state } from '../src/core/store.js';
import { addTodo } from '../src/services/todos.js';
import { saveBlock } from '../src/services/plan.js';
import { addMark } from '../src/services/bookmarks.js';
import { createNote, editNote } from '../src/services/notes.js';
import { addChallenge } from '../src/services/challenges.js';
import { addExpense } from '../src/services/expenses.js';
import { buildExport, cleanImport, applyImport, countsOf, total, describe } from '../src/services/backup.js';

function seed() {
  resetState();
  addTodo({ text: 'Water plants', due: '2026-11-20', tags: ['home'], repeat: 'weekly' });
  saveBlock('2026-11-13', { title: 'Deep work', start: 540, end: 630, todoId: '' });
  addMark({ url: 'example.com', title: 'Example', tags: 'dev' });
  const n = createNote(); editNote(n, 'Groceries\nmilk');
}
const roundTrip = () => JSON.parse(JSON.stringify(buildExport()));

test('exports use the new app id, and backups made before the rename still import', () => {
  seed();
  const file = roundTrip();
  assert.equal(file.app, 'tickner');
  assert.equal(total(countsOf(cleanImport({ ...file, app: 'tasks-app' }))), 4);
});

test('rejects files that are not from this app', () => {
  assert.throws(() => cleanImport({ hello: 'world' }), /isn’t a backup/);
  assert.throws(() => cleanImport(null));
});

test('export -> import keeps everything (counts and descriptions)', () => {
  seed();
  const counts = countsOf(cleanImport(roundTrip()));
  assert.deepEqual(counts, { todos: 1, plan: 1, bookmarks: 1, notes: 1, challenges: 0, expenses: 0, expenseConfig: 0, vault: 0 });
  assert.equal(describe(counts), '1 task, 1 plan block, 1 bookmark, 1 note');
});

test('untrusted fields are rebuilt: bad URLs, impossible times, oversized or wrong-typed values are dropped', () => {
  const file = { app: 'tickner', data: {
    todos: [{ id: 't', text: 'ok', due: 'tomorrow', tags: ['A', 5], repeat: 'hourly', done: 'yes' }, { text: '   ' }, null],
    plan: { '2026-11-13': [{ id: 'b', title: 'x', start: 600, end: 500 }, { id: 'c', title: 'good', start: 60, end: 120 }], 'not-a-date': [{ title: 'y', start: 0, end: 10 }] },
    bookmarks: [{ url: 'javascript:alert(1)', title: 'evil' }, { url: 'good.example.com', title: 'g' }],
    notes: [{ text: '' }, { text: 'keep' }],
    vault: { v: 1, kdf: 'PBKDF2-SHA256', iter: 5, salt: 'AAAA', iv: 'AAAA', data: 'AAAA' }
  } };
  const c = cleanImport(file);
  assert.equal(c.todos.length, 1);
  assert.deepEqual([c.todos[0].due, c.todos[0].repeat, c.todos[0].done, c.todos[0].tags], ['', '', false, ['a']]);
  assert.deepEqual(Object.keys(c.plan), ['2026-11-13']); assert.equal(c.plan['2026-11-13'].length, 1);
  assert.deepEqual(c.bookmarks.map(b => b.url), ['https://good.example.com/']);
  assert.equal(c.notes.length, 1);
  assert.equal(c.vault, null);   // iteration count too low to be one of ours
});

test('merge adds only what is missing; replace swaps everything', () => {
  seed();
  const file = roundTrip();
  assert.equal(total(applyImport(cleanImport(file), 'merge')), 0);   // importing the same file again adds nothing
  addTodo({ text: 'Extra' });
  applyImport(cleanImport(file), 'replace');
  assert.deepEqual(state.todos.map(t => t.text), ['Water plants']);
});

test('the vault is only replaced when the file has one, and merge never overwrites an existing vault', () => {
  seed();
  const env = { v: 1, kdf: 'PBKDF2-SHA256', iter: 600000, salt: 'AAAA', iv: 'AAAA', data: 'AAAA' };
  state.vault = env;
  const noVault = roundTrip(); noVault.data.vault = null;
  applyImport(cleanImport(noVault), 'replace');
  assert.equal(state.vault, env, 'a file without a vault must not delete yours');
  const other = { ...env, salt: 'BBBB' };
  const withOther = roundTrip(); withOther.data.vault = other;
  applyImport(cleanImport(withOther), 'merge');
  assert.equal(state.vault.salt, 'AAAA', 'merge keeps the existing vault');
  applyImport(cleanImport(withOther), 'replace');
  assert.equal(state.vault.salt, 'BBBB', 'replace adopts the vault from the file');
});

test('challenges are exported, cleaned on import, and an older backup without them leaves yours alone', () => {
  seed();
  addChallenge({ title: 'Drink water', target: 3, goalDays: 5 }, '2026-11-09');
  state.challenges[0].entries = { '2026-11-09': 3 };
  const file = roundTrip();
  assert.equal(describe(countsOf(cleanImport(file))).includes('1 challenge'), true);

  const messy = JSON.parse(JSON.stringify(file));
  messy.data.challenges = [{ id: 'c', title: 'x', week: '2026-11-11', target: 2, goalDays: 99, entries: { '2026-11-09': 50, '2026-11-12': 1, '2026-12-01': 1, '2026-11-10': 'a' } }, { title: '', week: '2026-11-09' }, { title: 'no week' }];
  const cleaned = cleanImport(messy).challenges;
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].week, '2026-11-09', 'week is snapped to its Monday');
  assert.deepEqual(cleaned[0].entries, { '2026-11-09': 2, '2026-11-12': 1 }, 'entries outside the week are dropped, counts are capped at the target');
  assert.equal(cleaned[0].goalDays, 7);

  const old = JSON.parse(JSON.stringify(file)); delete old.data.challenges;
  applyImport(cleanImport(old), 'replace');
  assert.equal(state.challenges.length, 1, 'a backup made before challenges existed must not erase them');
  applyImport(cleanImport(file), 'replace');
  assert.equal(state.challenges.length, 1);
});

test('expenses and their categories are exported, cleaned on import, and optional for older files', () => {
  seed();
  addExpense({ amount: '12.50', category: 'food', date: '2026-11-10', note: 'Lunch' });
  state.expenseCfg.categories.find(c => c.id === 'food').budget = 30000;
  const file = roundTrip();
  assert.ok(describe(countsOf(cleanImport(file))).includes('1 expense'));
  assert.ok(!describe(countsOf(cleanImport(file))).includes('settings'), 'settings are applied but not listed');

  const messy = JSON.parse(JSON.stringify(file));
  messy.data.expenses = [{ id: 'e', amount: 1250.5, date: '2026-11-10' }, { id: 'f', amount: 5, date: '2026-02-31' }, { id: 'g', amount: -3, date: '2026-11-10' },
    { id: 'h', amount: 700, date: '2026-11-10', category: 'x'.repeat(99), note: 'n'.repeat(999) }];
  const c = cleanImport(messy).expenses;
  assert.equal(c.length, 1); assert.equal(c[0].category.length, 40); assert.equal(c[0].note.length, 200);

  const old = JSON.parse(JSON.stringify(file)); delete old.data.expenses; delete old.data.expenseConfig;
  applyImport(cleanImport(old), 'replace');
  assert.equal(state.expenses.length, 1, 'a backup without expenses leaves yours alone');
  assert.equal(state.expenseCfg.categories.find(c => c.id === 'food').budget, 30000);

  state.expenses = []; state.expenseCfg.categories.find(c => c.id === 'food').budget = 0;
  applyImport(cleanImport(file), 'replace');
  assert.equal(state.expenses.length, 1); assert.equal(state.expenseCfg.categories.find(c => c.id === 'food').budget, 30000);
});

test('merging expense settings adds only categories you do not have and keeps your currency', () => {
  seed();
  state.expenseCfg.currency = 'EUR';
  const file = roundTrip();
  file.data.expenseConfig = { currency: 'USD', categories: [{ id: 'pets', name: 'Pets', color: '#112233', budget: 0 }, { id: 'zzz', name: 'FOOD & dining', color: '#000000', budget: 0 }] };
  applyImport(cleanImport(file), 'merge');
  assert.equal(state.expenseCfg.currency, 'EUR');
  assert.ok(state.expenseCfg.categories.some(c => c.id === 'pets'));
  assert.ok(!state.expenseCfg.categories.some(c => c.id === 'zzz'), 'same name (any case) is not added twice');
});
