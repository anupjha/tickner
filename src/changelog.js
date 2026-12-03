// Release notes shown in the notification center after an update. Newest first.
// To ship a release: add an entry here, bump "version" in package.json, build. People who already use the app
// get a "What's new in <version>" notification the next time they open it.
export const CHANGELOG = [
  {
    version: '1.3.1',
    date: '2026-11-17',
    title: 'Rupees by default',
    highlights: [
      'Expenses now start in Indian rupees (₹). You can still pick any other currency in Categories.'
    ]
  },
  {
    version: '1.3.0',
    date: '2026-11-16',
    title: 'Expense tracking',
    highlights: [
      'New Expenses tab: log what you spend with an amount, a category, a date and a note.',
      'See each month at a glance: total, daily average, change from last month, spending by category and by day.',
      'Add your own categories, set optional monthly budgets, and choose your currency.',
      'Export any month to a CSV file for a spreadsheet.',
      'Keyboard shortcuts: Expenses is ⌘6 and the Vault moves to ⌘7.'
    ]
  },
  {
    version: '1.2.0',
    date: '2026-11-15',
    title: 'Weekly challenges',
    highlights: [
      'New Challenge tab: set goals for the week (for example 8 glasses of water, 5 days) and log them day by day, Monday to Sunday.',
      'See progress, goal-met trophies and week-over-week streaks; repeat last week’s challenges with one click.',
      'The tab shows how many challenges you still have to log today.',
      'Keyboard shortcuts now follow the tab order: ⌘1–⌘6.'
    ]
  },
  {
    version: '1.1.0',
    date: '2026-11-14',
    title: 'Notifications',
    highlights: [
      'A bell in the header collects “what’s new” notes after each update.',
      'The desktop app can check for new versions and tell you when one is available.',
      'Choose what you hear about: new features, update checks and system alerts.'
    ]
  },
  {
    version: '1.0.0',
    date: '2026-11-14',
    title: 'Welcome to Tickner',
    highlights: [
      'Tasks with due dates, tags and repeating schedules.',
      'A daily plan, bookmarks, a scratch pad and an encrypted vault.',
      'Export and import everything as one JSON file.'
    ]
  }
];
