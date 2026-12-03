'use strict';
// Someone who already uses the app updates to this version: the bell must announce what's new. No update feed is configured here.
const path = require('path');
const { openStore } = require('../../electron/db');
// an existing install: has data, but no notification state yet
const seed = openStore(path.join(process.env.UD, 'tickner.db'));
seed.save('todos.v1', JSON.stringify([{ id: 'a', text: 'I was already using the app', done: false }]));
seed.close();

const { DatabaseSync } = require('node:sqlite');
const { ok, wait, boot, finish } = require('./lib.cjs');
(async () => {
  const { CHANGELOG } = await import(require('url').pathToFileURL(path.join(__dirname, '..', '..', 'src', 'changelog.js')).href);
  const news = CHANGELOG.filter(r => r.version !== '1.0.0'), latest = CHANGELOG[0].version;   // everything after the 1.0.0 baseline
  const bullets = news.reduce((a, r) => a + r.highlights.length, 0);
  const { win, run, until } = await boot();
  ok(await run(`document.querySelector('.bell-count').hidden === false && document.querySelector('.bell-count').textContent === '${news.length}'`), `bell shows ${news.length} unread after the upgrade`);
  ok((await run(`document.querySelector('.toast').textContent`)).startsWith('Updated to ' + latest), 'a toast mentions the update');
  await run(`document.querySelector('.bell').click()`);
  ok(await run(`document.querySelector('dialog').open && document.querySelector('#dlgTitle').textContent === 'Notifications'`), 'clicking the bell opens the notification panel');
  ok(await run(`document.querySelector('.notif-title').textContent.startsWith('What’s new in ${latest}') && document.querySelectorAll('.notif-title').length === ${news.length}`), 'panel lists the release notes, newest first');
  ok(await run(`!!document.querySelector('.notif-item.unread .notif-new') && document.querySelectorAll('.notif-bullets li').length === ${bullets}`), 'new item is highlighted and shows its highlights');
  ok(await run(`document.querySelector('.bell-count').hidden === true`), 'opening the panel marks everything as read');
  ok(await run(`document.querySelector('.notif-settings').textContent.includes('aren’t set up')`), 'settings explain that update checks need a feed');
  // settings toggle persists
  await run(`document.querySelector('.notif-settings details, details.notif-settings').open = true; document.querySelector('.pref input').click()`);
  ok(await run(`__app.state.notify.prefs.newFeatures === false`), 'turning a preference off is saved');
  await run(`document.querySelector('.pref input').click()`);
  await run(`__t.clickBtn('dialog','Close')`); await wait(300);
  await run(`document.querySelector('.bell').click()`);
  ok(await run(`!document.querySelector('.notif-item.unread')`), 'reopening shows it as read');
  await run(`document.querySelector('.notif-item button[title="Dismiss"]').click()`);
  ok(await run(`document.querySelectorAll('.notif-item').length === ${news.length - 1}`), 'dismissing removes one notification');
  for (let i = 1; i < news.length; i++) await run(`document.querySelector('.notif-item button[title="Dismiss"]').click()`);
  ok(await run(`document.querySelector('.notif-empty') !== null`), 'dismissing the rest leaves the "all caught up" message');
  await run(`__t.clickBtn('dialog','Close')`);
  win.webContents.send('menu', 'updates:check'); await wait(1200);
  ok((await run(`document.querySelector('.toast').textContent`)).includes('aren’t set up'), 'Help > Check for Updates explains when no feed is configured');
  win.webContents.send('menu', 'notifications:open'); await wait(400);
  ok(await run(`document.querySelector('dialog').open`), 'Help > What’s New opens the panel');
  await wait(500);
  const db = new DatabaseSync(path.join(process.env.UD, 'tickner.db'), { readOnly: true });
  const saved = JSON.parse(db.prepare("SELECT value FROM meta WHERE name='notify.v1'").get().value);
  ok(saved.seenVersion === latest && saved.items.length === 0, 'notification state is stored in SQLite (seenVersion ' + latest + ')');
  db.close();
  finish();
})();
