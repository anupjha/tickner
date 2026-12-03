// Expenses view: log spending with a category, see the month at a glance, track budgets, export CSV.
// Money rules, totals and CSV live in services/expenses.js.
import './expenses.css';
import { el, scope } from '../../core/dom.js';
import { on } from '../../core/bus.js';
import { state } from '../../core/store.js';
import { toast, iconBtn, closeDialog } from '../../core/ui.js';
import { exportFile } from '../../core/export.js';
import { today, parseDay } from '../../core/dates.js';
import { plural } from '../../core/util.js';
import * as X from '../../services/expenses.js';
import { openEditor, openCategories, fillCategorySelect, AMOUNT_ERROR, DATE_ERROR } from './dialogs.js';

export const id = 'expenses';
export const label = 'Expenses';

const TEMPLATE = `
<div class="exp-head">
  <div class="day-nav">
    <button class="btn btn-outline btn-icon" id="xPrev" type="button" aria-label="Previous month"><span data-i="left"></span></button>
    <button class="btn btn-outline" id="xThis" type="button">This month</button>
    <button class="btn btn-outline btn-icon" id="xNext" type="button" aria-label="Next month"><span data-i="right"></span></button>
  </div>
  <h2 class="serif" id="xMonth"></h2>
  <div class="exp-head-actions">
    <button class="btn btn-outline" id="xManage" type="button"><span data-i="sliders"></span>Categories</button>
    <button class="btn btn-outline" id="xCsv" type="button" title="Export the expenses shown below as CSV"><span data-i="download"></span>CSV</button>
  </div>
</div>
<div class="exp-stats" id="xStats"></div>
<div class="card card-pad">
  <form class="add" id="xForm">
    <input class="input" id="xAmount" type="text" inputmode="decimal" aria-label="Amount" autocomplete="off" required style="flex:0 0 130px">
    <select class="input" id="xCat" aria-label="Category"></select>
    <input class="input" id="xDate" type="date" aria-label="Date" required>
    <input class="input" id="xNote" type="text" placeholder="Note (optional)" aria-label="Note" autocomplete="off" style="flex:1 1 160px">
    <button class="btn btn-default" type="submit"><span data-i="plus"></span>Add</button>
  </form>
  <p class="form-msg" id="xMsg" hidden></p>
</div>
<div class="card card-pad exp-break" id="xBreak"></div>
<div class="exp-tools">
  <input class="input" id="xSearch" type="search" placeholder="Search notes or categories" aria-label="Search expenses">
  <button class="tagchip" id="xClear" type="button" hidden></button>
</div>
<div id="xList"></div>
<div class="footer"><span id="xCount"></span><span>Stored on this device</span></div>`;

let $, active = false;
let month = X.thisMonth(), category = null, query = '';

const money = X.formatMoney;
const shortMonth = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'short' }); };

export function mount(section) {
  $ = scope(section);
  section.innerHTML = TEMPLATE;
  $('xDate').value = today();
  refreshCategories();
  $('xPrev').onclick = () => { month = X.addMonths(month, -1); render(); };
  $('xNext').onclick = () => { month = X.addMonths(month, 1); render(); };
  $('xThis').onclick = () => { month = X.thisMonth(); render(); };
  $('xManage').onclick = () => openCategories(() => { category = null; refreshCategories(); render(); });
  $('xCsv').onclick = () => exportFile(`tickner-expenses-${month}.csv`, X.toCsv(visibleList()), 'Export expenses');
  $('xSearch').oninput = e => { query = e.target.value; render(); };
  $('xClear').onclick = () => { category = null; render(); };
  $('xForm').onsubmit = onSubmit;
  $('xAmount').oninput = () => { $('xMsg').hidden = true; };
  on('day:changed', () => { if (active) render(); });
}
export function show() { active = true; refreshCategories(); render(); }
export function hide() { active = false; }
export function reset() { month = X.thisMonth(); category = null; query = ''; $('xSearch').value = ''; refreshCategories(); }

