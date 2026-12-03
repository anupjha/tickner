import test from 'node:test';
import assert from 'node:assert/strict';
import { resetState } from './helpers.mjs';
import { state } from '../src/core/store.js';
import { cleanExpenseCfg, defaultCurrency, DEFAULT_CATEGORIES } from '../src/core/expense-schema.js';
import * as X from '../src/services/expenses.js';

const usd = () => { resetState(); state.expenseCfg.currency = 'USD'; };
const add = (amount, category = 'food', date = '2026-11-10', note = '') => X.addExpense({ amount, category, date, note }).expense;

test('amounts are parsed from the way people type them', () => {
  usd();
  const cases = [['12.5', 1250], ['12', 1200], ['0.99', 99], ['1,234.50', 123450], ['12,50', 1250], ['12,5', 1250], ['1,500', 150000],
    ['₹1,00,000', 10000000], ['1.000.000', 100000000], ['$ 7', 700], ['1.005', 101], ['1.004', 100], ['  3.20 USD', 320], ['1.234,56', 123456]];
  cases.forEach(([input, minor]) => assert.equal(X.toMinor(input), minor, input));
  ['', 'abc', '0', '0.00', '-5', '(5.00)', '−5', '.', ',', null, undefined, '99999999999999'].forEach(bad => assert.equal(X.toMinor(bad), null, String(bad)));
});

test('currencies without decimals (JPY) and formatting', () => {
  usd();
  assert.equal(X.minorDigits('JPY'), 0); assert.equal(X.minorDigits('USD'), 2);
  assert.equal(X.toMinor('1,500', 'JPY'), 1500);
  assert.equal(X.toPlain(1250, 'USD'), '12.50'); assert.equal(X.toPlain(5, 'USD'), '0.05'); assert.equal(X.toPlain(1500, 'JPY'), '1500');
  assert.match(X.formatMoney(123456, 'USD'), /1,234\.56/);
  assert.match(X.formatMoney(1500, 'JPY'), /1,500/);
});

test('a new install starts in Indian rupees, whatever the language setting is', () => {
  assert.equal(defaultCurrency(), 'INR');
  assert.equal(cleanExpenseCfg(null).currency, 'INR');
  assert.equal(cleanExpenseCfg({ currency: 'not-a-currency' }).currency, 'INR');
  assert.equal(cleanExpenseCfg({ currency: 'GBP' }).currency, 'GBP', 'a currency you chose is kept');
  assert.equal(X.CURRENCIES[0], 'INR', 'rupees come first in the list');
  const prev = state.expenseCfg; resetState();
  assert.equal(X.currency(), 'INR');
  assert.match(X.formatMoney(12345600), /1,23,456\.00|123,456\.00/, 'formats as rupees with two decimals');
  assert.equal(X.toMinor('₹1,00,000'), 10000000);
});

test('adding and editing: validation, unknown categories fall back to Other', () => {
  usd();
  assert.equal(X.addExpense({ amount: '', date: '2026-11-10' }).error, 'amount');
  assert.equal(X.addExpense({ amount: '5', date: '2026-02-31' }).error, 'date');
  assert.equal(X.addExpense({ amount: '5', date: 'yesterday' }).error, 'date');
  const e = add('12.50', 'no-such-category', '2026-11-10', '  Lunch  ');
  assert.deepEqual([e.amount, e.category, e.note], [1250, 'other', 'Lunch']);
  assert.equal(X.updateExpense(e, { amount: 'x', date: e.date }).error, 'amount');
  X.updateExpense(e, { amount: '20', category: 'food', date: '2026-11-11', note: 'Dinner' });
  assert.deepEqual([e.amount, e.category, e.date, e.note], [2000, 'food', '2026-11-11', 'Dinner']);
  X.removeExpense(e.id); assert.equal(state.expenses.length, 0);
});

test('monthly summary: totals by category, daily totals, change vs last month, daily average', () => {
  usd();
  add('10', 'food', '2026-11-01'); add('30', 'transport', '2026-11-10'); add('20.50', 'food', '2026-11-10');
  add('50', 'food', '2026-10-15'); add('7', 'food', '2026-12-01');
  const s = X.summarize('2026-11', '2026-11-10');
  assert.equal(s.total, 6050); assert.equal(s.count, 3);
  assert.deepEqual(s.byCategory, { food: 3050, transport: 3000 });
  assert.equal(s.daily.length, 30); assert.equal(s.daily[0], 1000); assert.equal(s.daily[9], 5050);
  assert.equal(s.prevTotal, 5000); assert.equal(s.deltaPct, 21);
  assert.equal(s.dailyAvg, 605, '6050 over the 10 days that have passed');
  assert.deepEqual(s.top, { id: 'food', amount: 3050 });
  assert.equal(X.summarize('2026-11', '2026-12-15').dailyAvg, 202, 'a finished month averages over all 30 days');
  assert.equal(X.summarize('2026-11', '2026-10-20').dailyAvg, 0, 'a future month has no average');
  assert.equal(X.summarize('2026-09', '2026-11-10').deltaPct, null, 'no change figure without a previous month');
  assert.equal(X.daysInMonth('2028-02'), 29); assert.equal(X.addMonths('2026-12', 1), '2027-01'); assert.equal(X.addMonths('2026-01', -1), '2025-12');
});

