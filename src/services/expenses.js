// Expense rules (no DOM): money handling, categories, monthly totals, budgets, CSV.
// Amounts are stored as whole minor units (cents), so sums never suffer from floating-point drift.
import { state, persist } from '../core/store.js';
import { today, dayStr } from '../core/dates.js';
import { uid } from '../core/util.js';
import { OTHER, CURRENCIES, PALETTE, MAX_CATEGORIES, isRealDate } from '../core/expense-schema.js';

export { OTHER, CURRENCIES, PALETTE, MAX_CATEGORIES };
export const currency = () => state.expenseCfg.currency;
export const categories = () => state.expenseCfg.categories;
export const categoryOf = id => categories().find(c => c.id === id) || categories().find(c => c.id === OTHER);

// ---------- money ----------
export function minorDigits(code = currency()) {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits; } catch (e) { return 2; }
}
export function formatMoney(minor, code = currency()) {
  const d = minorDigits(code);
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, minimumFractionDigits: d, maximumFractionDigits: d }).format(minor / 10 ** d);
}
// 1250 -> "12.50" (no symbol, no grouping: used for editing and CSV)
export function toPlain(minor, code = currency()) {
  const d = minorDigits(code), s = String(Math.abs(minor)).padStart(d + 1, '0');
  return (minor < 0 ? '-' : '') + (d ? s.slice(0, -d) + '.' + s.slice(-d) : s);
}

// "12.5", "1,234.50", "12,50", "₹1,00,000" -> minor units; null when it isn't a positive amount
export function toMinor(input, code = currency()) {
  const d = minorDigits(code), raw = String(input ?? '');
  if (/^\s*[-−–(]/.test(raw)) return null;   // negative amounts (-5, (5.00)) are not expenses
  let s = raw.replace(/[^0-9.,]/g, '');
  if (!/[0-9]/.test(s)) return null;
  const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
  if (dots && commas) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';        // the last separator is the decimal point
    s = s.split(dec === '.' ? ',' : '.').join('');
    s = s.replace(dec, '.');
  } else if (commas > 1 || dots > 1) {
    s = s.replace(/[.,]/g, '');                                                // 1,00,000 / 1.000.000: grouping only
  } else if (commas === 1) {
    s = /,[0-9]{3}$/.test(s) && d !== 3 ? s.replace(',', '') : s.replace(',', '.');   // "1,500" is a thousand, "12,5" is twelve and a half
  }
  const [whole, frac = ''] = s.split('.');
  const digits = frac.padEnd(d + 1, '0');
  let minor = parseInt(whole || '0', 10) * 10 ** d + parseInt(digits.slice(0, d) || '0', 10);
  if (parseInt(digits[d], 10) >= 5) minor += 1;                                // round half up on the digit after the last one
  return minor > 0 && minor <= 1e12 ? minor : null;
}

// ---------- months ----------
export const monthOf = date => date.slice(0, 7);
export const thisMonth = () => monthOf(today());
export function addMonths(month, n) { const [y, m] = month.split('-').map(Number); return dayStr(new Date(y, m - 1 + n, 1)).slice(0, 7); }
export const daysInMonth = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const monthLabel = month => { const [y, m] = month.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); };

// ---------- expenses ----------
// -> { error: 'amount' | 'date' } | { clean }
function check(f) {
  const amount = toMinor(f.amount);
  if (amount == null) return { error: 'amount' };
  if (!isRealDate(f.date)) return { error: 'date' };
  const category = categories().some(c => c.id === f.category) ? f.category : OTHER;
  return { clean: { amount, date: f.date, category, note: String(f.note || '').trim().slice(0, 200) } };
}
export function addExpense(fields) {
  const c = check(fields);
  if (c.error) return c;
  const expense = { id: uid(), ...c.clean, created: Date.now() };
  state.expenses.push(expense); persist('expenses');
  return { expense };
}
export function updateExpense(expense, fields) {
  const c = check(fields);
  if (c.error) return c;
  Object.assign(expense, c.clean); persist('expenses');
  return { expense };
}
export function removeExpense(id) { state.expenses = state.expenses.filter(e => e.id !== id); persist('expenses'); }

export const inMonth = month => state.expenses.filter(e => e.date.startsWith(month + '-'));
const sum = list => list.reduce((a, e) => a + e.amount, 0);

