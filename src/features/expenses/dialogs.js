// Dialogs of the expenses view: edit one expense, manage categories / budgets / currency.
import { el } from '../../core/dom.js';
import { svg } from '../../core/icons.js';
import { openDialog, closeDialog, dlgBtn, ibtn, iconBtn, field } from '../../core/ui.js';
import * as X from '../../services/expenses.js';

export const AMOUNT_ERROR = 'Enter an amount greater than zero, for example 12.50.';
export const DATE_ERROR = 'Pick a valid date.';

export function fillCategorySelect(select, value) {
  select.replaceChildren(...X.categories().map(c => el('option', { value: c.id, textContent: c.name })));
  select.value = X.categories().some(c => c.id === value) ? value : X.OTHER;
  return select;
}

export function openEditor(expense, onSaved) {
  const amount = el('input', { className: 'input', type: 'text', inputMode: 'decimal', value: X.toPlain(expense.amount), autocomplete: 'off' });
  const category = fillCategorySelect(el('select', { className: 'input' }), expense.category);
  const date = el('input', { className: 'input', type: 'date', value: expense.date });
  const note = el('input', { className: 'input', type: 'text', value: expense.note, placeholder: 'Optional' });
  const err = el('p', { className: 'v-err' });
  const save = () => {
    const r = X.updateExpense(expense, { amount: amount.value, category: category.value, date: date.value, note: note.value });
    if (r.error) { err.textContent = r.error === 'amount' ? AMOUNT_ERROR : DATE_ERROR; return; }
    closeDialog(); onSaved();
  };
  openDialog('Edit expense', X.currency(), [el('div', {}, field('Amount', amount), field('Category', category), field('Date', date), field('Note', note), err)],
    [dlgBtn('Cancel', 'btn-outline', closeDialog), dlgBtn('Save', 'btn-default', save)]);
  setTimeout(() => amount.focus(), 0);
}

const CAT_ERRORS = {
  name: 'Every category needs a name.',
  duplicate: 'Two categories have the same name.',
  budget: 'One of the budgets isn’t a valid amount.',
  full: `You can have up to ${X.MAX_CATEGORIES} categories.`
};

export function openCategories(onSaved) {
  let rows = X.categories().map(c => ({ id: c.id, name: c.name, color: c.color, budget: c.budget ? X.toPlain(c.budget) : '' }));
  const currency = el('select', { className: 'input' });
  X.CURRENCIES.forEach(code => currency.append(el('option', { value: code, textContent: code, selected: code === X.currency() })));
  const list = el('div'), err = el('p', { className: 'v-err' });

  const readRows = () => [...list.children].map((node, i) => ({ id: rows[i].id, color: node.querySelector('input[type=color]').value, name: node.querySelector('input[type=text]').value, budget: node.querySelectorAll('input[type=text]')[1].value }));
  const draw = () => {
    list.replaceChildren(...rows.map((r, i) => {
      const color = el('input', { type: 'color', value: r.color }); color.setAttribute('aria-label', 'Color');
      const name = el('input', { className: 'input', type: 'text', value: r.name, placeholder: 'Category name', maxLength: 30 });
      const budget = el('input', { className: 'input', type: 'text', inputMode: 'decimal', value: r.budget, placeholder: 'Monthly budget' });
      const remove = r.id === X.OTHER ? el('span') : iconBtn('trash', 'Delete category', 'destructive', () => { rows = readRows(); rows.splice(i, 1); draw(); });
      return el('div', { className: 'cat-row' }, color, name, budget, remove);
    }));
  };
  draw();

  const add = ibtn('Add category', 'btn-outline sm-text', 'plus', () => {
    rows = readRows();
    rows.push({ id: null, name: '', color: X.PALETTE[rows.length % X.PALETTE.length], budget: '' });
    draw(); list.lastChild.querySelector('input[type=text]').focus();
  });
  const save = () => {
    const current = readRows();
    const r = X.saveCategories({ currency: currency.value, rows: current });
    if (r.error) { err.textContent = CAT_ERRORS[r.error]; return; }
    closeDialog(); onSaved();
  };
  openDialog('Categories & budgets', 'Budgets are optional and apply to each month. Deleting a category moves its expenses to “Other”.',
    [el('div', {}, field('Currency', currency), el('p', { className: 'cat-hint', textContent: 'Changing the currency keeps your numbers as they are. There is no exchange-rate conversion.' }), list, add, err)],
    [dlgBtn('Cancel', 'btn-outline', closeDialog), dlgBtn('Save', 'btn-default', save)]);
}