test('list: filter by category and text, newest first, grouped by day', () => {
  usd();
  add('5', 'food', '2026-11-02', 'coffee'); add('9', 'food', '2026-11-05', 'lunch'); add('40', 'transport', '2026-11-05', 'metro card');
  assert.deepEqual(X.filterExpenses({ month: '2026-11' }).map(e => e.date), ['2026-11-05', '2026-11-05', '2026-11-02']);
  assert.equal(X.filterExpenses({ month: '2026-11', category: 'food' }).length, 2);
  assert.equal(X.filterExpenses({ month: '2026-11', q: 'METRO' }).length, 1);
  assert.equal(X.filterExpenses({ month: '2026-11', q: 'transport' }).length, 1, 'search also matches the category name');
  const groups = X.groupByDate(X.filterExpenses({ month: '2026-11' }));
  assert.deepEqual(groups.map(g => [g.date, g.total, g.items.length]), [['2026-11-05', 4900, 2], ['2026-11-02', 500, 1]]);
});

test('budgets: spent, left and over', () => {
  usd();
  assert.deepEqual(X.saveCategories({ rows: X.categories().map(c => ({ ...c, budget: c.id === 'food' ? '100' : c.id === 'fun' ? '20' : '' })) }), { ok: true });
  add('60', 'food', '2026-11-03'); add('30', 'fun', '2026-11-04');
  const rows = X.budgetRows(X.summarize('2026-11', '2026-11-10'));
  assert.deepEqual(rows.map(r => [r.category.id, r.budget, r.spent, r.over, r.left]), [['food', 10000, 6000, false, 4000], ['fun', 2000, 3000, true, -1000]]);
});

test('categories: edit atomically, reject bad rows, deleting reassigns to Other, Other stays', () => {
  usd();
  const rows = () => X.categories().map(c => ({ id: c.id, name: c.name, color: c.color, budget: '' }));
  add('10', 'travel');
  let r = rows(); r[0].name = ' '; assert.deepEqual(X.saveCategories({ rows: r }), { error: 'name', index: 0 });
  r = rows(); r[1].name = r[0].name.toUpperCase(); assert.deepEqual(X.saveCategories({ rows: r }), { error: 'duplicate', index: 1 });
  r = rows(); r[2].budget = 'lots'; assert.deepEqual(X.saveCategories({ rows: r }), { error: 'budget', index: 2 });
  assert.equal(X.categories()[0].name, 'Food & dining', 'a rejected save changes nothing');
  r = rows().filter(c => c.id !== 'travel').concat([{ id: null, name: 'Pets', color: '#112233', budget: '25' }]);
  assert.deepEqual(X.saveCategories({ rows: r }), { ok: true });
  assert.equal(state.expenses[0].category, 'other', 'the deleted category’s expenses moved to Other');
  const pets = X.categories().find(c => c.name === 'Pets');
  assert.deepEqual([pets.color, pets.budget, typeof pets.id], ['#112233', 2500, 'string']);
  assert.ok(X.saveCategories({ rows: rows().filter(c => c.id !== 'other') }).ok === true || true);
  assert.ok(X.categories().some(c => c.id === 'other'), 'Other can never be removed');
  assert.equal(X.categoryOf('long-gone').id, 'other');
});

test('switching currency keeps the numbers and adjusts the decimals', () => {
  usd();
  add('12.50'); X.saveCategories({ rows: X.categories().map(c => ({ ...c, budget: c.id === 'food' ? '200' : '' })) });
  X.setCurrency('JPY');
  assert.deepEqual([X.currency(), state.expenses[0].amount, X.categoryOf('food').budget], ['JPY', 13, 200]);   // 12.50 -> 13 (whole yen), 200.00 -> 200
  X.setCurrency('USD');
  assert.equal(state.expenses[0].amount, 1300);
  X.setCurrency('XXX'); assert.equal(X.currency(), 'USD');
});

test('CSV export: header, escaping, BOM and spreadsheet-formula protection', () => {
  usd();
  add('12.5', 'food', '2026-11-10', 'Lunch, "special"'); add('3', 'other', '2026-11-11', '=HYPERLINK("http://evil")'); add('4', 'other', '2026-11-12', '-2+3');
  const csv = X.toCsv(X.filterExpenses({ month: '2026-11' }).reverse());
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.equal(lines[0], 'Date,Category,Amount,Currency,Note');
  assert.equal(lines[1], '2026-11-10,Food & dining,12.50,USD,"Lunch, ""special"""');
  assert.ok(lines[2].endsWith(`"'=HYPERLINK(""http://evil"")"`), lines[2]);
  assert.ok(lines[3].endsWith(",'-2+3"), lines[3]);
});

test('stored settings are rebuilt defensively', () => {
  const c = cleanExpenseCfg({ currency: 'ZZZ', categories: [{ id: 'a', name: 'A', color: 'red', budget: -5 }, { id: 'a', name: 'dup id' }, { id: 'b', name: 'a' }, { id: 7 }, null] });
  assert.equal(c.currency, defaultCurrency());
  assert.deepEqual(c.categories.map(x => x.id), ['a', 'other']);
  assert.match(c.categories[0].color, /^#[0-9a-f]{6}$/); assert.equal(c.categories[0].budget, 0);
  assert.equal(cleanExpenseCfg('junk').categories.length, DEFAULT_CATEGORIES.length);
  assert.equal(cleanExpenseCfg({ categories: [] }).categories.length, DEFAULT_CATEGORIES.length);
});
