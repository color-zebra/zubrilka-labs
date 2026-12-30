/** Задание 4. Старые нарушения, которые пока не чиним. */
export const known = [
  {
    type: 'dependency',
    from: 'src/reports/reports.controller.ts',
    to: 'src/money/money.table.ts',
    rule: { severity: 'error', name: 'в чужой модуль — только через дверь' },
  },
];
