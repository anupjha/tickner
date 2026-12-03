// Export / import of all app data as one JSON file.
//
// Each kind of data is a "section" below. Adding a new collection to backups = adding one entry:
//   key      name in the file          name   name in the store      clean()   validate + rebuild untrusted input
//   count()  how many items            merge()/replace()  apply it, return how many were added
// Files are untrusted input: clean() rebuilds every field instead of trusting what the file says.
import { state, persist } from '../core/store.js';
import { getTheme, setTheme } from '../core/prefs.js';
import { emit } from '../core/bus.js';
import { isDate, addDays } from '../core/dates.js';
import { uid, str, dedupe, plural, parseTags, normUrl, hostOf } from '../core/util.js';
import { isRepeat } from './todos.js';
import { lock as lockVault } from './vault/session.js';
import { weekStartOf, weekDays } from './challenges.js';
import { cleanExpenseCfg, isRealDate } from '../core/expense-schema.js';

export const APP_ID = 'tickner';
const LEGACY_APP_IDS = ['tasks-app'];   // backups made before the app was renamed still import

const idOf = v => (typeof v === 'string' && v && v.length <= 80 ? v : uid());
const tagList = v => (Array.isArray(v) ? parseTags(v.filter(x => typeof x === 'string').join(',')) : []);
const finite = (v, fallback) => (Number.isFinite(v) ? v : fallback);

const SECTIONS = [
  {
    key: 'todos', name: 'todos', always: true, label: n => plural(n, 'task'),
    export: () => state.todos,
    clean(raw) {
      const out = [];
      (Array.isArray(raw) ? raw : []).forEach(t => {
        const text = t && str(t.text, 500).trim(); if (!text) return;
        out.push({ id: idOf(t.id), text, due: isDate(t.due) ? t.due : '', tags: tagList(t.tags), done: t.done === true, repeat: isRepeat(t.repeat) ? t.repeat : '', spawned: t.spawned === true });
      });
      return dedupe(out, 'id');
    },
    count: v => v.length,
    merge(v) { const ids = new Set(state.todos.map(t => t.id)); let n = 0; v.forEach(t => { if (!ids.has(t.id)) { state.todos.push(t); ids.add(t.id); n++; } }); return n; },
    replace(v) { state.todos = v; return v.length; }
  },
  {
    key: 'plan', name: 'plan', always: true, label: n => plural(n, 'plan block'),
    export: () => state.plan,
    clean(raw) {
      const out = {};
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
      Object.keys(raw).forEach(day => {
        if (!isDate(day) || !Array.isArray(raw[day])) return;
        const blocks = [];
        raw[day].forEach(b => {
          const s = b && b.start, e = b && b.end, title = b && str(b.title, 200).trim();
          if (!title || !Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e > 1440 || e <= s) return;
          blocks.push({ id: idOf(b.id), title, start: s, end: e, todoId: str(b.todoId, 80), done: b.done === true });
        });
        if (blocks.length) out[day] = dedupe(blocks, 'id');
      });
      return out;
    },
    count: v => Object.values(v).reduce((a, b) => a + b.length, 0),
    merge(v) {
      let n = 0;
      Object.keys(v).forEach(day => {
        const cur = state.plan[day] || (state.plan[day] = []), ids = new Set(cur.map(b => b.id));
        v[day].forEach(b => { if (!ids.has(b.id)) { cur.push(b); ids.add(b.id); n++; } });
      });
      return n;
    },
    replace(v) { state.plan = v; return this.count(v); }
  },
  {
    key: 'bookmarks', name: 'marks', always: true, label: n => plural(n, 'bookmark'),
    export: () => state.marks,
    clean(raw) {
      const out = [];
      (Array.isArray(raw) ? raw : []).forEach(m => {
        const url = m && typeof m.url === 'string' ? normUrl(m.url) : null; if (!url) return;
        out.push({ id: idOf(m.id), url, title: str(m.title, 300).trim() || hostOf(url), tags: tagList(m.tags), fav: m.fav === true, added: finite(m.added, Date.now()) });
      });
      return dedupe(out, 'url');
    },
    count: v => v.length,
    merge(v) {
      const urls = new Set(state.marks.map(m => m.url)); let n = 0;
      v.forEach(m => { if (!urls.has(m.url)) { state.marks.push(m); urls.add(m.url); n++; } });
      state.marks.sort((a, b) => (b.added || 0) - (a.added || 0));
      return n;
    },
    replace(v) { state.marks = v; return v.length; }
  },
  {
    key: 'notes', name: 'notes', always: true, label: n => plural(n, 'note'),
    export: () => state.notes,
    clean(raw) {
      const out = [];
      (Array.isArray(raw) ? raw : []).forEach(n => {
        const text = n && str(n.text, 100000); if (!text || !text.trim()) return;
        out.push({ id: idOf(n.id), text, pinned: n.pinned === true, created: finite(n.created, Date.now()), updated: finite(n.updated, Date.now()) });
      });
      return dedupe(out, 'id');
    },
    count: v => v.length,
    merge(v) { const ids = new Set(state.notes.map(n => n.id)); let n = 0; v.forEach(x => { if (!ids.has(x.id)) { state.notes.push(x); ids.add(x.id); n++; } }); return n; },
    replace(v) { state.notes = v; return v.length; }
  },
  {
    key: 'challenges', name: 'challenges', always: false, optional: true, label: n => plural(n, 'challenge'),
    export: () => state.challenges,
    clean(raw) {
      const out = [];
      (Array.isArray(raw) ? raw : []).forEach(c => {
        const title = c && str(c.title, 60).trim();
        if (!title || !isDate(c.week)) return;
        const week = weekStartOf(c.week), target = Math.min(99, Math.max(1, Number.isInteger(c.target) ? c.target : 1));
        const days = weekDays(week), entries = {};
        if (c.entries && typeof c.entries === 'object') days.forEach(d => { const n = c.entries[d]; if (Number.isInteger(n) && n > 0) entries[d] = Math.min(n, target); });
        out.push({ id: idOf(c.id), seriesId: idOf(c.seriesId), title, unit: str(c.unit, 20).trim(), target, goalDays: Math.min(7, Math.max(1, Number.isInteger(c.goalDays) ? c.goalDays : 7)), week, entries, created: finite(c.created, Date.now()) });
      });
      return dedupe(out, 'id');
    },
    count: v => v.length,
    merge(v) { const ids = new Set(state.challenges.map(c => c.id)); let n = 0; v.forEach(c => { if (!ids.has(c.id)) { state.challenges.push(c); ids.add(c.id); n++; } }); return n; },
    replace(v) { state.challenges = v; return v.length; }
  },
  {
    key: 'expenses', name: 'expenses', always: false, optional: true, label: n => plural(n, 'expense'),
    export: () => state.expenses,
    clean(raw) {
      const out = [];
      (Array.isArray(raw) ? raw : []).forEach(e => {
        const amount = e && e.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 1e12 || !isRealDate(e.date)) return;
        out.push({ id: idOf(e.id), amount, date: e.date, category: str(e.category, 40).trim() || 'other', note: str(e.note, 200).trim(), created: finite(e.created, Date.now()) });
      });
      return dedupe(out, 'id');
    },
    count: v => v.length,
    merge(v) { const ids = new Set(state.expenses.map(e => e.id)); let n = 0; v.forEach(e => { if (!ids.has(e.id)) { state.expenses.push(e); ids.add(e.id); n++; } }); return n; },
    replace(v) { state.expenses = v; return v.length; }
  },
  {
    // categories, budgets and currency. Not listed in summaries (count 0); merge adds categories you don't have, keeps your currency.
    key: 'expenseConfig', name: 'expenseCfg', always: false, optional: true, label: () => 'expense settings',
    export: () => state.expenseCfg,
    clean: raw => cleanExpenseCfg(raw),
    count: () => 0,
    merge(v) {
      const have = state.expenseCfg.categories, ids = new Set(have.map(c => c.id)), names = new Set(have.map(c => c.name.toLowerCase()));
      v.categories.forEach(c => { if (!ids.has(c.id) && !names.has(c.name.toLowerCase())) { have.push(c); ids.add(c.id); names.add(c.name.toLowerCase()); } });
      return 0;
    },
    replace(v) { state.expenseCfg = v; return 0; }
  },
  {
    // arrives still encrypted; only the envelope's shape is checked. Never replaced by a file that has no vault.
    key: 'vault', name: 'vault', always: false, label: () => 'encrypted vault',
    export: () => state.vault,
    clean(raw) {
      const v = raw;
      const base64 = /^[A-Za-z0-9+/]*={0,2}$/;
      if (v && typeof v === 'object' && v.v === 1 && v.kdf === 'PBKDF2-SHA256' && Number.isInteger(v.iter) && v.iter >= 100000 && v.iter <= 10000000 &&
          [v.salt, v.iv, v.data].every(x => typeof x === 'string' && x.length <= 7000000 && base64.test(x))) {
        return { v: 1, kdf: 'PBKDF2-SHA256', iter: v.iter, salt: v.salt, iv: v.iv, data: v.data };
      }
      return null;
    },
    count: v => (v ? 1 : 0),
    merge(v) { if (v && !state.vault) { state.vault = v; return 1; } return 0; },
    replace(v) { if (v) { state.vault = v; return 1; } return 0; }
  }
];

