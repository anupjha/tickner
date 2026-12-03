// Weekly challenge view: set challenges for a week (Mon-Sun) and log them day by day. Rules live in services/challenges.js.
import './challenge.css';
import { el, scope } from '../../core/dom.js';
import { svg } from '../../core/icons.js';
import { on, emit } from '../../core/bus.js';
import { toast, iconBtn, openDialog, closeDialog, dlgBtn, field } from '../../core/ui.js';
import { today, parseDay, addDays } from '../../core/dates.js';
import { plural } from '../../core/util.js';
import * as C from '../../services/challenges.js';

export const id = 'challenge';
export const label = 'Challenge';
export const badge = () => C.needsLogging();   // shown on the tab: challenges still to log today

const TEMPLATE = `
<div class="chal-head">
  <div class="day-nav">
    <button class="btn btn-outline btn-icon" id="cPrev" type="button" aria-label="Previous week"><span data-i="left"></span></button>
    <button class="btn btn-outline" id="cThis" type="button">This week</button>
    <button class="btn btn-outline btn-icon" id="cNext" type="button" aria-label="Next week"><span data-i="right"></span></button>
  </div>
  <h2 class="serif" id="cWeek"></h2>
</div>
<div class="chal-summary" id="cSummary"></div>
<div id="cBanner"></div>
<div class="card card-pad">
  <form class="add" id="cForm">
    <input class="input" id="cTitle" type="text" placeholder="New challenge, e.g. Drink water" aria-label="Challenge name" required>
    <input class="input" id="cTarget" type="number" min="1" max="99" value="1" aria-label="Times per day" title="Times per day" style="flex:0 0 84px">
    <input class="input" id="cUnit" type="text" placeholder="Unit (optional)" aria-label="Unit, for example glasses" style="flex:1 1 110px">
    <select class="input" id="cGoal" aria-label="Goal: days per week"></select>
    <button class="btn btn-default" type="submit"><span data-i="plus"></span>Add</button>
  </form>
  <p class="form-msg" id="cMsg" hidden></p>
  <div class="chal-templates" id="cTemplates"></div>
</div>
<ul id="cList" style="margin-top:14px"></ul>
<details class="chal-history" id="cHistory"><summary>Past weeks</summary><div id="cHistoryList"></div></details>`;

const ERRORS = { title: 'Give the challenge a name.', duplicate: 'You already have a challenge with that name this week.', full: `A week can hold up to ${C.MAX_PER_WEEK} challenges.` };

let $, active = false;
let week = C.thisWeek(), bannerDismissed = false;

const goalSelect = (select, value = 7) => {
  select.replaceChildren(...[1, 2, 3, 4, 5, 6, 7].map(n => el('option', { value: n, textContent: `Goal: ${n} ${n === 1 ? 'day' : 'days'} a week`, selected: n === value })));
  return select;
};
const weekday = d => parseDay(d).toLocaleDateString(undefined, { weekday: 'short' });

export function mount(section) {
  $ = scope(section);
  section.innerHTML = TEMPLATE;
  goalSelect($('cGoal'));
  $('cPrev').onclick = () => { week = addDays(week, -7); render(); };
  $('cNext').onclick = () => { week = addDays(week, 7); render(); };
  $('cThis').onclick = () => { week = C.thisWeek(); render(); };
  $('cForm').onsubmit = e => {
    e.preventDefault();
    const r = C.addChallenge({ title: $('cTitle').value, target: $('cTarget').value, unit: $('cUnit').value, goalDays: $('cGoal').value }, week);
    if (r.error) { $('cMsg').textContent = ERRORS[r.error]; $('cMsg').hidden = false; return; }
    $('cMsg').hidden = true; $('cForm').reset(); goalSelect($('cGoal')); render(); $('cTitle').focus();
  };
  $('cTitle').oninput = () => { $('cMsg').hidden = true; };
  $('cTemplates').replaceChildren(el('span', { textContent: 'Quick start:' }), ...C.TEMPLATES.map(t => {
    const b = el('button', { className: 'tagchip', type: 'button', textContent: t.title, title: `${t.target > 1 ? t.target + ' ' + t.unit : 'Daily'}, goal ${t.goalDays} days a week` });
    b.onclick = () => { $('cTitle').value = t.title; $('cTarget').value = t.target; $('cUnit').value = t.unit; goalSelect($('cGoal'), t.goalDays); $('cTitle').focus(); };
    return b;
  }));
  on('day:changed', () => { emit('tabs:refresh'); if (active) render(); });
}
export function show() { active = true; render(); }
export function hide() { active = false; }
export function reset() { week = C.thisWeek(); bannerDismissed = false; }

