// Правила границ. Команда lab build читает все импорты в src и сверяет их с этими правилами.
// Правило: файлу from нельзя импортировать файл to. Пути — регулярные выражения, считаются от папки server.
// path — путь подходит, pathNot — путь не подходит. $1 в to — то, что попало в первые скобки в from.

/** Пример: main.ts запускает сервер, поэтому его не импортирует никто. */
const start = {
  name: 'main.ts никто не импортирует',
  severity: 'error',
  from: {},
  to: { path: '^src/main\\.ts$' },
};

/** В чужой модуль — только через его index.ts. */
export const doors = {
  name: 'в чужой модуль — только через дверь',
  severity: 'error',
  from: { path: '^src/([^/]+)/' },
  to: {
    path: '^src/[^/]+/',
    pathNot: ['^src/$1/', '^src/[^/]+/index\\.ts$'],
  },
};

/** Модули не ходят друг к другу по кругу. */
export const circles = {
  name: 'без кругов',
  severity: 'error',
  from: {},
  to: { circular: true },
};

/** Библиотека pg — только для папки db и файлов *.table.ts. */
export const database = {
  name: 'к базе — только через db и таблицы',
  severity: 'error',
  from: { pathNot: ['^src/db/', '\\.table\\.ts$'] },
  to: { path: 'node_modules/pg/' },
};

/** Старые нарушения, которые пока не чиним. */
export const known = [
  {
    type: 'dependency',
    from: 'src/reports/reports.controller.ts',
    to: 'src/money/money.table.ts',
    rule: { severity: 'error', name: 'в чужой модуль — только через дверь' },
  },
];

export default [start, doors, circles, database];
