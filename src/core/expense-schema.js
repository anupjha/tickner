// Defaults and validation for expense data (pure; shared by the store, the service and backups).
import { isDate } from './dates.js';

export const OTHER = 'other';   // the catch-all category: always present, can't be deleted
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'BRL', 'MXN', 'SEK'];
export const DEFAULT_CURRENCY = 'INR';   // Indian rupees
export const PALETTE = ['#e07a5f', '#3d85c6', '#81b29a', '#d9a441', '#9d6bb3', '#d65f8d', '#4aa3a2', '#c47a2c', '#7d8ca3', '#a47551'];
export const MAX_CATEGORIES = 30;

export const DEFAULT_CATEGORIES = [
  ['food', 'Food & dining'], ['transport', 'Transport'], ['housing', 'Housing'], ['bills', 'Bills & utilities'], ['shopping', 'Shopping'],
  ['health', 'Health'], ['fun', 'Entertainment'], ['travel', 'Travel'], ['education', 'Education'], [OTHER, 'Other']
].map(([id, name], i) => ({ id, name, color: PALETTE[i], budget: 0 }));

// the currency a new install starts with; it can be changed in the Categories dialog
export const defaultCurrency = () => DEFAULT_CURRENCY;

export const defaultExpenseCfg = () => ({ currency: defaultCurrency(), categories: DEFAULT_CATEGORIES.map(c => ({ ...c })) });

const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

// rebuilds every field; always returns a usable config (the "Other" category is guaranteed)
export function cleanExpenseCfg(raw) {
  const out = defaultExpenseCfg();
  if (!raw || typeof raw !== 'object') return out;
  if (CURRENCIES.includes(raw.currency)) out.currency = raw.currency;
  const seenIds = new Set(), seenNames = new Set(), cats = [];
  (Array.isArray(raw.categories) ? raw.categories : []).forEach(c => {
    const id = str(c && c.id, 40), name = str(c && c.name, 30);
    if (!id || !name || seenIds.has(id) || seenNames.has(name.toLowerCase()) || cats.length >= MAX_CATEGORIES) return;
    seenIds.add(id); seenNames.add(name.toLowerCase());
    cats.push({ id, name, color: /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color.toLowerCase() : PALETTE[cats.length % PALETTE.length], budget: int(c.budget, 0, 1e12) || 0 });
  });
  if (cats.length) {
    if (!seenIds.has(OTHER)) cats.push({ ...DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1] });
    out.categories = cats;
  }
  return out;
}

export function isRealDate(s) {
  if (!isDate(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}
export const cleanExpenses = list => list.filter(e => e && typeof e.id === 'string' && int(e.amount, 1, 1e12) && isRealDate(e.date) && typeof e.category === 'string');
