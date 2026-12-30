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

/** Задание 1. В чужой модуль — только через его index.ts. */
export const doors = null;

/** Задание 2. Модули не ходят друг к другу по кругу. */
export const circles = null;

/** Задание 3. Библиотека pg — только для папки db и файлов *.table.ts. */
export const database = null;

/** Задание 4. Старые нарушения, которые пока не чиним. */
export const known = [];

export default [start, doors, circles, database];
