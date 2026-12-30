import { answer, book, bookingRow, flatOf, money, ok, rightPrice, rub, trip } from "../../cli/design.mjs";
import { describe, violations } from "../../cli/borders.mjs";
import { query } from "../../cli/db.mjs";
import { get, post } from "../../cli/http.mjs";
import { swap } from "../swap.mjs";

const OLD = { from: "src/reports/reports.controller.ts", to: "src/money/money.table.ts" };
const isOld = ({ from, to, chain }) => !chain && from === OLD.from && to === OLD.to;

/**
 * Подкладывает файлы и сверяет с тем, что должно быть: red — сборка обязана покраснеть из-за этого файла, green — не должна.
 * Каждый: [файл, текст, чем он плох или хорош].
 */
async function plant({ red = [], green = [], more = {} }) {
  const found = await violations({ ...more, ...Object.fromEntries([...red, ...green].map(([name, text]) => [name, text])) });
  const say = ([name, text], end) => `  Проверка положила в копию вашего кода файл ${name}:\n    ${text.trim().split("\n").join("\n    ")}\n  ${end}`;
  for (const file of red) if (!found.some(({ from, chain }) => from === file[0] || chain?.includes(file[0]))) return say(file, `Это ${file[2]}, а сборка осталась зелёной.`);
  for (const file of green) {
    const bad = found.find(({ from }) => from === file[0]);
    if (bad) return say(file, `Это ${file[2]}, а правило «${bad.rule}» его запретило.`);
  }
  return null;
}

/** Свой код ученика: что осталось, кроме старого нарушения из отчёта. */
const ownProblems = async () => describe((await violations()).filter((item) => !isOld(item)));