// everything the month view shows, in one pass
export function summarize(month, now = today()) {
  const items = inMonth(month), days = daysInMonth(month), byCategory = {}, daily = new Array(days).fill(0);
  items.forEach(e => { byCategory[e.category] = (byCategory[e.category] || 0) + e.amount; daily[Number(e.date.slice(8)) - 1] += e.amount; });
  const total = sum(items), prevTotal = sum(inMonth(addMonths(month, -1)));
  const elapsed = month < monthOf(now) ? days : month === monthOf(now) ? Number(now.slice(8)) : 0;   // days that count for the average
  const top = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0];
  return {
    items, total, count: items.length, byCategory, daily, prevTotal,
    deltaPct: prevTotal ? Math.round((total - prevTotal) / prevTotal * 100) : null,
    dailyAvg: elapsed ? Math.round(total / elapsed) : 0,
    top: top ? { id: top[0], amount: top[1] } : null
  };
}

// categories with a monthly budget: spent vs budget
export const budgetRows = summary => categories().filter(c => c.budget > 0).map(c => {
  const spent = summary.byCategory[c.id] || 0;
  return { category: c, budget: c.budget, spent, ratio: spent / c.budget, over: spent > c.budget, left: c.budget - spent };
});

export function filterExpenses({ month, category = null, q = '' }) {
  const needle = q.trim().toLowerCase();
  return inMonth(month)
    .filter(e => (!category || e.category === category) && (!needle || (e.note + ' ' + categoryOf(e.category).name).toLowerCase().includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
}
export function groupByDate(list) {
  const groups = [];
  list.forEach(e => {
    let g = groups[groups.length - 1];
    if (!g || g.date !== e.date) { g = { date: e.date, total: 0, items: [] }; groups.push(g); }
    g.items.push(e); g.total += e.amount;
  });
  return groups;
}

// ---------- categories and currency ----------
// Changing currency keeps the numbers as they are (no exchange rate); only the number of decimals is adjusted.
export function setCurrency(code) {
  if (!CURRENCIES.includes(code) || code === currency()) return;
  const factor = 10 ** (minorDigits(code) - minorDigits(currency()));
  const scale = n => (n ? Math.max(1, Math.round(n * factor)) : 0);
  state.expenses.forEach(e => { e.amount = scale(e.amount); });
  categories().forEach(c => { c.budget = scale(c.budget); });
  state.expenseCfg.currency = code;
  persist('expenses'); persist('expenseCfg');
}

// rows: [{ id (null for new), name, color, budget (text, blank = none) }]; atomic: nothing changes unless everything is valid.
// -> { error: 'name' | 'duplicate' | 'budget' | 'full', index } | { ok: true }
export function saveCategories({ currency: code = currency(), rows }) {
  if (rows.length > MAX_CATEGORIES) return { error: 'full', index: rows.length - 1 };
  const seen = new Set(), parsed = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], name = String(r.name || '').trim().slice(0, 30);
    if (!name) return { error: 'name', index: i };
    if (seen.has(name.toLowerCase())) return { error: 'duplicate', index: i };
    seen.add(name.toLowerCase());
    const text = String(r.budget ?? '').trim(), budget = text ? toMinor(text, code) : 0;
    if (budget == null) return { error: 'budget', index: i };
    parsed.push({ id: r.id || uid(), name, color: /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color.toLowerCase() : PALETTE[i % PALETTE.length], budget });
  }
  setCurrency(code);
  if (!parsed.some(c => c.id === OTHER)) parsed.push({ ...categoryOf(OTHER) });   // "Other" can't be removed
  const keep = new Set(parsed.map(c => c.id));
  state.expenses.forEach(e => { if (!keep.has(e.category)) e.category = OTHER; });   // deleted category -> Other
  state.expenseCfg.categories = parsed;
  persist('expenses'); persist('expenseCfg');
  return { ok: true };
}

// ---------- CSV ----------
// cells that start with = + - @ would run as formulas in a spreadsheet, so they get a leading apostrophe
const csvCell = v => {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function toCsv(list) {
  const rows = list.map(e => [e.date, categoryOf(e.category).name, toPlain(e.amount), currency(), e.note].map(csvCell).join(','));
  return '\uFEFF' + ['Date,Category,Amount,Currency,Note', ...rows].join('\r\n') + '\r\n';   // BOM so Excel reads UTF-8
}
