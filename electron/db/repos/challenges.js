'use strict';
const { DATE, s, int, hasId } = require('../sanitize');

module.exports = {
  key: 'todos.challenges.v1',
  save(db, arr, h) {
    const rows = (Array.isArray(arr) ? arr : []).filter(c => hasId(c) && DATE.test(c.week) && typeof c.title === 'string' && c.title);
    h.prune('challenges', rows.map(c => c.id));   // removing a challenge also removes its logged days (ON DELETE CASCADE)
    const up = db.prepare(`INSERT INTO challenges (id, series_id, position, title, unit, target, goal_days, week, created) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET series_id=excluded.series_id, position=excluded.position, title=excluded.title, unit=excluded.unit,
      target=excluded.target, goal_days=excluded.goal_days, week=excluded.week, created=excluded.created`);
    rows.forEach((c, i) => up.run(s(c.id, 80), s(c.seriesId, 80) || s(c.id, 80), i, s(c.title, 60), s(c.unit, 20),
      Math.min(99, Math.max(1, int(c.target, 1))), Math.min(7, Math.max(1, int(c.goalDays, 7))), c.week, int(c.created)));
    // the logged days are small: rewrite them all
    db.exec('DELETE FROM challenge_entries');
    const ins = db.prepare('INSERT INTO challenge_entries (challenge_id, day, count) VALUES (?,?,?)');
    rows.forEach(c => {
      if (!c.entries || typeof c.entries !== 'object') return;
      for (const [day, n] of Object.entries(c.entries)) if (DATE.test(day) && Number.isInteger(n) && n > 0 && n <= 99) ins.run(s(c.id, 80), day, n);
    });
  },
  load(db) {
    const rows = db.prepare('SELECT * FROM challenges ORDER BY position').all();
    if (!rows.length) return undefined;
    const byId = new Map(rows.map(r => [r.id, { id: r.id, seriesId: r.series_id, title: r.title, unit: r.unit, target: r.target, goalDays: r.goal_days, week: r.week, entries: {}, created: r.created }]));
    for (const e of db.prepare('SELECT * FROM challenge_entries').all()) { const c = byId.get(e.challenge_id); if (c) c.entries[e.day] = e.count; }
    return JSON.stringify([...byId.values()]);
  }
};