function render() {
  const current = C.thisWeek();
  $('cWeek').textContent = C.weekLabel(week) + (week === current ? ' · This week' : week > current ? ' · Upcoming' : '');
  renderSummary(current);
  renderBanner(current);
  const items = C.forWeek(week);
  if (items.length) $('cList').replaceChildren(...items.map(card));
  else $('cList').replaceChildren(el('div', { className: 'empty' }, el('p', { className: 'serif', textContent: 'No challenges this week' }), el('span', { textContent: 'Add one above, or tap a quick start.' })));
  renderHistory(current);
  emit('tabs:refresh');
}

function renderSummary(current) {
  const s = C.weekSummary(week);
  if (!s.total) { $('cSummary').textContent = 'Pick a challenge for the week, then tick it off day by day.'; return; }
  let text = `${s.met} of ${plural(s.total, 'goal')} met`;
  if (week === current) { const n = C.needsLogging(); text += n ? ` · ${n} to log today` : ' · all logged for today'; }
  $('cSummary').textContent = text;
}

// at the start of a new week: offer to repeat last week's challenges
function renderBanner(current) {
  const prev = addDays(week, -7), last = C.forWeek(prev);
  if (week !== current || C.forWeek(week).length || !last.length || bannerDismissed) { $('cBanner').replaceChildren(); return; }
  $('cBanner').replaceChildren(el('div', { className: 'chal-banner' },
    el('span', { textContent: `Last week you had ${plural(last.length, 'challenge')}. Start them again this week?` }),
    el('button', { className: 'btn btn-default sm-text', type: 'button', textContent: 'Repeat them', onclick: () => { const n = C.carryAll(prev, week).length; toast(`Started ${plural(n, 'challenge')} for this week`); render(); } }),
    el('button', { className: 'btn btn-ghost sm-text', type: 'button', textContent: 'Not now', onclick: () => { bannerDismissed = true; render(); } })));
}

function renderHistory(current) {
  const rows = C.history(current, 6);
  $('cHistory').hidden = !rows.length;
  $('cHistoryList').replaceChildren(...rows.map(r => {
    const dots = el('span', { className: 'hd' }, ...r.items.map(c => el('i', { className: C.isMet(c) ? 'on' : '', title: c.title })));
    const b = el('button', { className: 'chal-hrow', type: 'button' }, el('span', { className: 'hw', textContent: C.weekLabel(r.week) }), dots, el('span', { textContent: `${r.met}/${r.total} met` }));
    b.onclick = () => { week = r.week; render(); window.scrollTo({ top: 0 }); };
    return b;
  }));
}

function dayCell(c, d) {
  const now = today(), state = C.dayState(c, d, now), n = C.count(c, d), wrap = el('div', { className: 'cday-wrap' });
  const b = el('button', { type: 'button', className: 'cday ' + state + (d === now ? ' today' : '') });
  b.disabled = state === 'future';
  const sub = el('span', { className: 'dc' });
  if (state === 'done') sub.innerHTML = svg('check', 13, 3); else if (c.target > 1) sub.textContent = `${n}/${c.target}`;
  b.append(el('span', { className: 'dw', textContent: weekday(d) }), el('span', { className: 'dn', textContent: parseDay(d).getDate() }), sub);
  b.setAttribute('aria-label', `${weekday(d)} ${parseDay(d).getDate()}: ${n} of ${c.target}${c.unit ? ' ' + c.unit : ''}`);
  b.title = c.target > 1 ? 'Click to add one' : 'Click to mark done';
  b.onclick = () => {
    const r = C.tap(c, d);
    if (!r) return;
    if (r.justMet) toast(`Goal met: ${c.title}. Nicely done!`);
    render();
  };
  wrap.append(b);
  if (c.target > 1 && n > 0) {
    const minus = el('button', { type: 'button', className: 'cday-minus', title: 'Remove one' });
    minus.setAttribute('aria-label', 'Remove one'); minus.innerHTML = svg('minus', 11, 3);
    minus.onclick = () => { C.untap(c, d); render(); };
    wrap.append(minus);
  }
  return wrap;
}