function refreshCategories() {
  fillCategorySelect($('xCat'), $('xCat').value);
  $('xAmount').placeholder = `Amount (${X.currency()})`;
}

function onSubmit(e) {
  e.preventDefault();
  const r = X.addExpense({ amount: $('xAmount').value, category: $('xCat').value, date: $('xDate').value, note: $('xNote').value });
  if (r.error) { $('xMsg').textContent = r.error === 'amount' ? AMOUNT_ERROR : DATE_ERROR; $('xMsg').hidden = false; return; }
  $('xMsg').hidden = true;
  $('xAmount').value = ''; $('xNote').value = '';   // category and date stay, for entering several in a row
  month = X.monthOf(r.expense.date);                  // jump to the month the expense belongs to
  render(); $('xAmount').focus();
}

const visibleList = () => X.filterExpenses({ month, category, q: query });

function render() {
  const current = X.thisMonth();
  $('xMonth').textContent = X.monthLabel(month) + (month === current ? ' · This month' : '');
  const summary = X.summarize(month);
  renderStats(summary);
  renderBreakdown(summary);
  renderList();
}

function stat(labelText, value, sub, subClass = '') {
  return el('div', { className: 'exp-stat' }, el('div', { className: 'sl', textContent: labelText }), el('div', { className: 'sv', textContent: value, title: value }), el('div', { className: 'ss ' + subClass, textContent: sub }));
}

function renderStats(s) {
  const cards = [];
  let change = plural(s.count, 'expense'), cls = '';
  if (s.deltaPct !== null && s.total) { change = `${s.deltaPct >= 0 ? '▲' : '▼'} ${Math.abs(s.deltaPct)}% vs ${shortMonth(X.addMonths(month, -1))}`; cls = s.deltaPct > 0 ? 'up' : s.deltaPct < 0 ? 'down' : ''; }
  cards.push(stat('Spent', money(s.total), change, cls));
  cards.push(stat('Daily average', money(s.dailyAvg), month === X.thisMonth() ? 'so far this month' : month < X.thisMonth() ? 'over the month' : 'not started'));
  const top = s.top && X.categoryOf(s.top.id);
  cards.push(stat('Top category', top ? top.name : '—', top ? `${money(s.top.amount)} · ${Math.round(s.top.amount / s.total * 100)}%` : 'nothing logged yet'));
  const budgets = X.budgetRows(s);
  if (budgets.length) {
    const budget = budgets.reduce((a, b) => a + b.budget, 0), spent = budgets.reduce((a, b) => a + b.spent, 0);
    cards.push(stat('Budget', spent > budget ? `${money(spent - budget)} over` : `${money(budget - spent)} left`, `${money(spent)} of ${money(budget)}`, spent > budget ? 'up' : ''));
  } else {
    const largest = s.items.reduce((m, e) => (e.amount > (m ? m.amount : 0) ? e : m), null);
    cards.push(stat('Largest', largest ? money(largest.amount) : '—', largest ? (largest.note || X.categoryOf(largest.category).name) : 'no budgets set'));
  }
  $('xStats').replaceChildren(...cards);
}

