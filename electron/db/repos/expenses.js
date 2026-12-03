'use strict';
const { DATE, s, int, hasId } = require('../sanitize');

module.exports = {
  key: 'todos.expenses.v1',
  save(db, arr, h) {
    const rows = (Array.isArray(arr) ? arr : []).filter(e => hasId(e) && DATE.test(e.date) && Number.isInteger(e.amount) && e.amount > 0 && e.amount <= 1e12);
    h.prune('expenses', rows.map(e => e.id));
    const up = db.prepare(`INSERT INTO expenses (id, amount, category_id, note, date, created) VALUES (?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET amount=excluded.amount, category_id=excluded.category_id, note=excluded.note, date=excluded.date, created=excluded.created`);
    rows.forEach(e => up.run(s(e.id, 80), e.amount, s(e.category, 40) || 'other', s(e.note, 200), e.date, int(e.created)));
  },
  load(db) {
    const list = db.prepare('SELECT * FROM expenses ORDER BY created, rowid').all().map(r => ({
      id: r.id, amount: r.amount, category: r.category_id, note: r.note, date: r.date, created: r.created }));
    return list.length ? JSON.stringify(list) : undefined;
  }
};