function card(c) {
  const p = C.progress(c), current = C.thisWeek(), streak = C.streak(c);
  const li = el('li', { className: 'chal-card' + (p.met ? ' met' : '') });
  const per = c.target > 1 ? `${c.target} ${c.unit || 'times'} a day` : 'daily';
  li.append(el('div', { className: 'chal-top' },
    el('div', { className: 'chal-title' }, c.title, el('span', { className: 'badge badge-outline', textContent: per }), el('span', { className: 'badge badge-secondary', textContent: `goal ${c.goalDays}/7 days` })),
    iconBtn('repeat', 'Repeat next week', '', () => { const copy = C.carryOver(c); toast(copy ? `Added to ${C.weekLabel(copy.week)}` : 'Already planned for next week.'); render(); }),
    iconBtn('pencil', 'Edit', '', () => editDialog(c)),
    iconBtn('trash', 'Delete', 'destructive', () => deleteDialog(c))));
  li.append(el('div', { className: 'chal-days' }, ...C.weekDays(c.week).map(d => dayCell(c, d))));

  const bar = el('div', { className: 'chal-bar' }, el('i'));
  bar.firstChild.style.width = Math.min(100, p.hit / c.goalDays * 100) + '%';
  let text = `${p.hit} of ${c.goalDays} days`;
  if (c.target > 1) text += ` · ${p.units} ${c.unit || 'logged'}`;
  const status = el('span');
  if (p.met) { status.className = 'chal-ok'; status.innerHTML = svg('trophy', 14); status.append('Goal met'); }
  else if (c.week < current) status.textContent = 'Week ended';
  else if (c.week > current) status.textContent = 'Starts ' + C.weekLabel(c.week).split(',')[0].split(' – ')[0];
  else status.textContent = p.canStillMeet ? plural(p.daysLeft, 'day') + ' left' : 'Out of reach this week';
  const prog = el('div', { className: 'chal-progress' }, bar, el('span', { textContent: text }), status);
  if (streak >= 2) { const s = el('span', { className: 'chal-ok' }); s.innerHTML = svg('flame', 14); s.append(`${streak}-week streak`); prog.append(s); }
  li.append(prog);
  return li;
}

function editDialog(c) {
  const title = el('input', { className: 'input', type: 'text', value: c.title });
  const target = el('input', { className: 'input', type: 'number', min: 1, max: 99, value: c.target });
  const unit = el('input', { className: 'input', type: 'text', value: c.unit, placeholder: 'e.g. glasses' });
  const goal = goalSelect(el('select', { className: 'input' }), c.goalDays);
  const err = el('p', { className: 'v-err' });
  const save = () => {
    const r = C.updateChallenge(c, { title: title.value, target: target.value, unit: unit.value, goalDays: goal.value });
    if (r.error) { err.textContent = ERRORS[r.error]; return; }
    closeDialog(); render();
  };
  openDialog('Edit challenge', 'Changes apply to this week only. Days you already logged are kept.',
    [el('div', {}, field('Name', title), field('Times per day', target), field('Unit (optional)', unit), field('Goal', goal), err)],
    [dlgBtn('Cancel', 'btn-outline', closeDialog), dlgBtn('Save', 'btn-default', save)]);
  setTimeout(() => title.focus(), 0);
}

function deleteDialog(c) {
  openDialog('Delete this challenge?', `${c.title} (${C.weekLabel(c.week)}). Its log for that week goes with it.`, [],
    [dlgBtn('Cancel', 'btn-outline', closeDialog), dlgBtn('Delete', 'btn-destructive', () => { C.removeChallenge(c.id); closeDialog(); render(); })]);
}
