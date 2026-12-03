// Weekly challenges: a goal for one week (Mon-Sun) that you log day by day.
//   target    how many times per day counts as a "done" day (1 = a simple check-off, 8 = eight glasses)
//   goalDays  on how many days of the week you aim to reach the target (1-7)
//   seriesId  links the copies of one challenge across weeks, so streaks can span weeks
import { state, persist } from '../core/store.js';
import { today, parseDay, addDays } from '../core/dates.js';
import { uid } from '../core/util.js';

export const MAX_PER_WEEK = 20;
export const TEMPLATES = [
  { title: 'Drink water', target: 8, unit: 'glasses', goalDays: 7 },
  { title: 'Walk', target: 1, unit: '', goalDays: 5 },
  { title: 'Read', target: 1, unit: '', goalDays: 5 },
  { title: 'Stretch', target: 1, unit: '', goalDays: 7 },
  { title: 'Meditate', target: 1, unit: '', goalDays: 5 },
  { title: 'No sugar', target: 1, unit: '', goalDays: 6 }
];

// ---- weeks (Monday to Sunday) ----
export const weekStartOf = day => addDays(day, -((parseDay(day).getDay() + 6) % 7));
export const weekDays = weekStart => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
export const thisWeek = () => weekStartOf(today());
export const forWeek = weekStart => state.challenges.filter(c => c.week === weekStart);
export function weekLabel(weekStart) {
  const a = parseDay(weekStart), b = parseDay(addDays(weekStart, 6));
  const month = d => d.toLocaleDateString(undefined, { month: 'short' });
  const range = a.getMonth() === b.getMonth() ? `${month(a)} ${a.getDate()} – ${b.getDate()}` : `${month(a)} ${a.getDate()} – ${month(b)} ${b.getDate()}`;
  return range + ', ' + b.getFullYear();
}

// ---- creating and editing ----
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const whole = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };

// -> { error: 'title' | 'duplicate' | 'full' } | { clean }
function check(fields, week, exceptId) {
  const title = String(fields.title || '').trim().slice(0, 60);
  if (!title) return { error: 'title' };
  const same = forWeek(week).filter(c => c.id !== exceptId);
  if (same.some(c => c.title.toLowerCase() === title.toLowerCase())) return { error: 'duplicate' };
  if (!exceptId && same.length >= MAX_PER_WEEK) return { error: 'full' };
  return { clean: { title, unit: String(fields.unit || '').trim().slice(0, 20), target: clamp(whole(fields.target, 1), 1, 99), goalDays: clamp(whole(fields.goalDays, 7), 1, 7) } };
}

export function addChallenge(fields, week = thisWeek(), seriesId = uid()) {
  const c = check(fields, week);
  if (c.error) return c;
  const challenge = { id: uid(), seriesId, ...c.clean, week, entries: {}, created: Date.now() };
  state.challenges.push(challenge); persist('challenges');
  return { challenge };
}

export function updateChallenge(challenge, fields) {
  const c = check(fields, challenge.week, challenge.id);
  if (c.error) return c;
  Object.assign(challenge, c.clean);
  Object.keys(challenge.entries).forEach(d => { if (challenge.entries[d] > challenge.target) challenge.entries[d] = challenge.target; });   // a lower target caps old logs
  persist('challenges');
  return { challenge };
}

export function removeChallenge(id) { state.challenges = state.challenges.filter(c => c.id !== id); persist('challenges'); }

// copy a challenge to another week (default: the next one) with an empty log; null if it is already there
export function carryOver(challenge, toWeek = addDays(challenge.week, 7)) {
  if (state.challenges.some(c => c.seriesId === challenge.seriesId && c.week === toWeek)) return null;
  const r = addChallenge(challenge, toWeek, challenge.seriesId);
  return r.challenge || null;
}
export const carryAll = (fromWeek, toWeek) => forWeek(fromWeek).map(c => carryOver(c, toWeek)).filter(Boolean);

// ---- logging ----
export const count = (c, day) => c.entries[day] || 0;
export const canLog = (c, day, now = today()) => weekDays(c.week).includes(day) && day <= now;   // no logging in the future

// -> { count, justMet } or null when the day can't be logged
export function setCount(c, day, n, now = today()) {
  if (!canLog(c, day, now)) return null;
  const before = isMet(c);
  const value = clamp(whole(n, 0), 0, c.target);
  if (value === 0) delete c.entries[day]; else c.entries[day] = value;
  persist('challenges');
  return { count: value, justMet: !before && isMet(c) };
}
// a tap: a simple challenge toggles; a counted one adds one and starts over after the target
export const tap = (c, day, now) => setCount(c, day, c.target === 1 ? (count(c, day) ? 0 : 1) : (count(c, day) >= c.target ? 0 : count(c, day) + 1), now);
export const untap = (c, day, now) => setCount(c, day, count(c, day) - 1, now);

// ---- progress ----
export function progress(c, now = today()) {
  const days = weekDays(c.week);
  let hit = 0, units = 0;
  days.forEach(d => { const n = count(c, d); units += n; if (n >= c.target) hit++; });
  const daysLeft = days.filter(d => d >= now).length;   // days that can still be logged (today included)
  return { hit, units, goalDays: c.goalDays, unitsGoal: c.target * c.goalDays, met: hit >= c.goalDays, daysLeft, canStillMeet: hit + daysLeft >= c.goalDays };
}
export const isMet = c => progress(c).met;

export const dayState = (c, day, now = today()) => {
  const n = count(c, day);
  if (n >= c.target) return 'done';
  if (day > now) return 'future';
  return n > 0 ? 'partial' : day === now ? 'open' : 'missed';
};

// consecutive weeks (ending now) in which this challenge's goal was met; a week still in progress doesn't break the streak
export function streak(c) {
  let n = isMet(c) ? 1 : 0;
  for (let w = addDays(c.week, -7); ; w = addDays(w, -7)) {
    const prev = state.challenges.find(x => x.seriesId === c.seriesId && x.week === w);
    if (!prev || !isMet(prev)) break;
    n++;
  }
  return n;
}

// challenges of the current week that still need today's log (shown as a badge on the tab)
export const needsLogging = (now = today()) => forWeek(weekStartOf(now)).filter(c => count(c, now) < c.target).length;

export function weekSummary(weekStart) {
  const items = forWeek(weekStart);
  return { total: items.length, met: items.filter(isMet).length, items };
}

// the last `n` weeks before `weekStart` that had any challenge
export function history(weekStart = thisWeek(), n = 6) {
  const rows = [];
  for (let i = 1; i <= n; i++) {
    const week = addDays(weekStart, -7 * i), s = weekSummary(week);
    if (s.total) rows.push({ week, ...s });
  }
  return rows;
}
