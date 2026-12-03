import { state } from '../src/core/store.js';
import { defaultNotify } from '../src/core/notify-schema.js';
import { defaultExpenseCfg } from '../src/core/expense-schema.js';

// fresh, empty app state for each test (storage is in-memory under Node)
export function resetState() {
  state.todos = []; state.plan = {}; state.marks = []; state.challenges = []; state.expenses = []; state.expenseCfg = defaultExpenseCfg(); state.notes = []; state.vault = null; state.notify = defaultNotify();
}
