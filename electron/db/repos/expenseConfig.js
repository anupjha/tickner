'use strict';
const { s, int, hasId } = require('../sanitize');

// categories (with their monthly budgets) are rows; the currency is a small setting in meta
module.exports = {
  key: 'todos.expensecfg.v1',
  save(db, cfg, h) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('bad expense settings');
    const cats = (Array.isArray(cfg.categories) ? cfg.categories : []).filter(c => hasId(c) && typeof c.name === 'string' && c.name).slice(0, 30);
    h.prune('expense_categories', cats.map(c => c.id));
    const up = db.prepare(`INSERT INTO expense_categories (id, position, name, color, budget) VALUES (?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET position=excluded.position, name=excluded.name, color=excluded.color, budget=excluded.budget`);
    cats.forEach((c, i) => up.run(s(c.id, 40), i, s(c.name, 30), /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : '#7d8ca3', Math.min(1e12, Math.max(0, int(c.budget)))));
    if (typeof cfg.currency === 'string' && /^[A-Z]{3}$/.test(cfg.currency)) h.setMeta('expenses.currency', cfg.currency);
  },
  load(db, h) {
    const categories = db.prepare('SELECT * FROM expense_categories ORDER BY position').all().map(r => ({ id: r.id, name: r.name, color: r.color, budget: r.budget }));
    const currency = h.getMeta('expenses.currency');
    if (!categories.length && !currency) return undefined;
    return JSON.stringify({ ...(currency ? { currency } : {}), categories });
  }
};