export default {
  title: "Граница, которую сторожит сборка",
  tasks: [
    {
      file: "borders.mjs",
      async probe() {
        const planted = await plant({
          red: [
            ["src/hosts/bonus.ts", "import { settle } from '../money/settle.ts';\n\nexport const rule = settle;\n", "внутренний файл чужого модуля"],
            ["src/search/entry.ts", "import type { Entry } from '../money/money.table.ts';\n\nexport type Line = Entry;\n", "внутренний файл чужого модуля. Взяли из него только тип, но поменять этот тип спокойно модуль «Деньги» уже не может"],
            ["src/jobs/notes.ts", "export { addDays } from '../dates.ts';\nexport { minusPercent } from '../prices/percent.ts';\n", "внутренний файл чужого модуля"],
            ["src/hosts/deep.ts", "import { half } from '../money/rules/half.ts';\n\nexport const rule = half;\n", "внутренний файл чужого модуля, просто лежит он на папку глубже"],
            ["src/hosts/inner.ts", "import { half } from '../money/rules/index.ts';\n\nexport const rule = half;\n", "внутренний файл чужого модуля. Его зовут index.ts, но лежит он во внутренней папке money/rules, а дверь модуля одна: money/index.ts"],
            ["src/loyal/card.ts", "import { points } from '../loyalty/points.ts';\n\nexport const card = points;\n", "внутренний файл чужого модуля. Имена у модулей похожи, loyal и loyalty, но это разные папки"],
            ["src/gifts/gift.ts", "import { points } from '../loyalty/points.ts';\n\nexport const gift = points;\n", "внутренний файл модуля loyalty. Раньше такого модуля не было, но правило должно защищать и его"],
          ],
          green: [
            ["src/money/bonus.ts", "import { settle } from './settle.ts';\n\nexport const rule = settle;\n", "файл своего же модуля"],
            ["src/gifts/index.ts", "import { settle } from '../money/index.ts';\nimport { TODAY } from '../dates.ts';\nimport { Injectable } from '@nestjs/common';\n\nexport const all = [settle, TODAY, Injectable];\n", "дверь чужого модуля, общий файл дат и пакет"],
          ],
          more: {
            "src/loyalty/index.ts": "export { points } from './points.ts';\n", "src/loyalty/points.ts": "export const points = 1;\n",
            "src/money/rules/index.ts": "export { half } from './half.ts';\n", "src/money/rules/half.ts": "export const half = 2;\n",
          },
        });
        if (planted) return [planted];
        const own = await ownProblems();
        if (own.length > 0) return [`  Подложенные файлы правило различает верно. А в вашем коде сборка нашла:\n${own.join("\n")}`];
        await query("UPDATE tenants SET week_discount = 20 WHERE id = 2");
        const { body, status } = await get("/flats?city=Казань");
        if (status !== 200) return [`  Поиск не открылся: ${status}.`];
        for (const shown of body) {
          const { price, exact } = rightPrice(trip("2031-12-01", 7), await flatOf(shown.id));
          if (exact && shown.weekPrice !== price) return [`  Правило на месте, а поиск по-прежнему называет не ту цену. Квартира ${shown.id}, неделя с 1 декабря: показано ${rub(shown.weekPrice)}, а должно быть ${rub(price)}.`];
        }
        return [body.length === 0 && "  Поиск по Казани ничего не нашёл."];
      },
      right: [
        // Те же пути другими словами.
        swap(["'^src/$1/', '^src/[^/]+/index\\\\.ts$'", "'^src/($1/|[^/]+/index[.]ts$)'"], ["path: '^src/([^/]+)/' }", "path: '^src/(.+?)/' }"]),
        // Запрещено всё в src, а исключений три.
        swap(["path: '^src/[^/]+/',", "path: '^src/',"], ["'^src/$1/', '^src/[^/]+/index\\\\.ts$'", "'^src/$1/', '^src/[^/]+/index\\\\.ts$', '^src/[^/]+$'"]),
      ],
      wrong: [
        // Только модуль «Цены».
        swap(["path: '^src/[^/]+/',", "path: '^src/prices/',"]),
        // Дверью счёл любой index.ts.
        swap(["'^src/[^/]+/index\\\\.ts$'", "'index\\\\.ts$'"]),
        // Своей счёл и папку, чьё имя начинается так же.
        swap(["'^src/$1/'", "'^src/$1'"]),
        // Видит только файлы прямо в папке модуля.
        swap(["path: '^src/[^/]+/',", "path: '^src/[^/]+/[^/]+$',"]),
        // Запрещено всё, даже дверь.
        swap(["'^src/$1/', '^src/[^/]+/index\\\\.ts$'", "'^src/$1/'"]),
        // Своим файлам нельзя друг к другу.
        swap(["'^src/$1/', '^src/[^/]+/index\\\\.ts$'", "'^src/[^/]+/index\\\\.ts$'"]),
        // Тип мимо двери проходит.
        swap(["pathNot: ['^src/$1/'", "dependencyTypesNot: ['type-only'],\n    pathNot: ['^src/$1/'"]),
        // Предупреждение ничего не останавливает.
        swap(["severity: 'error'", "severity: 'warn'"]),
        // Перечислены те модули, что есть сегодня.
        swap(["path: '^src/[^/]+/',", "path: '^src/(bookings|flats|hosts|jobs|money|prices|search)/',"]),
        // Импорт починен, цена — нет.
        swap(["tripPrice(ADVERT, flat)", "Math.round(flat.nightPrice * 7 * (100 - flat.weekDiscount) / 100)"]),
      ],
    },
    {
      file: "borders.mjs",
      async probe() {
        const planted = await plant({
          red: [["src/loop-c/index.ts", "import { a } from '../loop-a/index.ts';\n\nexport const c = () => a;\n", "последний файл круга: loop-a → loop-b → loop-c → loop-a"]],
          more: {
            "src/loop-a/index.ts": "import { b } from '../loop-b/index.ts';\n\nexport const a = () => b;\n",
            "src/loop-b/index.ts": "import { c } from '../loop-c/index.ts';\n\nexport const b = () => c;\n",
          },
        });
        if (planted) return [planted];
        const own = await ownProblems();
        if (own.length > 0) return [`  Правило видит подложенный круг. А в вашем коде сборка нашла:\n${own.join("\n")}`];
        // Круга нет — и ничего не потерялось: отмена возвращает деньги, выписка называет даты.
        const dates = trip("2032-02-06", 7);
        const made = await book(7, dates);
        if (!ok(made)) return [`  Бронь не оформилась: ${answer(made)}.`];
        const { id, price } = made.body;
        const { hostId } = await flatOf(7);
        const line = async () => (await get(`/hosts/${hostId}/statement`)).body?.find?.((row) => row.bookingId === id);
        const before = await line();
        if (!before) return [`  Бронь ${id} оформлена, а в выписке хозяина её нет.`];
        if (before.amount !== Math.round(price * 0.9)) return [`  За бронь ${id} хозяину причитается ${rub(Math.round(price * 0.9))}, а в выписке ${rub(before.amount)}.`];
        if (before.checkIn !== dates.checkIn || before.checkOut !== dates.checkOut) return [`  Выписка хозяина раньше называла даты поездки, а теперь для брони ${id} там ${before.checkIn ? `${before.checkIn} — ${before.checkOut}` : "дат нет"}. Должно быть ${dates.checkIn} — ${dates.checkOut}.`];
        const cancelled = await post(`/bookings/${id}/cancel`, {});
        if (!ok(cancelled)) return [`  Отмена брони не прошла: ${answer(cancelled)}.`];
        const left = await money(id);
        if ((await bookingRow(id)).status !== "cancelled" || left.guest !== 0 || left.host !== 0) return [`  Бронь ${id} отменили за два месяца до заезда, вернуть должны всё. Но за ней по-прежнему числится: гость ${rub(left.guest)}, хозяин ${rub(left.host)}.`];
        return [await line() && `  Бронь ${id} отменена, а в выписке хозяина за неё всё ещё стоят деньги.`];
      },
      right: [
        // Даты складывают в отдельном модуле, а не в hosts.
        swap(["return lines.map((line) => ({ ...line, ...trips.get(line.bookingId) }));", "return lines.map(({ bookingId, amount }) => {\n      const { checkIn, checkOut } = trips.get(bookingId)!;\n      return { bookingId, amount, checkIn, checkOut };\n    });"], ["to: { circular: true },", "to: { circular: true, viaOnly: '^src/' },"]),
      ],
      wrong: [
        // Правило есть, круг остался.
        `export const circles = { name: 'без кругов', severity: 'error', from: {}, to: { circular: true } };

// money/money.module.ts — файл целиком
import { forwardRef, Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/index.ts';
import { HostBalance } from './host-balance.ts';

@Module({ imports: [forwardRef(() => BookingsModule)], providers: [HostBalance], exports: [HostBalance] })
export class MoneyModule {}`,
        // Круг спрятали за import() во время работы.
        `// money/host-balance.ts — файл целиком
import { Injectable } from '@nestjs/common';
import { transaction, type Tx } from '../db/index.ts';
import { MoneyTable, type Entry } from './money.table.ts';

@Injectable()
export class HostBalance {
  async add(tx: Tx, entry: Entry) {
    const money = new MoneyTable(tx);
    await money.insert(entry, 'guest', entry.amount);
    await money.insert(entry, 'host', Math.round(entry.amount * 0.9));
  }

  async byBooking(hostId: number) {
    const { BookingsReader } = await import('../bookings/index.ts');
    const lines = await transaction((tx) => new MoneyTable(tx).byHost(hostId));
    const trips = await new BookingsReader().trips(lines.map((line) => line.bookingId));
    return lines.map((line) => ({ ...line, ...trips.get(line.bookingId) }));
  }
}`,
        // Правило только для двух модулей.
        swap(["from: {},", "from: { path: '^src/(bookings|money)/' },"]),
        // Видит только круг из двух файлов подряд.
        swap(["to: { circular: true },", "to: { circular: true, viaOnly: '^src/(bookings|money)/' },"]),
        // Круга нет, но выписка потеряла даты.
        swap(["return lines.map((line) => ({ ...line, ...trips.get(line.bookingId) }));", "return trips.size ? lines : [];"]),
        // Круга нет, но отмена больше не трогает деньги.
        (solution) => `${solution}

// bookings/cancel.ts
async run(id: number, by: 'guest' | 'host') {
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx);
    const booking = await bookings.lock(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    const decision = settle(booking, { on: TODAY, by });
    await bookings.setCancelled(id);
    return { id, refund: decision.kind === 'split' ? decision.guest : 0 };
  });
}`,
      ],
    },
    {
      file: "borders.mjs",
      async probe() {
        const planted = await plant({
          red: [
            ["src/search/fast.ts", "import pg from 'pg';\n\nexport const fast = new pg.Client();\n", "запрос к базе из обычного файла модуля"],
            ["src/hosts/hosts.service.ts", "import { Client } from 'pg';\n\nexport const client = Client;\n", "запрос к базе из обычного файла модуля"],
            ["src/search/feedback.ts", "import { Client } from 'pg';\n\nexport const client = Client;\n", "обычный файл модуля. Буквы db в его имени есть, а в папке src/db/ он не лежит"],
            ["src/flats/timetable.ts", "import { Client } from 'pg';\n\nexport const client = Client;\n", "обычный файл модуля. Его имя кончается на table.ts, а не на .table.ts"],
          ].map(([name, text, why]) => [name, text, `${why}. Путь пакета pg начинается с node_modules/pg/`]),
          green: [
            ["src/gifts/gifts.table.ts", "import type { ClientBase } from 'pg';\n\nexport type Db = ClientBase;\n", "файл таблицы, ему можно"],
            ["src/gifts/photo.ts", "import { size } from './jpg-size.ts';\n\nexport const photo = size;\n", "обычный файл, который к базе не ходит: буквы pg в имени соседа — не пакет pg"],
            ["src/db/copy.ts", "import pg from 'pg';\n\nexport const copy = new pg.Pool();\n", "папка db, ей можно"],
          ],
          more: { "src/gifts/jpg-size.ts": "export const size = 1;\n" },
        });
        if (planted) return [planted];
        const own = await ownProblems();
        if (own.length > 0) return [`  Подложенные файлы правило различает верно. А в вашем коде сборка нашла:\n${own.join("\n")}`];
        const { status, body } = await get("/health");
        return [(status !== 200 || !body?.ok) && `  Границы в порядке, а /health отвечает ${status}. Раньше он отвечал { "ok": true }.`];
      },
      right: [
        swap(["from: { pathNot: ['^src/db/', '\\\\.table\\\\.ts$'] },", "from: { path: '^src/', pathNot: '^src/(db/|.*[.]table[.]ts$)' },"]),
        // Путь пакета с самого начала.
        swap(["path: 'node_modules/pg/'", "path: '^node_modules/pg'"]),
      ],
      wrong: [
        // Запретили вместе с таблицами.
        swap(["from: { pathNot: ['^src/db/', '\\\\.table\\\\.ts$'] },", "from: { pathNot: '^src/db/' },"]),
        // Запретили и папке db.
        swap(["from: { pathNot: ['^src/db/', '\\\\.table\\\\.ts$'] },", "from: { pathNot: '\\\\.table\\\\.ts$' },"]),
        // Только обработчикам.
        swap(["from: { pathNot: ['^src/db/', '\\\\.table\\\\.ts$'] },", "from: { path: '\\\\.controller\\\\.ts$' },"]),
        // Буквы db где угодно.
        swap(["'^src/db/'", "'db'"]),
        // Слово table без точки.
        swap(["'\\\\.table\\\\.ts$'", "'table'"]),
        // Буквы pg где угодно.
        swap(["path: 'node_modules/pg/'", "path: 'pg'"]),
        // Правило есть, /health по-прежнему ходит в базу сам.
        (solution) => `${solution.split("\n// health/")[0]}

// health/health.controller.ts — файл целиком
import { Controller, Get } from '@nestjs/common';
import pg from 'pg';

const pool = new pg.Pool({ user: 'klyuch_owner', max: 1 });

@Controller('health')
export class HealthController {
  @Get()
  async health() {
    await pool.query('SELECT 1');
    return { ok: true };
  }
}`,
      ],
    },
    {
      file: "borders.mjs",
      async probe() {
        const all = describe(await violations());
        if (all.length > 0) return [`  Сборка вашего кода ещё красная:\n${all.join("\n")}`];
        const reports = `import { settle } from '../money/settle.ts';\nimport { MoneyTable } from '../money/money.table.ts';\n\nexport const rules = [settle, MoneyTable];\n`;
        const file = [OLD.from, reports, "новое нарушение: файл отчёта полез ещё и в правило отмены"];
        const found = await violations({ [file[0]]: file[1] });
        if (!found.some(({ from, to }) => from === OLD.from && to === "src/money/settle.ts")) return [`  Проверка дописала в ${OLD.from} ещё один импорт мимо двери, ../money/settle.ts. Это новое нарушение, а сборка осталась зелёной.`];
        if (found.some(isOld)) return ["  Старое нарушение снова красное."];
        return [await plant({
          red: [
            ["src/reports/year.ts", "import { MoneyTable } from '../money/money.table.ts';\n\nexport const table = MoneyTable;\n", "такое же нарушение в соседнем файле. Прощали только один импорт из одного файла"],
            ["src/hosts/total.ts", "import { MoneyTable } from '../money/money.table.ts';\n\nexport const table = MoneyTable;\n", "такое же нарушение в другом модуле. Прощали только один импорт из одного файла"],
          ],
        })];
      },
      right: [],
      wrong: [
        // Прощён весь файл.
        (solution) => `export const known = [];

export const doors = {
  name: 'дверь', severity: 'error',
  from: { path: '^src/([^/]+)/', pathNot: '^src/reports/reports\\\\.controller\\\\.ts$' },
  to: { path: '^src/[^/]+/', pathNot: ['^src/$1/', '^src/[^/]+/index\\\\.ts$'] },
};`,
        // Прощена вся папка.
        `export const known = [];

export const doors = {
  name: 'дверь', severity: 'error',
  from: { path: '^src/([^/]+)/', pathNot: '^src/reports/' },
  to: { path: '^src/[^/]+/', pathNot: ['^src/$1/', '^src/[^/]+/index\\\\.ts$'] },
};`,
        // Таблицу денег разрешили всем.
        `export const known = [];

export const doors = {
  name: 'дверь', severity: 'error',
  from: { path: '^src/([^/]+)/' },
  to: { path: '^src/[^/]+/', pathNot: ['^src/$1/', '^src/[^/]+/index\\\\.ts$', '^src/money/money\\\\.table\\\\.ts$'] },
};`,
        // Не то правило: имя не совпало, нарушение осталось.
        swap(["в чужой модуль — только через дверь", "без кругов"]),
      ],
    },
  ],
};