function renderBreakdown(s) {
  const box = $('xBreak');
  const budgets = Object.fromEntries(X.budgetRows(s).map(r => [r.category.id, r]));
  const ids = [...new Set([...Object.keys(s.byCategory), ...Object.keys(budgets)])]
    .sort((a, b) => (s.byCategory[b] || 0) - (s.byCategory[a] || 0));
  if (!ids.length) { box.replaceChildren(el('h3', { textContent: 'By category' }), el('div', { className: 'empty' }, el('p', { className: 'serif', textContent: 'No expenses this month' }), el('span', { textContent: 'Add one above to see where your money goes.' }))); return; }

  const max = Math.max(...ids.map(i => s.byCategory[i] || 0), 1);
  const rows = ids.map(cid => {
    const cat = X.categoryOf(cid), spent = s.byCategory[cid] || 0, b = budgets[cid];
    const fill = el('i'); fill.style.width = (spent / max * 100) + '%'; fill.style.background = cat.color;
    const row = el('button', { type: 'button', className: 'exp-cat' },
      el('span', { className: 'cn' }, dot(cat.color), el('span', { textContent: cat.name })),
      el('span', { className: 'ca', textContent: s.total ? `${money(spent)} · ${Math.round(spent / s.total * 100)}%` : money(spent) }),
      el('div', { className: 'exp-track' }, fill));
    row.setAttribute('aria-pressed', category === cid);
    row.onclick = () => { category = category === cid ? null : cid; render(); };
    if (b) {
      const bar = el('i'); bar.style.width = Math.min(100, b.ratio * 100) + '%'; bar.style.background = b.over ? 'var(--destructive)' : cat.color;
      row.append(el('div', { className: 'exp-budget' + (b.over ? ' over' : '') }, el('div', { className: 'exp-track' }, bar),
        el('span', { textContent: b.over ? `${money(-b.left)} over ${money(b.budget)}` : `${money(b.left)} left of ${money(b.budget)}` })));
    }
    return row;
  });

  const bars = el('div', { className: 'exp-bars' });
  const maxDay = Math.max(...s.daily, 1), todayNum = month === X.thisMonth() ? Number(today().slice(8)) : 0;
  s.daily.forEach((v, i) => {
    const bar = el('i', { className: (v ? '' : 'zero') + (i + 1 === todayNum ? ' today' : '') });
    if (v) bar.style.height = Math.max(4, v / maxDay * 100) + '%';
    bar.title = `${parseDay(month + '-' + String(i + 1).padStart(2, '0')).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${money(v)}`;
    bars.append(bar);
  });
  const axis = el('div', { className: 'exp-axis' }, el('span', { textContent: '1' }), el('span', { textContent: String(Math.round(s.daily.length / 2)) }), el('span', { textContent: String(s.daily.length) }));
  box.replaceChildren(el('h3', { textContent: 'By category' }), ...rows, el('h3', { textContent: 'By day', style: 'margin-top:18px' }), bars, axis);
}

const dot = color => { const d = el('span', { className: 'exp-dot' }); d.style.background = color; return d; };

function renderList() {
  const list = visibleList(), clear = $('xClear');
  clear.hidden = !category;
  if (category) clear.textContent = 'Showing: ' + X.categoryOf(category).name + '  ✕';
  const groups = X.groupByDate(list);
  if (!groups.length) {
    const e = el('div', { className: 'empty' }, el('p', { className: 'serif', textContent: state.expenses.length ? 'No matching expenses' : 'No expenses yet' }),
      el('span', { textContent: state.expenses.length ? 'Try another month, search or category.' : 'Enter an amount above and press Add.' }));
    $('xList').replaceChildren(e);
  } else {
    $('xList').replaceChildren(...groups.map(g => {
      const rows = el('ul');
      g.items.forEach(e => rows.append(rowFor(e)));
      return el('div', { className: 'exp-group' },
        el('div', { className: 'exp-ghead' }, el('span', { textContent: parseDay(g.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) }), el('span', { textContent: money(g.total) })), rows);
    }));
  }
  const n = X.inMonth(month).length;
  $('xCount').textContent = plural(n, 'expense') + (list.length !== n ? ` · ${list.length} shown` : '');
}

function rowFor(e) {
  const cat = X.categoryOf(e.category);
  return el('li', { className: 'exp-row' }, dot(cat.color),
    el('div', { className: 'exp-main' }, el('div', { className: 'en', textContent: e.note || cat.name }), el('div', { className: 'ec', textContent: e.note ? cat.name : '' })),
    el('span', { className: 'exp-amt', textContent: money(e.amount) }),
    iconBtn('pencil', 'Edit', '', () => openEditor(e, render)),
    iconBtn('trash', 'Delete', 'destructive', () => { X.removeExpense(e.id); toast('Expense deleted'); render(); }));
}
