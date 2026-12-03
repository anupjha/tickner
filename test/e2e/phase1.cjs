'use strict';
// Launch #1 of the real desktop app: use every feature through the UI.
const path = require('path');
process.env.TICKNER_USER_DATA = process.env.UD;
process.env.TICKNER_DEBUG = '1';
const { app, BrowserWindow } = require('electron');
require('../../electron/main.js');
const { ok, wait, finish } = require('./lib.cjs');

const DRIVER_SRC = require('fs').readFileSync(path.join(__dirname, 'lib.cjs'), 'utf8').match(/const DRIVER = `([\s\S]*?)`;/)[1];

app.whenReady().then(async () => {
  let win; for (let i = 0; i < 60 && !(win = BrowserWindow.getAllWindows()[0]); i++) await wait(100);
  const logs = []; win.webContents.on('console-message', e => { if (e.level === 'error') logs.push(e.message); });
  await wait(1500);
  const run = c => win.webContents.executeJavaScript(c);
  const until = async (expr, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await run(expr)) return true; await wait(100); } return false; };
  await run(DRIVER_SRC);
  await until('!!window.__app');
  const T = (s, ...a) => run(`__t.${s}`.replace('()', '') + (a.length ? '(' + a.map(x => JSON.stringify(x)).join(',') + ')' : ''));
  const q = sel => run(`__t.qa(${JSON.stringify(sel)}).length`);
  const txt = sel => run(`__t.txt(${JSON.stringify(sel)})`);

  ok(await run('typeof window.desktop.db') === 'object', 'desktop bridge is present');
  ok(await q('#views .tab') === 7, 'seven tabs are registered');
  ok(await run(`document.title === 'Tickner' && document.querySelector('h1').textContent === 'Tickner'`), 'page title and heading say Tickner');
  ok(win.getTitle() === 'Tickner' || win.getTitle().length > 0, 'window has a title (' + win.getTitle() + ')');

  // ---------- tasks ----------
  await run(`__t.set('#view-tasks #text','Water plants'); __t.set('#view-tasks #due','2030-01-05'); __t.set('#view-tasks #tags','home, chores'); __t.set('#view-tasks #repeat','weekly'); __t.submit('#view-tasks #add')`);
  ok(await q('#view-tasks li.item') === 1, 'task added through the form');
  ok((await txt('#view-tasks li.item .meta')).includes('Weekly') && (await txt('#view-tasks li.item .meta')).includes('#home'), 'task shows repeat and tag badges');
  await run(`__t.click('#view-tasks li.item .cb')`);
  ok(await q('#view-tasks li.item') === 2, 'completing a weekly task creates the next one');
  ok((await txt('.toast')).includes('Next weekly task added for Jan 12'), 'toast announces the next due date');
  ok(await txt('#view-tasks #count') === '1 task left', 'count shows one task left');
  await run(`__t.clickBtn('#view-tasks #tabs','Completed')`);
  ok(await q('#view-tasks li.item') === 1, 'Completed filter shows 1');
  await run(`__t.clickBtn('#view-tasks #tabs','All')`);
  await run(`__t.dbl('#view-tasks li.item:nth-child(2) .label')`);
  await run(`__t.set('#view-tasks li.item input[type=text]','Water the plants'); __t.key('#view-tasks li.item input[type=text]','Enter')`);
  ok(await run(`__t.qa('#view-tasks li.item .label').map(e=>e.textContent).includes('Water the plants')`), 'edit in place saves with Enter');
  await run(`__t.clickBtn('#view-tasks #tagbar','#home')`);
  ok(await q('#view-tasks li.item') === 2, 'tag chip filters the list');
  await run(`__t.clickBtn('#view-tasks #tagbar','#home')`);

  // ---------- daily plan ----------
  await run(`__t.tab('Daily plan')`);
  ok(await run(`!document.querySelector('#view-plan').hidden && document.querySelector('#view-tasks').hidden`), 'switching tabs shows the plan only');
  const openId = await run(`__app.state.todos.find(t => !t.done).id`);
  await run(`__t.set('#view-plan #bTitle','Deep work'); __t.set('#view-plan #bStart','09:00'); __t.set('#view-plan #bEnd','10:30'); __t.set('#view-plan #bTask', ${JSON.stringify(openId)}); __t.submit('#view-plan #blockForm')`);
  ok(await q('#view-plan .block') === 1, 'block appears on the timeline');
  ok((await txt('#view-plan #planSummary')).includes('1 block · 1h 30m planned'), 'summary shows planned time');
  await run(`__t.click('#view-plan .block .cb')`);
  ok(await run(`__app.state.todos[1].done === true && __app.state.todos.length === 3`), 'ticking the block completes the linked task and spawns the next one');

  // ---------- bookmarks ----------
  await run(`__t.tab('Bookmarks')`);
  await run(`__t.set('#view-marks #mUrl','javascript:alert(1)'); __t.submit('#view-marks #markForm')`);
  ok((await txt('#view-marks #mMsg')).includes('valid'), 'javascript: link is rejected');
  await run(`__t.set('#view-marks #mUrl','example.com/docs'); __t.set('#view-marks #mTitle','Docs'); __t.set('#view-marks #mTags','dev'); __t.submit('#view-marks #markForm')`);
  ok(await q('#view-marks li.mark') === 1, 'bookmark saved');
  await run(`__t.set('#view-marks #mUrl','example.com/docs'); __t.submit('#view-marks #markForm')`);
  ok((await txt('#view-marks #mMsg')).includes('already'), 'duplicate link is refused');
  ok(await run(`(a => a.rel.includes('noopener') && a.href === 'https://example.com/docs' && a.target === '_blank')(__t.q('#view-marks li.mark a.mt'))`), 'link opens safely (noopener, https)');
  await run(`__t.click('#view-marks li.mark button[title="Add to favorites"]')`);
  ok(await run(`__app.state.marks[0].fav === true`), 'favorite toggled');

  // ---------- weekly challenge ----------
  await run(`__t.tab('Challenge')`);
  ok(await q('#view-challenge .chal-card') === 0 && await run(`!document.querySelector('#view-challenge').hidden`), 'challenge tab opens with no challenges');
  await run(`__t.set('#view-challenge #cTitle','Drink water'); __t.set('#view-challenge #cTarget','3'); __t.set('#view-challenge #cUnit','glasses'); __t.set('#view-challenge #cGoal','1'); __t.submit('#view-challenge #cForm')`);
  ok(await q('#view-challenge .chal-card') === 1 && await q('#view-challenge .cday') === 7, 'challenge added with seven day cells');
  await run(`__t.set('#view-challenge #cTitle','drink WATER'); __t.submit('#view-challenge #cForm')`);
  ok((await txt('#view-challenge #cMsg')).includes('already'), 'duplicate name in the same week is refused');
  await run(`__t.click('#view-challenge #cTemplates button:nth-of-type(2)'); __t.submit('#view-challenge #cForm')`);   // quick start: "Walk" (goal 5 days)
  ok(await q('#view-challenge .chal-card') === 2, 'quick-start template creates a challenge');
  ok(await run(`document.querySelector('#views .tab-badge') && document.querySelector('#views .tab-badge').textContent === '2'`), 'the tab shows 2 challenges still to log today');
  ok(await run(`__t.qa('#view-challenge .chal-card')[0].querySelectorAll('.cday.future').length === __t.qa('#view-challenge .chal-card')[0].querySelectorAll('.cday:disabled').length`), 'future days are disabled');
  await run(`__t.click('#view-challenge .chal-card:nth-child(1) .cday.today'); __t.click('#view-challenge .chal-card:nth-child(1) .cday.today')`);
  ok((await txt('#view-challenge .chal-card:nth-child(1) .cday.today .dc')) === '2/3', 'two taps log 2 of 3 glasses');
  await run(`__t.click('#view-challenge .chal-card:nth-child(1) .cday-minus')`);
  ok(await run(`Object.values(__app.state.challenges[0].entries)[0] === 1`), 'the minus button removes one');
  await run(`__t.click('#view-challenge .chal-card:nth-child(1) .cday.today'); __t.click('#view-challenge .chal-card:nth-child(1) .cday.today')`);
  ok(await run(`__t.q('#view-challenge .chal-card:nth-child(1) .cday.today').classList.contains('done')`), 'reaching the daily target marks the day done');
  ok((await txt('.toast')).includes('Goal met: Drink water'), 'meeting the weekly goal is celebrated');
  ok((await txt('#view-challenge .chal-card:nth-child(1) .chal-ok')).includes('Goal met'), 'card shows "Goal met"');
  ok((await txt('#view-challenge #cSummary')).startsWith('1 of 2 goals met'), 'summary counts goals met');
  await run(`__t.click('#view-challenge .chal-card:nth-child(2) .cday.today')`);
  ok(await run(`!document.querySelector('#views .tab-badge')`), 'the tab badge disappears once today is fully logged');
  await run(`__t.click('#view-challenge .chal-card:nth-child(2) button[title="Repeat next week"]')`);
  ok((await txt('.toast')).startsWith('Added to'), 'a challenge can be repeated next week');
  await run(`__t.click('#view-challenge #cNext')`);
  ok(await run(`__t.qa('#view-challenge .chal-card').length === 1 && __t.qa('#view-challenge .cday').every(b => b.disabled)`), 'next week shows the copy; nothing can be logged in the future');
  await run(`__t.click('#view-challenge #cThis')`);
  ok(await run(`__app.state.challenges.length === 3`), 'three challenge-weeks are stored');

  // ---------- scratch pad ----------
  await run(`__t.tab('Scratch pad')`);
  ok(await run(`!document.querySelector('#nEmpty').hidden`), 'empty state is shown');
  await run(`__t.click('#nNew'); __t.set('#nText','Groceries\\nmilk, eggs')`); await wait(600);
  await run(`__t.click('#nNew'); __t.set('#nText','Ideas\\n- ship it')`); await wait(600);
  ok(await q('#nList .note-item') === 2, 'two notes are listed');
  await run(`__t.click('#nPin')`);
  ok(await run(`__t.qa('#nList .ni-title')[0].textContent.trim()`) === 'Ideas', 'pinned note moves to the top');
  await run(`__t.click('#nDel')`);
  ok(await run(`document.querySelector('dialog').open`), 'delete asks for confirmation');
  await run(`__t.clickBtn('dialog','Delete')`);
  ok(await q('#nList .note-item') === 1, 'note deleted');
  await run(`__t.click('#nNew')`); await run(`__t.tab('Tasks')`);
  ok(await run(`__app.state.notes.length === 1`), 'blank note is discarded when leaving the tab');
  await run(`__t.tab('Scratch pad')`);

  // ---------- expenses ----------
  await run(`__t.tab('Expenses')`);
  ok(await q('#view-expenses .exp-row') === 0 && (await txt('#view-expenses #xList')).includes('No expenses yet'), 'expenses tab starts empty');
  await run(`__t.set('#view-expenses #xAmount','abc'); __t.submit('#view-expenses #xForm')`);
  ok((await txt('#view-expenses #xMsg')).includes('greater than zero'), 'an invalid amount is refused');
  await run(`__t.set('#view-expenses #xAmount','12.50'); __t.set('#view-expenses #xCat','food'); __t.set('#view-expenses #xNote','Lunch'); __t.submit('#view-expenses #xForm')`);
  await run(`__t.set('#view-expenses #xAmount','40'); __t.set('#view-expenses #xCat','transport'); __t.set('#view-expenses #xNote','Metro card'); __t.submit('#view-expenses #xForm')`);
  ok(await q('#view-expenses .exp-row') === 2, 'two expenses are logged');
  ok(await run(`__app.state.expenses.map(e => e.amount).sort((a, b) => a - b).join() === '1250,4000'`), 'amounts are stored as whole cents');
  ok((await txt('#view-expenses .exp-stat:nth-child(1) .sv')).includes('52.50'), 'the month total adds up to 52.50');
  ok((await txt('#view-expenses .exp-stat:nth-child(1) .sv')).includes('₹') && await run(`__app.state.expenseCfg.currency === 'INR'`) && (await run(`__t.q('#view-expenses #xAmount').placeholder`)).includes('INR'), 'amounts are shown in Indian rupees by default');
  ok(await q('#view-expenses .exp-cat') === 2 && await q('#view-expenses .exp-bars i') >= 28, 'breakdown has a row per category and a bar per day');
  ok(await run(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`), 'the expenses page doesn’t overflow horizontally');
  await run(`__t.click('#view-expenses .exp-cat')`);
  ok(await q('#view-expenses .exp-row') === 1 && (await txt('#view-expenses #xClear')).includes('Transport'), 'clicking a category filters the list');
  await run(`__t.click('#view-expenses #xClear')`);
  ok(await q('#view-expenses .exp-row') === 2, 'the filter can be cleared');
  await run(`__t.click('#view-expenses .exp-row button[title="Edit"]')`);
  await run(`(() => { document.querySelector('dialog input[type=text]').value = '45'; __t.clickBtn('dialog', 'Save'); })()`);
  ok(await run(`__app.state.expenses.some(e => e.amount === 4500)`), 'editing an expense saves the change');
  await run(`__t.click('#view-expenses #xManage')`);
  ok(await run(`document.querySelector('dialog').open && document.querySelectorAll('dialog .cat-row').length === 10`), 'the category manager lists the 10 default categories');
  await run(`(() => { document.querySelectorAll('dialog .cat-row')[0].querySelectorAll('input[type=text]')[1].value = '20'; __t.clickBtn('dialog', 'Add category'); })()`);
  await run(`(() => { const rows = document.querySelectorAll('dialog .cat-row'); rows[rows.length - 1].querySelector('input[type=text]').value = 'Pets'; __t.clickBtn('dialog', 'Save'); })()`);
  ok(await run(`__app.state.expenseCfg.categories.length === 11 && __app.state.expenseCfg.categories[0].budget === 2000`), 'a new category and a 20.00 budget were saved');
  ok((await txt('#view-expenses .exp-stat:nth-child(4) .sl')) === 'Budget' && (await txt('#view-expenses #xBreak')).includes('left of'), 'budgets show on the stat card and the breakdown');
  await run(`(() => { const pets = __app.state.expenseCfg.categories.find(c => c.name === 'Pets').id; __t.set('#view-expenses #xCat', pets); __t.set('#view-expenses #xAmount', '5.25'); __t.set('#view-expenses #xNote', 'Treats'); __t.submit('#view-expenses #xForm'); })()`);
  ok(await run(`__app.state.expenses.length === 3 && __t.qa('#view-expenses .exp-row').length === 3`), 'an expense in the new category is logged');
  ok(await run(`(() => { const x = __app.expenses, csv = x.toCsv(x.filterExpenses({ month: x.thisMonth() })); return csv.charCodeAt(0) === 0xFEFF && csv.includes('Metro card') && csv.includes('Pets') && csv.includes('45.00'); })()`), 'CSV export contains the month’s expenses');
  await run(`(() => { __t.set('#view-expenses #xAmount', '10'); __t.set('#view-expenses #xNote', 'Old'); __t.set('#view-expenses #xDate', __app.expenses.addMonths(__app.expenses.thisMonth(), -1) + '-05'); __t.submit('#view-expenses #xForm'); })()`);
  ok(!(await txt('#view-expenses #xMonth')).includes('This month') && await q('#view-expenses .exp-row') === 1, 'adding an older expense jumps to its month');
  await run(`__t.click('#view-expenses #xThis')`);
  ok((await txt('#view-expenses .exp-stat:nth-child(1) .ss')).includes('vs'), 'this month compares with last month');
  ok(await run(`__app.state.expenses.length === 4`), 'four expenses are stored');

  // ---------- vault ----------
  await run(`__t.tab('Vault')`);
  ok((await txt('#vaultRoot h2')) === 'Create your vault', 'vault starts at setup');
  await run(`(() => { const i = __t.qa('#vaultRoot input[type=password]'); i[0].value = 'short'; i[1].value = 'short'; __t.click('#vaultRoot input[type=checkbox]'); __t.submit('#vaultRoot form'); })()`);
  ok((await txt('#vaultRoot .v-err')).includes('10 characters'), 'short master password rejected');
  await run(`(() => { const i = __t.qa('#vaultRoot input[type=password]'); i[0].value = 'correct horse battery'; i[1].value = 'correct horse battery'; __t.submit('#vaultRoot form'); })()`);
  ok(await until('__app.session.isUnlocked()'), 'vault created and unlocked');
  await until(`!!document.querySelector('#vaultRoot .v-tools')`);
  await run(`__t.clickBtn('#vaultRoot .v-tools','Add')`);
  await run(`(() => { __t.set('dialog input[placeholder^="e.g."]','GitHub'); __t.set('dialog input[placeholder="Username or email"]','octo@example.com'); __t.set('dialog input[type=password]','S3cr3t-Pa55!'); __t.clickBtn('dialog','Save'); })()`);
  ok(await until(`document.querySelectorAll('#vaultRoot .vcard').length === 1`), 'secret saved and listed');
  ok((await txt('#vaultRoot .vv.mono')).startsWith('••'), 'secret is masked by default');
  ok(await until(`document.querySelector('#dlgBody').children.length === 0`, 3000), 'dialog contents are wiped after closing');
  await run(`__t.click('#vaultRoot .vcard button[title="Show"]')`);
  ok((await txt('#vaultRoot .vv.mono')) === 'S3cr3t-Pa55!', 'reveal shows the secret');
  await run(`__t.clickBtn('#vaultRoot .v-tools','Lock')`);
  ok(await run(`!__app.session.isUnlocked() && document.querySelector('#vaultRoot h2').textContent === 'Vault locked'`), 'lock clears the session and shows the lock screen');
  await run(`__t.set('#vaultRoot input[type=password]','wrong password!'); __t.submit('#vaultRoot form')`);
  ok(await until(`(document.querySelector('#vaultRoot .v-err')||{}).textContent.includes("didn")`), 'wrong password is refused');
  await run(`__t.set('#vaultRoot input[type=password]','correct horse battery'); __t.submit('#vaultRoot form')`);
  ok(await until(`__app.session.isUnlocked()`, 30000), 'right password unlocks (after the throttle delay)');

  // ---------- backup / theme / native menu ----------
  const exp = await run(`JSON.stringify(__app.backup.buildExport())`);
  ok(!exp.includes('S3cr3t') && JSON.parse(exp).data.vault.data.length > 20, 'export contains the vault only as ciphertext');
  ok(await run(`(() => { const c = __app.backup.cleanImport(JSON.parse(${JSON.stringify(exp)})); return __app.backup.total(__app.backup.applyImport(c, 'merge')) === 0; })()`), 'importing your own export adds nothing');
  await run(`__t.click('#theme')`);
  const theme = await run(`document.documentElement.dataset.theme`);
  win.webContents.send('menu', 'view:notes'); await wait(300);
  ok(await run(`document.querySelector('#view-notes').hidden === false`), 'native menu command switches view');
  win.webContents.send('menu', 'note:new'); await wait(300);
  ok(await run(`document.activeElement.id === 'nText'`), 'native "New Note" command focuses a new note');
  ok(logs.length === 0, 'no console errors' + (logs.length ? ': ' + logs.join(' | ') : ''));
  require('fs').writeFileSync(path.join(process.env.UD, 'theme.txt'), theme);
  await wait(500);
  finish();
});
