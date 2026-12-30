import { judge } from "../../cli/tests.mjs";
import { swap } from "../swap.mjs";

const PRICE = "src/prices/trip-price.ts";
const TABLE = "src/bookings/bookings.table.ts";
const MOVE = "src/bookings/move.ts";

const whole = (name) => `// tests/${name} — файл целиком\n`;
const PRICE_HEAD = `${whole("price.test.ts")}import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tripPrice } from '../src/prices/index.ts';

const klyuch = { nightPrice: 5000, weekDiscount: 10 };
const price = (checkIn: string, checkOut: string, terms = klyuch) => tripPrice({ checkIn, checkOut }, terms);
`;
const BUSY = "if (!(await bookings.isFree(booking.flatId, trip, id))) {";

export default {
  title: "Тесты, которые краснеют",
  tasks: [
    {
      file: "tests/price.test.ts",
      probe: () =>
        judge("2-4", "price.test.ts", {
          other: {
            "src/prices/percent.ts": null,
            [PRICE]: `import type { Trip } from '../dates.ts';

export interface Terms { nightPrice: number; weekDiscount: number }

export const tripPrice = ({ checkIn, checkOut }: Trip, { nightPrice, weekDiscount }: Terms) => {
  const count = (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000;
  const first = new Date(checkIn).getUTCDay();
  const prices = Array.from({ length: count }, (_, n) => (first + n) % 7 % 6 === 0 ? Math.round(nightPrice * 110 / 100) : nightPrice);
  const sum = prices.reduce((all, one) => all + one, 0);
  return count > 6 ? Math.round(sum - sum * weekDiscount / 100) : sum;
};
`,
          },
          mistakes: [
            ["скидку стали давать только с восьмой ночи", PRICE, swap(["length < 7", "length < 8"])],
            ["скидку стали давать уже с шестой ночи", PRICE, swap(["length < 7", "length < 6"])],
            ["ночь с воскресенья стала стоить как обычная", "src/dates.ts", swap(["[0, 6]", "[6]"])],
            ["ночь с субботы стала стоить как обычная", "src/dates.ts", swap(["[0, 6]", "[0]"])],
            ["выходными стали считать ночи с пятницы и с субботы", "src/dates.ts", swap(["[0, 6]", "[5, 6]"])],
            ["у всех заказчиков скидка стала 10 %", PRICE, swap(["minusPercent(sum, terms.weekDiscount)", "minusPercent(sum, 10)"])],
            ["цену каждой ночи перестали округлять, округляют только сумму", PRICE, swap(["Math.round(terms.nightPrice * 1.1)", "terms.nightPrice * 1.1"], ["return sum;", "return Math.round(sum);"])],
            ["деньги стали брать и за ночь после выезда", "src/dates.ts", swap(["day < checkOut", "day <= checkOut"])],
          ],
        }),
      right: [
        `${whole("price.test.ts")}import { deepStrictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { tripPrice } from '../src/prices/index.ts';

describe('цена поездки', () => {
  const cases: [string, string, number, number, number][] = [
    ['2032-02-06', '2032-02-07', 4321, 10, 4321],
    ['2032-02-07', '2032-02-08', 4321, 10, 4753],
    ['2032-02-08', '2032-02-09', 4321, 10, 4753],
    ['2032-02-07', '2032-02-09', 4324, 10, 9512],
    ['2032-02-02', '2032-02-08', 1000, 10, 6100],
    ['2032-02-02', '2032-02-09', 1000, 10, 6480],
    ['2032-02-02', '2032-02-09', 1000, 15, 6120],
  ];
  for (const [checkIn, checkOut, nightPrice, weekDiscount, expected] of cases) {
    it(\`\${checkIn} — \${checkOut}, \${weekDiscount} %\`, () => deepStrictEqual(tripPrice({ checkIn, checkOut }, { nightPrice, weekDiscount }), expected));
  }
});`,
      ],
      wrong: [
        // Вызвали, не упало.
        `${PRICE_HEAD}
test('считает', () => {
  for (const day of ['2032-02-03', '2032-02-09', '2032-02-16']) assert.ok(price('2032-02-02', day) > 0);
});`,
        // Только середины.
        `${PRICE_HEAD}
test('три ночи', () => assert.equal(price('2032-02-02', '2032-02-05'), 15000));
test('две недели', () => assert.equal(price('2032-02-02', '2032-02-16'), 64800));
test('выходные', () => assert.equal(price('2032-02-07', '2032-02-09'), 11000));`,
        // Ожидание посчитала та же функция.
        `${PRICE_HEAD}
for (const day of ['2032-02-05', '2032-02-08', '2032-02-09', '2032-02-10']) {
  test(\`до \${day}\`, () => assert.equal(price('2032-02-02', day), price('2032-02-02', day)));
}`,
        // Держится за внутренний помощник.
        (solution) => solution.replace("\nconst klyuch", "import { minusPercent } from '../src/prices/percent.ts';\n\nconst klyuch").trimEnd() + `

test('процент вычитается', () => {
  assert.equal(minusPercent(36000, 10), 32400);
});`,
        // Каждая поездка захватывает выходные целиком: сдвиг выходных на пятницу с субботой не виден.
        `${PRICE_HEAD}
test('будни', () => assert.equal(price('2032-02-02', '2032-02-06'), 20000));
test('с пятницы по понедельник', () => assert.equal(price('2032-02-06', '2032-02-09'), 16000));
test('округление', () => assert.equal(price('2032-02-06', '2032-02-09', { nightPrice: 4324, weekDiscount: 10 }), 13836));
test('шесть ночей', () => assert.equal(price('2032-02-05', '2032-02-11'), 31000));
test('семь ночей', () => assert.equal(price('2032-02-02', '2032-02-09'), 32400));
test('скидка заказчика', () => assert.equal(price('2032-02-02', '2032-02-09', { nightPrice: 5000, weekDiscount: 15 }), 30600));`,
        // Не проверил округление.
        (solution) => solution.replace(/test\('цена каждой[\s\S]*?\n\}\);\n/, ""),
        // Ждёт не ту цену.
        swap(["32400", "31500"]),
      ],
    },
    {
      file: "tests/is-free.test.ts",
      probe: () =>
        judge("2-4", "is-free.test.ts", {
          crowd: `INSERT INTO bookings (tenant_id, flat_id, guest_name, guest_email, check_in, check_out, night_price, week_discount, free_days, price)
                  SELECT tenant_id, id, 'Чужой гость', 'other@example.com', '2032-01-20', '2036-12-30', night_price, 10, 2, 1 FROM flats`,
          other: {
            [TABLE]: (code) => code.replace(/`SELECT id FROM bookings\n {7}WHERE flat_id = \$1\n[\s\S]*?return rows\.length === 0;/, () => `\`SELECT NOT EXISTS (
         SELECT FROM bookings
         WHERE flat_id = $1 AND id <> $2 AND status IN ('waiting', 'confirmed')
           AND daterange(check_in, check_out) && daterange($3, $4)
       ) AS free\`,
      [flatId, exceptId, trip.checkIn, trip.checkOut],
    );
    return rows[0].free;`),
          },
          mistakes: [
            ["день чужого заезда стал считаться занятым: выехать в него нельзя", TABLE, swap(["AND check_in < $4\n", "AND check_in <= $4\n"])],
            ["день чужого выезда стал считаться занятым: заехать в него нельзя", TABLE, swap(["AND check_out > $3`", "AND check_out >= $3`"])],
            ["отменённые брони снова занимают даты", TABLE, swap(["         AND status <> 'cancelled'\n         AND check_in <", "         AND check_in <"])],
            ["занятыми стали считать только оплаченные брони, а те, что ждут оплаты, — нет", TABLE, swap(["AND status <> 'cancelled'\n         AND check_in <", "AND status = 'confirmed'\n         AND check_in <"])],
            ["брони соседних квартир тоже занимают даты", TABLE, swap(["WHERE flat_id = $1\n         AND id <> $2", "WHERE $1::int > 0\n         AND id <> $2"])],
            ["бронь, которую переносят, стала мешать сама себе", TABLE, swap(["AND id <> $2", "AND $2::int >= 0"])],
            ["при переносе перестали замечать и чужие брони", TABLE, swap(["AND id <> $2", "AND $2::int = 0"])],
            ["перестали замечать бронь, которая началась раньше ваших дат", TABLE, swap(["AND check_in < $4\n         AND check_out > $3`", "AND check_in < $4\n         AND check_in >= $3`"])],
          ],
        }),
      right: [
        // Всё в одном тесте, квартира своя.
        `${whole("is-free.test.ts")}import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BookingsTable } from '../src/bookings/bookings.table.ts';
import { transaction } from '../src/db/index.ts';
import { newBooking, newFlat } from './helpers.ts';

test('свободна ли квартира', async () => {
  const flat = await newFlat();
  const mine = await newBooking(flat, '2032-03-10', '2032-03-15');
  await newBooking(flat, '2032-03-20', '2032-03-25', 'cancelled');
  await newBooking(flat, '2032-04-10', '2032-04-15', 'waiting');
  await newBooking(await newFlat(), '2032-05-01', '2032-05-30');
  const cases: [string, string, number, boolean][] = [
    ['2032-03-08', '2032-03-10', 0, true], ['2032-03-15', '2032-03-17', 0, true], ['2032-03-12', '2032-03-13', 0, false],
    ['2032-03-08', '2032-03-11', 0, false], ['2032-03-12', '2032-03-13', mine, true], ['2032-03-21', '2032-03-22', 0, true],
    ['2032-04-11', '2032-04-12', 0, false], ['2032-04-11', '2032-04-12', mine, false], ['2032-05-02', '2032-05-04', 0, true],
  ];
  for (const [checkIn, checkOut, except, expected] of cases) {
    const free = await transaction((tx) => new BookingsTable(tx).isFree(flat, { checkIn, checkOut }, except));
    assert.equal(free, expected, \`\${checkIn} — \${checkOut}\`);
  }
});`,
      ],
      wrong: [
        // Подделка вместо базы, зато проверили, с чем её звали.
        `${whole("is-free.test.ts")}import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BookingsTable } from '../src/bookings/bookings.table.ts';

test('спрашивает базу про нужную квартиру', async () => {
  const calls: unknown[][] = [];
  const tx = { query: async (_: string, values: unknown[]) => { calls.push(values); return { rows: [] }; } } as any;
  assert.equal(await new BookingsTable(tx).isFree(7, { checkIn: '2032-02-02', checkOut: '2032-02-05' }), true);
  assert.deepEqual(calls, [[7, 0, '2032-02-02', '2032-02-05']]);
});`,
        // Берёт готовые квартиры и рассчитывает, что в марте они пусты.
        swap(["import { newBooking, newFlat } from './helpers.ts';", "import { newBooking } from './helpers.ts';\n\nlet last = 10;\nconst newFlat = async () => (last += 1);"]),
        // Второй тест берёт квартиру, которую завёл первый.
        `${whole("is-free.test.ts")}import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BookingsTable } from '../src/bookings/bookings.table.ts';
import { transaction } from '../src/db/index.ts';
import { newBooking, newFlat } from './helpers.ts';

let flat = 0;
let mine = 0;
const isFree = (checkIn: string, checkOut: string, except?: number) =>
  transaction((tx) => new BookingsTable(tx).isFree(flat, { checkIn, checkOut }, except));

test('занятые даты', async () => {
  flat = await newFlat();
  mine = await newBooking(flat, '2032-03-10', '2032-03-15');
  assert.equal(await isFree('2032-03-12', '2032-03-13'), false);
});
test('сама себе не мешает', async () => assert.equal(await isFree('2032-03-12', '2032-03-13', mine), true));
test('внутри', async () => assert.equal(await isFree('2032-03-11', '2032-03-12'), false));`,
        // Забыл стык с одной стороны.
        (solution) => solution.replace(/test\('выехать в день[\s\S]*?\n\}\);\n/, ""),
        // Забыл неоплаченную.
        (solution) => solution.replace(/test\('неоплаченная[\s\S]*?\n\}\);\n/, ""),
        // При переносе проверил только себя.
        (solution) => solution.replace(/test\('при переносе чужая[\s\S]*?\n\}\);\n/, ""),
        // Забыл бронь, которую переносят.
        (solution) => solution.replace(/test\('бронь, которую[\s\S]*?\n\}\);\n/, ""),
      ],
    },
    {
      file: "tests/move.test.ts",
      probe: () =>
        judge("2-4", "move.test.ts", {
          crowd: `INSERT INTO bookings (tenant_id, flat_id, guest_name, guest_email, check_in, check_out, night_price, week_discount, free_days, price)
                  SELECT tenant_id, id, 'Чужой гость', 'other@example.com', '2032-01-20', '2036-12-30', night_price, 10, 2, 1 FROM flats`,
          // Текст отказа переписали, цену считают раньше проверки дат.
          other: {
            [MOVE]: swap(
              ["'Эти даты уже заняты'", "'На эти даты квартира занята, выберите другие'"],
              ["      const price = tripPrice(trip, booking);\n", ""],
              [`      ${BUSY}`, `      const price = tripPrice(trip, booking);\n      ${BUSY}`],
            ),
          },
          mistakes: [
            ["вместо отказа сервер отвечает 500, как при поломке", MOVE, swap(["throw new RuleError('dates_taken', 'Эти даты уже заняты');", "throw new Error('Эти даты уже заняты');"])],
            ["причина в отказе верная, а код ответа — 200, как при успехе", "src/errors.ts", swap(["response.status(409)", "response.status(200)"])],
            ["занятые даты больше не проверяют: бронь переносится поверх чужой", MOVE, swap([BUSY, "if (false) {"])],
            ["в отказе нет кода dates_taken: страница не поймёт, что предложить", MOVE, swap(["'dates_taken'", "'conflict'"])],
            ["в переносе отказали, а письмо «бронь перенесена» ушло", MOVE, swap([BUSY, `${BUSY}\n        await transaction((own) => addJob(own, 'mail', { to: booking.guestEmail, text: \`Бронь \${id} перенесена\` }));`])],
            ["в переносе отказали, а даты у брони уже новые", MOVE, swap([BUSY, `${BUSY}\n        await bookings.setTrip(id, trip, booking.price);\n        await tx.query('COMMIT');`])],
            ["в переносе отказали, а доплату за него записали", MOVE, swap([BUSY, `${BUSY}\n        await this.balance.add(tx, { bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId, amount: 700, reason: 'move' });\n        await tx.query('COMMIT');`])],
          ],
        }),
      right: [
        // Каждый факт — отдельным тестом.
        `${whole("move.test.ts")}import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBooking, newFlat, saved, startServer } from './helpers.ts';

async function refusal() {
  const server = await startServer();
  const flat = await newFlat();
  await newBooking(flat, '2032-03-01', '2032-03-05');
  const mine = await newBooking(flat, '2032-03-10', '2032-03-12');
  const answer = await server.post(\`/bookings/\${mine}/move\`, { checkIn: '2032-03-02', checkOut: '2032-03-04' });
  return { answer, now: await saved(mine) };
}

test('отвечает отказом с кодом', async () => {
  const { answer } = await refusal();
  assert.deepEqual([answer.status, answer.body.code], [409, 'dates_taken']);
});
test('даты и деньги прежние', async () => {
  const { now } = await refusal();
  assert.deepEqual([now.checkIn, now.checkOut, now.paid], ['2032-03-10', '2032-03-12', 10000]);
});
test('писем нет', async () => assert.equal((await refusal()).now.letters, 0));`,
      ],
      wrong: [
        // Только код ответа.
        (solution) => solution.replace(/  \/\/ На код смотрит[\s\S]*?before\);\n/, ""),
        // Код и причина, а базу не посмотрели.
        (solution) => solution.replace(/  \/\/ Даты, цена[\s\S]*?before\);\n/, ""),
        // Причину сверил, а код ответа — нет.
        swap(["  assert.equal(answer.status, 409);\n", ""]),
        // Посмотрел только даты.
        swap(["assert.deepEqual(await saved(mine), before);", "assert.equal((await saved(mine)).checkIn, before.checkIn);"]),
        // Сверил текст дословно: его перепишут, и тест покраснеет зря.
        swap(["assert.equal(answer.body.code, 'dates_taken');", "assert.equal(answer.body.title, 'Эти даты уже заняты');\n  assert.equal(answer.body.code, 'dates_taken');"]),
        // Рассчитывает на пустую квартиру 7.
        swap(["const flat = await newFlat();", "const flat = 7;"], ["  const before", "  assert.equal((await server.post(`/bookings/${mine}/move`, { checkIn: '2032-05-01', checkOut: '2032-05-03' })).status, 201);\n  const before"]),
      ],
    },
  ],
};