export function buildExport() {
  const data = {};
  SECTIONS.forEach(s => { data[s.key] = s.export(); });
  data.theme = getTheme();
  return { app: APP_ID, version: 1, exportedAt: new Date().toISOString(), data };
}

// -> { todos, plan, bookmarks, notes, vault, theme }   (throws if this isn't one of our backup files)
export function cleanImport(raw) {
  if (!raw || ![APP_ID, ...LEGACY_APP_IDS].includes(raw.app) || !raw.data || typeof raw.data !== 'object') throw new Error('This isn’t a backup file from this app.');
  const out = {};
  // a section the file doesn't mention at all (older backups) is left untouched on import
  SECTIONS.forEach(s => { out[s.key] = s.optional && raw.data[s.key] === undefined ? undefined : s.clean(raw.data[s.key]); });
  out.theme = raw.data.theme === 'dark' || raw.data.theme === 'light' ? raw.data.theme : null;
  return out;
}

export const countsOf = cleaned => Object.fromEntries(SECTIONS.map(s => [s.key, cleaned[s.key] === undefined ? 0 : s.count(cleaned[s.key])]));
export const total = counts => Object.values(counts).reduce((a, b) => a + b, 0);
// "12 tasks, 3 plan blocks, 20 bookmarks, 4 notes, encrypted vault"
export const describe = counts => SECTIONS.filter(s => s.always || counts[s.key] > 0).map(s => s.label(counts[s.key])).join(', ');

// mode 'merge' adds what is missing; 'replace' swaps everything in (the vault only if the file has one)
export function applyImport(cleaned, mode) {
  const added = {};
  SECTIONS.forEach(s => {
    if (cleaned[s.key] === undefined) { added[s.key] = 0; return; }
    added[s.key] = mode === 'replace' ? s.replace(cleaned[s.key]) : s.merge(cleaned[s.key]);
  });
  if (mode === 'replace' && cleaned.theme) { setTheme(cleaned.theme); emit('theme:set', cleaned.theme); }
  SECTIONS.forEach(s => persist(s.name));
  if (added.vault) lockVault();
  emit('data:replaced');
  return added;
}
